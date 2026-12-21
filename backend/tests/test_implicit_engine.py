import ast
import math

import numpy as np
import pytest

from engine.implicit_engine import (
    MAX_IMPLICIT_EQUATION_LENGTH,
    ImplicitExpressionParser,
    ImplicitVectorEvaluator,
)


class TestImplicitExpressionParser:
    def setup_method(self):
        self.parser = ImplicitExpressionParser()
        self.evaluator = ImplicitVectorEvaluator()

    @pytest.mark.parametrize(
        "equation, x_val, y_val, expected",
        [
            ("x^2 + y^2 = 25", 3.0, 4.0, 0.0),
            ("x^2 + y^2 = 25", 0.0, 0.0, -25.0),
            ("x^2 - y^2 = 4", 2.0, 0.0, 0.0),
            ("xy = 1", 2.0, 0.5, 0.0),
            ("3xy + x^2 = y^2", 1.0, 2.0, 3.0),
            (
                "sin(x*y) = cos(x+y)",
                0.0,
                math.pi / 2.0,
                math.sin(0.0) - math.cos(math.pi / 2.0),
            ),
            ("y = x^2", 3.0, 9.0, 0.0),
            ("x^2 + y^2 - 25", 3.0, 4.0, 0.0),
            ("exp(x) + sqrt(abs(y)) = e", 1.0, 0.0, 0.0),
            ("-(x + y) = +1", 1.0, -2.0, 0.0),
        ],
    )
    def test_valid_implicit_equations_parse_and_normalize_to_lhs_minus_rhs(
        self, equation, x_val, y_val, expected
    ):
        node = self.parser.parse(equation)
        assert isinstance(node, ast.AST)
        result = self.evaluator.evaluate(node, x_val, y_val)
        assert math.isclose(result, expected, abs_tol=1e-12)

    @pytest.mark.parametrize(
        "equation, x_val, y_val, expected",
        [
            ("2x", 3.5, 0.0, 7.0),
            ("3xy", 2.0, 5.0, 30.0),
            ("x(y+1)", 3.0, 4.0, 15.0),
            ("3(x+y)", 2.0, 5.0, 21.0),
            ("(x+1)(y+1)", 2.0, 3.0, 12.0),
            ("(x+1)y", 2.0, 4.0, 12.0),
            ("2sin(x) + exp(y) + sqrt(x) + cos(y)", 4.0, 0.0, 2 * math.sin(4.0) + 1.0 + 2.0 + 1.0),
        ],
    )
    def test_implicit_multiplication_and_preserved_function_names(
        self, equation, x_val, y_val, expected
    ):
        node = self.parser.parse(equation)
        result = self.evaluator.evaluate(node, x_val, y_val)
        assert math.isclose(result, expected, rel_tol=1e-12, abs_tol=1e-12)

    @pytest.mark.parametrize(
        "bad_equation",
        [
            "",
            "   ",
            "x = y = 1",
            "x^2 + y^2 =",
            "= x^2",
            "unknown_variable + x",
            "t + x",
            "theta + y",
            "X + Y = 1",
            "import os",
            "__import__('os')",
            "x.__class__",
            "foo(x)",
            "sin(x, y)",
            "sin(x, evaluate=False)",
            "lambda x: x",
            "2 3",
            "x if x > 0 else y",
            "True + x",
            "x + " + ("1+" * 260) + "1",
        ],
    )
    def test_invalid_and_unsafe_expressions_rejected(self, bad_equation):
        if bad_equation == "x + " + ("1+" * 260) + "1":
            assert len(bad_equation) > MAX_IMPLICIT_EQUATION_LENGTH
        with pytest.raises(ValueError):
            self.parser.parse(bad_equation)

    def test_deeply_nested_expression_rejected_by_depth_safeguard(self):
        deep_expr = "sin(" * 70 + "x" + ")" * 70
        assert len(deep_expr) <= MAX_IMPLICIT_EQUATION_LENGTH
        with pytest.raises(ValueError, match="depth"):
            self.parser.parse(deep_expr)


