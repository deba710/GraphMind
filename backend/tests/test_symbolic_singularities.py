import math

import pytest
import sympy as sp
from sympy.polys.polyerrors import PolynomialError

from engine.equation_engine import SymbolicCandidateList, equation_engine


def get_vertical_asymptotes(equation, x_min, x_max):
    result = equation_engine.classify_discontinuities(
        equation,
        x_min,
        x_max,
        500
    )

    return sorted(
        item["x"]
        for item in result
        if item["type"] == "vertical_asymptote"
    )


def assert_positions(actual, expected, tolerance=1e-5):
    assert len(actual) == len(expected)

    for actual_x, expected_x in zip(actual, expected):
        assert math.isclose(
            actual_x,
            expected_x,
            abs_tol=tolerance
        )


def test_tan_x_detects_periodic_vertical_asymptotes():
    actual = get_vertical_asymptotes("tan(x)", -4, 4)

    expected = [
        -math.pi / 2,
        math.pi / 2,
    ]

    assert_positions(actual, expected)


def test_tan_2x_detects_periodic_vertical_asymptotes():
    actual = get_vertical_asymptotes("tan(2*x)", -2, 2)

    expected = [
    -math.pi / 4,
    math.pi / 4,
]

    assert_positions(actual, expected)


def test_reciprocal_sine_detects_all_singularities():
    actual = get_vertical_asymptotes("1/sin(x)", -4, 4)

    expected = [
        -math.pi,
        0,
        math.pi,
    ]

    assert_positions(actual, expected)


def test_reciprocal_cosine_detects_all_singularities():
    actual = get_vertical_asymptotes("1/cos(2*x)", -2, 2)

    expected = [
    -math.pi / 4,
    math.pi / 4,
]

    assert_positions(actual, expected)


def test_two_nearby_vertical_asymptotes():
    actual = get_vertical_asymptotes(
        "1/((x-1/10)*(x-3/10))",
        -0.5,
        0.5
    )

    expected = [
        0.1,
        0.3,
    ]

    assert_positions(actual, expected)


def test_extremely_close_vertical_asymptotes_remain_distinct():
    actual = get_vertical_asymptotes(
        "1/((x-1)*(x-1.0000001))",
        0.5,
        1.5
    )

    expected = [
        1.0,
        1.0000001,
    ]

    assert_positions(actual, expected, tolerance=1e-8)


def test_tan_times_cos_detects_periodic_removable_holes():
    result = equation_engine.classify_discontinuities(
        "tan(x)*cos(x)",
        -4,
        4,
        500
    )

    assert len(result) == 2
    assert all(item["type"] == "removable" for item in result)

    ordered = sorted(result, key=lambda item: item["x"])
    assert_positions([item["x"] for item in ordered], [-math.pi / 2, math.pi / 2])
    assert ordered[0]["limit_value"] == -1.0
    assert ordered[1]["limit_value"] == 1.0


def test_sin_2x_over_tan_x_preserves_removable_holes_at_half_pi():
    result = equation_engine.classify_discontinuities(
        "sin(2*x)/tan(x)",
        -4,
        4,
        500
    )

    assert len(result) == 5
    assert all(item["type"] == "removable" for item in result)
    ordered = sorted(result, key=lambda item: item["x"])
    expected_positions = [-math.pi, -math.pi / 2, 0.0, math.pi / 2, math.pi]
    assert_positions([item["x"] for item in ordered], expected_positions)
    assert ordered[1]["limit_value"] == 0.0
    assert ordered[3]["limit_value"] == 0.0


def test_sin_over_tan_preserves_removable_holes_at_half_pi():
    result = equation_engine.classify_discontinuities(
        "sin(x)/tan(x)",
        -4,
        4,
        500
    )

    assert len(result) == 5
    assert all(item["type"] == "removable" for item in result)
    ordered = sorted(result, key=lambda item: item["x"])
    expected_positions = [-math.pi, -math.pi / 2, 0.0, math.pi / 2, math.pi]
    assert_positions([item["x"] for item in ordered], expected_positions)
    assert ordered[1]["limit_value"] == 0.0
    assert ordered[2]["limit_value"] == 1.0
    assert ordered[3]["limit_value"] == 0.0


def test_reciprocal_tangent_separates_poles_and_removable_holes():
    result = equation_engine.classify_discontinuities(
        "1/tan(x)",
        -4,
        4,
        500
    )

    asymptotes = sorted(
        item["x"]
        for item in result
        if item["type"] == "vertical_asymptote"
    )
    removable = sorted(
        (item for item in result if item["type"] == "removable"),
        key=lambda item: item["x"]
    )

    assert_positions(asymptotes, [-math.pi, 0.0, math.pi])
    assert_positions([item["x"] for item in removable], [-math.pi / 2, math.pi / 2])
    assert all(item["limit_value"] == 0.0 for item in removable)


def test_shifted_tan_times_cos_removable_holes_are_general():
    result = equation_engine.classify_discontinuities(
        "tan(2*x + 1)*cos(2*x + 1)",
        -2,
        2,
        500
    )

    expected = sorted([
        (-3 * math.pi / 2 - 1) / 2,
        (-math.pi / 2 - 1) / 2,
        (math.pi / 2 - 1) / 2,
        (3 * math.pi / 2 - 1) / 2,
    ])
    expected_in_range = [val for val in expected if -2 <= val <= 2]

    assert all(item["type"] == "removable" for item in result)
    assert_positions(sorted(item["x"] for item in result), expected_in_range)


def test_reciprocal_single_cosine_detects_all_singularities():
    actual = get_vertical_asymptotes("1/cos(x)", -4, 4)

    assert_positions(actual, [-math.pi / 2, math.pi / 2])


def test_shifted_scaled_reciprocal_sine_detects_poles_within_interval():
    actual = get_vertical_asymptotes("1/sin(2*x - 1)", -4, 4)

    expected = [
        0.5 + k * math.pi / 2
        for k in range(-4, 5)
        if -4 <= 0.5 + k * math.pi / 2 <= 4
    ]
    assert_positions(actual, expected)


