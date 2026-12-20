
import pytest
import sympy as sp

from engine.equation_engine import equation_engine
from engine.domain_analyzer import DomainAnalyzer


@pytest.fixture
def analyzer():
    return DomainAnalyzer(equation_engine)


def test_square_root_domain(analyzer):
    result = analyzer.analyze("sqrt(x)")

    assert result["status"] == "success"
    assert result["domain"] == {
        "type": "interval",
        "start": 0,
        "end": "oo",
        "left_included": True,
        "right_included": False,
    }


def test_shifted_square_root_domain(analyzer):
    result = analyzer.analyze("sqrt(x-2)")

    assert result["status"] == "success"
    assert result["domain"]["start"] == 2
    assert result["domain"]["left_included"] is True


def test_linear_square_root_domain(analyzer):
    result = analyzer.analyze("sqrt(3*x+6)")

    assert result["status"] == "success"
    assert result["domain"]["start"] == -2


def test_square_root_of_square_has_all_real_domain(analyzer):
    result = analyzer.analyze("sqrt(x**2)")

    assert result["status"] == "success"
    assert result["domain"] == {"type": "all_reals"}
    assert result["boundaries"] == []


def test_logarithm_domain(analyzer):
    result = analyzer.analyze("log(x)")

    assert result["status"] == "success"
    assert result["domain"]["start"] == 0
    assert result["domain"]["left_included"] is False


def test_shifted_logarithm_domain(analyzer):
    result = analyzer.analyze("log(x-3)")

    assert result["status"] == "success"
    assert result["domain"]["start"] == 3
    assert result["domain"]["left_included"] is False


def test_logarithm_of_square_excludes_zero(analyzer):
    result = analyzer.analyze("log(x**2)")

    assert result["status"] == "success"
    assert result["domain"]["type"] == "union"
    assert len(result["domain"]["components"]) == 2

    assert result["boundaries"] == [
        {"value": 0, "included": False}
    ]


def test_bounded_square_root_domain(analyzer):
    result = analyzer.analyze("sqrt(1-x**2)")

    assert result["status"] == "success"
    assert result["domain"] == {
        "type": "interval",
        "start": -1,
        "end": 1,
        "left_included": True,
        "right_included": True,
    }


def test_reciprocal_square_root_domain(analyzer):
    result = analyzer.analyze("1/sqrt(x)")

    assert result["status"] == "success"
    assert result["domain"]["start"] == 0
    assert result["domain"]["left_included"] is False


def test_square_root_with_denominator_domain(analyzer):
    result = analyzer.analyze("sqrt(x)/(x-1)")

    assert result["status"] == "success"
    assert result["domain"]["type"] == "union"

    components = result["domain"]["components"]

    assert len(components) == 2

    assert components[0]["start"] == 0
    assert components[0]["end"] == 1
    assert components[0]["left_included"] is True
    assert components[0]["right_included"] is False

    assert components[1]["start"] == 1
    assert components[1]["end"] == "oo"
    assert components[1]["left_included"] is False


def test_polynomial_has_all_real_domain(analyzer):
    result = analyzer.analyze("x**2 + 3*x + 2")

    assert result["status"] == "success"
    assert result["domain"] == {"type": "all_reals"}


def test_invalid_expression_is_not_reported_as_success(analyzer):
    result = analyzer.analyze("import os")

    assert result["status"] == "unresolved"
    assert result["domain"] is None


def test_domain_analysis_returns_boundary_information(analyzer):
    result = analyzer.analyze("sqrt(x-4)")

    assert result["status"] == "success"
    assert result["boundaries"] == [
        {"value": 4, "included": True}
    ]


def test_tangent_domain_supports_periodic_exclusions():
    result = equation_engine.domain_analyzer.analyze("tan(x)")

    assert result["status"] == "success"

    domain = result["domain"]

    assert domain["type"] == "complement"
    assert domain["base"]["type"] == "all_reals"

    excluded = domain["excluded"]

    assert excluded["type"] == "union"
    assert len(excluded["components"]) == 2

    for component in excluded["components"]:
        assert component["type"] == "integer_lattice"
        assert component["step"] == "2*pi"

    offsets = {
        component["offset"]
        for component in excluded["components"]
    }

    assert offsets == {"pi/2", "3*pi/2"}


