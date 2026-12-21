import math

import pytest

from engine.inequality_engine import InequalityParser, inequality_engine


class TestInequalityParser:
    def setup_method(self):
        self.parser = InequalityParser()

    def test_operator_normalization_preserves_sign_and_strictness(self):
        gt = self.parser.parse("y > x^2")
        assert gt.strict is True
        assert gt.explicit_1d == ("x^2", "above")
        assert inequality_engine.evaluator.evaluate(gt.g_ast, 0.0, 1.0) == 1.0
        assert inequality_engine.evaluator.evaluate(gt.g_ast, 0.0, -1.0) == -1.0

        lt = self.parser.parse("y < x^2")
        assert lt.strict is True
        assert lt.explicit_1d == ("x^2", "below")
        assert inequality_engine.evaluator.evaluate(lt.g_ast, 0.0, -1.0) == 1.0
        assert inequality_engine.evaluator.evaluate(lt.g_ast, 0.0, 1.0) == -1.0

        le = self.parser.parse("x^2 + y^2 <= 25")
        assert le.strict is False
        assert le.explicit_1d is None
        assert inequality_engine.evaluator.evaluate(le.g_ast, 0.0, 0.0) == 25.0
        assert inequality_engine.evaluator.evaluate(le.g_ast, 3.0, 4.0) == 0.0

        pole = self.parser.parse("1/(x - y) > 1")
        assert pole.strict is True
        assert inequality_engine.evaluator.evaluate(pole.g_ast, 0.5, 0.0) == 1.0
        assert math.isnan(inequality_engine.evaluator.evaluate(pole.g_ast, 1.0, 1.0))

    @pytest.mark.parametrize(
        "bad_expr",
        [
            "",
            "   ",
            "x = 1",
            "x == 1",
            "y >",
            "< 5",
            "0 < x < 1",
            "y <> 1",
            "import os > 0",
            "t > 0",
            "x.__class__ > 0",
        ],
    )
    def test_rejects_invalid_and_unsafe_inequalities(self, bad_expr):
        with pytest.raises(ValueError):
            self.parser.parse(bad_expr)