def test_periodic_lattice_enumeration_enforces_safety_cap():
    x = sp.Symbol("x", real=True)

    normal_candidates = equation_engine.find_symbolic_singularity_candidates(
        sp.tan(x),
        x,
        -4,
        4,
    )
    assert len(normal_candidates) == 2
    assert normal_candidates.is_complete is True
    assert normal_candidates.truncated is False
    assert normal_candidates.status == "complete"
    assert normal_candidates.reason is None

    oversized_candidates = equation_engine.find_symbolic_singularity_candidates(
        sp.tan(10000 * x),
        x,
        -100,
        100,
    )
    assert 0 < len(oversized_candidates) <= equation_engine.MAX_PERIODIC_CANDIDATES
    assert len(oversized_candidates) == equation_engine.MAX_PERIODIC_CANDIDATES
    assert oversized_candidates.is_complete is False
    assert oversized_candidates.truncated is True
    assert oversized_candidates.status == "truncated"
    assert oversized_candidates.max_candidates == equation_engine.MAX_PERIODIC_CANDIDATES
    assert oversized_candidates.reason is not None


def test_union_of_periodic_lattices_respects_combined_safety_cap():
    n = sp.Symbol("_n")
    combined_set = sp.Union(
        sp.ImageSet(sp.Lambda(n, n + sp.Rational(1, 3)), sp.S.Integers),
        sp.ImageSet(sp.Lambda(n, n + sp.Rational(2, 3)), sp.S.Integers),
    )

    # Interval [1, 1500] yields 1500 points from each lattice (> 2000 combined).
    result = equation_engine._collect_candidates_from_set(
        combined_set,
        1,
        1500,
    )

    assert len(result) == equation_engine.MAX_PERIODIC_CANDIDATES
    assert result.truncated is True
    assert result.is_complete is False
    assert result.status == "truncated"


def test_oversized_periodic_classification_reports_incomplete_status():
    normal_disc = equation_engine.classify_discontinuities("1/cos(x)", -4, 4, 100)
    assert normal_disc.is_complete is True
    assert normal_disc.truncated is False
    assert normal_disc.status == "complete"

    oversized_disc = equation_engine.classify_discontinuities(
        "tan(10000*x)",
        -100,
        100,
        100,
    )
    assert 0 < len(oversized_disc) <= equation_engine.MAX_PERIODIC_CANDIDATES
    assert oversized_disc.is_complete is False
    assert oversized_disc.truncated is True
    assert oversized_disc.status == "truncated"
    assert all(item["type"] == "vertical_asymptote" for item in oversized_disc)


def test_high_frequency_periodic_expression_on_small_interval_is_complete():
    x = sp.Symbol("x", real=True)
    candidates = equation_engine.find_symbolic_singularity_candidates(
        sp.tan(10000 * x),
        x,
        0,
        0.0005,
    )

    assert len(candidates) > 0
    assert len(candidates) < equation_engine.MAX_PERIODIC_CANDIDATES
    assert candidates.is_complete is True
    assert candidates.truncated is False
    assert candidates.status == "complete"


def test_failed_symbolic_singularity_search_reports_failed_not_complete(monkeypatch):
    def raise_solver_error(*_args, **_kwargs):
        raise NotImplementedError("Solver unavailable for test expression")

    monkeypatch.setattr(sp, "singularities", raise_solver_error)

    x = sp.Symbol("x", real=True)
    candidates = equation_engine.find_symbolic_singularity_candidates(
        sp.tan(x),
        x,
        -4,
        4,
    )

    assert isinstance(candidates, list)
    assert candidates == []
    assert candidates.status == "failed"
    assert candidates.failed is True
    assert candidates.truncated is False
    assert candidates.is_complete is False
    assert "NotImplementedError" in candidates.reason


def test_classify_discontinuities_propagates_symbolic_failure_status(monkeypatch):
    def raise_solver_error(*_args, **_kwargs):
        raise NotImplementedError("Simulated singularities failure")

    monkeypatch.setattr(sp, "singularities", raise_solver_error)

    # Polynomial has no denominator/tan sub-domains; failed symbolic search
    # must not present the empty list as a complete search.
    poly_disc = equation_engine.classify_discontinuities("x**2", -2, 2, 100)
    assert isinstance(poly_disc, list)
    assert poly_disc == []
    assert poly_disc.status == "failed"
    assert poly_disc.failed is True
    assert poly_disc.truncated is False
    assert poly_disc.is_complete is False
    assert poly_disc.reason is not None


def test_unresolvable_symbolic_sets_mark_search_failed():
    x = sp.Symbol("x", real=True)
    condition_candidates = equation_engine.find_symbolic_singularity_candidates(
        1 / (x - sp.cos(x)),
        x,
        0,
        2,
    )

    assert isinstance(condition_candidates, list)
    assert condition_candidates == []
    assert condition_candidates.status == "failed"
    assert condition_candidates.failed is True
    assert condition_candidates.is_complete is False

    nonlinear_disc = equation_engine.classify_discontinuities(
        "tan(1/x)",
        0.1,
        1.0,
        100,
    )
    assert isinstance(nonlinear_disc, list)
    assert nonlinear_disc.status == "failed"
    assert nonlinear_disc.failed is True
    assert nonlinear_disc.truncated is False
    assert nonlinear_disc.is_complete is False


def test_union_after_truncation_collects_finite_and_condition_set_regardless_of_order(
    monkeypatch,
):
    monkeypatch.setattr(equation_engine, "MAX_PERIODIC_CANDIDATES", 5)

    n = sp.Symbol("_n")
    x = sp.Symbol("x", real=True)
    periodic_part = sp.ImageSet(
        sp.Lambda(n, n + sp.Rational(1, 2)),
        sp.S.Integers,
    )
    finite_part = sp.FiniteSet(sp.Integer(50))
    condition_part = sp.ConditionSet(x, sp.Eq(x - sp.cos(x), 0), sp.S.Reals)

    # Oversized periodic ImageSet appears BEFORE FiniteSet and ConditionSet.
    union_periodic_first = sp.Union(
        periodic_part,
        finite_part,
        condition_part,
        evaluate=False,
    )
    first_result = equation_engine._collect_candidates_from_set(
        union_periodic_first,
        0,
        100,
    )

    assert len(first_result) == 6
    assert any(item["x"] == 50.0 for item in first_result)
    assert first_result.truncated is True
    assert first_result.failed is True
    assert first_result.is_complete is False
    assert first_result.status == "failed"

    # Reverse ordering verifies behavior does not depend on Union argument order.
    union_condition_first = sp.Union(
        condition_part,
        finite_part,
        periodic_part,
        evaluate=False,
    )
    second_result = equation_engine._collect_candidates_from_set(
        union_condition_first,
        0,
        100,
    )

    assert len(second_result) == 6
    assert any(item["x"] == 50.0 for item in second_result)
    assert second_result.truncated is True
    assert second_result.failed is True
    assert second_result.is_complete is False
    assert second_result.status == "failed"


