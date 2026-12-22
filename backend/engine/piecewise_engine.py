import ast
import copy
import math
import re
from dataclasses import dataclass

import sympy as sp

from engine.equation_engine import (
    SYMPY_SOLVER_ERRORS,
    EquationEngine,
    equation_engine,
)

MAX_PIECES = 20
MAX_PIECE_EXPRESSION_LENGTH = 500
MAX_PIECEWISE_TOTAL_POINTS = 50_000


@dataclass(frozen=True)
class ParsedInterval:
    lower: float
    lower_inclusive: bool
    upper: float
    upper_inclusive: bool
    is_point: bool = False
    symbolic_lower: sp.Basic | None = None
    symbolic_upper: sp.Basic | None = None


class PieceConditionParser:
    """
    Safe parser for single-variable interval conditions in `x`, such as:
    - `x < 0`, `x <= 0`, `x > 3`, `x >= 3`, `x = 2`, `x == 2`
    - `0 <= x < 3`, `0 < x <= 3`, `3 > x >= 0`
    """

    _RELATIONAL_PATTERN = re.compile(r"(<=|>=|==|<|>|=)")

    def __init__(self, base_engine: EquationEngine = equation_engine):
        self.base_engine = base_engine

    def _evaluate_bound(self, raw_bound: str) -> tuple[float, sp.Basic]:
        text = raw_bound.strip()
        if not text:
            raise ValueError("Condition bound cannot be empty")
        node = self.base_engine.parse_equation(text)
        if self._contains_x(node):
            raise ValueError("Condition bounds must be constant (cannot depend on x)")
        value = self.base_engine.safe_evaluate(node, 0.0)
        if value is None or not math.isfinite(float(value)):
            raise ValueError(f"Condition bound '{text}' must be finite")
        sym_val = self.base_engine.convert_to_sympy(node)
        return float(value), sym_val

    @staticmethod
    def _contains_x(node: ast.AST) -> bool:
        for sub in ast.walk(node):
            if isinstance(sub, ast.Name) and sub.id == "x":
                return True
        return False

    @staticmethod
    def _is_x_token(token: str) -> bool:
        return token.strip() == "x"

    def parse(self, condition: str) -> ParsedInterval:
        if not isinstance(condition, str) or not condition.strip():
            raise ValueError("Piece condition cannot be empty")

        parts = [p.strip() for p in self._RELATIONAL_PATTERN.split(condition.strip())]
        # Expect either [lhs, op, rhs] (3 parts) or [left, op1, mid, op2, right] (5 parts)
        if len(parts) == 3:
            lhs, op, rhs = parts
            if self._is_x_token(lhs) and not self._is_x_token(rhs):
                bound, sym_bound = self._evaluate_bound(rhs)
                return self._from_x_op_bound(op, bound, sym_bound)
            if self._is_x_token(rhs) and not self._is_x_token(lhs):
                bound, sym_bound = self._evaluate_bound(lhs)
                flipped = {
                    "<": ">",
                    "<=": ">=",
                    ">": "<",
                    ">=": "<=",
                    "=": "=",
                    "==": "==",
                }[op]
                return self._from_x_op_bound(flipped, bound, sym_bound)
            raise ValueError(
                f"Invalid condition '{condition}': expected comparison with x"
            )

        if len(parts) == 5:
            left, op1, mid, op2, right = parts
            if not self._is_x_token(mid):
                raise ValueError(
                    f"Invalid chained condition '{condition}': middle term must be x"
                )
            if op1 in ("=", "==") or op2 in ("=", "=="):
                raise ValueError(
                    f"Invalid chained condition '{condition}': equality not allowed in chained interval"
                )
            b1, sym_b1 = self._evaluate_bound(left)
            b2, sym_b2 = self._evaluate_bound(right)

            # Ascending: b1 (<|<=) x (<|<=) b2
            if op1 in ("<", "<=") and op2 in ("<", "<="):
                lower, lower_inc, sym_lower = b1, (op1 == "<="), sym_b1
                upper, upper_inc, sym_upper = b2, (op2 == "<="), sym_b2
            # Descending: b1 (>|>=) x (>|>=) b2
            elif op1 in (">", ">=") and op2 in (">", ">="):
                lower, lower_inc, sym_lower = b2, (op2 == ">="), sym_b2
                upper, upper_inc, sym_upper = b1, (op1 == ">="), sym_b1
            else:
                raise ValueError(
                    f"Invalid chained condition '{condition}': inconsistent inequality directions"
                )

            if lower > upper:
                raise ValueError(
                    f"Invalid interval '{condition}': lower bound exceeds upper bound"
                )
            if lower == upper and not (lower_inc and upper_inc):
                raise ValueError(
                    f"Invalid interval '{condition}': empty interval at x = {lower}"
                )
            return ParsedInterval(
                lower=lower,
                lower_inclusive=lower_inc,
                upper=upper,
                upper_inclusive=upper_inc,
                is_point=(lower == upper and lower_inc and upper_inc),
                symbolic_lower=sym_lower,
                symbolic_upper=sym_upper,
            )

        raise ValueError(f"Unsupported condition syntax: '{condition}'")

    @staticmethod
    def _from_x_op_bound(
        op: str,
        bound: float,
        sym_bound: sp.Basic | None = None,
    ) -> ParsedInterval:
        if op == "<":
            return ParsedInterval(
                -math.inf, False, bound, False, symbolic_upper=sym_bound
            )
        if op == "<=":
            return ParsedInterval(
                -math.inf, False, bound, True, symbolic_upper=sym_bound
            )
        if op == ">":
            return ParsedInterval(
                bound, False, math.inf, False, symbolic_lower=sym_bound
            )
        if op == ">=":
            return ParsedInterval(
                bound, True, math.inf, False, symbolic_lower=sym_bound
            )
        if op in ("=", "=="):
            return ParsedInterval(
                bound,
                True,
                bound,
                True,
                is_point=True,
                symbolic_lower=sym_bound,
                symbolic_upper=sym_bound,
            )
        raise ValueError(f"Unsupported operator '{op}'")