class TestImplicitVectorEvaluator:
    def setup_method(self):
        self.parser = ImplicitExpressionParser()
        self.evaluator = ImplicitVectorEvaluator()

    def test_circle_hyperbola_and_xy_at_known_coordinates(self):
        circle = self.parser.parse("x^2 + y^2 = 25")
        assert self.evaluator.evaluate(circle, 5.0, 0.0) == 0.0
        assert self.evaluator.evaluate(circle, -3.0, 4.0) == 0.0
        assert self.evaluator.evaluate(circle, 1.0, 1.0) == -23.0

        hyperbola = self.parser.parse("x^2 - y^2 = 4")
        assert self.evaluator.evaluate(hyperbola, 2.0, 0.0) == 0.0
        assert self.evaluator.evaluate(hyperbola, -2.0, 0.0) == 0.0
        assert self.evaluator.evaluate(hyperbola, 0.0, 2.0) == -8.0

        xy = self.parser.parse("xy - 1")
        assert self.evaluator.evaluate(xy, 0.25, 4.0) == 0.0
        assert self.evaluator.evaluate(xy, -0.5, -2.0) == 0.0
        assert self.evaluator.evaluate(xy, 0.0, 10.0) == -1.0

    def test_array_broadcasting_and_shape_preservation(self):
        node = self.parser.parse("x^2 + y^2 = 25")

        # 2D meshgrid broadcasting: (1, 4) with (3, 1) -> (3, 4)
        x_row = np.array([[0.0, 3.0, 4.0, 5.0]])
        y_col = np.array([[0.0], [4.0], [3.0]])
        grid = self.evaluator.evaluate(node, x_row, y_col)
        assert isinstance(grid, np.ndarray)
        assert grid.shape == (3, 4)
        assert grid.dtype == np.float64
        # (3, 4) and (4, 3) and (5, 0) are exact roots
        assert grid[1, 1] == 0.0
        assert grid[2, 2] == 0.0
        assert grid[0, 3] == 0.0

        # Constant-only expression still preserves broadcast shape
        const_node = self.parser.parse("7")
        const_out = self.evaluator.evaluate(const_node, x_row, y_col)
        assert isinstance(const_out, np.ndarray)
        assert const_out.shape == (3, 4)
        assert np.all(const_out == 7.0)

    def test_division_by_zero_invalid_domains_overflow_and_non_finite_return_nan(self):
        div_node = self.parser.parse("1 / (x - y)")
        assert math.isnan(self.evaluator.evaluate(div_node, 2.0, 2.0))

        arr_x = np.array([1.0, 2.0, 4.0])
        arr_y = np.array([0.0, 2.0, 2.0])
        div_arr = self.evaluator.evaluate(div_node, arr_x, arr_y)
        assert div_arr.shape == (3,)
        assert div_arr[0] == 1.0
        assert np.isnan(div_arr[1])
        assert div_arr[2] == 0.5

        sqrt_node = self.parser.parse("sqrt(x - y)")
        sqrt_arr = self.evaluator.evaluate(sqrt_node, np.array([-1.0, 0.0, 9.0]), 0.0)
        assert sqrt_arr.shape == (3,)
        assert np.isnan(sqrt_arr[0])
        assert sqrt_arr[1] == 0.0
        assert sqrt_arr[2] == 3.0

        log_node = self.parser.parse("log(x * y)")
        log_arr = self.evaluator.evaluate(log_node, np.array([-2.0, 0.0, 1.0]), np.array([1.0, 5.0, math.e]))
        assert np.isnan(log_arr[0])
        assert np.isnan(log_arr[1])
        assert math.isclose(log_arr[2], 1.0, rel_tol=1e-12)

        exp_node = self.parser.parse("exp(x)")
        assert math.isnan(self.evaluator.evaluate(exp_node, 10000.0, 0.0))
        assert math.isnan(self.evaluator.evaluate(exp_node, float("inf"), 0.0))
        assert math.isnan(self.evaluator.evaluate(exp_node, float("nan"), 0.0))
