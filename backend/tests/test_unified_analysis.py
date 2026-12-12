import pytest

from engine.equation_engine import equation_engine


def test_polynomial_unified_analysis():
    result = equation_engine.analyze_equation("x**2", -5, 5, 100)

    assert result["domain"]["status"] == "success"
    assert result["domain"]["domain"] == {"type": "all_reals"}
    assert result["domain"]["boundaries"] == []
    assert result["discontinuities"] == []


def test_reciprocal_unified_analysis():
    result = equation_engine.analyze_equation("1/x", -2, 2, 100)

    assert result["domain"]["status"] == "success"
    assert result["domain"]["domain"]["type"] == "union"
    assert result["domain"]["boundaries"] == [
        {"value": 0, "included": False}
    ]
    assert any(
        item["type"] == "vertical_asymptote"
        and abs(item["x"]) < 1e-6
        for item in result["discontinuities"]
    )


def test_square_root_continuous_boundary_unified_analysis():
    result = equation_engine.analyze_equation("sqrt(x)", -1, 4, 100)

    assert result["domain"]["status"] == "success"
    assert result["domain"]["domain"] == {
        "type": "interval",
        "start": 0,
        "end": "oo",
        "left_included": True,
        "right_included": False,
    }
    assert result["discontinuities"] == []


def test_removable_discontinuity_unified_analysis():
    result = equation_engine.analyze_equation(
        "(x**2 - 1)/(x - 1)",
        0,
        2,
        100
    )

    removable = [
        item
        for item in result["discontinuities"]
        if item["type"] == "removable"
    ]

    assert len(removable) == 1
    assert removable[0]["x"] == 1.0
    assert removable[0]["limit_value"] == 2.0
    assert removable[0]["missing_point"] == [1.0, 2.0]


def test_periodic_tangent_unified_analysis():
    result = equation_engine.analyze_equation("tan(x)", -4, 4, 500)

    vertical_asymptotes = [
        item["x"]
        for item in result["discontinuities"]
        if item["type"] == "vertical_asymptote"
    ]

    assert sorted(vertical_asymptotes) == [-1.57079633, 1.57079633]


def test_unified_analysis_preserves_supplied_interval():
    x_min = -3.25
    x_max = 7.75
    result = equation_engine.analyze_equation(
        "x**2",
        x_min,
        x_max,
        123
    )

    assert result["equation"] == "x**2"
    assert result["interval"] == {
        "x_min": x_min,
        "x_max": x_max
    }


def test_invalid_equation_preserves_existing_error():
    with pytest.raises(ValueError):
        equation_engine.analyze_equation("import os")
