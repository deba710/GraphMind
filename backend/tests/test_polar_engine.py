import math
import pytest
import sympy as sp

from engine.parametric_engine import ParametricBudget
from engine.polar_engine import (
    MAX_POLAR_EQUATION_LENGTH,
    PolarEngine,
    PolarEvaluator,
    PolarExpressionParser,
    polar_engine,
)


parser = PolarExpressionParser()
evaluator = PolarEvaluator()


class TestPolarParsing:
    @pytest.mark.parametrize(
        ("expr", "theta", "expected"),
        [
            ("r = 2", 1.0, 2.0),
            ("R = -3.5", 0.5, -3.5),
            ("r(theta) = 2 + 2*cos(theta)", 0.0, 4.0),
            ("R(theta) = 2 + 2*cos(theta)", math.pi, 0.0),
            ("2 + 2*cos(theta)", math.pi / 2, 2.0),
            ("r = 3*cos(2*theta)", math.pi / 2, -3.0),
            ("r = 1/cos(theta)", 0.0, 1.0),
            ("r = sqrt(theta)", 4.0, 2.0),
            ("r = theta", -2.5, -2.5),
            ("2theta + 1", 3.0, 7.0),
            ("2(theta + 1)", 2.0, 6.0),
            ("theta(theta + 1)", 2.0, 6.0),
            ("(theta + 1)theta", 2.0, 6.0),
            ("r = 2 + 2 * cos( theta )", 0.0, 4.0),
            ("r = sin (theta)", math.pi / 2, 1.0),
            ("r = theta^2 % 5", 3.0, 4.0),
        ],
    )
    def test_valid_prefix_bare_and_math_expressions(
        self, expr: str, theta: float, expected: float
    ):
        ast_node = parser.parse(expr)
        value = evaluator.safe_evaluate(ast_node, theta)
        assert value is not None
        assert math.isclose(value, expected, rel_tol=1e-9, abs_tol=1e-12)

    @pytest.mark.parametrize(
        "expr",
        [
            "",
            "   ",
            "r =",
            "r(theta) =   ",
            "x",
            "y + 1",
            "t^2",
            "r = x + 1",
            "r = t",
            "r = r + 1",
            "r(theta) = 2*r",
            "r(x) = 2*x",
            "r(t) = 2*t",
            "r(THETA) = 2",
            "r = θ",
            "r = 2 + unknown(theta)",
            "r = sin(theta, 1)",
            "r = sin(theta, x=1)",
            "r = 2 + ",
            "r = (theta + 1",
            "r = 2 3",
            "r = th eta",
            "r = 2 * * 3",
            "r = 2sin(theta)",
        ],
    )
    def test_rejects_invalid_variables_functions_and_syntax(self, expr: str):
        with pytest.raises(ValueError):
            parser.parse(expr)

    def test_max_equation_length_enforced(self):
        exact_limit = "1+" * 249 + "1"  # 499 chars
        assert len(exact_limit) <= MAX_POLAR_EQUATION_LENGTH
        assert evaluator.safe_evaluate(parser.parse(exact_limit), 0.0) == 250.0

        too_long = "1+" * 250 + "1"  # 501 chars
        assert len(too_long) > MAX_POLAR_EQUATION_LENGTH
        with pytest.raises(ValueError, match="maximum length"):
            parser.parse(too_long)

    @pytest.mark.parametrize(
        "malicious_expr",
        [
            "__import__('os').system('echo pwned')",
            "open('/etc/passwd')",
            "eval('1+1')",
            "exec('x=1')",
            "r = (lambda theta: theta)(1)",
            "r = theta.__class__",
            "r = [theta for theta in range(3)]",
            "r = True",
            "r = False + 1",
            "r = 'theta'",
            "r = (1) if (theta) > (1) else (0)",
            "r = theta == 0",
            "r = theta and 1",
            "r = (1, 2)",
            "r = {1, 2}",
            "r = (1).__add__(2)",
        ],
    )
    def test_rejects_unsupported_and_unsafe_python_syntax(
        self, malicious_expr: str
    ):
        with pytest.raises(ValueError):
            parser.parse(malicious_expr)