def _canonicalize_bound_coords(intervals: list[ParsedInterval]) -> dict[tuple[int, str], float]:
    """
    Map each finite endpoint `(piece_idx, 'lower' | 'upper')` to a canonical
    float coordinate so symbolically equivalent bounds (e.g. `pi` vs `2*pi/2`)
    that differ by rounding share the exact same sweep-line coordinate.
    """
    entries: list[tuple[int, str, float, sp.Basic | None]] = []
    for idx, iv in enumerate(intervals):
        if iv.lower > -math.inf:
            entries.append((idx, "lower", iv.lower, iv.symbolic_lower))
        if iv.upper < math.inf:
            entries.append((idx, "upper", iv.upper, iv.symbolic_upper))

    canonical: dict[tuple[int, str], float] = {}
    groups: list[tuple[float, sp.Basic | None]] = []

    for idx, side, num_val, sym_val in entries:
        matched_coord: float | None = None
        for rep_num, rep_sym in groups:
            if num_val == rep_num:
                matched_coord = rep_num
                break
            tol = 8.0 * math.ulp(max(1.0, abs(num_val), abs(rep_num)))
            if (
                abs(num_val - rep_num) <= tol
                and sym_val is not None
                and rep_sym is not None
            ):
                try:
                    if sp.simplify(sym_val - rep_sym) == 0:
                        matched_coord = rep_num
                        break
                except SYMPY_SOLVER_ERRORS:
                    pass
        if matched_coord is None:
            groups.append((num_val, sym_val))
            matched_coord = num_val
        canonical[(idx, side)] = matched_coord

    return canonical


def validate_no_overlaps(intervals: list[ParsedInterval]) -> None:
    """
    Sweep-line interval overlap validation.

    Event priority at coordinate `x`:
      0: END_EXCLUSIVE   (closes `(a, x)` before anything starts at `x`)
      1: START_INCLUSIVE (opens `[x, b)` / `[x, x]` while `<= x` ends are active)
      2: END_INCLUSIVE   (closes `(a, x]` / `[x, x]` before `(x, b)` opens)
      3: START_EXCLUSIVE (opens `(x, b)` after all `<= x` intervals close)
    """
    canonical_coords = _canonicalize_bound_coords(intervals)
    events: list[tuple[float, int, int]] = []
    for idx, interval in enumerate(intervals):
        if interval.lower > -math.inf:
            start_kind = 1 if interval.lower_inclusive else 3
            events.append((canonical_coords[(idx, "lower")], start_kind, idx))
        if interval.upper < math.inf:
            end_kind = 2 if interval.upper_inclusive else 0
            events.append((canonical_coords[(idx, "upper")], end_kind, idx))

    # Any interval with lower == -math.inf is already active at -inf.
    active: set[int] = {
        idx for idx, iv in enumerate(intervals) if iv.lower == -math.inf
    }
    if len(active) > 1:
        pair = sorted(active)[:2]
        raise ValueError(
            f"Overlapping piecewise conditions on (-oo, ...): pieces {pair[0] + 1} and {pair[1] + 1}"
        )

    events.sort(key=lambda item: (item[0], item[1], item[2]))

    for coord, kind, idx in events:
        if kind in (1, 3):
            if active:
                other = min(active)
                raise ValueError(
                    f"Overlapping piecewise conditions at x = {coord}: pieces {other + 1} and {idx + 1}"
                )
            active.add(idx)
        else:
            active.discard(idx)