def test_complement_bounded_interval_restricts_periodic_budget(monkeypatch):
    monkeypatch.setattr(equation_engine, "MAX_PERIODIC_CANDIDATES", 5)

    n = sp.Symbol("_n")
    complement = sp.Complement(
        sp.Interval(0, 3),
        sp.ImageSet(sp.Lambda(n, n + sp.Rational(1, 2)), sp.S.Integers),
        evaluate=False,
    )

    # Only 0.5, 1.5, 2.5 lie inside [0, 3] even across [-100, 100].
    result = equation_engine._collect_candidates_from_set(
        complement,
        -100,
        100,
        include_intervals=True,
    )

    xs = [item["x"] for item in result]
    assert xs == [0.0, 0.5, 1.5, 2.5, 3.0]
    assert result.truncated is False
    assert result.failed is False
    assert result.is_complete is True
    assert result.status == "complete"


def test_complement_open_interval_preserves_open_endpoint_semantics():
    complement = sp.Complement(
        sp.Interval.open(0, 3),
        sp.FiniteSet(0, 1, 3),
        evaluate=False,
    )

    result = equation_engine._collect_candidates_from_set(
        complement,
        -10,
        10,
        include_intervals=True,
    )

    # Open endpoints (0, 3) come once from base boundaries; only interior 1 comes from excluded.
    assert [item["x"] for item in result] == [0.0, 1.0, 3.0]
    assert result.is_complete is True


def test_complement_half_infinite_interval_skips_out_of_base_exclusions(monkeypatch):
    monkeypatch.setattr(equation_engine, "MAX_PERIODIC_CANDIDATES", 5)

    n = sp.Symbol("_n")
    complement = sp.Complement(
        sp.Interval(0, sp.oo),
        sp.ImageSet(sp.Lambda(n, n + sp.Rational(1, 2)), sp.S.Integers),
        evaluate=False,
    )

    # Negative half [-100, 0) must not exhaust budget before [0, 4] exclusions.
    result = equation_engine._collect_candidates_from_set(
        complement,
        -100,
        4,
        include_intervals=True,
    )

    assert [item["x"] for item in result] == [0.0, 0.5, 1.5, 2.5, 3.5]
    assert result.truncated is False
    assert result.failed is False
    assert result.is_complete is True


def test_complement_unsupported_base_marks_search_failed():
    x = sp.Symbol("x", real=True)
    complement = sp.Complement(
        sp.ConditionSet(x, sp.Eq(x - sp.cos(x), 0), sp.S.Reals),
        sp.FiniteSet(0),
        evaluate=False,
    )

    result = equation_engine._collect_candidates_from_set(
        complement,
        -2,
        2,
        include_intervals=True,
    )

    assert result.failed is True
    assert result.is_complete is False
    assert result.status == "failed"
    assert "ConditionSet" in result.reason


def test_tiny_nonzero_symbolic_slope_underflow_marks_search_failed():
    n = sp.Symbol("_n")
    tiny_lattice = sp.ImageSet(
        sp.Lambda(n, sp.Rational(1, 10**400) * n),
        sp.S.Integers,
    )

    result = equation_engine._collect_candidates_from_set(
        tiny_lattice,
        -1,
        1,
    )

    assert result == []
    assert result.failed is True
    assert result.is_complete is False
    assert result.status == "failed"
    assert result.reason is not None


def test_positive_and_negative_periodic_slopes_truncate_deterministically(monkeypatch):
    monkeypatch.setattr(equation_engine, "MAX_PERIODIC_CANDIDATES", 5)

    n = sp.Symbol("_n")
    positive_lattice = sp.ImageSet(
        sp.Lambda(n, sp.Rational(1, 2) * n + sp.Rational(1, 4)),
        sp.S.Integers,
    )
    negative_lattice = sp.ImageSet(
        sp.Lambda(n, -sp.Rational(1, 2) * n + sp.Rational(1, 4)),
        sp.S.Integers,
    )

    pos_result = equation_engine._collect_candidates_from_set(
        positive_lattice,
        -2,
        20,
    )
    neg_result = equation_engine._collect_candidates_from_set(
        negative_lattice,
        -2,
        20,
    )

    expected_xs = [-1.75, -1.25, -0.75, -0.25, 0.25]
    assert [item["x"] for item in pos_result] == expected_xs
    assert [item["x"] for item in neg_result] == expected_xs
    assert pos_result.truncated is True
    assert neg_result.truncated is True
    assert pos_result[0]["symbolic_x"] == sp.Rational(-7, 4)
    assert neg_result[0]["symbolic_x"] == sp.Rational(-7, 4)

    # Exact 5-point interval [-1.75, 0.25] must NOT falsely trigger truncation
    # from lower_index - 1 / upper_index + 1 padding.
    exact_fit = equation_engine._collect_candidates_from_set(
        negative_lattice,
        -1.75,
        0.25,
    )
    assert [item["x"] for item in exact_fit] == expected_xs
    assert exact_fit.truncated is False
    assert exact_fit.is_complete is True


