
from engine.equation_engine import equation_engine


def test_square_root_boundary_is_not_a_discontinuity():
    result = equation_engine.classify_discontinuities(
        "sqrt(x)", 0, 4, 100
    )

    assert result == []


def test_logarithm_boundary_is_vertical_asymptote():
    result = equation_engine.classify_discontinuities(
        "log(x)", -2, 2, 100
    )

    assert any(
        item["type"] == "vertical_asymptote"
        and abs(item["x"]) < 1e-6
        for item in result
    )


def test_bounded_square_root_endpoints_are_continuous():
    result = equation_engine.classify_discontinuities(
        "sqrt(1-x**2)", -2, 2, 100
    )

    assert result == []


def test_square_root_denominator_domain_boundary_is_continuous():
    result = equation_engine.classify_discontinuities(
        "sqrt(x)/(x-1)", 0, 0.5, 100
    )

    assert result == []


def test_square_root_denominator_vertical_asymptote():
    result = equation_engine.classify_discontinuities(
        "sqrt(x)/(x-1)", 0, 2, 100
    )

    assert any(
        item["type"] == "vertical_asymptote"
        and abs(item["x"] - 1) < 1e-6
        for item in result
    )
