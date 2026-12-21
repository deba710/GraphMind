import math

import pytest

from engine.piecewise_engine import (
    MAX_PIECES,
    PieceConditionParser,
    piecewise_engine,
    validate_no_overlaps,
)


class TestPieceConditionParserAndSweepLine:
    def setup_method(self):
        self.parser = PieceConditionParser()

    def test_parses_open_closed_mixed_unbounded_and_point_conditions(self):
        iv1 = self.parser.parse("x < 0")
        assert (iv1.lower, iv1.lower_inclusive, iv1.upper, iv1.upper_inclusive) == (
            -math.inf,
            False,
            0.0,
            False,
        )

        iv2 = self.parser.parse("0 <= x < 3")
        assert (iv2.lower, iv2.lower_inclusive, iv2.upper, iv2.upper_inclusive) == (
            0.0,
            True,
            3.0,
            False,
        )

        iv3 = self.parser.parse("x >= 3")
        assert (iv3.lower, iv3.lower_inclusive, iv3.upper, iv3.upper_inclusive) == (
            3.0,
            True,
            math.inf,
            False,
        )

        iv4 = self.parser.parse("x = 2")
        assert iv4.is_point is True
        assert (iv4.lower, iv4.lower_inclusive, iv4.upper, iv4.upper_inclusive) == (
            2.0,
            True,
            2.0,
            True,
        )

        # Reversed and constant-bound forms
        iv5 = self.parser.parse("pi > x >= -pi/2")
        assert math.isclose(iv5.lower, -math.pi / 2.0, abs_tol=1e-12)
        assert iv5.lower_inclusive is True
        assert math.isclose(iv5.upper, math.pi, abs_tol=1e-12)
        assert iv5.upper_inclusive is False

    @pytest.mark.parametrize(
        "bad_condition",
        [
            "",
            "   ",
            "x",
            "3 <= x < 0",
            "2 < x < 2",
            "2 <= x < 2",
            "x < x + 1",
            "t < 0",
            "0 <= x = 1",
            "x <> 1",
        ],
    )
    def test_rejects_invalid_and_empty_conditions(self, bad_condition):
        with pytest.raises(ValueError):
            self.parser.parse(bad_condition)

    @pytest.mark.parametrize(
        "conditions",
        [
            ["x < 0", "x >= 0"],
            ["x <= 0", "x > 0"],
            ["x < 0", "0 <= x < 3", "x >= 3"],
            ["x < 0", "x = 1", "x > 2"],
            ["x < 2", "x = 2", "x > 2"],
        ],
    )
    def test_sweep_line_accepts_disjoint_and_mixed_endpoint_intervals(self, conditions):
        intervals = [self.parser.parse(c) for c in conditions]
        validate_no_overlaps(intervals)

    @pytest.mark.parametrize(
        "conditions",
        [
            # Nested intervals
            ["0 <= x <= 5", "1 <= x <= 3"],
            # Partially overlapping intervals
            ["0 <= x <= 3", "2 <= x <= 5"],
            # Shared inclusive endpoints
            ["x <= 2", "x >= 2"],
            # Point interval inside another interval
            ["0 <= x <= 5", "x = 2"],
            # Point interval overlapping closed endpoint
            ["x = 2", "x >= 2"],
            # Both unbounded below
            ["x < 0", "x < -2"],
        ],
    )
    def test_sweep_line_rejects_all_overlap_cases(self, conditions):
        intervals = [self.parser.parse(c) for c in conditions]
        with pytest.raises(ValueError, match="Overlapping"):
            validate_no_overlaps(intervals)