def test_reciprocal_sine_domain_supports_periodic_exclusions():
    result = equation_engine.domain_analyzer.analyze("1/sin(x)")

    assert result["status"] == "success"

    domain = result["domain"]

    assert domain["type"] == "complement"
    assert domain["base"]["type"] == "all_reals"

    excluded = domain["excluded"]

    assert excluded["type"] == "union"
    assert len(excluded["components"]) == 2

    for component in excluded["components"]:
        assert component["type"] == "integer_lattice"
        assert component["step"] == "2*pi"

    offsets = {
        component["offset"]
        for component in excluded["components"]
    }

    assert offsets == {"0", "pi"}


def test_periodic_complement_preserves_empty_boundaries(analyzer):
    result = analyzer.analyze("tan(x)")

    assert result["status"] == "success"
    assert result["boundaries"] == []


def test_negative_step_affine_image_set_normalizes_step_positive(analyzer):
    n = sp.Symbol("_n")
    lattice = sp.ImageSet(sp.Lambda(n, -2 * n * sp.pi + sp.pi / 2), sp.S.Integers)

    assert analyzer._serialize_set(lattice) == {
        "type": "integer_lattice",
        "offset": "pi/2",
        "step": "2*pi",
    }


def test_rejects_unsupported_nonlinear_image_set(analyzer):
    n = sp.Symbol("_n")
    quadratic_lattice = sp.ImageSet(sp.Lambda(n, n**2), sp.S.Integers)
    trig_complement = sp.Complement(
        sp.S.Reals,
        sp.ImageSet(sp.Lambda(n, sp.sin(n)), sp.S.Integers),
    )

    with pytest.raises(NotImplementedError):
        analyzer._serialize_set(quadratic_lattice)

    with pytest.raises(NotImplementedError):
        analyzer._serialize_set(trig_complement)

    unresolved_result = analyzer.analyze("tan(1/x)")
    assert unresolved_result["status"] == "unresolved"
    assert unresolved_result["domain"] is None
    assert unresolved_result["boundaries"] == []


def test_complement_preserves_finite_base_boundaries_without_enumerating_periodic(analyzer):
    result = analyzer.analyze("sqrt(x)*tan(x)")

    assert result["status"] == "success"
    assert result["domain"]["type"] == "complement"
    assert result["boundaries"] == [{"value": 0, "included": True}]


def test_complement_marks_excluded_base_boundary_as_not_included(analyzer):
    result = analyzer.analyze("sqrt(x)/sin(x)")

    assert result["status"] == "success"
    assert result["domain"]["type"] == "complement"
    assert result["boundaries"] == [{"value": 0, "included": False}]


def test_complement_extracts_finite_exclusions_and_skips_infinite_lattice(analyzer):
    n = sp.Symbol("_n")
    domain = sp.Complement(
        sp.Interval(0, 5),
        sp.Union(
            sp.FiniteSet(2),
            sp.ImageSet(sp.Lambda(n, sp.pi * n), sp.S.Integers),
        ),
        evaluate=False,
    )

    assert analyzer._extract_boundaries(domain) == [
        {"value": 0, "included": False},
        {"value": 2, "included": False},
        {"value": 5, "included": True},
    ]


def test_domain_analyzer_propagates_programming_bugs_and_handles_solver_errors(
    analyzer,
    monkeypatch,
):
    from sympy.polys.polyerrors import PolynomialError
    import engine.domain_analyzer as domain_analyzer_module

    def raise_poly_error(*_args, **_kwargs):
        raise PolynomialError("Simulated solver polynomial error")

    monkeypatch.setattr(domain_analyzer_module, "continuous_domain", raise_poly_error)
    unresolved = analyzer.analyze("x**2")
    assert unresolved["status"] == "unresolved"
    assert unresolved["domain"] is None
    assert "PolynomialError" in unresolved["reason"] or "Simulated" in unresolved["reason"]

    def raise_programming_bug(*_args, **_kwargs):
        raise KeyError("Simulated programming bug")

    monkeypatch.setattr(domain_analyzer_module, "continuous_domain", raise_programming_bug)
    with pytest.raises(KeyError):
        analyzer.analyze("x**2")


def test_complement_finite_exclusion_inside_base_is_confirmed_excluded(analyzer):
    domain = sp.Complement(
        sp.Interval(0, 5),
        sp.FiniteSet(2),
        evaluate=False,
    )

    assert analyzer._extract_boundaries(domain) == [
        {"value": 0, "included": True},
        {"value": 2, "included": False},
        {"value": 5, "included": True},
    ]


