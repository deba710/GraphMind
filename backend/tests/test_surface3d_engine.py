import json
import math

import pytest

from engine.surface3d_engine import (
    FLOAT32_MAX_VALUE,
    FLOAT32_MIN_NORMAL,
    MAX_SURFACE3D_POINTS,
    Surface3DEngine,
    surface3d_engine,
)


class TestSurface3DEngine:
    def setup_method(self):
        self.engine = Surface3DEngine()

    def test_basic_paraboloid_contract_and_json_serializable(self):
        result = surface3d_engine.generate(
            "z = x^2 + y^2",
            x_min=-4,
            x_max=4,
            y_min=-4,
            y_max=4,
            nx=9,
            ny=9,
        )

        assert result["schema_version"] == "1.0"
        assert result["success"] is True
        assert result["coordinate_system"] == "z_up_right_handed"
        assert result["expression"] == "z = x^2 + y^2"
        assert result["normalized_expression"] == "x**2 + y**2"
        assert result["nx"] == 9
        assert result["ny"] == 9
        assert len(result["x_values"]) == 9
        assert len(result["y_values"]) == 9
        assert len(result["z_grid"]) == 9
        assert len(result["z_grid"][0]) == 9
        assert result["bounds"] == {
            "x_min": -4.0,
            "x_max": 4.0,
            "y_min": -4.0,
            "y_max": 4.0,
            "z_min": 0.0,
            "z_max": 32.0,
        }
        assert result["z_grid"][4][4] == 0.0
        assert result["metadata"] == {
            "method": "uniform_grid",
            "evaluations_used": 81,
            "max_evaluations": MAX_SURFACE3D_POINTS,
            "finite_points": 81,
            "null_points": 0,
            "is_complete": True,
            "budget_exhausted": False,
            "stop_reasons": [],
        }
        # Must serialize cleanly to strict JSON
        json.dumps(result, allow_nan=False)

    def test_asymmetric_dimensions_and_row_major_orientation(self):
        result = self.engine.generate(
            "2x + 10y",
            x_min=0,
            x_max=2,
            y_min=1,
            y_max=4,
            nx=3,
            ny=4,
        )

        assert result["nx"] == 3
        assert result["ny"] == 4
        assert len(result["x_values"]) == 3
        assert len(result["y_values"]) == 4
        assert len(result["z_grid"]) == 4
        assert all(len(row) == 3 for row in result["z_grid"])

        # row_y=2 (y=3.0), col_x=1 (x=1.0) => 2*1 + 10*3 = 32.0
        assert result["y_values"][2] == 3.0
        assert result["x_values"][1] == 1.0
        assert result["z_grid"][2][1] == 32.0

    @pytest.mark.parametrize(
        "expr, expected_norm, x_val, y_val, expected_z",
        [
            ("x^2 + y", "x**2 + y", 2.0, 3.0, 7.0),
            ("z = x^2 + y", "x**2 + y", 2.0, 3.0, 7.0),
            ("Z = x^2 + y", "x**2 + y", 2.0, 3.0, 7.0),
            ("f(x, y) = x^2 + y", "x**2 + y", 2.0, 3.0, 7.0),
            ("F(x, y) = x^2 + y", "x**2 + y", 2.0, 3.0, 7.0),
            ("F ( x , y ) = x^2 + y", "x**2 + y", 2.0, 3.0, 7.0),
            ("f(x,y) = 2x + 3xy + 2sin(y)", "2*x + 3*x*y + 2*sin(y)", 1.0, 0.0, 2.0),
            ("7", "7", 1.5, -2.5, 7.0),
            ("z = pi", "pi", 0.0, 0.0, math.pi),
        ],
    )
    def test_prefixes_implicit_multiplication_and_constants(
        self, expr, expected_norm, x_val, y_val, expected_z
    ):
        result = self.engine.generate(
            expr,
            x_min=x_val - 1,
            x_max=x_val + 1,
            y_min=y_val - 1,
            y_max=y_val + 1,
            nx=3,
            ny=3,
        )
        assert result["normalized_expression"] == expected_norm
        assert math.isclose(result["z_grid"][1][1], expected_z, rel_tol=1e-12)

    def test_singularities_domain_holes_and_all_null_surfaces(self):
        pole = self.engine.generate(
            "1 / (x^2 + y^2)",
            x_min=-1,
            x_max=1,
            y_min=-1,
            y_max=1,
            nx=3,
            ny=3,
        )
        assert pole["z_grid"][1][1] is None
        assert pole["metadata"]["finite_points"] == 8
        assert pole["metadata"]["null_points"] == 1
        assert pole["metadata"]["is_complete"] is True
        assert pole["metadata"]["stop_reasons"] == []

        hole = self.engine.generate(
            "sqrt(1 - x^2 - y^2)",
            x_min=-2,
            x_max=2,
            y_min=-2,
            y_max=2,
            nx=5,
            ny=5,
        )
        assert hole["z_grid"][0][0] is None
        assert hole["z_grid"][2][2] == 1.0
        assert hole["bounds"]["z_min"] == 0.0
        assert hole["bounds"]["z_max"] == 1.0
        assert hole["metadata"]["finite_points"] + hole["metadata"]["null_points"] == 25

        all_null = self.engine.generate(
            "sqrt(-x^2 - y^2 - 1)",
            x_min=-1,
            x_max=1,
            y_min=-1,
            y_max=1,
            nx=3,
            ny=3,
        )
        assert all(cell is None for row in all_null["z_grid"] for cell in row)
        assert all_null["bounds"]["z_min"] is None
        assert all_null["bounds"]["z_max"] is None
        assert all_null["metadata"]["finite_points"] == 0
        assert all_null["metadata"]["null_points"] == 9
        assert all_null["metadata"]["is_complete"] is True

    def test_float32_z_overflow_and_underflow_masked_without_clipping(self):
        # x = -1 -> 1e39 (overflows Float32), x = 0 -> 1e-45 (underflows normal Float32), x = 1 -> 5.0 (valid)
        # Use piecewise-free smooth expression: exp(100 * (1 - x)) * 0? Better: (10^39) for x < 0 via exp:
        # exp(90) ~ 1.22e39 (> FLOAT32_MAX_VALUE), exp(-100) ~ 3.72e-44 (< FLOAT32_MIN_NORMAL), exp(0) = 1.0
        result = self.engine.generate(
            "exp(-95 * x)",
            x_min=-1,
            x_max=1,
            y_min=-1,
            y_max=1,
            nx=3,
            ny=2,
        )
        # x=-1 => exp(95) > FLOAT32_MAX_VALUE => masked to None
        # x=0  => exp(0) = 1.0 => valid
        # x=1  => exp(-95) < FLOAT32_MIN_NORMAL => masked to None
        assert math.exp(95) > FLOAT32_MAX_VALUE
        assert 0.0 < math.exp(-95) < FLOAT32_MIN_NORMAL

        assert result["z_grid"][0][0] is None
        assert result["z_grid"][0][1] == 1.0
        assert result["z_grid"][0][2] is None
        assert result["bounds"]["z_min"] == 1.0
        assert result["bounds"]["z_max"] == 1.0
        assert result["metadata"]["finite_points"] == 2
        assert result["metadata"]["null_points"] == 4
        assert result["metadata"]["is_complete"] is False
        assert result["metadata"]["budget_exhausted"] is False
        assert result["metadata"]["stop_reasons"] == [
            "float32_out_of_range_masked_to_null"
        ]

    def test_float32_coordinate_collapse_and_out_of_range_bounds_rejected(self):
        with pytest.raises(ValueError, match="Float32"):
            self.engine.generate(
                "x + y",
                x_min=1.0,
                x_max=1.0 + 1e-10,
                y_min=-1.0,
                y_max=1.0,
                nx=3,
                ny=3,
            )

        with pytest.raises(ValueError, match="Float32"):
            self.engine.generate(
                "x + y",
                x_min=-1.0,
                x_max=1.0,
                y_min=0.0,
                y_max=1e-50,
                nx=3,
                ny=3,
            )

    @pytest.mark.parametrize(
        "bad_expr",
        [
            "",
            "   ",
            "z =",
            "x = y",
            "y = x^2",
            "z = x = y",
            "z = x + z",
            "x^2 + z",
            "t + x",
            "theta + y",
            "unknown + 1",
            "import os",
            "f(x, z) = x + y",
            "f(y, x) = x + y",
            "f(x, y, z) = x + y",
            "F(x,y,z) = x + y",
            "g(x, y) = x + y",
            "f(x) = x + y",
            "f(x, y) == x + y",
            "= x + y",
            "f(x, y) =",
            "z(x, y) = x + y",
            "2z = x + y",
        ],
    )
    def test_invalid_expressions_and_z_on_rhs_rejected(self, bad_expr):
        with pytest.raises(ValueError):
            self.engine.generate(bad_expr, -1, 1, -1, 1, 3, 3)

    @pytest.mark.parametrize(
        "nx, ny",
        [
            (True, 3),
            (3, False),
            (2.5, 3),
            (3, 2.5),
            (1, 3),
            (3, 1),
            (0, 3),
            (-2, 3),
            (500, 500),
        ],
    )
    def test_invalid_dimensions_and_grid_cap_rejected(self, nx, ny):
        with pytest.raises(ValueError):
            self.engine.generate("x + y", -1, 1, -1, 1, nx, ny)

    def test_exact_100k_grid_cap_allowed(self):
        # 250 * 400 = 100,000 exact cap
        result = self.engine.generate("x + y", -1, 1, -1, 1, nx=250, ny=400)
        assert result["metadata"]["evaluations_used"] == 100_000
        assert result["metadata"]["finite_points"] == 100_000
        assert result["metadata"]["null_points"] == 0
        assert result["metadata"]["is_complete"] is True

    @pytest.mark.parametrize(
        "x_min, x_max, y_min, y_max",
        [
            (2.0, 2.0, -1.0, 1.0),
            (5.0, 1.0, -1.0, 1.0),
            (-1.0, 1.0, 3.0, 3.0),
            (-1.0, 1.0, 4.0, 0.0),
            (True, 1.0, -1.0, 1.0),
            (-1.0, False, -1.0, 1.0),
            ("-1", 1.0, -1.0, 1.0),
            (None, 1.0, -1.0, 1.0),
            (float("nan"), 1.0, -1.0, 1.0),
            (-1.0, float("inf"), -1.0, 1.0),
            (float("-inf"), 1.0, -1.0, 1.0),
        ],
    )
    def test_invalid_bounds_and_order_rejected(self, x_min, x_max, y_min, y_max):
        with pytest.raises(ValueError):
            self.engine.generate("x + y", x_min, x_max, y_min, y_max, 3, 3)

    def test_equation_length_ast_depth_and_node_count_limits(self):
        too_long = "x + " + ("1+" * 260) + "1"
        with pytest.raises(ValueError, match="length"):
            self.engine.generate(too_long, -1, 1, -1, 1, 3, 3)

        too_deep = "sin(" * 70 + "x" + ")" * 70
        assert len(too_deep) <= 500
        with pytest.raises(ValueError, match="depth"):
            self.engine.generate(too_deep, -1, 1, -1, 1, 3, 3)

        # > 250 AST nodes with shallow depth (<= 64) and length <= 500
        too_many_nodes = "+".join(["(x+x+x+x+x+x+x+x+x+x)"] * 16)
        assert len(too_many_nodes) <= 500
        with pytest.raises(ValueError, match="complexity"):
            self.engine.generate(too_many_nodes, -1, 1, -1, 1, 3, 3)

    def test_negative_float32_overflow_and_underflow_masked(self):
        result = self.engine.generate(
            "-exp(-95 * x)",
            x_min=-1,
            x_max=1,
            y_min=-1,
            y_max=1,
            nx=3,
            ny=2,
        )
        assert result["z_grid"][0][0] is None
        assert result["z_grid"][0][1] == -1.0
        assert result["z_grid"][0][2] is None
        assert result["bounds"]["z_min"] == -1.0
        assert result["bounds"]["z_max"] == -1.0
        assert result["metadata"]["finite_points"] == 2
        assert result["metadata"]["null_points"] == 4
        assert result["metadata"]["is_complete"] is False
        assert result["metadata"]["budget_exhausted"] is False
        assert result["metadata"]["stop_reasons"] == [
            "float32_out_of_range_masked_to_null"
        ]

    def test_mid_grid_float32_coordinate_collapse_rejected(self):
        # Endpoints are distinct in Float32, but 100 steps collapse adjacent Float32 values
        with pytest.raises(ValueError, match="collapse"):
            self.engine.generate(
                "x + y",
                x_min=1.0,
                x_max=1.0 + 1e-6,
                y_min=-1.0,
                y_max=1.0,
                nx=100,
                ny=3,
            )

    @pytest.mark.parametrize(
        "nx, ny",
        [(None, 3), (3, None), ("3", 3), (3, "3")],
    )
    def test_none_and_string_dimensions_rejected(self, nx, ny):
        with pytest.raises(ValueError):
            self.engine.generate("x + y", -1, 1, -1, 1, nx, ny)

    def test_negative_zero_normalized_across_axes_bounds_and_z_grid(self):
        result = self.engine.generate(
            "-0 * x + 0 * y",
            x_min=-0.0,
            x_max=1.0,
            y_min=-1.0,
            y_max=-0.0,
            nx=3,
            ny=3,
        )
        assert math.copysign(1.0, result["bounds"]["x_min"]) == 1.0
        assert math.copysign(1.0, result["bounds"]["y_max"]) == 1.0
        assert math.copysign(1.0, result["x_values"][0]) == 1.0
        assert math.copysign(1.0, result["y_values"][-1]) == 1.0
        for row in result["z_grid"]:
            for cell in row:
                assert cell == 0.0
                assert math.copysign(1.0, cell) == 1.0