def test_classify_and_analyze_aggregate_truncated_and_failed_branches(monkeypatch):
    monkeypatch.setattr(equation_engine, "MAX_PERIODIC_CANDIDATES", 5)

    original_find = equation_engine.find_symbolic_singularity_candidates

    def mixed_singularity_search(expr, x_symbol, x_min, x_max):
        if expr.has(sp.cos):
            return SymbolicCandidateList(
                [],
                status="failed",
                is_complete=False,
                failed=True,
                max_candidates=equation_engine.MAX_PERIODIC_CANDIDATES,
                reason="Simulated branch failure",
            )
        return original_find(expr, x_symbol, x_min, x_max)

    monkeypatch.setattr(
        equation_engine,
        "find_symbolic_singularity_candidates",
        mixed_singularity_search,
    )

    disc = equation_engine.classify_discontinuities("tan(x) + cos(x)", -20, 20, 50)
    assert isinstance(disc, list)
    assert len(disc) == 5
    assert disc.status == "failed"
    assert disc.is_complete is False
    assert disc.truncated is True
    assert disc.failed is True
    assert "Simulated branch failure" in disc.reason
    assert "truncated at safety limit" in disc.reason

    analysis = equation_engine.analyze_equation("tan(x) + cos(x)", -20, 20, 50)
    meta = analysis["discontinuity_analysis"]
    assert meta["status"] == "failed"
    assert meta["is_complete"] is False
    assert meta["truncated"] is True
    assert meta["failed"] is True


def test_sympy_solver_errors_mark_failed_while_programming_bugs_propagate(monkeypatch):
    x = sp.Symbol("x", real=True)

    def raise_poly_error(*_args, **_kwargs):
        raise PolynomialError("Simulated polynomial solver error")

    monkeypatch.setattr(sp, "singularities", raise_poly_error)
    poly_result = equation_engine.find_symbolic_singularity_candidates(
        sp.tan(x),
        x,
        -4,
        4,
    )
    assert poly_result == []
    assert poly_result.failed is True
    assert poly_result.status == "failed"
    assert poly_result.is_complete is False
    assert "PolynomialError" in poly_result.reason

    def raise_recursion_error(*_args, **_kwargs):
        raise RecursionError("Simulated recursion depth error")

    monkeypatch.setattr(sp, "singularities", raise_recursion_error)
    rec_result = equation_engine.find_symbolic_singularity_candidates(
        sp.tan(x),
        x,
        -4,
        4,
    )
    assert rec_result.failed is True
    assert rec_result.status == "failed"
    assert "RecursionError" in rec_result.reason

    def raise_programming_bug(*_args, **_kwargs):
        raise NameError("Simulated internal bug")

    monkeypatch.setattr(sp, "singularities", raise_programming_bug)
    with pytest.raises(NameError):
        equation_engine.find_symbolic_singularity_candidates(
            sp.tan(x),
            x,
            -4,
            4,
        )


def test_even_multiplicity_trig_poles_deduplicate_without_merging_close_roots():
    single_pole = equation_engine.classify_discontinuities("1/(1 - cos(x))", 1, 7, 100)
    assert len(single_pole) == 1
    assert single_pole[0]["type"] == "vertical_asymptote"
    assert math.isclose(single_pole[0]["x"], 2 * math.pi, abs_tol=1e-7)

    shifted_pole = equation_engine.classify_discontinuities("1/(1 - cos(x))", 10, 15, 100)
    assert len(shifted_pole) == 1
    assert shifted_pole[0]["type"] == "vertical_asymptote"
    assert math.isclose(shifted_pole[0]["x"], 4 * math.pi, abs_tol=1e-7)

    close_distinct = equation_engine.classify_discontinuities(
        "1/((x - 1)*(x - 1.0000001))",
        0.5,
        1.5,
        100,
    )
    assert len(close_distinct) == 2
    assert all(item["type"] == "vertical_asymptote" for item in close_distinct)
    positions = sorted(item["x"] for item in close_distinct)
    assert math.isclose(positions[0], 1.0, abs_tol=1e-8)
    assert math.isclose(positions[1], 1.0000001, abs_tol=1e-8)


def test_cancelled_tangent_undecidable_domain_detects_exclusion():
    result = equation_engine.classify_discontinuities(
        "sqrt(x - (1 + sqrt(2)*pi)) + tan(sqrt(2)*x + pi/2 - sqrt(2)) - tan(sqrt(2)*x + pi/2 - sqrt(2))",
        4,
        7,
        100,
    )

    assert len(result) == 1
    assert result[0]["type"] == "removable"
    assert math.isclose(result[0]["x"], 1 + math.sqrt(2) * math.pi, abs_tol=1e-7)
    assert math.isclose(result[0]["limit_value"], 0.0, abs_tol=1e-7)

    # Existing valid irrational endpoint must stay continuous.
    valid_endpoint = equation_engine.classify_discontinuities(
        "sqrt(x - sqrt(2))*tan(x)",
        0,
        3,
        100,
    )
    assert len(valid_endpoint) == 1
    assert valid_endpoint[0]["type"] == "vertical_asymptote"
    assert math.isclose(valid_endpoint[0]["x"], math.pi / 2, abs_tol=1e-7)


def test_classification_solver_exceptions_produce_unknown_safely(monkeypatch):
    def raise_pole_error(*_args, **_kwargs):
        raise sp.PoleError("Simulated limit PoleError")

    monkeypatch.setattr(sp, "limit", raise_pole_error)
    limit_result = equation_engine.classify_discontinuities("(x - 1)/(x - 1)", 0, 2, 50)
    assert limit_result == [{"x": 1.0, "type": "unknown"}]
    monkeypatch.undo()

    orig_complement_contains = sp.Complement.contains

    def raise_complement_contains_error(self, other):
        if other == 0:
            raise PolynomialError("Simulated membership PolynomialError")
        return orig_complement_contains(self, other)

    monkeypatch.setattr(sp.Complement, "contains", raise_complement_contains_error)
    orig_simplify = sp.simplify

    def fail_subs_simplify(expr, *args, **kwargs):
        if expr == 0 or expr == sp.tan(0):
            raise PolynomialError("Simulated secondary eval PolynomialError")
        return orig_simplify(expr, *args, **kwargs)

    monkeypatch.setattr(sp, "simplify", fail_subs_simplify)
    membership_result = equation_engine.classify_discontinuities("sqrt(x)*tan(x)", -1, 1, 50)
    assert membership_result == [{"x": 0.0, "type": "unknown"}]

    monkeypatch.setattr(sp.Complement, "contains", orig_complement_contains)
    monkeypatch.setattr(sp, "simplify", orig_simplify)

    def raise_bug(*_args, **_kwargs):
        raise KeyError("Simulated programming bug")

    monkeypatch.setattr(sp, "limit", raise_bug)
    with pytest.raises(KeyError):
        equation_engine.classify_discontinuities("1/x", -1, 1, 50)