class TestInequalityEngine:
    def test_explicit_1d_above_and_below_parabola(self):
        above = inequality_engine.generate(
            ["y > x^2"], -4.0, 4.0, -2.0, 8.0, resolution=40
        )
        assert above["kind"] == "explicit_1d"
        assert above["strict"] is True
        assert above["boundaries"][0]["boundary_kind"] == "zero_level"
        assert above["boundaries"][0]["strict"] is True
        assert above["boundaries"][0]["included"] is False
        assert above["explicit_branches"] is not None
        assert above["explicit_branches"][0]["shade_direction"] == "above"

        grid = above["region_grid"]
        assert len(grid["x"]) == 40 and len(grid["y"]) == 40
        assert len(grid["mask"]) == 40 and len(grid["mask"][0]) == 40
        # Check cell centres against y > x^2
        for j, yc in enumerate(grid["y"]):
            for i, xc in enumerate(grid["x"]):
                expected = 1 if yc > xc * xc else 0
                assert grid["mask"][j][i] == expected

        below = inequality_engine.generate(
            ["y < x^2"], -4.0, 4.0, -2.0, 8.0, resolution=40
        )
        assert below["explicit_branches"][0]["shade_direction"] == "below"
        b_grid = below["region_grid"]
        for j, yc in enumerate(b_grid["y"]):
            for i, xc in enumerate(b_grid["x"]):
                expected = 1 if yc < xc * xc else 0
                assert b_grid["mask"][j][i] == expected

    def test_closed_disk_inclusive_boundary(self):
        disk = inequality_engine.generate(
            ["x^2 + y^2 <= 25"], -6.0, 6.0, -6.0, 6.0, resolution=50
        )
        assert disk["kind"] == "implicit_2d"
        assert disk["strict"] is False
        assert disk["boundaries"][0]["included"] is True
        assert disk["boundaries"][0]["strict"] is False
        assert disk["domain_exclusions"] == []

        grid = disk["region_grid"]
        for j, yc in enumerate(grid["y"]):
            for i, xc in enumerate(grid["x"]):
                expected = 1 if (xc * xc + yc * yc <= 25.0) else 0
                assert grid["mask"][j][i] == expected

    def test_2d_poles_and_domain_exclusions_membership_semantics(self):
        # 1. 1/(x - y) > 1 -> zero-level x - y = 1 AND excluded pole x - y = 0
        pole_diff = inequality_engine.generate(
            ["1/(x - y) > 1"], -4.0, 4.0, -3.9, 4.1, resolution=40
        )
        assert len(pole_diff["boundaries"]) == 1
        assert len(pole_diff["domain_exclusions"]) == 1
        de_diff = pole_diff["domain_exclusions"][0]
        assert de_diff["boundary_kind"] == "domain_exclusion"
        assert de_diff["kind"] == "pole"
        assert de_diff["included"] is False
        assert de_diff["strict"] is True

        # 2. 1/(xy) > 1 -> zero-level xy = 1 AND excluded poles x=0, y=0 (x*y=0)
        pole_prod = inequality_engine.generate(
            ["1/(xy) > 1"], -3.0, 3.0, -3.0, 3.0, resolution=40
        )
        assert len(pole_prod["boundaries"]) == 1
        assert any(
            d["boundary_kind"] == "domain_exclusion"
            and d["kind"] == "pole"
            and d["included"] is False
            for d in pole_prod["domain_exclusions"]
        )

        # 3. log(x - y) > 0 -> zero-level x - y = 1; x - y = 0 is UNRELATED to x - y > 1
        log_gt = inequality_engine.generate(
            ["log(x - y) > 0"], -4.0, 4.0, -3.9, 4.1, resolution=40
        )
        assert len(log_gt["boundaries"]) == 1
        assert log_gt["domain_exclusions"] == []
        # Never shade where x - y <= 0
        for j, yc in enumerate(log_gt["region_grid"]["y"]):
            for i, xc in enumerate(log_gt["region_grid"]["x"]):
                if xc - yc <= 0.0:
                    assert log_gt["region_grid"]["mask"][j][i] == 0

        # 4. sqrt(x - y) > 1 -> x - y = 0 is UNRELATED to x - y > 1 -> omitted
        sqrt_gt = inequality_engine.generate(
            ["sqrt(x - y) > 1"], -4.0, 4.0, -3.9, 4.1, resolution=40
        )
        assert len(sqrt_gt["boundaries"]) == 1
        assert sqrt_gt["domain_exclusions"] == []

        # 5. sqrt(x - y) < 1 -> 0 <= x - y < 1 INCLUDES ordinary domain boundary x - y = 0
        sqrt_lt = inequality_engine.generate(
            ["sqrt(x - y) < 1"], -4.0, 4.0, -3.9, 4.1, resolution=40
        )
        assert len(sqrt_lt["boundaries"]) == 1
        assert len(sqrt_lt["domain_exclusions"]) == 1
        de_sqrt = sqrt_lt["domain_exclusions"][0]
        assert de_sqrt["boundary_kind"] == "domain_exclusion"
        assert de_sqrt["kind"] == "domain_boundary"
        assert de_sqrt["included"] is True
        assert de_sqrt["strict"] is False

    def test_1d_x_only_pole_inequality(self):
        # 1/x > 1 <=> 0 < x < 1: zero-level x = 1 and pole x = 0
        res = inequality_engine.generate(
            ["1/x > 1"], -2.0, 3.0, -2.0, 2.0, resolution=40
        )
        assert len(res["boundaries"]) == 1
        assert len(res["domain_exclusions"]) == 1
        assert res["domain_exclusions"][0]["kind"] == "pole"
        assert res["domain_exclusions"][0]["included"] is False
        for j, _yc in enumerate(res["region_grid"]["y"]):
            for i, xc in enumerate(res["region_grid"]["x"]):
                expected = 1 if (0.0 < xc < 1.0) else 0
                assert res["region_grid"]["mask"][j][i] == expected

    def test_compound_and_boundaries_trimmed_to_intersection_lens(self):
        # y > x^2 AND y < 2x + 1 intersects only on x in (1 - sqrt(2), 1 + sqrt(2))
        compound = inequality_engine.generate(
            ["y > x^2", "y < 2x + 1"], -4.0, 4.0, -2.0, 8.0, resolution=60
        )
        assert compound["kind"] == "compound"
        assert compound["strict"] is True
        assert len(compound["boundaries"]) == 2
        x_lo = 1.0 - math.sqrt(2.0) - 0.15
        x_hi = 1.0 + math.sqrt(2.0) + 0.15
        for b in compound["boundaries"]:
            assert b["strict"] is True
            for line in b["polylines"]:
                for x_val, _y_val in line:
                    assert x_lo <= x_val <= x_hi

    def test_disjoint_and_narrow_compound_regions(self):
        disjoint = inequality_engine.generate(
            ["x^2 + y^2 < 4", "x > 5"], -6.0, 7.0, -6.0, 6.0, resolution=40
        )
        assert disjoint["boundaries"] == []
        assert all(
            cell == 0
            for row in disjoint["region_grid"]["mask"]
            for cell in row
        )

        # Narrow band between y = x^2 and y = x^2 + 0.08 on [-2, 2] x [-1, 5] (h ~ 0.1)
        narrow = inequality_engine.generate(
            ["y > x^2", "y < x^2 + 0.08"], -2.0, 2.0, -1.0, 5.0, resolution=60
        )
        assert len(narrow["boundaries"]) == 2

    def test_budget_exhaustion_and_validation_errors(self):
        limited = inequality_engine.generate(
            ["y > x^2", "y < 2x + 1"],
            -4.0,
            4.0,
            -2.0,
            8.0,
            resolution=30,
            max_evaluations=500,
        )
        assert limited["metadata"]["budget_exhausted"] is True
        assert limited["metadata"]["is_complete"] is False
        assert limited["region_grid"] is None

        with pytest.raises(ValueError):
            inequality_engine.generate([])
        with pytest.raises(ValueError):
            inequality_engine.generate(["y > x"], resolution=19)
        with pytest.raises(ValueError):
            inequality_engine.generate(["y > x"], resolution=201)
        with pytest.raises(ValueError):
            inequality_engine.generate(["y > x"], x_min=5.0, x_max=5.0)

    def test_both_sides_satisfying_pole_and_removable_singularity_distinction(self):
        # 1/(x - y)^2 > 1: pole at x - y = 0 approached by satisfying regions on both sides
        even_pole = inequality_engine.generate(
            ["1/(x - y)^2 > 1"], -4.0, 4.0, -3.9, 4.1, resolution=40
        )
        assert len(even_pole["domain_exclusions"]) == 1
        de_even = even_pole["domain_exclusions"][0]
        assert de_even["boundary_kind"] == "domain_exclusion"
        assert de_even["kind"] == "pole"
        assert de_even["included"] is False
        assert de_even["strict"] is True

        # sqrt(x - y) <= 1: includes ordinary domain boundary x - y = 0
        sqrt_le = inequality_engine.generate(
            ["sqrt(x - y) <= 1"], -4.0, 4.0, -3.9, 4.1, resolution=40
        )
        assert len(sqrt_le["domain_exclusions"]) == 1
        de_sqrt = sqrt_le["domain_exclusions"][0]
        assert de_sqrt["boundary_kind"] == "domain_exclusion"
        assert de_sqrt["kind"] == "domain_boundary"
        assert de_sqrt["included"] is True
        assert de_sqrt["strict"] is False

        # 1/(x^2 + y^2) > 1: unit circle boundary + shaded interior excluding (0, 0)
        punctured = inequality_engine.generate(
            ["1/(x^2 + y^2) > 1"], -2.0, 2.0, -2.0, 2.0, resolution=41
        )
        assert len(punctured["boundaries"]) == 1
        grid = punctured["region_grid"]
        # Center cell (20, 20) is at (0.0, 0.0) -> must be 0 (not shaded)
        assert grid["mask"][20][20] == 0
        # Point (0.5, 0) inside unit disk -> shaded
        assert any(
            grid["mask"][j][i] == 1
            for j, yc in enumerate(grid["y"])
            for i, xc in enumerate(grid["x"])
            if 0.0 < xc * xc + yc * yc < 1.0
        )

        # (x - y)/(x - y) > 0: removable singularity at x - y = 0 must NOT be labeled "pole"
        removable = inequality_engine.generate(
            ["(x - y)/(x - y) > 0"], -4.0, 4.0, -3.9, 4.1, resolution=40
        )
        assert len(removable["domain_exclusions"]) == 1
        de_rem = removable["domain_exclusions"][0]
        assert de_rem["kind"] == "removable_singularity"
        assert de_rem["included"] is False

    def test_explicit_1d_tiny_budget_and_domain_probing_budget_and_uncertainty(self, monkeypatch):
        from engine.inequality_engine import InequalityBudget

        called = {"analyze": 0, "coords": 0}
        orig_analyze = inequality_engine.base_engine.analyze_equation
        orig_coords = inequality_engine.base_engine.generate_coordinates

        def count_analyze(*args, **kwargs):
            called["analyze"] += 1
            return orig_analyze(*args, **kwargs)

        def count_coords(*args, **kwargs):
            called["coords"] += 1
            return orig_coords(*args, **kwargs)

        monkeypatch.setattr(inequality_engine.base_engine, "analyze_equation", count_analyze)
        monkeypatch.setattr(inequality_engine.base_engine, "generate_coordinates", count_coords)

        # 20x20 grid = 400 evals; 420 leaves < 2 * 40 = 80 for explicit 1D analysis
        tiny_1d = inequality_engine.generate(
            ["y > x^2"], -4.0, 4.0, -2.0, 8.0, resolution=20, max_evaluations=420
        )
        assert called["analyze"] == 0
        assert called["coords"] == 0
        assert tiny_1d["explicit_branches"] is None
        assert tiny_1d["metadata"]["budget_exhausted"] is True
        assert tiny_1d["metadata"]["is_complete"] is False

        monkeypatch.undo()

        # Exhaust budget during domain-boundary probing of 1/(x - y) > 1:
        # 20x20 grid (400) + zero contour (~550) + domain contour (~400) ~ 1350 evals
        probe_limited = inequality_engine.generate(
            ["1/(x - y) > 1"], -4.0, 4.0, -3.9, 4.1, resolution=20, max_evaluations=1400
        )
        assert probe_limited["metadata"]["budget_exhausted"] is True
        assert probe_limited["metadata"]["is_complete"] is False

        # Direct inconclusive domain-boundary segment test (non-finite on both sides)
        parsed = [inequality_engine.parser.parse("1/(sqrt(-1) + x - y) > 0")]
        cand_ast = inequality_engine.parser.implicit_parser._parse_single_side("x - y")
        budget = InequalityBudget(max_evaluations=1000)
        kind, included, kept = inequality_engine._filter_active_domain_polylines(
            [[[0.0, 0.0], [1.0, 1.0]]],
            "pole",
            cand_ast,
            parsed[0],
            parsed,
            0.1,
            budget,
        )
        assert kept == []
        assert budget.uncertain_domain_boundaries == 1
        assert budget.is_complete is False
        assert "uncertain_domain_boundary" in budget.stop_reasons
        assert kind == "pole" and included is False