class TestPolarEvaluator:
    def test_preserves_negative_radii(self):
        node = parser.parse("r = 3*cos(2*theta)")
        assert math.isclose(
            evaluator.safe_evaluate(node, math.pi / 2), -3.0, abs_tol=1e-12
        )

        spiral = parser.parse("r = theta")
        assert evaluator.safe_evaluate(spiral, -4.0) == -4.0

    def test_nested_functions(self):
        node = parser.parse("r = exp(cos(theta)) + abs(sin(theta))")
        val = evaluator.safe_evaluate(node, math.pi)
        assert val is not None
        assert math.isclose(val, math.exp(-1.0), rel_tol=1e-12)

    def test_division_by_zero_returns_none(self):
        sin_div = parser.parse("r = 1/sin(theta)")
        assert evaluator.safe_evaluate(sin_div, 0.0) is None

        zero_div = parser.parse("r = 1/theta")
        assert evaluator.safe_evaluate(zero_div, 0.0) is None

        shifted_div = parser.parse("r = 1/(theta - 2)")
        assert evaluator.safe_evaluate(shifted_div, 2.0) is None

    def test_invalid_sqrt_and_log_return_none(self):
        sqrt_node = parser.parse("r = sqrt(theta)")
        assert evaluator.safe_evaluate(sqrt_node, -1.0) is None
        assert evaluator.safe_evaluate(sqrt_node, 0.0) == 0.0

        log_node = parser.parse("r = log(theta)")
        assert evaluator.safe_evaluate(log_node, 0.0) is None
        assert evaluator.safe_evaluate(log_node, -2.0) is None

        frac_pow = parser.parse("r = theta^0.5")
        assert evaluator.safe_evaluate(frac_pow, -1.0) is None

    def test_overflow_and_non_finite_return_none(self):
        exp_node = parser.parse("r = exp(theta)")
        assert evaluator.safe_evaluate(exp_node, 10000.0) is None
        assert evaluator.safe_evaluate(exp_node, float("nan")) is None
        assert evaluator.safe_evaluate(exp_node, float("inf")) is None

    def test_budget_integration(self):
        budget = ParametricBudget(max_evaluations=2)
        node = parser.parse("r = 2*theta")
        assert evaluator.safe_evaluate(node, 1.0, budget=budget) == 2.0
        assert evaluator.safe_evaluate(node, 2.0, budget=budget) == 4.0
        assert evaluator.safe_evaluate(node, 3.0, budget=budget) is None
        assert budget.eval_budget_exhausted is True


class TestPolarSympyConversion:
    def test_converts_expressions_preserving_theta_structure(self):
        theta = sp.Symbol("theta", real=True)

        assert parser.convert_to_sympy(parser.parse("r = 2")) == sp.Integer(2)
        assert parser.convert_to_sympy(
            parser.parse("r(theta) = 2 + 2*cos(theta)")
        ) == 2 + 2 * sp.cos(theta)
        assert parser.convert_to_sympy(
            parser.parse("r = 1/cos(theta)")
        ) == 1 / sp.cos(theta)
        assert parser.convert_to_sympy(
            parser.parse("r = sqrt(theta)")
        ) == sp.sqrt(theta)
        assert parser.convert_to_sympy(
            parser.parse("r = abs(sin(theta)) + exp(pi) - log(e)")
        ) == sp.Abs(sp.sin(theta)) + sp.exp(sp.pi) - sp.log(sp.E)