def test_scaled_denominator_preserves_distinct_close_roots_and_skips_transcendental_solve(
    monkeypatch,
):
    scaled_cos = equation_engine.classify_discontinuities(
        "1/(1e-12 * (1 - cos(x)))",
        1,
        7,
        100,
    )
    assert len(scaled_cos) == 1
    assert scaled_cos[0]["type"] == "vertical_asymptote"
    assert math.isclose(scaled_cos[0]["x"], 2 * math.pi, abs_tol=1e-7)

    scaled_close = equation_engine.classify_discontinuities(
        "1/(1e-12 * (x - 1) * (x - 1.0000001))",
        0.5,
        1.5,
        100,
    )
    assert len(scaled_close) == 2
    assert all(item["type"] == "vertical_asymptote" for item in scaled_close)
    positions = sorted(item["x"] for item in scaled_close)
    assert math.isclose(positions[0], 1.0, abs_tol=1e-8)
    assert math.isclose(positions[1], 1.0000001, abs_tol=1e-8)

    # Also prove that even when no symbolic candidate exists for a close
    # numerical root (1.0000001) on a 1e-12 scaled denominator, it does not merge.
    orig_find_sym = equation_engine.find_symbolic_singularity_candidates

    def only_first_root_symbolic(sym_expr, sym_var, a, b):
        res = orig_find_sym(sym_expr, sym_var, a, b)
        filtered = [c for c in res if abs(c["x"] - 1.0) < 1e-9]
        return type(res)(
            filtered,
            status="failed",
            is_complete=False,
            truncated=False,
            failed=True,
            max_candidates=res.max_candidates,
            reason="Simulated incomplete symbolic search for second root",
        )

    monkeypatch.setattr(
        equation_engine,
        "find_symbolic_singularity_candidates",
        only_first_root_symbolic,
    )
    scaled_incomplete = equation_engine.classify_discontinuities(
        "1/(1e-12 * (x - 1) * (x - 1.0000001))",
        0.5,
        1.5,
        100,
    )
    assert len(scaled_incomplete) == 2
    incomplete_positions = sorted(item["x"] for item in scaled_incomplete)
    assert math.isclose(incomplete_positions[0], 1.0, abs_tol=1e-8)
    assert math.isclose(incomplete_positions[1], 1.0000001, abs_tol=1e-8)
    monkeypatch.undo()

    # Verify sp.solve is not called on transcendental factors and mixed
    # transcendental denominators do not hang.
    solve_calls = []
    orig_solve = sp.solve

    def tracking_solve(expr, *args, **kwargs):
        solve_calls.append(expr)
        return orig_solve(expr, *args, **kwargs)

    monkeypatch.setattr(sp, "solve", tracking_solve)
    mixed = equation_engine.classify_discontinuities(
        "1/(1e-12 * (x - 1) * (x + exp(x - 1.0000001) - 2.0000001))",
        0.5,
        1.5,
        100,
    )
    assert all(not expr.has(sp.Function) for expr in solve_calls)
    mixed_positions = sorted(item["x"] for item in mixed)
    assert len(mixed_positions) == 2
    assert math.isclose(mixed_positions[0], 1.0, abs_tol=1e-8)
    assert math.isclose(mixed_positions[1], 1.0000001, abs_tol=1e-8)


def test_unrelated_factor_numerical_root_within_1e12_does_not_merge(monkeypatch):
    # Factor 0 has exact root x = 1; Factor 1 has a numerical root at 1 + 1e-13.
    # Even when Factor 1 has no symbolic candidates (incomplete search), its
    # numerical candidate must not be snapped onto Factor 0's exact root x = 1.
    orig_find_sym = equation_engine.find_symbolic_singularity_candidates

    def omit_second_factor_symbolic(sym_expr, sym_var, a, b):
        res = orig_find_sym(sym_expr, sym_var, a, b)
        filtered = [c for c in res if abs(c["x"] - 1.0) < 1e-14]
        if len(filtered) != len(res):
            return type(res)(
                filtered,
                status="failed",
                is_complete=False,
                truncated=False,
                failed=True,
                max_candidates=res.max_candidates,
                reason="Simulated incomplete search on second factor",
            )
        return res

    monkeypatch.setattr(
        equation_engine,
        "find_symbolic_singularity_candidates",
        omit_second_factor_symbolic,
    )
    result = equation_engine.classify_discontinuities(
        "1/(x - 1) + 1/(x - (1 + 1/10000000000000))",
        0.5,
        1.5,
        100,
    )
    assert len(result) == 2
    assert result.failed is True
    assert result.is_complete is False


def test_root_verification_solver_error_propagates_failed_status(monkeypatch):
    # Trigger PolynomialError during is_proven_zero_of on (x - 1).subs(x, 1)
    # while leaving other symbolic operations intact.
    orig_subs = sp.Expr.subs

    def tag_zero_check(self, *args, **kwargs):
        if self == sp.Symbol("x", real=True) - 1 and len(args) >= 2 and args[1] == 1:
            raise PolynomialError("Simulated root verification failure")
        return orig_subs(self, *args, **kwargs)

    monkeypatch.setattr(sp.Expr, "subs", tag_zero_check)
    res = equation_engine.classify_discontinuities("1/(x - 1)", 0, 2, 50)
    assert res.failed is True
    assert res.is_complete is False
    assert "PolynomialError" in res.reason


def test_same_factor_close_numerical_root_not_snapped_without_identity(monkeypatch):
    # Single factor with two roots separated by 1e-13 (< 1e-12), where
    # symbolic search omits 1 + 1e-13 and algebraic solve is also omitted:
    # the isolating bracket around 1 + 1e-13 must prevent snapping onto x = 1.
    orig_find_sym = equation_engine.find_symbolic_singularity_candidates

    def omit_second_root(sym_expr, sym_var, a, b):
        res = orig_find_sym(sym_expr, sym_var, a, b)
        filtered = [c for c in res if abs(c["x"] - 1.0) < 1e-14]
        return type(res)(
            filtered,
            status="failed",
            is_complete=False,
            truncated=False,
            failed=True,
            max_candidates=res.max_candidates,
            reason="Simulated incomplete search on same factor",
        )

    monkeypatch.setattr(
        equation_engine,
        "find_symbolic_singularity_candidates",
        omit_second_root,
    )
    monkeypatch.setattr(
        equation_engine,
        "_solve_algebraic_denominator_roots",
        lambda *_a, **_kw: [],
    )
    result = equation_engine.classify_discontinuities(
        "1/((x - 1)*(x - (1 + 1/10000000000000)))",
        0.5,
        1.5,
        100,
    )
    assert len(result) == 2
    assert result.failed is True
    assert result.is_complete is False


