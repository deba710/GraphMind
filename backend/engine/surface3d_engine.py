import ast
import math
import re

import numpy as np

from engine.implicit_engine import (
    MAX_IMPLICIT_EQUATION_LENGTH,
    ImplicitExpressionParser,
    ImplicitVectorEvaluator,
)

MAX_SURFACE3D_POINTS = 100_000
DEFAULT_SURFACE3D_NX = 61
DEFAULT_SURFACE3D_NY = 61

FLOAT32_MIN_NORMAL = float(np.finfo(np.float32).tiny)
FLOAT32_MAX_VALUE = float(np.finfo(np.float32).max)

_EXPLICIT_LHS_PATTERN = re.compile(
    r"^(?:[zZ]|[fF]\s*\(\s*x\s*,\s*y\s*\))$"
)


class Surface3DEngine:
    """
    Pure mathematical engine for explicit 3D surfaces `z = f(x, y)`.

    Reuses ImplicitExpressionParser and ImplicitVectorEvaluator for safe
    2-variable parsing and vectorized NumPy evaluation, producing a
    renderer-independent, right-handed Z-up grid contract.
    """

    MAX_POINTS = MAX_SURFACE3D_POINTS
    DEFAULT_NX = DEFAULT_SURFACE3D_NX
    DEFAULT_NY = DEFAULT_SURFACE3D_NY

    def __init__(self) -> None:
        self._parser = ImplicitExpressionParser(
            max_length=MAX_IMPLICIT_EQUATION_LENGTH
        )
        self._evaluator = ImplicitVectorEvaluator()

    @staticmethod
    def _is_float32_normal_or_zero(value: float) -> bool:
        if not math.isfinite(value):
            return False
        if value == 0.0:
            return True
        abs_val = abs(value)
        if abs_val < FLOAT32_MIN_NORMAL or abs_val > FLOAT32_MAX_VALUE:
            return False
        return bool(np.isfinite(np.float32(value)))

    @staticmethod
    def _validate_dimension(value: object, name: str) -> int:
        if isinstance(value, bool) or not isinstance(value, int):
            raise ValueError(f"{name} must be an integer >= 2")
        if value < 2:
            raise ValueError(f"{name} must be an integer >= 2")
        return value

    @staticmethod
    def _normalize_zero(value: float) -> float:
        return 0.0 if value == 0.0 else value

    @classmethod
    def _validate_bound(cls, value: object, name: str) -> float:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise ValueError(f"{name} must be a finite number")
        fval = cls._normalize_zero(float(value))
        if not cls._is_float32_normal_or_zero(fval):
            raise ValueError(
                f"{name} must be a finite normal Float32 value (or zero)"
            )
        return fval

    def parse_expression(self, expression: str) -> tuple[ast.AST, str]:
        """
        Parse an explicit surface expression (`f(x, y)`, `z = f(x, y)`,
        `Z = f(x, y)`, `f(x, y) = ...`, or `F(x, y) = ...`) into a validated
        AST and normalized RHS string.
        """
        if not isinstance(expression, str) or not expression.strip():
            raise ValueError("Expression cannot be empty")
        if len(expression) > self._parser.max_length:
            raise ValueError(
                f"Equation exceeds maximum length of {self._parser.max_length} characters"
            )

        cleaned = expression.strip()
        if "=" in cleaned:
            parts = cleaned.split("=")
            if len(parts) != 2:
                raise ValueError(
                    "Explicit 3D equation cannot contain multiple '=' operators"
                )
            lhs_raw, rhs_raw = parts[0].strip(), parts[1].strip()
            if not _EXPLICIT_LHS_PATTERN.fullmatch(lhs_raw):
                raise ValueError(
                    "Explicit 3D equation must have 'z' or 'f(x, y)' on the left-hand side"
                )
            if not rhs_raw:
                raise ValueError("Expression right-hand side cannot be empty")
            rhs = rhs_raw
        else:
            rhs = cleaned

        normalized_rhs = self._parser.add_implicit_multiplication(rhs)
        try:
            tree = ast.parse(normalized_rhs, mode="eval")
        except (SyntaxError, ValueError) as error:
            raise ValueError("Invalid equation syntax") from error
        self._parser.validate_expression(tree.body)
        return tree.body, normalized_rhs

    @classmethod
    def _build_coordinate_axis(
        cls,
        min_val: float,
        max_val: float,
        count: int,
        axis_name: str,
    ) -> np.ndarray:
        coords = np.linspace(min_val, max_val, count, dtype=np.float64)
        for val in coords:
            if not cls._is_float32_normal_or_zero(float(val)):
                raise ValueError(
                    f"{axis_name}_values contain values outside finite normal Float32 range (or zero)"
                )
        f32_coords = coords.astype(np.float32)
        if np.any(np.diff(f32_coords) <= 0):
            raise ValueError(
                f"{axis_name}_values collapse or invert in Float32 precision"
            )
        return coords

    def generate(
        self,
        expression: str,
        x_min: float = -5.0,
        x_max: float = 5.0,
        y_min: float = -5.0,
        y_max: float = 5.0,
        nx: int = DEFAULT_SURFACE3D_NX,
        ny: int = DEFAULT_SURFACE3D_NY,
    ) -> dict:
        """
        Evaluate `z = f(x, y)` on an `nx x ny` uniform grid and return a
        renderer-independent explicit 3D surface dictionary.
        """
        nx_int = self._validate_dimension(nx, "nx")
        ny_int = self._validate_dimension(ny, "ny")
        total_points = nx_int * ny_int
        if total_points > self.MAX_POINTS:
            raise ValueError(
                f"Grid size nx * ny ({total_points}) exceeds maximum of {self.MAX_POINTS} points"
            )

        x_min_f = self._validate_bound(x_min, "x_min")
        x_max_f = self._validate_bound(x_max, "x_max")
        y_min_f = self._validate_bound(y_min, "y_min")
        y_max_f = self._validate_bound(y_max, "y_max")

        if x_min_f >= x_max_f:
            raise ValueError("x_min must be strictly less than x_max")
        if y_min_f >= y_max_f:
            raise ValueError("y_min must be strictly less than y_max")

        ast_node, normalized_rhs = self.parse_expression(expression)

        x_arr = self._build_coordinate_axis(x_min_f, x_max_f, nx_int, "x")
        y_arr = self._build_coordinate_axis(y_min_f, y_max_f, ny_int, "y")

        # Broadcast (1, nx) x (ny, 1) -> z_grid[row_y][col_x] of shape (ny, nx)
        raw_grid = self._evaluator.evaluate(
            ast_node,
            x_arr.reshape(1, nx_int),
            y_arr.reshape(ny_int, 1),
        )

        # Distinguish mathematically undefined/non-finite evaluations from
        # finite float64 values outside the frontend Float32 normal-or-zero range.
        finite_mask = np.isfinite(raw_grid)
        abs_grid = np.abs(np.where(finite_mask, raw_grid, 0.0))
        float32_valid_mask = finite_mask & (
            (raw_grid == 0.0)
            | ((abs_grid >= FLOAT32_MIN_NORMAL) & (abs_grid <= FLOAT32_MAX_VALUE))
        )
        float32_out_of_range_mask = finite_mask & ~float32_valid_mask

        has_float32_out_of_range = bool(np.any(float32_out_of_range_mask))

        z_grid: list[list[float | None]] = []
        finite_points = 0
        null_points = 0
        z_min: float | None = None
        z_max: float | None = None

        for row_y in range(ny_int):
            row_out: list[float | None] = []
            for col_x in range(nx_int):
                if not bool(float32_valid_mask[row_y, col_x]):
                    row_out.append(None)
                    null_points += 1
                else:
                    val = self._normalize_zero(float(raw_grid[row_y, col_x]))
                    row_out.append(val)
                    finite_points += 1
                    if z_min is None or val < z_min:
                        z_min = val
                    if z_max is None or val > z_max:
                        z_max = val
            z_grid.append(row_out)

        # Metadata semantics:
        # - `is_complete` is True only when every requested sample is represented
        #   in the returned renderable grid.
        # - When finite float64 evaluations are masked to None because they fall
        #   outside the frontend Float32 normal-or-zero range, `is_complete` is
        #   False while `budget_exhausted` remains False (since all grid
        #   evaluations completed within budget).
        stop_reasons: list[str] = []
        if has_float32_out_of_range:
            stop_reasons.append("float32_out_of_range_masked_to_null")

        x_values = [self._normalize_zero(float(v)) for v in x_arr]
        y_values = [self._normalize_zero(float(v)) for v in y_arr]

        return {
            "schema_version": "1.0",
            "success": True,
            "coordinate_system": "z_up_right_handed",
            "expression": expression.strip(),
            "normalized_expression": normalized_rhs,
            "bounds": {
                "x_min": x_values[0],
                "x_max": x_values[-1],
                "y_min": y_values[0],
                "y_max": y_values[-1],
                "z_min": z_min,
                "z_max": z_max,
            },
            "nx": nx_int,
            "ny": ny_int,
            "x_values": x_values,
            "y_values": y_values,
            "z_grid": z_grid,
            "metadata": {
                "method": "uniform_grid",
                "evaluations_used": total_points,
                "max_evaluations": self.MAX_POINTS,
                "finite_points": finite_points,
                "null_points": null_points,
                "is_complete": not has_float32_out_of_range,
                "budget_exhausted": False,
                "stop_reasons": stop_reasons,
            },
        }


surface3d_engine = Surface3DEngine()