class TestPiecewiseEngine:
    def test_three_piece_jump_discontinuities_and_open_closed_markers(self):
        result = piecewise_engine.generate(
            pieces=[
                {"expression": "f(x) = x^2", "condition": "x < 0"},
                {"expression": "2x + 1", "condition": "0 <= x < 3"},
                {"expression": "5", "condition": "x >= 3"},
            ],
            x_min=-4.0,
            x_max=6.0,
            samples=100,
        )
        assert result["metadata"]["is_complete"] is True
        assert result["metadata"]["piece_count"] == 3
        assert len(result["pieces"]) == 3

        p0, p1, p2 = result["pieces"]

        # Piece 0: x^2 for x < 0 -> open endpoint at (0, 0), no marker at viewport -4
        assert p0["endpoints"] == [{"x": 0.0, "y": 0.0, "included": False, "kind": "open"}]
        assert p0["coordinates"][0]["x"] == -4.0
        assert p0["coordinates"][-1] == {"x": 0.0, "y": 0.0}

        # Piece 1: 2x + 1 for 0 <= x < 3 -> closed (0, 1) and open (3, 7)
        assert p1["endpoints"] == [
            {"x": 0.0, "y": 1.0, "included": True, "kind": "closed"},
            {"x": 3.0, "y": 7.0, "included": False, "kind": "open"},
        ]
        assert p1["coordinates"][0] == {"x": 0.0, "y": 1.0}
        assert p1["coordinates"][-1] == {"x": 3.0, "y": 7.0}

        # Piece 2: 5 for x >= 3 -> closed (3, 5), no marker at viewport 6
        assert p2["endpoints"] == [{"x": 3.0, "y": 5.0, "included": True, "kind": "closed"}]
        assert p2["coordinates"][0] == {"x": 3.0, "y": 5.0}
        assert p2["coordinates"][-1]["x"] == 6.0

    def test_one_sided_finite_and_infinite_limits_at_open_endpoints(self):
        result = piecewise_engine.generate(
            pieces=[
                {"expression": "sin(x)/x", "condition": "x < 0"},
                {"expression": "1/x", "condition": "x > 0"},
            ],
            x_min=-3.0,
            x_max=3.0,
            samples=60,
        )
        left, right = result["pieces"]

        # sin(x)/x as x -> 0- has finite limit 1.0 -> open marker at (0, 1)
        assert len(left["endpoints"]) == 1
        assert left["endpoints"][0]["included"] is False
        assert left["endpoints"][0]["kind"] == "open"
        assert math.isclose(left["endpoints"][0]["y"], 1.0, abs_tol=1e-12)

        # 1/x as x -> 0+ has infinite limit -> NO open marker, vertical_asymptote recorded
        assert right["endpoints"] == []
        assert any(
            d["type"] == "vertical_asymptote" and math.isclose(d["x"], 0.0, abs_tol=1e-9)
            for d in right["discontinuities"]
        )
        assert right["coordinates"][0] == {"x": 0.0, "y": None}

    def test_removable_singularity_inside_piece_and_real_domain_restrictions(self):
        result = piecewise_engine.generate(
            pieces=[
                {"expression": "(x^2 - 1)/(x - 1)", "condition": "x < 2"},
                {"expression": "sqrt(x - 3)", "condition": "x >= 2"},
            ],
            x_min=0.0,
            x_max=6.0,
            samples=60,
        )
        p0, p1 = result["pieces"]

        assert any(
            d["type"] == "removable" and math.isclose(d["x"], 1.0, abs_tol=1e-6)
            for d in p0["discontinuities"]
        )
        assert p0["endpoints"] == [{"x": 2.0, "y": 3.0, "included": False, "kind": "open"}]

        # sqrt(x - 3) is undefined at x = 2 -> no closed marker at (2, y), y=None at 2
        assert p1["endpoints"] == []
        assert p1["coordinates"][0] == {"x": 2.0, "y": None}
        assert p1["coordinates"][-1]["x"] == 6.0
        assert math.isclose(p1["coordinates"][-1]["y"], math.sqrt(3.0), rel_tol=1e-7)

    def test_isolated_point_interval_and_gaps_between_pieces(self):
        result = piecewise_engine.generate(
            pieces=[
                {"expression": "x^2", "condition": "x < 0"},
                {"expression": "4", "condition": "x = 1"},
                {"expression": "x", "condition": "x > 2"},
            ],
            x_min=-3.0,
            x_max=5.0,
            samples=80,
        )
        p0, p_pt, p2 = result["pieces"]

        assert p0["endpoints"] == [{"x": 0.0, "y": 0.0, "included": False, "kind": "open"}]
        assert p_pt["coordinates"] == []
        assert p_pt["endpoints"] == [{"x": 1.0, "y": 4.0, "included": True, "kind": "closed"}]
        assert p2["endpoints"] == [{"x": 2.0, "y": 2.0, "included": False, "kind": "open"}]

    def test_piece_completely_outside_viewport_returns_empty_clip(self):
        result = piecewise_engine.generate(
            pieces=[
                {"expression": "x^2", "condition": "x < -20"},
                {"expression": "x + 1", "condition": "x >= 0"},
            ],
            x_min=-5.0,
            x_max=5.0,
            samples=20,
        )
        assert result["pieces"][0]["clipped_interval"] is None
        assert result["pieces"][0]["coordinates"] == []
        assert result["pieces"][0]["endpoints"] == []
        assert result["pieces"][1]["endpoints"] == [
            {"x": 0.0, "y": 1.0, "included": True, "kind": "closed"}
        ]

    def test_rejects_malformed_expressions_and_excess_pieces(self):
        with pytest.raises(ValueError):
            piecewise_engine.generate(
                pieces=[{"expression": "import os", "condition": "x < 0"}]
            )
        with pytest.raises(ValueError):
            piecewise_engine.generate(
                pieces=[{"expression": "t + 1", "condition": "x < 0"}]
            )
        with pytest.raises(ValueError):
            piecewise_engine.generate(
                pieces=[
                    {"expression": "1", "condition": f"{i} <= x < {i + 1}"}
                    for i in range(MAX_PIECES + 1)
                ]
            )

    def test_irrational_symbolic_bounds_pi_and_e_in_limits_and_overlaps(self):
        # 1/sin(x) with x < pi on [0, 4]: vertical asymptote at pi, no open marker
        inv_sin = piecewise_engine.generate(
            pieces=[{"expression": "1/sin(x)", "condition": "x < pi"}],
            x_min=0.0,
            x_max=4.0,
            samples=50,
        )
        p_inv = inv_sin["pieces"][0]
        assert p_inv["endpoints"] == []
        assert any(
            d["type"] == "vertical_asymptote" and math.isclose(d["x"], math.pi, abs_tol=1e-6)
            for d in p_inv["discontinuities"]
        )
        assert p_inv["coordinates"][-1] == {"x": math.pi, "y": None}

        # 1/(x - pi) with x < pi on [0, 4]: infinite one-sided limit at pi
        inv_shift = piecewise_engine.generate(
            pieces=[{"expression": "1/(x - pi)", "condition": "x < pi"}],
            x_min=0.0,
            x_max=4.0,
            samples=50,
        )
        assert inv_shift["pieces"][0]["endpoints"] == []
        assert any(
            d["type"] == "vertical_asymptote" and math.isclose(d["x"], math.pi, abs_tol=1e-6)
            for d in inv_shift["pieces"][0]["discontinuities"]
        )

        # sin(x)/x with x < pi on [0.5, 4]: finite open marker at (pi, 0)
        sinc = piecewise_engine.generate(
            pieces=[{"expression": "sin(x)/x", "condition": "x < pi"}],
            x_min=0.5,
            x_max=4.0,
            samples=50,
        )
        eps = sinc["pieces"][0]["endpoints"]
        assert len(eps) == 1
        assert eps[0]["included"] is False and eps[0]["kind"] == "open"
        assert math.isclose(eps[0]["x"], math.pi, abs_tol=1e-12)
        assert math.isclose(eps[0]["y"], 0.0, abs_tol=1e-12)

        # Exact symbolic bound `e`: log(x) for x < e -> open marker at (e, 1)
        log_e = piecewise_engine.generate(
            pieces=[{"expression": "log(x)", "condition": "x < e"}],
            x_min=0.5,
            x_max=4.0,
            samples=40,
        )
        eps_e = log_e["pieces"][0]["endpoints"]
        assert len(eps_e) == 1
        assert eps_e[0]["included"] is False
        assert math.isclose(eps_e[0]["x"], math.e, abs_tol=1e-12)
        assert math.isclose(eps_e[0]["y"], 1.0, abs_tol=1e-12)

        # Equivalent symbolic bounds in overlap validation
        parser = PieceConditionParser()
        validate_no_overlaps([parser.parse("x < 2*pi/2"), parser.parse("x >= pi")])
        with pytest.raises(ValueError, match="Overlapping"):
            validate_no_overlaps([parser.parse("x <= 2*pi/2"), parser.parse("x >= pi")])

    def test_non_real_open_limit_and_isolated_point_total_points(self):
        # sqrt(x - 1) for x < 0 has a known non-real one-sided limit at 0- ->
        # no endpoint marker, y=None at 0, and analysis remains complete.
        non_real = piecewise_engine.generate(
            pieces=[{"expression": "sqrt(x - 1)", "condition": "x < 0"}],
            x_min=-5.0,
            x_max=5.0,
            samples=30,
        )
        assert non_real["pieces"][0]["endpoints"] == []
        assert non_real["pieces"][0]["coordinates"][-1] == {"x": 0.0, "y": None}
        assert non_real["metadata"]["is_complete"] is True

        # Isolated point endpoint is counted in total_points.
        pt_only = piecewise_engine.generate(
            pieces=[{"expression": "4", "condition": "x = 1"}],
            x_min=-2.0,
            x_max=2.0,
            samples=20,
        )
        assert pt_only["total_points"] == 1
        assert pt_only["pieces"][0]["endpoints"] == [
            {"x": 1.0, "y": 4.0, "included": True, "kind": "closed"}
        ]
