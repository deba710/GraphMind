
from engine.equation_engine import equation_engine


def test_removable_discontinuity_limit_x_squared_minus_one():
    result = equation_engine.classify_discontinuities(
        "(x**2-1)/(x-1)", 0, 2, 5
    )

    assert result[0]["type"] == "removable"
    assert result[0]["limit_value"] == 2.0
    assert result[0]["missing_point"] == [1.0, 2.0]


def test_removable_discontinuity_limit_x_squared_minus_four():
    result = equation_engine.classify_discontinuities(
        "(x**2-4)/(x-2)", 0, 4, 5
    )

    assert result[0]["limit_value"] == 4.0
    assert result[0]["missing_point"] == [2.0, 4.0]


def test_removable_discontinuity_limit_sine():
    result = equation_engine.classify_discontinuities(
        "sin(x)/x", -1, 1, 5
    )

    assert result[0]["limit_value"] == 1.0
    assert result[0]["missing_point"] == [0.0, 1.0]


def test_vertical_asymptote_has_no_missing_point():
    result = equation_engine.classify_discontinuities(
        "1/x", -1, 1, 5
    )

    assert result[0]["type"] == "vertical_asymptote"
    assert "limit_value" not in result[0]
    assert "missing_point" not in result[0]


def test_oscillatory_sine_reciprocal_not_classified_as_jump():
    result = equation_engine.classify_discontinuities(
        "sin(1/x)", -1, 1, 100
    )

    assert len(result) == 1
    assert result[0]["x"] == 0.0
    assert result[0]["type"] == "unknown"


def test_oscillatory_cosine_reciprocal_not_classified_as_jump():
    result = equation_engine.classify_discontinuities(
        "cos(1/x)", -1, 1, 100
    )

    assert len(result) == 1
    assert result[0]["x"] == 0.0
    assert result[0]["type"] == "unknown"


def test_shifted_oscillatory_expression_not_classified_as_jump():
    result = equation_engine.classify_discontinuities(
        "2 + sin(1/x)", -1, 1, 100
    )

    assert len(result) == 1
    assert result[0]["x"] == 0.0
    assert result[0]["type"] == "unknown"


def test_genuine_jump_discontinuities_remain_classified_correctly():
    abs_ratio = equation_engine.classify_discontinuities(
        "abs(x)/x", -1, 1, 100
    )
    logistic_step = equation_engine.classify_discontinuities(
        "1/(1 + exp(1/x))", -1, 1, 100
    )

    assert abs_ratio == [{"x": 0.0, "type": "jump_discontinuity"}]
    assert logistic_step == [{"x": 0.0, "type": "jump_discontinuity"}]