def test_numeric_conversion_and_algebraic_solve_failures_propagate_metadata(monkeypatch):
    orig_solve = sp.solve

    def fail_algebraic_solve(expr, *args, **kwargs):
        raise PolynomialError("Simulated algebraic sp.solve failure")

    monkeypatch.setattr(sp, "solve", fail_algebraic_solve)
    solve_failed = equation_engine.classify_discontinuities("1/(x - 1)", 0, 2, 50)
    assert solve_failed.failed is True
    assert solve_failed.is_complete is False
    assert "PolynomialError" in solve_failed.reason
    monkeypatch.setattr(sp, "solve", orig_solve)

    orig_evalf = sp.N

    def fail_root_conversion(expr, *args, **kwargs):
        if expr == 1:
            raise ValueError("Simulated sp.N conversion failure")
        return orig_evalf(expr, *args, **kwargs)

    monkeypatch.setattr(sp, "N", fail_root_conversion)
    conv_failed = equation_engine.classify_discontinuities("1/(x - 1)", 0, 2, 50)
    assert conv_failed.failed is True
    assert conv_failed.is_complete is False
    assert "ValueError" in conv_failed.reason
    monkeypatch.setattr(sp, "N", orig_evalf)

    def raise_bug(*_args, **_kwargs):
        raise KeyError("Simulated programming bug in sp.solve")

    monkeypatch.setattr(sp, "solve", raise_bug)
    with pytest.raises(KeyError):
        equation_engine.classify_discontinuities("1/(x - 1)", 0, 2, 50)


def test_minimum_search_interval_vs_certified_bracket_and_overlapping_roots(monkeypatch):
    # Verify _find_denominator_root_records leaves bisection brackets uncertified
    # until continuity is proven in classify_discontinuities, and marks
    # minimum-search intervals uncertified with bracket=None.
    bisect_records = equation_engine._find_raw_denominator_root_records(
        "1/(x - 1/3)", 0, 1, 20
    )
    assert len(bisect_records) == 1
    assert bisect_records[0]["method"] == "bisection"
    assert bisect_records[0]["bracket_certified"] is False
    assert bisect_records[0]["bracket"] is not None

    min_records = equation_engine._find_raw_denominator_root_records(
        "1/(1 - cos(x))", 1, 7, 100
    )
    assert len(min_records) == 1
    assert min_records[0]["method"] == "minimum"
    assert min_records[0]["bracket_certified"] is False
    assert min_records[0]["bracket"] is None
    assert min_records[0]["search_interval"] is not None

    # 1. Two distinct roots inside one coarse minimum-search interval stay distinct.
    two_in_one_interval = equation_engine.classify_discontinuities(
        "1/((x - 1)**2 * (x - 1.0001)**2)",
        0,
        2,
        10,
    )
    assert len(two_in_one_interval) == 2
    positions = sorted(item["x"] for item in two_in_one_interval)
    assert math.isclose(positions[0], 1.0, abs_tol=1e-7)
    assert math.isclose(positions[1], 1.0001, abs_tol=1e-7)

    # 2. Overlapping candidate intervals for distinct roots (separate factors) stay distinct.
    overlapping = equation_engine.classify_discontinuities(
        "1/(x - 1)**2 + 1/(x - 1.0000001)**2",
        0.5,
        1.5,
        100,
    )
    assert len(overlapping) == 2
    overlap_positions = sorted(item["x"] for item in overlapping)
    assert math.isclose(overlap_positions[0], 1.0, abs_tol=1e-8)
    assert math.isclose(overlap_positions[1], 1.0000001, abs_tol=1e-8)

    # 3. Even-multiplicity recovery for 1/(1 - cos(x)) at 2*pi and 4*pi.
    pole_2pi = equation_engine.classify_discontinuities("1/(1 - cos(x))", 1, 7, 100)
    assert len(pole_2pi) == 1
    assert pole_2pi[0]["type"] == "vertical_asymptote"
    assert math.isclose(pole_2pi[0]["x"], 2 * math.pi, abs_tol=1e-7)

    pole_4pi = equation_engine.classify_discontinuities("1/(1 - cos(x))", 10, 15, 100)
    assert len(pole_4pi) == 1
    assert pole_4pi[0]["type"] == "vertical_asymptote"
    assert math.isclose(pole_4pi[0]["x"], 4 * math.pi, abs_tol=1e-7)

    # 4. Incomplete symbolic search must not merge uncertified minimum candidates.
    orig_find_sym = equation_engine.find_symbolic_singularity_candidates

    def incomplete_cos_search(sym_expr, sym_var, a, b):
        res = orig_find_sym(sym_expr, sym_var, a, b)
        return type(res)(
            list(res),
            status="failed",
            is_complete=False,
            truncated=False,
            failed=True,
            max_candidates=res.max_candidates,
            reason="Simulated incomplete search on 1/(1 - cos(x))",
        )

    monkeypatch.setattr(
        equation_engine,
        "find_symbolic_singularity_candidates",
        incomplete_cos_search,
    )
    incomplete_res = equation_engine.classify_discontinuities(
        "1/(1 - cos(x))", 1, 7, 100
    )
    assert incomplete_res.failed is True
    assert incomplete_res.is_complete is False
    assert any(
        item["type"] == "vertical_asymptote"
        and math.isclose(item["x"], 2 * math.pi, abs_tol=1e-7)
        for item in incomplete_res
    )
    assert len(incomplete_res) == 2
    assert any(item["type"] == "unknown" for item in incomplete_res)