class PiecewiseEngine:
    """
    Engine for piecewise functions `f(x) = f_i(x)` on disjoint intervals.

    Reuses EquationEngine and DomainAnalyzer per branch while preserving open
    and closed endpoint markers and preventing artificial connections across
    separate pieces or discontinuities.
    """

    def __init__(self, base_engine: EquationEngine = equation_engine):
        self.base_engine = base_engine
        self.condition_parser = PieceConditionParser(base_engine)

    @staticmethod
    def _clean_piece_expression(expression: str) -> str:
        if not isinstance(expression, str) or not expression.strip():
            raise ValueError("Piece expression cannot be empty")
        if len(expression) > MAX_PIECE_EXPRESSION_LENGTH:
            raise ValueError(
                f"Piece expression exceeds maximum length of {MAX_PIECE_EXPRESSION_LENGTH} characters"
            )
        cleaned = expression.strip()
        cleaned = re.sub(r"^(?:[fFgGhH]\(\s*x\s*\)|[yY])\s*=", "", cleaned).strip()
        if not cleaned:
            raise ValueError("Piece expression cannot be empty")
        return cleaned

    @staticmethod
    def _to_sympy_point(value: float) -> sp.Basic:
        if value == int(value):
            return sp.Integer(int(value))
        return sp.nsimplify(value, rational=True, tolerance=1e-12)

    def _compute_open_endpoint_limit(
        self,
        expr_sym: sp.Expr,
        boundary_x: float,
        direction: str,
        sym_target: sp.Basic | None = None,
    ) -> tuple[str, float | None]:
        """
        Compute one-sided limit at an open condition boundary.
        Returns `(status, y_or_none)` where `status` is:
        - `"finite"`: proven finite real limit `y_or_none`
        - `"infinite"`: pole (`oo`, `-oo`, `zoo`)
        - `"non_real"`: proven non-real limit (e.g. imaginary sqrt)
        - `"unresolved"`: oscillatory (`AccumBounds`) or solver error
        """
        target = sym_target if sym_target is not None else self._to_sympy_point(boundary_x)
        x_sym = self.base_engine.domain_analyzer.x_symbol
        try:
            lim = sp.limit(expr_sym, x_sym, target, direction)
        except (*SYMPY_SOLVER_ERRORS, RuntimeError):
            return "unresolved", None

        if isinstance(lim, sp.AccumBounds):
            return "unresolved", None
        if lim in (sp.oo, -sp.oo, sp.zoo) or getattr(lim, "is_infinite", False):
            return "infinite", None
        if lim.has(sp.oo, -sp.oo, sp.zoo, sp.nan):
            return "unresolved", None
        if lim.has(sp.I) or getattr(lim, "is_real", None) is False:
            return "non_real", None

        try:
            val = float(sp.N(lim))
            if math.isfinite(val):
                return "finite", val
        except (*SYMPY_SOLVER_ERRORS, OverflowError, TypeError):
            pass
        return "unresolved", None

    @staticmethod
    def _clip_to_viewport(
        interval: ParsedInterval,
        x_min: float,
        x_max: float,
    ) -> tuple[float, bool, float, bool, bool, bool] | None:
        """
        Clip `interval` to `[x_min, x_max]`.
        Returns `(start, left_inc, end, right_inc, is_cond_start, is_cond_end)`
        or `None` if completely outside `[x_min, x_max]`.
        """
        if interval.upper < x_min or interval.lower > x_max:
            return None
        if interval.upper == x_min and not interval.upper_inclusive:
            return None
        if interval.lower == x_max and not interval.lower_inclusive:
            return None

        if interval.lower > x_min:
            start = interval.lower
            left_inc = interval.lower_inclusive
            is_cond_start = True
        elif interval.lower == x_min:
            start = x_min
            left_inc = interval.lower_inclusive
            is_cond_start = True
        else:
            start = x_min
            left_inc = True
            is_cond_start = False

        if interval.upper < x_max:
            end = interval.upper
            right_inc = interval.upper_inclusive
            is_cond_end = True
        elif interval.upper == x_max:
            end = x_max
            right_inc = interval.upper_inclusive
            is_cond_end = True
        else:
            end = x_max
            right_inc = True
            is_cond_end = False

        if start > end or (start == end and not (left_inc and right_inc)):
            return None

        return start, left_inc, end, right_inc, is_cond_start, is_cond_end

    @staticmethod
    def _matches_endpoint(coord: dict, target_x: float) -> bool:
        tol = 4.0 * math.ulp(max(1.0, abs(target_x)))
        return abs(coord["x"] - target_x) <= tol

    @classmethod
    def _set_endpoint_coordinate(
        cls,
        coords: list[dict],
        target_x: float,
        target_y: float | None,
        at_start: bool,
        max_points: int | None = None,
    ) -> bool:
        if coords:
            idx = 0 if at_start else -1
            if cls._matches_endpoint(coords[idx], target_x):
                coords[idx]["x"] = float(target_x)
                coords[idx]["y"] = None if target_y is None else float(target_y)
                return True
        if max_points is not None and len(coords) >= max_points:
            return False
        point = {
            "x": float(target_x),
            "y": None if target_y is None else float(target_y),
        }
        if at_start:
            coords.insert(0, point)
        else:
            coords.append(point)
        return True

    def generate(
        self,
        pieces: list[dict],
        x_min: float = -10.0,
        x_max: float = 10.0,
        samples: int = 500,
        adaptive: bool = False,
        max_total_points: int | None = None,
    ) -> dict:
        """
        Generate coordinates, open/closed endpoint markers, and discontinuity
        metadata for a piecewise function on `[x_min, x_max]`.

        `total_points` counts all returned curve sample coordinates plus any
        isolated point-interval endpoint markers.
        """
        if not isinstance(pieces, list) or len(pieces) == 0:
            raise ValueError("At least one piecewise branch is required")
        if len(pieces) > MAX_PIECES:
            raise ValueError(f"Piecewise function cannot exceed {MAX_PIECES} branches")
        if not math.isfinite(float(x_min)) or not math.isfinite(float(x_max)):
            raise ValueError("x_min and x_max must be finite")
        if x_min >= x_max:
            raise ValueError("x_min must be smaller than x_max")
        if isinstance(samples, bool) or not isinstance(samples, int):
            raise ValueError("Samples must be an integer")
        if samples < 2 or samples > 10000:
            raise ValueError("Samples must be between 2 and 10000")

        if max_total_points is None:
            effective_max_total_points = MAX_PIECEWISE_TOTAL_POINTS
        elif (
            isinstance(max_total_points, bool)
            or not isinstance(max_total_points, int)
            or max_total_points < 1
        ):
            raise ValueError("max_total_points must be a positive integer")
        else:
            effective_max_total_points = max_total_points

        x_min_f = float(x_min)
        x_max_f = float(x_max)

        parsed_pieces: list[tuple[str, str, str, ast.AST, ParsedInterval]] = []
        for item in pieces:
            if not isinstance(item, dict):
                raise ValueError("Each piece must specify expression and condition")
            raw_expr = item.get("expression", "")
            raw_cond = item.get("condition", "")
            clean_expr = self._clean_piece_expression(raw_expr)
            expr_ast = self.base_engine.parse_equation(clean_expr)
            parsed_cond = self.condition_parser.parse(raw_cond)
            parsed_pieces.append((raw_expr, raw_cond, clean_expr, expr_ast, parsed_cond))

        validate_no_overlaps([p[4] for p in parsed_pieces])

        piece_results: list[dict] = []
        total_points = 0
        all_complete = True
        point_cap_reached = False

        for raw_expr, raw_cond, clean_expr, expr_ast, parsed_cond in parsed_pieces:
            clipped = self._clip_to_viewport(parsed_cond, x_min_f, x_max_f)
            if clipped is None:
                piece_results.append({
                    "expression": raw_expr,
                    "condition": raw_cond,
                    "clipped_interval": None,
                    "coordinates": [],
                    "endpoints": [],
                    "discontinuities": [],
                    "is_complete": True,
                })
                continue

            start, left_inc, end, right_inc, is_cond_start, is_cond_end = clipped
            expr_sym = self.base_engine.convert_to_sympy(expr_ast)
            remaining_points = effective_max_total_points - total_points

            # Isolated point interval (e.g., x = 2)
            if start == end:
                y_val = self.base_engine.safe_evaluate(expr_ast, start)
                endpoints: list[dict] = []
                if y_val is not None and math.isfinite(y_val):
                    endpoints.append({
                        "x": float(start),
                        "y": float(y_val),
                        "included": True,
                        "kind": "closed",
                    })

                unrepresented_endpoints: list[dict] = []
                piece_complete = True
                if endpoints:
                    if remaining_points <= 0:
                        point_cap_reached = True
                        all_complete = False
                        piece_complete = False
                        unrepresented_endpoints.append({
                            "boundary": "point",
                            "x": float(start),
                        })
                    else:
                        total_points += len(endpoints)

                piece_results.append({
                    "expression": raw_expr,
                    "condition": raw_cond,
                    "clipped_interval": {
                        "start": float(start),
                        "end": float(end),
                        "left_included": True,
                        "right_included": True,
                    },
                    "coordinates": [],
                    "endpoints": endpoints,
                    "unrepresented_endpoints": unrepresented_endpoints,
                    "discontinuities": [],
                    "is_complete": piece_complete,
                })
                continue

            span_ratio = (end - start) / (x_max_f - x_min_f)
            desired_samples = max(2, min(10000, round(samples * span_ratio)))
            budget_capped_piece = False

            if remaining_points < 2:
                point_cap_reached = True
                budget_capped_piece = True
                analysis = self.base_engine.analyze_equation(
                    clean_expr, start, end, 2
                )
                coords = []
            else:
                sub_samples = min(desired_samples, remaining_points)
                if sub_samples < desired_samples:
                    point_cap_reached = True
                    budget_capped_piece = True

                analysis = self.base_engine.analyze_equation(
                    clean_expr, start, end, sub_samples
                )
                scoped_engine = copy.copy(self.base_engine)
                scoped_engine.MAX_COORDINATES = remaining_points
                adaptive_budget_hit = False

                def mark_adaptive_budget_hit() -> None:
                    nonlocal adaptive_budget_hit
                    adaptive_budget_hit = True

                coords = scoped_engine.generate_coordinates(
                    clean_expr,
                    start,
                    end,
                    sub_samples,
                    adaptive=adaptive,
                    on_budget_exhausted=mark_adaptive_budget_hit,
                )
                if len(coords) > remaining_points:
                    coords = coords[:remaining_points]
                    point_cap_reached = True
                    budget_capped_piece = True
                elif adaptive_budget_hit:
                    point_cap_reached = True
                    budget_capped_piece = True

                start_matches = (
                    is_cond_start
                    and bool(coords)
                    and self._matches_endpoint(coords[0], start)
                )
                end_matches = (
                    is_cond_end
                    and bool(coords)
                    and self._matches_endpoint(coords[-1], end)
                )
                start_extra = 1 if (is_cond_start and not start_matches) else 0
                end_extra = 1 if (is_cond_end and not end_matches) else 0

                if len(coords) + start_extra + end_extra > remaining_points:
                    need_start = 1 if is_cond_start else 0
                    need_end = 1 if is_cond_end else 0
                    interior_capacity = max(0, remaining_points - need_start - need_end)
                    interior_start = 1 if start_matches else 0
                    interior_end = len(coords) - (1 if end_matches else 0)
                    interior = coords[interior_start:interior_end]

                    if interior_capacity <= 0:
                        kept_interior: list[dict] = []
                    elif len(interior) <= interior_capacity:
                        kept_interior = interior
                    elif interior_capacity == 1:
                        kept_interior = [interior[len(interior) // 2]]
                    else:
                        last_idx = len(interior) - 1
                        kept_interior = [
                            interior[round(i * last_idx / (interior_capacity - 1))]
                            for i in range(interior_capacity)
                        ]

                    kept_start = [coords[0]] if start_matches else []
                    kept_end = [coords[-1]] if end_matches else []
                    coords = kept_start + kept_interior + kept_end
                    point_cap_reached = True
                    budget_capped_piece = True

            discontinuities = list(analysis["discontinuities"])
            piece_complete = bool(
                analysis["discontinuity_analysis"].get("is_complete", True)
            ) and not budget_capped_piece
            if analysis["domain"].get("status") == "unresolved":
                piece_complete = False

            endpoints = []
            unrepresented_endpoints: list[dict] = []
            boundary_specs = [
                ("start", start, is_cond_start, left_inc, "+", True, parsed_cond.symbolic_lower),
                ("end", end, is_cond_end, right_inc, "-", False, parsed_cond.symbolic_upper),
            ]
            for b_name, b_x, is_cond, is_inc, lim_dir, at_start, sym_bound in boundary_specs:
                if not is_cond:
                    continue

                if is_inc:
                    has_disc_at_b = any(
                        abs(d["x"] - b_x) <= 1e-6 for d in discontinuities
                    )
                    y_val = (
                        None
                        if has_disc_at_b
                        else self.base_engine.safe_evaluate(expr_ast, b_x)
                    )
                    if y_val is not None and math.isfinite(y_val):
                        endpoints.append({
                            "x": float(b_x),
                            "y": float(y_val),
                            "included": True,
                            "kind": "closed",
                        })
                        if not self._set_endpoint_coordinate(
                            coords, b_x, y_val, at_start, max_points=remaining_points
                        ):
                            point_cap_reached = True
                            piece_complete = False
                            unrepresented_endpoints.append({
                                "boundary": b_name,
                                "x": float(b_x),
                            })
                    else:
                        if not self._set_endpoint_coordinate(
                            coords, b_x, None, at_start, max_points=remaining_points
                        ):
                            point_cap_reached = True
                            piece_complete = False
                            unrepresented_endpoints.append({
                                "boundary": b_name,
                                "x": float(b_x),
                            })
                else:
                    lim_status, lim_val = self._compute_open_endpoint_limit(
                        expr_sym, b_x, lim_dir, sym_target=sym_bound
                    )
                    if lim_status == "finite" and lim_val is not None:
                        endpoints.append({
                            "x": float(b_x),
                            "y": float(lim_val),
                            "included": False,
                            "kind": "open",
                        })
                        if not self._set_endpoint_coordinate(
                            coords, b_x, lim_val, at_start, max_points=remaining_points
                        ):
                            point_cap_reached = True
                            piece_complete = False
                            unrepresented_endpoints.append({
                                "boundary": b_name,
                                "x": float(b_x),
                            })
                    elif lim_status == "infinite":
                        if not any(abs(d["x"] - b_x) <= 1e-6 for d in discontinuities):
                            discontinuities.append({
                                "x": float(b_x),
                                "type": "vertical_asymptote",
                            })
                        if not self._set_endpoint_coordinate(
                            coords, b_x, None, at_start, max_points=remaining_points
                        ):
                            point_cap_reached = True
                            piece_complete = False
                            unrepresented_endpoints.append({
                                "boundary": b_name,
                                "x": float(b_x),
                            })
                    elif lim_status == "non_real":
                        if not self._set_endpoint_coordinate(
                            coords, b_x, None, at_start, max_points=remaining_points
                        ):
                            point_cap_reached = True
                            piece_complete = False
                            unrepresented_endpoints.append({
                                "boundary": b_name,
                                "x": float(b_x),
                            })
                    else:
                        piece_complete = False
                        if not self._set_endpoint_coordinate(
                            coords, b_x, None, at_start, max_points=remaining_points
                        ):
                            point_cap_reached = True
                            piece_complete = False
                            unrepresented_endpoints.append({
                                "boundary": b_name,
                                "x": float(b_x),
                            })

            if not piece_complete:
                all_complete = False

            total_points += len(coords)
            piece_results.append({
                "expression": raw_expr,
                "condition": raw_cond,
                "clipped_interval": {
                    "start": float(start),
                    "end": float(end),
                    "left_included": left_inc,
                    "right_included": right_inc,
                },
                "coordinates": coords,
                "endpoints": endpoints,
                "unrepresented_endpoints": unrepresented_endpoints,
                "discontinuities": discontinuities,
                "is_complete": piece_complete,
            })

        return {
            "interval": {"x_min": x_min_f, "x_max": x_max_f},
            "pieces": piece_results,
            "total_points": total_points,
            "metadata": {
                "is_complete": all_complete and not point_cap_reached,
                "piece_count": len(piece_results),
                "point_budget_exhausted": point_cap_reached,
                "max_total_points": effective_max_total_points,
            },
        }


piecewise_engine = PiecewiseEngine()
