import ast
import math

import numpy as np
import pytest

from engine.implicit_engine import (
    MAX_IMPLICIT_EQUATION_LENGTH,
    ImplicitEngine,
    ImplicitExpressionParser,
    ImplicitVectorEvaluator,
    implicit_engine,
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


class TestImplicitEngine:
    def _assert_all_points_satisfy_equation(
        self,
        equation: str,
        polylines: list[list[list[float]]],
        abs_tol: float,
    ) -> None:
        node = implicit_engine.parser.parse(equation)
        for line in polylines:
            assert len(line) >= 2
            for x_val, y_val in line:
                residual = implicit_engine.evaluator.evaluate(node, x_val, y_val)
                assert math.isfinite(residual)
                assert abs(residual) <= abs_tol, (
                    f"Residual {residual} exceeded {abs_tol} for {equation} at ({x_val}, {y_val})"
                )

    @pytest.mark.parametrize(
        "equation, bounds, resolution, tol, min_branches",
        [
            ("x^2 + y^2 = 25", (-10.0, 10.0, -10.0, 10.0), 80, 1e-2, 1),
            ("x^2 - y^2 = 4", (-10.0, 10.0, -10.0, 10.0), 80, 1e-2, 2),
            ("xy = 1", (-8.0, 8.0, -8.0, 8.0), 80, 1e-2, 2),
            ("x^3 + y^3 = 3xy", (-4.0, 4.0, -4.0, 4.0), 81, 1e-2, 1),
            ("x^2 + y^2 - 4x = 0", (-6.0, 6.0, -6.0, 6.0), 80, 1e-2, 1),
        ],
    )
    def test_core_implicit_curves_and_residuals(
        self, equation, bounds, resolution, tol, min_branches
    ):
        x_min, x_max, y_min, y_max = bounds
        result = implicit_engine.generate(
            equation,
            x_min=x_min,
            x_max=x_max,
            y_min=y_min,
            y_max=y_max,
            resolution=resolution,
        )
        assert result["expression"] == equation
        assert result["bounds"] == {
            "x_min": x_min,
            "x_max": x_max,
            "y_min": y_min,
            "y_max": y_max,
        }
        assert result["resolution"] == resolution
        assert result["total_segments"] > 0
        assert result["total_points"] > result["total_segments"]
        assert len(result["polylines"]) >= min_branches
        assert result["metadata"]["method"] == "marching_squares"
        assert result["metadata"]["is_complete"] is True
        assert result["metadata"]["budget_exhausted"] is False
        self._assert_all_points_satisfy_equation(
            equation, result["polylines"], abs_tol=tol
        )

    def test_closed_loop_and_disconnected_branch_stitching(self):
        circle = implicit_engine.generate(
            "x^2 + y^2 = 25", -6.0, 6.0, -6.0, 6.0, resolution=60
        )
        assert len(circle["polylines"]) == 1
        loop = circle["polylines"][0]
        assert loop[0] == loop[-1]

        hyperbola = implicit_engine.generate(
            "x^2 - y^2 = 4", -6.0, 6.0, -6.0, 6.0, resolution=60
        )
        assert len(hyperbola["polylines"]) == 2
        left_xs = [pt[0] for pt in hyperbola["polylines"][0]]
        right_xs = [pt[0] for pt in hyperbola["polylines"][1]]
        assert (max(left_xs) < 0 and min(right_xs) > 0) or (
            max(right_xs) < 0 and min(left_xs) > 0
        )

    def test_empty_zero_set_and_narrow_missed_feature(self):
        empty = implicit_engine.generate(
            "x^2 + y^2 = -1", -5.0, 5.0, -5.0, 5.0, resolution=30
        )
        assert empty["polylines"] == []
        assert empty["total_segments"] == 0
        assert empty["total_points"] == 0
        assert empty["metadata"]["is_complete"] is True

        # Extremely narrow circle of radius 0.1 centered at (1.5, 1.5) inside [-10, 10]^2
        # on a coarse 5x5 grid (vertices at multiples of 5) lies strictly inside a cell.
        narrow = implicit_engine.generate(
            "(x - 1.5)^2 + (y - 1.5)^2 = 0.01", -10.0, 10.0, -10.0, 10.0, resolution=5
        )
        assert narrow["polylines"] == []
        assert narrow["metadata"]["is_complete"] is True

    def test_saddle_asymptotic_decider_both_cases_and_tie_breaking(self):
        # Case 5: v0, v2 >= 0 and v1, v3 < 0
        # v0*v2 = 4 > v1*v3 = 1 -> positive corners connected -> separates BR and TL
        assert ImplicitEngine._resolve_saddle_pairs(5, 2.0, -1.0, 2.0, -1.0) == (
            (0, 1),
            (2, 3),
        )
        # v0*v2 = 1 < v1*v3 = 9 -> negative corners connected -> separates BL and TR
        assert ImplicitEngine._resolve_saddle_pairs(5, 1.0, -3.0, 1.0, -3.0) == (
            (3, 0),
            (1, 2),
        )
        # Deterministic tie-break when det == 0
        assert ImplicitEngine._resolve_saddle_pairs(5, 1.0, -1.0, 1.0, -1.0) == (
            (0, 1),
            (2, 3),
        )

        # Case 10: v0, v2 < 0 and v1, v3 >= 0
        assert ImplicitEngine._resolve_saddle_pairs(10, -1.0, 2.0, -1.0, 2.0) == (
            (3, 0),
            (1, 2),
        )
        assert ImplicitEngine._resolve_saddle_pairs(10, -3.0, 1.0, -3.0, 1.0) == (
            (0, 1),
            (2, 3),
        )

    def test_exact_zero_grid_vertices_grid_aligned_and_boundary_contours(self):
        # Resolution 11 on [-5, 5] puts integer points on exact grid vertices,
        # including (+/-5, 0), (0, +/-5), (+/-3, +/-4), (+/-4, +/-3).
        circle_exact = implicit_engine.generate(
            "x^2 + y^2 = 25", -5.0, 5.0, -5.0, 5.0, resolution=11
        )
        assert len(circle_exact["polylines"]) == 1
        assert circle_exact["polylines"][0][0] == circle_exact["polylines"][0][-1]
        self._assert_all_points_satisfy_equation(
            "x^2 + y^2 = 25", circle_exact["polylines"], abs_tol=1e-2
        )

        # Interior grid-aligned horizontal contour y = 0 (no duplicate segments)
        axis = implicit_engine.generate(
            "y = 0", -2.0, 2.0, -2.0, 2.0, resolution=5
        )
        assert len(axis["polylines"]) == 1
        assert axis["total_segments"] == 4
        assert all(pt[1] == 0.0 for pt in axis["polylines"][0])

        # All four domain-boundary-aligned contours in both sign orientations
        for eq, axis_idx, expected_coord in (
            ("y = -2", 1, -2.0),
            ("-2 = y", 1, -2.0),
            ("y = 2", 1, 2.0),
            ("2 = y", 1, 2.0),
            ("x = -2", 0, -2.0),
            ("-2 = x", 0, -2.0),
            ("x = 2", 0, 2.0),
            ("2 = x", 0, 2.0),
        ):
            bound_res = implicit_engine.generate(
                eq, -2.0, 2.0, -2.0, 2.0, resolution=5
            )
            assert len(bound_res["polylines"]) == 1, eq
            assert bound_res["total_segments"] == 4, eq
            assert all(pt[axis_idx] == expected_coord for pt in bound_res["polylines"][0]), eq

        # Diagonal crossing grid boundaries
        diag = implicit_engine.generate(
            "x + y = 0", -4.0, 4.0, -4.0, 4.0, resolution=9
        )
        assert len(diag["polylines"]) == 1
        self._assert_all_points_satisfy_equation(
            "x + y = 0", diag["polylines"], abs_tol=1e-9
        )

    def test_non_finite_grid_values_and_pole_rejection(self):
        # Outside x^2 + y^2 <= 25, sqrt(25 - x^2 - y^2) produces NaN grid values.
        semi_dom = implicit_engine.generate(
            "sqrt(25 - x^2 - y^2) = 3", -6.0, 6.0, -6.0, 6.0, resolution=40
        )
        assert semi_dom["total_segments"] > 0
        self._assert_all_points_satisfy_equation(
            "sqrt(25 - x^2 - y^2) = 3", semi_dom["polylines"], abs_tol=1e-2
        )

        # 1/(x - y) = 1 has a true zero along x - y = 1 AND a pole along x = y.
        # Asymmetric y-bounds ensure grid edges cross x = y without hitting exact NaN vertices.
        pole_eq = implicit_engine.generate(
            "1/(x - y) = 1", -4.0, 4.0, -3.9, 4.1, resolution=40
        )
        assert pole_eq["metadata"]["rejected_candidates"] > 0
        for line in pole_eq["polylines"]:
            for x_val, y_val in line:
                assert abs(x_val - y_val) > 0.25

        # tan(x) = y has vertical asymptotes at x = +/-pi/2; pole crossings rejected.
        tan_eq = implicit_engine.generate(
            "tan(x) = y", -3.0, 3.0, -4.0, 4.0, resolution=45
        )
        assert tan_eq["metadata"]["rejected_candidates"] > 0
        assert len(tan_eq["polylines"]) == 3
        for line in tan_eq["polylines"]:
            for k in range(len(line) - 1):
                assert (line[k][0] - math.pi / 2.0) * (line[k + 1][0] - math.pi / 2.0) > 0
                assert (line[k][0] + math.pi / 2.0) * (line[k + 1][0] + math.pi / 2.0) > 0

        # Valid steep linear equation must not be falsely rejected as a pole.
        steep = implicit_engine.generate(
            "1000*(x - y) = 1", -4.0, 4.0, -3.9, 4.1, resolution=40
        )
        assert steep["metadata"]["rejected_candidates"] == 0
        assert len(steep["polylines"]) == 1
        self._assert_all_points_satisfy_equation(
            "1000*(x - y) = 1", steep["polylines"], abs_tol=0.05
        )

    def test_folium_self_intersection_preserves_open_branch_and_closed_loop(self):
        folium = implicit_engine.generate(
            "x^3 + y^3 = 3*x*y", -4.0, 4.0, -4.0, 4.0, resolution=81
        )
        assert len(folium["polylines"]) == 2
        closed_loops = [line for line in folium["polylines"] if line[0] == line[-1]]
        open_branches = [line for line in folium["polylines"] if line[0] != line[-1]]
        assert len(closed_loops) == 1
        assert len(open_branches) == 1
        # Closed loop lies in the first quadrant
        assert all(pt[0] >= -1e-9 and pt[1] >= -1e-9 for pt in closed_loops[0])
        # Open branch connects the bottom boundary (y=-4) to the left boundary (x=-4)
        endpoints = {tuple(round(v, 3) for v in open_branches[0][0]), tuple(round(v, 3) for v in open_branches[0][-1])}
        assert any(pt[1] == -4.0 for pt in endpoints)
        assert any(pt[0] == -4.0 for pt in endpoints)

    def test_computational_budgets_and_completeness_metadata(self):
        with pytest.raises(ValueError, match="Resolution"):
            implicit_engine.generate("x^2 + y^2 = 1", resolution=401)
        with pytest.raises(ValueError, match="Resolution"):
            implicit_engine.generate("x^2 + y^2 = 1", resolution=1)

        eval_limited = implicit_engine.generate(
            "x^2 + y^2 = 25", resolution=20, max_evaluations=10
        )
        assert eval_limited["polylines"] == []
        assert eval_limited["metadata"]["is_complete"] is False
        assert eval_limited["metadata"]["budget_exhausted"] is True
        assert "grid_evaluation_budget_exhausted" in eval_limited["metadata"]["stop_reasons"]

        seg_limited = implicit_engine.generate(
            "x^2 + y^2 = 25", resolution=40, max_segments=5
        )
        assert seg_limited["total_segments"] <= 5
        assert seg_limited["metadata"]["is_complete"] is False
        assert seg_limited["metadata"]["budget_exhausted"] is True
        assert "segment_budget_exhausted" in seg_limited["metadata"]["stop_reasons"]

        pt_limited = implicit_engine.generate(
            "x^2 + y^2 = 25", resolution=40, max_points=6
        )
        assert pt_limited["total_points"] <= 6
        assert pt_limited["metadata"]["is_complete"] is False
        assert pt_limited["metadata"]["budget_exhausted"] is True
        assert "point_budget_exhausted" in pt_limited["metadata"]["stop_reasons"]

        ref_limited = implicit_engine.generate(
            "x^2 + y^2 = 25", resolution=40, max_refinement_evaluations=4
        )
        assert ref_limited["metadata"]["refinement_evaluations"] <= 4
        assert ref_limited["metadata"]["is_complete"] is False
        assert ref_limited["metadata"]["budget_exhausted"] is True
        assert "refinement_budget_exhausted" in ref_limited["metadata"]["stop_reasons"]