def test_raw_numeric_dedup_preserves_sub_1e8_roots_including_same_factor():
    # Two distinct roots in the same factor separated by 1e-9 (< 1e-8)
    # must both survive _find_denominator_root_records.
    same_factor_expr = equation_engine.parse_equation(
        "1/((x - 1)*(x - (1 + 1/1000000000)))"
    )
    raw_same_factor = equation_engine._find_denominator_root_records(
        same_factor_expr,
        [0.5, 1.0 + 5e-10, 1.5],
    )
    assert len(raw_same_factor) == 2
    assert abs(raw_same_factor[1]["x"] - raw_same_factor[0]["x"]) < 1e-8

    # End-to-end classification also preserves both sub-1e-8 roots.
    classified = equation_engine.classify_discontinuities(
        "1/((x - 1)*(x - (1 + 1/1000000000)))",
        0.5,
        1.5,
        100,
    )
    assert len(classified) == 2
    assert all(item["type"] == "vertical_asymptote" for item in classified)


def test_bisection_bracket_requires_denominator_continuity_for_certification(
    monkeypatch,
):
    # A sign-change bisection bracket where denominator continuity cannot be
    # established (e.g. continuous_domain raises PolynomialError) must not be
    # certified and must report incomplete/failed analysis.
    import sympy.calculus.util as calculus_util

    orig_continuous_domain = calculus_util.continuous_domain

    def fail_denom_continuity(expr, *args, **kwargs):
        if expr == sp.Symbol("x", real=True) - sp.Rational(1, 3):
            raise PolynomialError("Simulated continuity check failure")
        return orig_continuous_domain(expr, *args, **kwargs)

    monkeypatch.setattr(calculus_util, "continuous_domain", fail_denom_continuity)
    res = equation_engine.classify_discontinuities("1/(x - 1/3)", 0, 1, 20)
    assert res.failed is True
    assert res.is_complete is False
    assert "PolynomialError" in res.reason
    assert len(res) == 1
    assert math.isclose(res[0]["x"], 1.0 / 3.0, abs_tol=1e-8)
    assert res[0]["type"] == "vertical_asymptote"


def test_raw_numeric_dedup_preserves_few_ulp_same_factor_roots():
    # Two distinct same-factor roots separated by only 4 ULPs (~8.88e-16)
    # must both survive _find_denominator_root_records.
    delta = 4.0 * math.ulp(1.0)
    second_root = 1.0 + delta
    midpoint = 1.0 + 2.0 * math.ulp(1.0)

    expr = equation_engine.parse_equation(
        f"1/((x - 1.0)*(x - {second_root!r}))"
    )
    raw = equation_engine._find_denominator_root_records(
        expr,
        [0.5, midpoint, 1.5],
    )
    assert len(raw) == 2
    assert math.isclose(raw[0]["x"], 1.0, rel_tol=0.0, abs_tol=math.ulp(1.0))
    assert math.isclose(raw[1]["x"], second_root, rel_tol=0.0, abs_tol=math.ulp(1.0))


def test_discontinuous_numerical_candidate_not_classified(
    monkeypatch,
):
    import sympy.calculus.util as calculus_util

    orig_continuous_domain = calculus_util.continuous_domain
    orig_find_sym = equation_engine.find_symbolic_singularity_candidates

    def enclosing_excluded_complement(expr, *args, **kwargs):
        if expr == sp.Symbol("x", real=True) - sp.Rational(1, 3):
            return sp.Complement(
                sp.S.Reals,
                sp.Interval(sp.Rational(1, 5), sp.Rational(2, 5)),
                evaluate=False,
            )
        if expr == 1 / (sp.Symbol("x", real=True) - sp.Rational(1, 3)):
            return sp.S.Reals
        return orig_continuous_domain(expr, *args, **kwargs)

    def omit_symbolic_candidates(sym_expr, sym_var, a, b):
        res = orig_find_sym(sym_expr, sym_var, a, b)
        return type(res)(
            [],
            status="failed",
            is_complete=False,
            truncated=False,
            failed=True,
            max_candidates=res.max_candidates,
            reason="Simulated missing symbolic candidates",
        )

    monkeypatch.setattr(
        calculus_util,
        "continuous_domain",
        enclosing_excluded_complement,
    )
    monkeypatch.setattr(
        equation_engine,
        "find_symbolic_singularity_candidates",
        omit_symbolic_candidates,
    )
    monkeypatch.setattr(
        equation_engine,
        "_solve_algebraic_denominator_roots",
        lambda *_a, **_kw: [],
    )
    res = equation_engine.classify_discontinuities("1/(x - 1/3)", 0, 1, 20)
    assert res.failed is True
    assert res.is_complete is False
    assert len(res) == 0


def test_grid_zero_without_symbolic_proof_stays_uncertified_and_unknown(
    monkeypatch,
):
    expr = equation_engine.parse_equation("1/(x - 1)")
    raw = equation_engine._find_denominator_root_records(expr, [0.0, 1.0, 2.0])
    grid_records = [item for item in raw if item["method"] == "grid"]
    assert len(grid_records) == 1
    assert grid_records[0]["x"] == 1.0
    assert grid_records[0]["bracket_certified"] is False

    orig_safe_eval = equation_engine.safe_denominator_evaluate

    def fake_zero_at_half(denominator, x_val):
        if math.isclose(float(x_val), 0.5, rel_tol=0.0, abs_tol=1e-12):
            return 0.0
        return orig_safe_eval(denominator, x_val)

    monkeypatch.setattr(
        equation_engine,
        "safe_denominator_evaluate",
        fake_zero_at_half,
    )
    res = equation_engine.classify_discontinuities("1/(x - 1/3)", 0, 1, 20)
    by_x = {round(item["x"], 8): item for item in res}
    assert 0.5 in by_x
    assert by_x[0.5]["type"] == "unknown"
    assert math.isclose(by_x[0.33333333]["x"], 1.0 / 3.0, abs_tol=1e-6)
    assert by_x[0.33333333]["type"] == "vertical_asymptote"


def test_exact_grid_root_is_recovered_through_symbolic_verification(monkeypatch):
    orig_find_sym = equation_engine.find_symbolic_singularity_candidates

    def omit_symbolic_candidates(sym_expr, sym_var, a, b):
        res = orig_find_sym(sym_expr, sym_var, a, b)
        return type(res)(
            [],
            status="complete",
            is_complete=True,
            truncated=False,
            failed=False,
            max_candidates=res.max_candidates,
        )

    monkeypatch.setattr(
        equation_engine,
        "find_symbolic_singularity_candidates",
        omit_symbolic_candidates,
    )
    monkeypatch.setattr(
        equation_engine,
        "_solve_algebraic_denominator_roots",
        lambda *_a, **_kw: [],
    )
    res = equation_engine.classify_discontinuities("1/(x - 1)", 0, 2, 20)
    assert len(res) == 1
    assert res[0]["x"] == 1.0
    assert res[0]["type"] == "vertical_asymptote"


