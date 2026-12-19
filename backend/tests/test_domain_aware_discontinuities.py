
import math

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


def test_irrational_poles_of_reciprocal_quadratic_are_vertical_asymptotes():
    result = equation_engine.classify_discontinuities(
        "1/(x**2 - 2)", -2, 2, 100
    )

    assert len(result) == 2
    assert all(item["type"] == "vertical_asymptote" for item in result)

    positions = sorted(item["x"] for item in result)
    assert math.isclose(positions[0], -math.sqrt(2), abs_tol=1e-7)
    assert math.isclose(positions[1], math.sqrt(2), abs_tol=1e-7)


def test_transcendental_removable_discontinuity_preserves_exact_limit():
    result = equation_engine.classify_discontinuities(
        "(x**2 - pi**2)/(x - pi)", 2, 4, 100
    )

    assert len(result) == 1
    item = result[0]
    assert item["type"] == "removable"
    assert math.isclose(item["x"], math.pi, abs_tol=1e-7)
    assert math.isclose(item["limit_value"], 2 * math.pi, abs_tol=1e-7)
    assert math.isclose(item["missing_point"][0], math.pi, abs_tol=1e-7)
    assert math.isclose(item["missing_point"][1], 2 * math.pi, abs_tol=1e-7)


def test_mixed_irrational_asymptote_and_removable_discontinuity():
    result = equation_engine.classify_discontinuities(
        "(x - sqrt(2))/(x**2 - 2)", -2, 2, 100
    )

    assert len(result) == 2
    ordered = sorted(result, key=lambda item: item["x"])

    asymptote = ordered[0]
    removable = ordered[1]

    assert asymptote["type"] == "vertical_asymptote"
    assert math.isclose(asymptote["x"], -math.sqrt(2), abs_tol=1e-7)

    expected_limit = 1 / (2 * math.sqrt(2))
    assert removable["type"] == "removable"
    assert math.isclose(removable["x"], math.sqrt(2), abs_tol=1e-7)
    assert math.isclose(removable["limit_value"], expected_limit, abs_tol=1e-7)


def test_quintic_algebraic_pole_not_misclassified_as_removable():
    result = equation_engine.classify_discontinuities(
        "1/(x**5 - x - 1)", -2, 2, 100
    )

    assert len(result) == 1
    assert result[0]["type"] == "vertical_asymptote"
    assert math.isclose(result[0]["x"], 1.16730398, abs_tol=1e-7)


def test_continuous_irrational_upper_domain_boundary_not_unknown():
    result = equation_engine.classify_discontinuities(
        "sqrt(sqrt(2) - x)", 0, 2, 100
    )

    assert result == []


def test_continuous_transcendental_lower_domain_boundary_not_unknown():
    result = equation_engine.classify_discontinuities(
        "sqrt(x - pi)", 2, 4, 100
    )

    assert result == []


def test_bounded_irrational_square_root_endpoints_are_continuous():
    result = equation_engine.classify_discontinuities(
        "sqrt(2 - x**2)", -2, 2, 100
    )

    assert result == []


def test_close_distinct_symbolic_singularities_are_not_merged():
    result = equation_engine.classify_discontinuities(
        "1/((x - 1)*(x - (1 + 1/10000000)))", 0, 2, 100
    )

    assert len(result) == 2
    assert all(item["type"] == "vertical_asymptote" for item in result)
    positions = sorted(item["x"] for item in result)
    assert math.isclose(positions[0], 1.0, abs_tol=1e-8)
    assert math.isclose(positions[1], 1.0000001, abs_tol=1e-8)


def test_complement_continuous_base_endpoint_not_reported_as_discontinuity():
    result = equation_engine.classify_discontinuities(
        "sqrt(x)*tan(x)", -1, 3, 100
    )

    assert len(result) == 1
    assert result[0]["type"] == "vertical_asymptote"
    assert math.isclose(result[0]["x"], math.pi / 2, abs_tol=1e-7)


def test_complement_irrational_base_endpoint_preserves_continuity():
    result = equation_engine.classify_discontinuities(
        "sqrt(x - sqrt(2))*tan(x)", 0, 3, 100
    )

    assert len(result) == 1
    assert result[0]["type"] == "vertical_asymptote"
    assert math.isclose(result[0]["x"], math.pi / 2, abs_tol=1e-7)


def test_complement_excluded_base_endpoint_is_classified_accurately():
    result = equation_engine.classify_discontinuities(
        "sqrt(x)/sin(x)", -4, 4, 100
    )

    positions = sorted(item["x"] for item in result)
    assert all(item["type"] == "vertical_asymptote" for item in result)
    assert len(positions) == 2
    assert math.isclose(positions[0], 0.0, abs_tol=1e-7)
    assert math.isclose(positions[1], math.pi, abs_tol=1e-7)
