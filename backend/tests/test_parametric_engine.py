import math

import pytest
import sympy as sp

from engine.parametric_engine import (
    ParametricEvaluator,
    ParametricExpressionParser,
)


@pytest.fixture
def parser():
    return ParametricExpressionParser()


@pytest.fixture
def evaluator():
    return ParametricEvaluator()


def test_parse_and_evaluate_basic_t_expressions(parser, evaluator):
    t_sym = sp.Symbol("t", real=True)

    ast_t = parser.parse("t")
    assert evaluator.safe_evaluate(ast_t, 2.5) == 2.5
    assert parser.convert_to_sympy(ast_t) == t_sym

    ast_3t = parser.parse("3t")
    assert evaluator.safe_evaluate(ast_3t, 4.0) == 12.0
    assert parser.convert_to_sympy(ast_3t) == 3 * t_sym

    ast_pow = parser.parse("t^2")
    assert evaluator.safe_evaluate(ast_pow, -3.0) == 9.0
    assert parser.convert_to_sympy(ast_pow) == t_sym ** 2

    ast_cos3t = parser.parse("cos(3t)")
    assert math.isclose(
        evaluator.safe_evaluate(ast_cos3t, math.pi / 3),
        -1.0,
        rel_tol=1e-12,
        abs_tol=1e-12,
    )
    assert parser.convert_to_sympy(ast_cos3t) == sp.cos(3 * t_sym)

    ast_implicit = parser.parse("2(t+1)")
    assert evaluator.safe_evaluate(ast_implicit, 2.5) == 7.0

    ast_t_paren = parser.parse("t(t-1)")
    assert evaluator.safe_evaluate(ast_t_paren, 4.0) == 12.0


def test_parse_supports_optional_prefixes(parser, evaluator):
    t_sym = sp.Symbol("t", real=True)

    for raw in ("x(t)=cos(t)", "y(t)=sin(t)", "x = cos(t)", "y = sin(t)"):
        node = parser.parse(raw)
        val = evaluator.safe_evaluate(node, 0.0)
        assert val in (0.0, 1.0)

    x_node = parser.parse("x(t)=cos(t)")
    y_node = parser.parse("y(t)=sin(t)")
    assert parser.convert_to_sympy(x_node) == sp.cos(t_sym)
    assert parser.convert_to_sympy(y_node) == sp.sin(t_sym)


def test_negative_and_fractional_powers(parser, evaluator):
    neg_pow = parser.parse("t^-2")
    assert evaluator.safe_evaluate(neg_pow, 2.0) == 0.25
    assert evaluator.safe_evaluate(neg_pow, 0.0) is None

    frac_pow = parser.parse("t^(1/2)")
    assert evaluator.safe_evaluate(frac_pow, 9.0) == 3.0
    assert evaluator.safe_evaluate(frac_pow, -4.0) is None


def test_rejects_x_unknown_variables_and_unsafe_ast(parser):
    with pytest.raises(ValueError, match="Unknown variable: x"):
        parser.parse("x + 1")

    with pytest.raises(ValueError, match="Unknown variable: z"):
        parser.parse("z^2")

    unsafe_inputs = [
        "",
        "   ",
        "x(t)=",
        "t.__class__",
        "__import__('os').system('echo hi')",
        "(lambda s: s)(t)",
        "sin(t, 1)",
        "sin(x=t)",
        "True",
        "t and 1",
        "t < 1",
        "[t]",
    ]
    for expr in unsafe_inputs:
        with pytest.raises(ValueError):
            parser.parse(expr)


def test_safe_evaluate_handles_domain_errors_and_non_finite_outputs(
    parser,
    evaluator,
):
    inv_t = parser.parse("1/t")
    assert evaluator.safe_evaluate(inv_t, 0.0) is None
    assert evaluator.safe_evaluate(inv_t, 2.0) == 0.5

    sqrt_t = parser.parse("sqrt(t)")
    assert evaluator.safe_evaluate(sqrt_t, -1.0) is None
    assert evaluator.safe_evaluate(sqrt_t, 0.0) == 0.0
    assert evaluator.safe_evaluate(sqrt_t, 4.0) == 2.0

    log_t = parser.parse("log(t)")
    assert evaluator.safe_evaluate(log_t, 0.0) is None
    assert evaluator.safe_evaluate(log_t, -2.0) is None
    assert evaluator.safe_evaluate(log_t, 1.0) == 0.0

    exp_t = parser.parse("exp(t)")
    assert evaluator.safe_evaluate(exp_t, 10000.0) is None
    assert evaluator.safe_evaluate(exp_t, float("nan")) is None
    assert evaluator.safe_evaluate(exp_t, float("inf")) is None


def test_independent_component_evaluation(parser, evaluator):
    x_node = parser.parse("1/t")
    y_node = parser.parse("sqrt(t)")

    # At t = -1: x(t) is valid (-1.0), y(t) is invalid (None)
    assert evaluator.safe_evaluate(x_node, -1.0) == -1.0
    assert evaluator.safe_evaluate(y_node, -1.0) is None

    # At t = 0: x(t) is invalid (None), y(t) is valid (0.0)
    assert evaluator.safe_evaluate(x_node, 0.0) is None
    assert evaluator.safe_evaluate(y_node, 0.0) == 0.0