def test_complement_finite_exclusion_outside_base_is_ignored(analyzer):
    domain = sp.Complement(
        sp.Interval(0, 5),
        sp.FiniteSet(-1, 10),
        evaluate=False,
    )

    assert analyzer._extract_boundaries(domain) == [
        {"value": 0, "included": True},
        {"value": 5, "included": True},
    ]


def test_complement_undecidable_base_membership_reports_unresolved(analyzer):
    n = sp.Symbol("_n")
    periodic_base = sp.ImageSet(
        sp.Lambda(n, 2 * n * sp.pi + sp.pi / 2),
        sp.S.Integers,
    )
    domain = sp.Complement(
        periodic_base,
        sp.FiniteSet(1),
        evaluate=False,
    )

    assert analyzer._extract_boundaries(domain) == [
        {"value": 1, "included": None, "status": "unresolved"},
    ]


def test_complement_undecidable_excluded_membership_reports_unresolved(analyzer):
    result = analyzer.analyze("sqrt(x - 1)*tan(x)")

    assert result["status"] == "success"
    assert result["domain"]["type"] == "complement"
    assert result["boundaries"] == [
        {"value": 1, "included": None, "status": "unresolved"},
    ]

    # When the base endpoint is already open, it stays definitively excluded
    # even when membership in the excluded set is undecidable.
    open_base_result = analyzer.analyze("tan(x)/sqrt(x - 1)")
    assert open_base_result["status"] == "success"
    assert open_base_result["boundaries"] == [
        {"value": 1, "included": False},
    ]


def test_complement_membership_solver_error_and_union_propagation(analyzer):
    class RaisingSet(sp.Set):
        def _contains(self, other):
            raise NotImplementedError("Undecidable symbolic membership")

    opaque_set = RaisingSet()

    uncertain_exclusion = sp.Complement(
        opaque_set,
        sp.FiniteSet(3),
        evaluate=False,
    )
    assert analyzer._extract_boundaries(uncertain_exclusion) == [
        {"value": 3, "included": None, "status": "unresolved"},
    ]

    uncertain_boundary = sp.Complement(
        sp.Interval(0, 5),
        opaque_set,
        evaluate=False,
    )
    assert analyzer._extract_boundaries(uncertain_boundary) == [
        {"value": 0, "included": None, "status": "unresolved"},
        {"value": 5, "included": None, "status": "unresolved"},
    ]

    # Union with a confirmed-included component resolves that endpoint to True,
    # while the other endpoint remains unresolved.
    resolved_union = sp.Union(uncertain_boundary, sp.Interval(5, 7), evaluate=False)
    assert analyzer._extract_boundaries(resolved_union) == [
        {"value": 0, "included": None, "status": "unresolved"},
        {"value": 5, "included": True},
        {"value": 7, "included": True},
    ]


def test_parameterized_t_domain_analyzer_supports_sqrt_log_tan_and_json_serialization():
    import json

    t_analyzer = DomainAnalyzer(equation_engine, variable="t")
    t_sym = sp.Symbol("t", real=True)
    assert t_analyzer.variable == "t"
    assert t_analyzer.x_symbol == t_sym

    sqrt_result = t_analyzer.analyze_sympy_expression("sqrt(t)", sp.sqrt(t_sym))
    assert sqrt_result == {
        "status": "success",
        "equation": "sqrt(t)",
        "domain": {
            "type": "interval",
            "start": 0,
            "end": "oo",
            "left_included": True,
            "right_included": False,
        },
        "boundaries": [{"value": 0, "included": True}],
    }
    json.dumps(sqrt_result)

    log_result = t_analyzer.analyze_sympy_expression("log(t)", sp.log(t_sym))
    assert log_result == {
        "status": "success",
        "equation": "log(t)",
        "domain": {
            "type": "interval",
            "start": 0,
            "end": "oo",
            "left_included": False,
            "right_included": False,
        },
        "boundaries": [{"value": 0, "included": False}],
    }
    json.dumps(log_result)

    tan_result, tan_raw = t_analyzer._analyze_sympy_with_raw("tan(t)", sp.tan(t_sym))
    assert tan_result["status"] == "success"
    assert tan_result["domain"]["type"] == "complement"
    assert tan_result["domain"]["base"] == {"type": "all_reals"}
    assert tan_result["domain"]["excluded"]["type"] == "union"
    assert isinstance(tan_raw, sp.Complement)
    json.dumps(tan_result)
