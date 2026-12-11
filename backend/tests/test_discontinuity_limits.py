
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