def test_complement_continuity_handles_isolated_points_intervals_and_nested_complement(
    monkeypatch,
):
    import sympy.calculus.util as calculus_util

    orig_continuous_domain = calculus_util.continuous_domain
    orig_find_sym = equation_engine.find_symbolic_singularity_candidates
    x_real = sp.Symbol("x", real=True)

    def omit_symbolic_candidates(sym_expr, sym_var, a, b):
        res = orig_find_sym(sym_expr, sym_var, a, b)
        return type(res)(
            [],
            status="failed",
            is_complete=False,
            truncated=False,
            failed=True,
            max_candidates=res.max_candidates,
            reason="Simulated missing symbolic candidates",
        )

    monkeypatch.setattr(
        equation_engine,
        "find_symbolic_singularity_candidates",
        omit_symbolic_candidates,
    )
    monkeypatch.setattr(
        equation_engine,
        "_solve_algebraic_denominator_roots",
        lambda *_a, **_kw: [],
    )

    complement_cases = [
        sp.Complement(
            sp.S.Reals,
            sp.FiniteSet(sp.Rational(1, 3)),
            evaluate=False,
        ),
        sp.Complement(
            sp.S.Reals,
            sp.Interval(sp.Rational(1, 5), sp.Rational(2, 5)),
            evaluate=False,
        ),
        sp.Complement(
            sp.S.Reals,
            sp.Complement(sp.S.Reals, sp.FiniteSet(0), evaluate=False),
            evaluate=False,
        ),
    ]

    for complement_domain in complement_cases:
        def fake_continuous_domain(expr, *args, _dom=complement_domain, **kwargs):
            if expr == x_real - sp.Rational(1, 3):
                return _dom
            if expr == 1 / (x_real - sp.Rational(1, 3)):
                return sp.S.Reals
            return orig_continuous_domain(expr, *args, **kwargs)

        monkeypatch.setattr(
            calculus_util,
            "continuous_domain",
            fake_continuous_domain,
        )
        res = equation_engine.classify_discontinuities("1/(x - 1/3)", 0, 1, 20)
        assert res.failed is True
        assert res.is_complete is False
        assert len(res) == 0

def test_classify_discontinuities_preserves_few_ulp_same_factor_roots_end_to_end():
    delta = 4.0 * math.ulp(1.0)
    second_root = 1.0 + delta
    midpoint_shift = 2.0 * math.ulp(1.0)
    res = equation_engine.classify_discontinuities(
        f"1/((x - 1)*(x - {second_root!r}))",
        0.5 + midpoint_shift,
        1.5 + midpoint_shift,
        100,
    )
    assert len(res) == 2
    assert all(math.isclose(item["x"], 1.0, abs_tol=1e-8) for item in res)


def test_grid_candidate_within_4_ulp_of_exact_root_not_snapped_stays_unknown(
    monkeypatch,
):
    orig_safe_eval = equation_engine.safe_denominator_evaluate
    near_one = 1.0 + 2.0 * math.ulp(1.0)

    def fake_grid_zero_near_one(denominator, x_val):
        if float(x_val) == near_one:
            return 0.0
        return orig_safe_eval(denominator, x_val)

    monkeypatch.setattr(
        equation_engine,
        "safe_denominator_evaluate",
        fake_grid_zero_near_one,
    )
    res = equation_engine.classify_discontinuities(
        "1/(x - 1)",
        0.5 + 2.0 * math.ulp(1.0),
        1.5 + 2.0 * math.ulp(1.0),
        101,
    )
    types = [item["type"] for item in res]
    assert "vertical_asymptote" in types
    assert "unknown" in types
    assert len(res) == 2


def test_nested_complement_and_unsupported_set_in_continuity_mark_incomplete(
    monkeypatch,
):
    import sympy.calculus.util as calculus_util

    orig_continuous_domain = calculus_util.continuous_domain
    orig_find_sym = equation_engine.find_symbolic_singularity_candidates
    x_real = sp.Symbol("x", real=True)

    def omit_symbolic_candidates(sym_expr, sym_var, a, b):
        res = orig_find_sym(sym_expr, sym_var, a, b)
        return type(res)(
            [],
            status="failed",
            is_complete=False,
            truncated=False,
            failed=True,
            max_candidates=res.max_candidates,
            reason="Simulated missing symbolic candidates",
        )

    monkeypatch.setattr(
        equation_engine,
        "find_symbolic_singularity_candidates",
        omit_symbolic_candidates,
    )
    monkeypatch.setattr(
        equation_engine,
        "_solve_algebraic_denominator_roots",
        lambda *_a, **_kw: [],
    )

    unsupported_domains = [
        sp.Complement(
            sp.Complement(
                sp.S.Reals,
                sp.FiniteSet(sp.Rational(1, 3)),
                evaluate=False,
            ),
            sp.FiniteSet(sp.Rational(2, 3)),
            evaluate=False,
        ),
        sp.Complement(
            sp.S.Reals,
            sp.ConditionSet(x_real, sp.sin(x_real) > 0, sp.S.Reals),
            evaluate=False,
        ),
        sp.ConditionSet(x_real, sp.Eq(x_real, sp.Rational(1, 3)), sp.S.Reals),
    ]

    expected_counts = [1, 0, 1]
    for fake_dom, expected_count in zip(unsupported_domains, expected_counts):
        def fake_continuous_domain(expr, *args, _dom=fake_dom, **kwargs):
            if expr == x_real - sp.Rational(1, 3):
                return _dom
            if expr == 1 / (x_real - sp.Rational(1, 3)):
                return sp.S.Reals
            return orig_continuous_domain(expr, *args, **kwargs)

        monkeypatch.setattr(
            calculus_util,
            "continuous_domain",
            fake_continuous_domain,
        )
        res = equation_engine.classify_discontinuities("1/(x - 1/3)", 0, 1, 20)
        assert res.failed is True
        assert res.is_complete is False
        assert len(res) == expected_count