class TestPolarEngine:
    def test_circle_default_interval_and_coordinates(self):
        result = polar_engine.generate_polar_coordinates("r = 2", base_samples=50)
        assert result["interval"] == {"theta_min": 0.0, "theta_max": 2.0 * math.pi}
        assert result["total_points"] == 50
        assert result["theta_discontinuities"] == []
        assert result["theta_discontinuity_analysis"]["is_complete"] is True
        assert result["domain"]["status"] == "success"
        assert result["domain"]["domain"] == {"type": "all_reals"}

        coords = result["coordinates"]
        assert coords[0]["theta"] == 0.0
        assert coords[0]["r"] == 2.0
        assert coords[0]["x"] == 2.0
        assert coords[0]["y"] == 0.0
        for pt in coords:
            assert pt["r"] == 2.0
            assert math.isclose(pt["x"] ** 2 + pt["y"] ** 2, 4.0, abs_tol=1e-5)

    def test_cardioid_origin_crossing_is_continuous(self):
        result = polar_engine.generate_polar_coordinates(
            "r = 1 + cos(theta)", base_samples=101
        )
        assert result["theta_discontinuities"] == []
        origin_pts = [
            pt for pt in result["coordinates"]
            if math.isclose(pt["theta"], math.pi, abs_tol=1e-9)
        ]
        assert len(origin_pts) == 1
        assert origin_pts[0]["r"] == 0.0
        assert origin_pts[0]["x"] == 0.0
        assert origin_pts[0]["y"] == 0.0

    def test_rose_curve_preserves_negative_radii_and_origin_crossings(self):
        result = polar_engine.generate_polar_coordinates(
            "r = 2*cos(3*theta)", base_samples=181
        )
        assert result["theta_discontinuities"] == []
        radii = [pt["r"] for pt in result["coordinates"] if pt["r"] is not None]
        assert min(radii) < -1.9
        assert max(radii) > 1.9
        # At theta = pi/3, cos(pi) = -1 -> r = -2, x = -2*cos(pi/3) = -1
        pi_over_3 = [
            pt for pt in result["coordinates"]
            if math.isclose(pt["theta"], math.pi / 3, abs_tol=1e-6)
        ]
        assert len(pi_over_3) == 1
        assert math.isclose(pi_over_3[0]["r"], -2.0, abs_tol=1e-6)
        assert math.isclose(pi_over_3[0]["x"], -1.0, abs_tol=1e-6)

    def test_negative_constant_radius_reflects_across_origin(self):
        result = polar_engine.generate_polar_coordinates("r = -2", base_samples=9)
        assert result["coordinates"][0]["r"] == -2.0
        assert result["coordinates"][0]["x"] == -2.0
        assert result["coordinates"][0]["y"] == 0.0

    def test_reciprocal_cosine_detects_poles_without_sympy_cancellation(self):
        result = polar_engine.generate_polar_coordinates(
            "r = 1/cos(theta)",
            theta_min=0.0,
            theta_max=2.0 * math.pi,
            base_samples=100,
        )
        poles = [
            d["theta"]
            for d in result["theta_discontinuities"]
            if d["kind"] == "singularity"
        ]
        assert len(poles) == 2
        assert any(math.isclose(p, math.pi / 2, abs_tol=1e-6) for p in poles)
        assert any(math.isclose(p, 3 * math.pi / 2, abs_tol=1e-6) for p in poles)

        null_pts = [pt for pt in result["coordinates"] if pt["x"] is None]
        assert len(null_pts) >= 2
        for pt in null_pts:
            assert pt["r"] is None and pt["x"] is None and pt["y"] is None

    def test_sqrt_domain_boundary_excludes_negative_and_includes_zero(self):
        result = polar_engine.generate_polar_coordinates(
            "r = sqrt(theta)",
            theta_min=-2.0,
            theta_max=2.0,
            base_samples=50,
        )
        assert result["domain"]["status"] == "success"
        assert result["domain"]["domain"]["type"] == "interval"
        assert result["domain"]["domain"]["start"] == 0
        assert result["domain"]["domain"]["left_included"] is True
        assert result["theta_discontinuities"] == []

        neg_pts = [pt for pt in result["coordinates"] if pt["theta"] < 0]
        assert neg_pts and all(pt["r"] is None and pt["x"] is None for pt in neg_pts)

        zero_pts = [pt for pt in result["coordinates"] if pt["theta"] == 0.0]
        assert len(zero_pts) == 1
        assert zero_pts[0] == {"theta": 0.0, "r": 0.0, "x": 0.0, "y": 0.0}

    def test_multiple_revolutions_prevent_periodic_aliasing(self):
        # 6 revolutions [0, 12*pi] with only 7 base samples (step = 2*pi):
        # without MAX_ANGULAR_STEP = pi/4, every sample lands at (2, 0)!
        result = polar_engine.generate_polar_coordinates(
            "r = 2",
            theta_min=0.0,
            theta_max=12.0 * math.pi,
            base_samples=7,
            adaptive=True,
        )
        assert result["sampling_metadata"]["sampling_method"] == "adaptive"
        assert result["total_points"] > 7
        ys = [pt["y"] for pt in result["coordinates"] if pt["y"] is not None]
        assert max(ys) > 1.5 and min(ys) < -1.5

    def test_adaptive_sampling_accuracy_refines_curved_polar_geometry(self):
        result = polar_engine.generate_polar_coordinates(
            "r = 2*cos(3*theta)",
            theta_min=0.0,
            theta_max=2.0 * math.pi,
            base_samples=16,
            adaptive=True,
        )
        assert result["total_points"] > 16
        assert result["sampling_metadata"]["max_depth_reached"] >= 1
        assert result["sampling_metadata"]["is_complete"] is True

    def test_budget_exhaustion_is_reported_honestly(self):
        eval_limited = polar_engine.generate_polar_coordinates(
            "r = 2*cos(3*theta)",
            base_samples=50,
            adaptive=True,
            max_evaluations=60,
        )
        meta_eval = eval_limited["sampling_metadata"]
        assert meta_eval["evaluations_used"] <= 60
        assert meta_eval["evaluation_budget_exhausted"] is True
        assert meta_eval["budget_exhausted"] is True
        assert meta_eval["is_complete"] is False
        assert "evaluation_budget_exhausted" in meta_eval["stop_reasons"]

        coord_limited = polar_engine.generate_polar_coordinates(
            "r = 2*cos(3*theta)",
            base_samples=50,
            adaptive=True,
            max_coordinates=60,
        )
        meta_coord = coord_limited["sampling_metadata"]
        assert meta_coord["coordinate_count"] <= 60
        assert meta_coord["coordinate_budget_exhausted"] is True
        assert meta_coord["budget_exhausted"] is True
        assert meta_coord["is_complete"] is False
        assert "coordinate_budget_exhausted" in meta_coord["stop_reasons"]

    @pytest.mark.parametrize(
        ("theta_min", "theta_max", "samples"),
        [
            (2.0, 2.0, 50),
            (5.0, -5.0, 50),
            (float("nan"), 2.0, 50),
            (0.0, float("inf"), 50),
            (0.0, 2.0, 1),
            (0.0, 2.0, 10001),
            (0.0, 2.0, True),
            (0.0, 2.0, 10.5),
        ],
    )
    def test_invalid_intervals_and_sample_counts_raise_value_error(
        self, theta_min, theta_max, samples
    ):
        with pytest.raises(ValueError):
            polar_engine.generate_polar_coordinates(
                "r = 2",
                theta_min=theta_min,
                theta_max=theta_max,
                base_samples=samples,
            )

    def test_non_finite_overflow_and_unresolved_domain_cases(self):
        overflow = polar_engine.generate_polar_coordinates(
            "r = exp(theta)",
            theta_min=0.0,
            theta_max=1000.0,
            base_samples=20,
        )
        assert any(pt["r"] is None and pt["x"] is None for pt in overflow["coordinates"])
        assert all(
            pt["x"] is None or (math.isfinite(pt["x"]) and math.isfinite(pt["y"]))
            for pt in overflow["coordinates"]
        )

        unresolved = polar_engine.generate_polar_coordinates(
            "r = 1/(theta - cos(theta))",
            theta_min=0.0,
            theta_max=2.0,
            base_samples=50,
        )
        assert unresolved["domain"]["status"] == "unresolved"
        assert unresolved["theta_discontinuity_analysis"]["is_complete"] is False
        assert unresolved["theta_discontinuity_analysis"]["failed"] is True
        # Transcendental denominator root (~0.739085) is still detected numerically
        assert any(
            math.isclose(d["theta"], 0.7390851332, abs_tol=1e-5)
            for d in unresolved["theta_discontinuities"]
        )

    def test_removable_and_jump_discontinuities_are_classified_distinctly(self):
        removable = polar_engine.generate_polar_coordinates(
            "r = sin(theta)/theta",
            theta_min=-2.0,
            theta_max=2.0,
            base_samples=41,
        )
        rem_items = [
            d for d in removable["theta_discontinuities"] if math.isclose(d["theta"], 0.0, abs_tol=1e-12)
        ]
        assert len(rem_items) == 1
        assert rem_items[0]["kind"] == "removable"
        assert math.isclose(rem_items[0]["limit_value"], 1.0, abs_tol=1e-9)

        jump = polar_engine.generate_polar_coordinates(
            "r = abs(theta)/theta",
            theta_min=-2.0,
            theta_max=2.0,
            base_samples=41,
        )
        jump_items = [
            d for d in jump["theta_discontinuities"] if math.isclose(d["theta"], 0.0, abs_tol=1e-12)
        ]
        assert len(jump_items) == 1
        assert jump_items[0]["kind"] == "jump_discontinuity"

    def test_broad_bracket_does_not_suppress_distinct_nearby_transcendental_root(self):
        result = polar_engine.generate_polar_coordinates(
            "r = 1/((theta - 1) * (theta - 1 - 0.01*cos(theta)))",
            theta_min=0.0,
            theta_max=2.0,
            base_samples=10,
        )
        thetas = sorted(d["theta"] for d in result["theta_discontinuities"])
        assert any(math.isclose(t, 1.0, abs_tol=1e-6) for t in thetas)
        assert any(t > 1.002 and t < 1.01 for t in thetas)
        assert len(thetas) >= 2

    def test_overlapping_candidates_deduplicate_without_losing_unresolved_evidence(self):
        # 1/cos(theta) produces both symbolic_singularity and excluded_boundary at pi/2
        result = polar_engine.generate_polar_coordinates(
            "r = 1/cos(theta)",
            theta_min=0.0,
            theta_max=math.pi,
            base_samples=50,
        )
        at_half_pi = [
            d for d in result["theta_discontinuities"]
            if math.isclose(d["theta"], math.pi / 2, abs_tol=1e-9)
        ]
        assert len(at_half_pi) == 1
        assert at_half_pi[0]["kind"] == "singularity"

    def test_tiny_radius_preserves_precision_without_collapsing_to_origin(self):
        result = polar_engine.generate_polar_coordinates("r = 1e-9", base_samples=10)
        assert result["coordinates"][0]["r"] == 1e-9
        assert result["coordinates"][0]["x"] == 1e-9
        assert result["coordinates"][0]["y"] == 0.0

    def test_high_frequency_sin_16_theta_aliasing_detected_on_coarse_adaptive_grid(self):
        result = polar_engine.generate_polar_coordinates(
            "r = sin(16*theta)",
            theta_min=0.0,
            theta_max=2.0 * math.pi,
            base_samples=9,
            adaptive=True,
        )
        assert result["total_points"] > 9
        radii = [abs(pt["r"]) for pt in result["coordinates"] if pt["r"] is not None]
        assert max(radii) > 0.5

    def test_even_multiplicity_pole_and_edge_intervals(self):
        even_pole = polar_engine.generate_polar_coordinates(
            "r = 1/(1 - cos(theta))",
            theta_min=1.0,
            theta_max=7.0,
            base_samples=50,
        )
        near_two_pi = [
            d for d in even_pole["theta_discontinuities"]
            if math.isclose(d["theta"], 2.0 * math.pi, abs_tol=1e-6)
        ]
        assert len(near_two_pi) == 1
        assert near_two_pi[0]["kind"] == "singularity"

        narrow = polar_engine.generate_polar_coordinates(
            "r = 2",
            theta_min=1.0,
            theta_max=1.0 + 1e-12,
            base_samples=5,
            adaptive=True,
        )
        assert narrow["total_points"] >= 2

        large = polar_engine.generate_polar_coordinates(
            "r = 1e308 * 2",
            theta_min=0.0,
            theta_max=1.0,
            base_samples=5,
        )
        assert all(
            pt["r"] is None and pt["x"] is None and pt["y"] is None
            for pt in large["coordinates"]
        )

    def test_minimum_root_not_suppressed_without_symbolic_proof(self, monkeypatch):
        # When an existing candidate has symbolic_theta=None, a "minimum" root
        # within 1e-6 (5e-7 away) must NOT be suppressed by the broader 1e-6 tolerance.
        engine = PolarEngine()
        monkeypatch.setattr(
            engine.base_engine,
            "find_symbolic_singularity_candidates",
            lambda *args, **kwargs: [
                {"x": 2.0 * math.pi + 5e-7, "symbolic_x": None}
            ],
        )

        result = engine.generate_polar_coordinates(
            "r = 1/(1 - cos(theta))",
            theta_min=1.0,
            theta_max=7.0,
            base_samples=50,
        )
        sources = {d["source"] for d in result["theta_discontinuities"]}
        assert "numerical_minimum_candidate" in sources
        assert len(result["theta_discontinuities"]) >= 2

    def test_sqrt_cos_theta_includes_both_endpoints_and_preserves_excluded_boundaries(self):
        engine = PolarEngine()

        result = engine.generate_polar_coordinates(
            "sqrt(cos(theta))",
            theta_min=0.0,
            theta_max=2.0 * math.pi,
            base_samples=50,
            adaptive=False,
        )
        boundaries = {
            round(b["value"], 9): b["included"]
            for b in result["domain"]["boundaries"]
        }
        assert boundaries[round(0.0, 9)] is True
        assert boundaries[round(2.0 * math.pi, 9)] is True
        assert result["theta_discontinuities"] == []

        first = result["coordinates"][0]
        last = result["coordinates"][-1]
        assert math.isclose(first["theta"], 0.0, abs_tol=1e-12)
        assert math.isclose(first["r"], 1.0, abs_tol=1e-12)
        assert math.isclose(first["x"], 1.0, abs_tol=1e-12)
        assert math.isclose(first["y"], 0.0, abs_tol=1e-12)

        assert math.isclose(last["theta"], 2.0 * math.pi, abs_tol=1e-12)
        assert math.isclose(last["r"], 1.0, abs_tol=1e-12)
        assert math.isclose(last["x"], 1.0, abs_tol=1e-12)
        assert math.isclose(last["y"], 0.0, abs_tol=1e-12)

        # Genuine excluded boundaries must remain excluded while spurious open
        # periodic endpoints (0 and 2*pi for log(cos(theta))) are included.
        log_cos = engine.generate_polar_coordinates(
            "log(cos(theta))",
            theta_min=0.0,
            theta_max=2.0 * math.pi,
            base_samples=25,
            adaptive=False,
        )
        log_cos_boundaries = {
            round(b["value"], 9): b["included"]
            for b in log_cos["domain"]["boundaries"]
        }
        assert log_cos_boundaries[round(0.0, 9)] is True
        assert log_cos_boundaries[round(math.pi / 2.0, 9)] is False
        assert log_cos_boundaries[round(3.0 * math.pi / 2.0, 9)] is False
        assert log_cos_boundaries[round(2.0 * math.pi, 9)] is True

        log_theta = engine.generate_polar_coordinates(
            "log(theta)",
            theta_min=0.0,
            theta_max=2.0 * math.pi,
            base_samples=25,
            adaptive=False,
        )
        assert log_theta["domain"]["boundaries"] == [{"value": 0, "included": False}]
        assert any(
            d["kind"] in {"excluded_boundary", "singularity"}
            and math.isclose(d["theta"], 0.0, abs_tol=1e-12)
            for d in log_theta["theta_discontinuities"]
        )
        assert log_theta["coordinates"][0]["r"] is None
