import math

import pytest
import sympy as sp

from engine.parametric_engine import (
    ParametricEngine,
    ParametricEvaluator,
    ParametricExpressionParser,
    parametric_engine,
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


def test_circle_and_coarse_adaptive_quarter_point_refinement():
    circle = parametric_engine.generate_parametric_coordinates(
        "cos(t)",
        "sin(t)",
        t_min=0.0,
        t_max=2.0 * math.pi,
        base_samples=50,
        adaptive=False,
    )
    coords = circle["coordinates"]
    assert len(coords) == 50
    assert [pt["t"] for pt in coords] == sorted(pt["t"] for pt in coords)
    assert math.isclose(coords[0]["x"], 1.0, abs_tol=1e-7)
    assert math.isclose(coords[-1]["x"], 1.0, abs_tol=1e-7)
    assert circle["t_discontinuities"] == []

    # Coarse 2-sample adaptive refinement on two full revolutions of cos(2*pi*t), sin(2*pi*t):
    # midpoint t=1.0 also lands at (1, 0), so quarter-point probes are essential.
    coarse = parametric_engine.generate_parametric_coordinates(
        "cos(2*pi*t)",
        "sin(2*pi*t)",
        t_min=0.0,
        t_max=2.0,
        base_samples=2,
        adaptive=True,
    )
    assert coarse["total_points"] > 10
    assert coarse["sampling_metadata"]["sampling_method"] == "adaptive"
    assert coarse["sampling_metadata"]["max_depth_reached"] >= 1
    assert any(pt["x"] < -0.5 for pt in coarse["coordinates"])


def test_lissajous_preserves_self_intersections_and_duplicate_xy():
    lissajous = parametric_engine.generate_parametric_coordinates(
        "cos(3*t)",
        "sin(2*t)",
        t_min=0.0,
        t_max=2.0 * math.pi,
        base_samples=120,
        adaptive=False,
    )
    coords = lissajous["coordinates"]
    assert len(coords) == 120
    assert [pt["t"] for pt in coords] == sorted(pt["t"] for pt in coords)
    # Origin (0, 0) is visited multiple times at distinct t values.
    origin_hits = [
        pt for pt in coords
        if pt["x"] is not None
        and pt["y"] is not None
        and abs(pt["x"]) < 0.15
        and abs(pt["y"]) < 0.15
    ]
    assert len(origin_hits) >= 2


def test_reciprocal_t_singularity_preserves_both_branches_and_terminates_adaptively():
    res = parametric_engine.generate_parametric_coordinates(
        "1/t",
        "t",
        t_min=-1.0,
        t_max=1.0,
        base_samples=21,
        adaptive=True,
    )
    assert any(
        math.isclose(d["t"], 0.0, abs_tol=1e-12) and d["component"] == "x"
        for d in res["t_discontinuities"]
    )
    coords = res["coordinates"]
    assert [pt["t"] for pt in coords] == sorted(pt["t"] for pt in coords)

    zero_pts = [pt for pt in coords if pt["t"] == 0.0]
    assert len(zero_pts) == 1
    assert zero_pts[0]["x"] is None
    assert zero_pts[0]["y"] == 0.0

    left_branch = [pt for pt in coords if pt["t"] < 0 and pt["x"] is not None]
    right_branch = [pt for pt in coords if pt["t"] > 0 and pt["x"] is not None]
    assert len(left_branch) > 0
    assert len(right_branch) > 0
    assert res["sampling_metadata"]["max_depth_reached"] <= ParametricEngine.MAX_ADAPTIVE_DEPTH


def test_tan_and_reciprocal_sin_periodic_poles():
    tan_res = parametric_engine.generate_parametric_coordinates(
        "t",
        "tan(t)",
        t_min=-4.0,
        t_max=4.0,
        base_samples=50,
        adaptive=False,
    )
    tan_poles = [d["t"] for d in tan_res["t_discontinuities"]]
    assert any(math.isclose(p, -math.pi / 2, abs_tol=1e-7) for p in tan_poles)
    assert any(math.isclose(p, math.pi / 2, abs_tol=1e-7) for p in tan_poles)
    assert tan_res["t_discontinuity_analysis"]["is_complete"] is True

    csc_res = parametric_engine.generate_parametric_coordinates(
        "1/sin(t)",
        "cos(t)",
        t_min=-4.0,
        t_max=4.0,
        base_samples=50,
        adaptive=False,
    )
    csc_poles = [d["t"] for d in csc_res["t_discontinuities"]]
    assert any(math.isclose(p, -math.pi, abs_tol=1e-7) for p in csc_poles)
    assert any(math.isclose(p, 0.0, abs_tol=1e-7) for p in csc_poles)
    assert any(math.isclose(p, math.pi, abs_tol=1e-7) for p in csc_poles)
    assert csc_res["t_discontinuity_analysis"]["is_complete"] is True


def test_sqrt_included_boundary_and_log_excluded_boundary():
    sqrt_res = parametric_engine.generate_parametric_coordinates(
        "sqrt(t)",
        "t",
        t_min=-1.0,
        t_max=4.0,
        base_samples=20,
        adaptive=False,
    )
    assert sqrt_res["t_discontinuities"] == []
    assert sqrt_res["domain"]["x_component_domain"]["boundaries"] == [
        {"value": 0, "included": True}
    ]
    zero_pt = [pt for pt in sqrt_res["coordinates"] if pt["t"] == 0.0]
    assert len(zero_pt) == 1
    assert zero_pt[0]["x"] == 0.0
    assert zero_pt[0]["y"] == 0.0
    assert all(
        pt["x"] is None for pt in sqrt_res["coordinates"] if pt["t"] < 0
    )

    log_res = parametric_engine.generate_parametric_coordinates(
        "log(t)",
        "t",
        t_min=-1.0,
        t_max=4.0,
        base_samples=20,
        adaptive=False,
    )
    assert log_res["domain"]["x_component_domain"]["boundaries"] == [
        {"value": 0, "included": False}
    ]
    assert any(
        d["t"] == 0.0 and d["kind"] in ("singularity", "excluded_boundary")
        for d in log_res["t_discontinuities"]
    )
    log_zero = [pt for pt in log_res["coordinates"] if pt["t"] == 0.0]
    assert len(log_zero) == 1
    assert log_zero[0]["x"] is None
    assert any(
        pt["t"] > 0 and pt["x"] is not None for pt in log_res["coordinates"]
    )


def test_closely_spaced_t_singularities_not_merged():
    res = parametric_engine.generate_parametric_coordinates(
        "1/((t - 1)*(t - 1.0000001))",
        "t",
        t_min=0.5,
        t_max=1.5,
        base_samples=50,
        adaptive=False,
    )
    t_vals = sorted(d["t"] for d in res["t_discontinuities"])
    assert len(t_vals) == 2
    assert math.isclose(t_vals[0], 1.0, abs_tol=1e-9)
    assert math.isclose(t_vals[1], 1.0000001, abs_tol=1e-9)

    delta = 4.0 * math.ulp(1.0)
    second_root = 1.0 + delta
    shift = 2.0 * math.ulp(1.0)
    few_ulp = parametric_engine.generate_parametric_coordinates(
        f"1/((t - 1)*(t - {second_root!r}))",
        "t",
        t_min=0.5 + shift,
        t_max=1.5 + shift,
        base_samples=100,
        adaptive=False,
    )
    assert len(few_ulp["t_discontinuities"]) == 2


def test_global_evaluation_and_coordinate_budget_exhaustion():
    # Evaluation budget exhaustion during adaptive sampling
    eval_capped = parametric_engine.generate_parametric_coordinates(
        "cos(20*t)",
        "sin(20*t)",
        t_min=0.0,
        t_max=2.0 * math.pi,
        base_samples=20,
        adaptive=True,
        max_evaluations=50,
    )
    meta = eval_capped["sampling_metadata"]
    assert meta["evaluations_used"] <= 50
    assert meta["evaluation_budget_exhausted"] is True
    assert meta["budget_exhausted"] is True
    assert meta["is_complete"] is False
    assert "evaluation_budget_exhausted" in meta["stop_reasons"]

    # Evaluation budget exhaustion during numerical denominator root search
    root_capped = parametric_engine.generate_parametric_coordinates(
        "1/((t - 0.3)*(t - 0.7))",
        "t",
        t_min=0.0,
        t_max=1.0,
        base_samples=10,
        adaptive=False,
        max_evaluations=10,
    )
    assert root_capped["sampling_metadata"]["evaluations_used"] <= 10
    assert root_capped["t_discontinuity_analysis"]["truncated"] is True
    assert root_capped["t_discontinuity_analysis"]["is_complete"] is False

    # Coordinate budget exhaustion prioritizes singularities and respects cap
    coord_capped = parametric_engine.generate_parametric_coordinates(
        "1/t",
        "t",
        t_min=-1.0,
        t_max=1.0,
        base_samples=50,
        adaptive=True,
        max_coordinates=12,
    )
    c_meta = coord_capped["sampling_metadata"]
    assert coord_capped["total_points"] <= 12
    assert c_meta["coordinate_count"] <= 12
    assert c_meta["coordinate_budget_exhausted"] is True
    assert c_meta["is_complete"] is False
    assert any(pt["t"] == 0.0 and pt["x"] is None for pt in coord_capped["coordinates"])


def test_negative_power_denominator_respects_evaluation_budget_without_bypass(
    monkeypatch,
):
    actual_evals = 0
    orig_safe_eval = parametric_engine.evaluator.safe_evaluate

    def counting_safe_eval(node, t_val, budget=None):
        nonlocal actual_evals
        if budget is None or budget.eval_count < budget.max_evaluations:
            actual_evals += 1
        return orig_safe_eval(node, t_val, budget=budget)

    monkeypatch.setattr(
        parametric_engine.evaluator,
        "safe_evaluate",
        counting_safe_eval,
    )

    res = parametric_engine.generate_parametric_coordinates(
        "(t - 0.5)^(-2)",
        "t",
        t_min=0.0,
        t_max=1.0,
        base_samples=10,
        adaptive=True,
        max_evaluations=12,
    )
    assert res["sampling_metadata"]["evaluations_used"] <= 12
    assert actual_evals <= 12
    assert res["sampling_metadata"]["evaluation_budget_exhausted"] is True


def test_endpoint_singularity_does_not_trigger_unnecessary_adaptive_subdivision():
    res = parametric_engine.generate_parametric_coordinates(
        "(t^2 - 1)/(t - 1)",
        "t",
        t_min=0.0,
        t_max=2.0,
        base_samples=3,
        adaptive=True,
    )
    assert res["sampling_metadata"]["max_depth_reached"] == 0
    assert res["sampling_metadata"]["depth_limit_reached"] is False

    hole = [pt for pt in res["coordinates"] if pt["t"] == 1.0]
    assert len(hole) == 1
    assert hole[0]["x"] is None
    assert hole[0]["y"] == 1.0

    left_valid = [pt for pt in res["coordinates"] if pt["t"] < 1.0 and pt["x"] is not None]
    right_valid = [pt for pt in res["coordinates"] if pt["t"] > 1.0 and pt["x"] is not None]
    assert len(left_valid) >= 1
    assert len(right_valid) >= 1


def test_same_t_separate_component_candidates_preserve_all_nulls(monkeypatch):
    # Directly test _merge_component_discontinuities + final coordinate merging
    # when x has an uncertain candidate and y has a symbolic candidate at t=0.0.
    x_items = [{
        "t": 0.0,
        "symbolic_t": None,
        "component": "x",
        "kind": "uncertain",
        "source": "numeric_uncertain",
        "bracket": [-0.01, 0.01],
    }]
    y_items = [{
        "t": 0.0,
        "symbolic_t": sp.Integer(0),
        "component": "y",
        "kind": "singularity",
        "source": "symbolic",
        "bracket": None,
    }]
    merged = parametric_engine._merge_component_discontinuities(x_items, y_items)
    assert len(merged) == 2

    monkeypatch.setattr(
        parametric_engine,
        "_merge_component_discontinuities",
        lambda *_a, **_kw: merged,
    )
    res = parametric_engine.generate_parametric_coordinates(
        "1/t",
        "1/t",
        t_min=-1.0,
        t_max=1.0,
        base_samples=5,
        adaptive=False,
    )
    zero_pts = [pt for pt in res["coordinates"] if pt["t"] == 0.0]
    assert len(zero_pts) == 1
    assert zero_pts[0]["x"] is None
    assert zero_pts[0]["y"] is None


def test_uncertain_bracket_retains_bracket_null_coordinate_and_incomplete_metadata():
    res = parametric_engine.generate_parametric_coordinates(
        "1/(t - cos(t))",
        "t",
        t_min=0.0,
        t_max=2.0,
        base_samples=20,
        adaptive=False,
    )
    uncertain = [
        item for item in res["t_discontinuities"] if item["kind"] == "uncertain"
    ]
    assert len(uncertain) == 1
    bracket = uncertain[0].get("bracket")
    assert isinstance(bracket, list) and len(bracket) == 2
    assert bracket[0] <= 0.7390851332151607 <= bracket[1]

    rep_t = uncertain[0]["t"]
    rep_pts = [pt for pt in res["coordinates"] if pt["t"] == rep_t]
    assert len(rep_pts) == 1
    assert rep_pts[0]["x"] is None
    assert res["t_discontinuity_analysis"]["is_complete"] is False
    assert res["t_discontinuity_analysis"]["status"] == "failed"


def test_shared_parameter_domain_representations():
    # 1. x = 1/t, y = t -> excludes 0
    inv_res = parametric_engine.generate_parametric_coordinates(
        "1/t", "t", t_min=-2.0, t_max=2.0, base_samples=10, adaptive=False
    )
    inv_shared = inv_res["domain"]["shared_parameter_domain"]
    assert inv_shared["status"] == "success"
    assert inv_shared["domain"]["type"] == "union"
    assert inv_shared["boundaries"] == [{"value": 0, "included": False}]

    # 2. x = sqrt(t), y = t -> [0, oo)
    sqrt_res = parametric_engine.generate_parametric_coordinates(
        "sqrt(t)", "t", t_min=-1.0, t_max=4.0, base_samples=10, adaptive=False
    )
    sqrt_shared = sqrt_res["domain"]["shared_parameter_domain"]
    assert sqrt_shared["status"] == "success"
    assert sqrt_shared["domain"] == {
        "type": "interval",
        "start": 0,
        "end": "oo",
        "left_included": True,
        "right_included": False,
    }
    assert sqrt_shared["boundaries"] == [{"value": 0, "included": True}]

    # 3. x = log(t), y = t -> (0, oo)
    log_res = parametric_engine.generate_parametric_coordinates(
        "log(t)", "t", t_min=-1.0, t_max=4.0, base_samples=10, adaptive=False
    )
    log_shared = log_res["domain"]["shared_parameter_domain"]
    assert log_shared["status"] == "success"
    assert log_shared["domain"] == {
        "type": "interval",
        "start": 0,
        "end": "oo",
        "left_included": False,
        "right_included": False,
    }
    assert log_shared["boundaries"] == [{"value": 0, "included": False}]

    # 4. x = tan(t), y = t -> excludes periodic tangent poles
    tan_res = parametric_engine.generate_parametric_coordinates(
        "tan(t)", "t", t_min=-4.0, t_max=4.0, base_samples=20, adaptive=False
    )
    tan_shared = tan_res["domain"]["shared_parameter_domain"]
    assert tan_shared["status"] == "success"
    assert tan_shared["domain"]["type"] == "complement"
    assert tan_shared["domain"]["base"] == {"type": "all_reals"}
    assert tan_shared["domain"]["excluded"]["type"] == "union"
    assert tan_shared["boundaries"] == []

    # 5. x = sqrt(t), y = log(1 - t) -> [0, 1)
    bounded_res = parametric_engine.generate_parametric_coordinates(
        "sqrt(t)", "log(1 - t)", t_min=-1.0, t_max=2.0, base_samples=10, adaptive=False
    )
    bounded_shared = bounded_res["domain"]["shared_parameter_domain"]
    assert bounded_shared["status"] == "success"
    assert bounded_shared["domain"] == {
        "type": "interval",
        "start": 0,
        "end": 1,
        "left_included": True,
        "right_included": False,
    }
    assert bounded_shared["boundaries"] == [
        {"value": 0, "included": True},
        {"value": 1, "included": False},
    ]

    # 6. x = cos(t), y = sin(t) -> all_reals
    trig_res = parametric_engine.generate_parametric_coordinates(
        "cos(t)", "sin(t)", t_min=0.0, t_max=6.28, base_samples=10, adaptive=False
    )
    trig_shared = trig_res["domain"]["shared_parameter_domain"]
    assert trig_shared["status"] == "success"
    assert trig_shared["domain"] == {"type": "all_reals"}
    assert trig_shared["boundaries"] == []


def test_unresolved_shared_parameter_domain_on_serializer_runtime_error(monkeypatch):
    orig_serialize = parametric_engine.domain_analyzer._serialize_set
    target_shared = sp.Interval(0, 1, left_open=False, right_open=True)

    def fail_on_shared_intersection(domain_obj):
        if domain_obj == target_shared:
            raise RuntimeError("Simulated shared intersection serialization failure")
        return orig_serialize(domain_obj)

    monkeypatch.setattr(
        parametric_engine.domain_analyzer,
        "_serialize_set",
        fail_on_shared_intersection,
    )

    res = parametric_engine.generate_parametric_coordinates(
        "sqrt(t)",
        "log(1 - t)",
        t_min=-1.0,
        t_max=2.0,
        base_samples=10,
        adaptive=False,
    )
    assert res["domain"]["x_component_domain"]["status"] == "success"
    assert res["domain"]["y_component_domain"]["status"] == "success"

    shared = res["domain"]["shared_parameter_domain"]
    assert shared["status"] == "unresolved"
    assert shared["domain"] is None
    assert shared["boundaries"] == []
    assert "RuntimeError" in shared["reason"]
    assert "Simulated shared intersection serialization failure" in shared["reason"]
