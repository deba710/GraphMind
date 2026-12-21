import ast
import math
import re
from dataclasses import dataclass
from typing import Literal

import numpy as np

from engine.equation_engine import EquationEngine, equation_engine
from engine.implicit_engine import (
    MAX_IMPLICIT_EQUATION_LENGTH,
    ImplicitEngine,
    ImplicitExpressionParser,
    ImplicitVectorEvaluator,
    implicit_engine,
)

InequalityOp = Literal["<", "<=", ">", ">="]


@dataclass(frozen=True)
class ParsedInequality:
    raw: str
    lhs_raw: str
    rhs_raw: str
    operator: InequalityOp
    strict: bool
    f_ast: ast.AST
    g_ast: ast.AST
    normalized_equation: str
    explicit_1d: tuple[str, Literal["above", "below"]] | None = None


class InequalityParser:
    """
    Safe parser for 1D and 2D relational inequalities (`<`, `<=`, `>`, `>=`).

    Normalizes every inequality `LHS <op> RHS` into:
      F(x, y) = LHS - RHS
      G(x, y) = +(LHS - RHS) for > / >=, or -(LHS - RHS) for < / <=
    so the satisfied region is always G(x, y) > 0 (strict) or G(x, y) >= 0 (inclusive).
    """

    _RELATIONAL_PATTERN = re.compile(r"(<=|>=|==|<|>|=)")

    def __init__(self, max_length: int = MAX_IMPLICIT_EQUATION_LENGTH):
        self.max_length = max_length
        self.implicit_parser = ImplicitExpressionParser(max_length=max_length)

    @staticmethod
    def _contains_var(node: ast.AST, var_name: str) -> bool:
        for sub in ast.walk(node):
            if isinstance(sub, ast.Name) and sub.id == var_name:
                return True
        return False

    def parse(self, expression: str) -> ParsedInequality:
        if not isinstance(expression, str) or not expression.strip():
            raise ValueError("Inequality expression cannot be empty")
        if len(expression) > self.max_length:
            raise ValueError(
                f"Inequality exceeds maximum length of {self.max_length} characters"
            )

        parts = [p.strip() for p in self._RELATIONAL_PATTERN.split(expression.strip())]
        if len(parts) != 3:
            raise ValueError(
                "Inequality must contain exactly one relational operator (<, <=, >, >=)"
            )

        lhs_raw, op_raw, rhs_raw = parts
        if op_raw not in ("<", "<=", ">", ">="):
            raise ValueError(
                f"Unsupported relational operator '{op_raw}'; expected <, <=, >, or >="
            )
        if not lhs_raw or not rhs_raw:
            raise ValueError("Both sides of inequality must be non-empty")

        lhs_ast = self.implicit_parser._parse_single_side(lhs_raw)
        rhs_ast = self.implicit_parser._parse_single_side(rhs_raw)

        f_ast = ast.BinOp(left=lhs_ast, op=ast.Sub(), right=rhs_ast)
        strict = op_raw in ("<", ">")
        if op_raw in (">", ">="):
            g_ast = f_ast
        else:
            g_ast = ast.BinOp(left=rhs_ast, op=ast.Sub(), right=lhs_ast)

        explicit_1d: tuple[str, Literal["above", "below"]] | None = None
        if lhs_raw == "y" and not self._contains_var(rhs_ast, "y"):
            direction: Literal["above", "below"] = (
                "above" if op_raw in (">", ">=") else "below"
            )
            explicit_1d = (rhs_raw, direction)
        elif rhs_raw == "y" and not self._contains_var(lhs_ast, "y"):
            direction = "below" if op_raw in (">", ">=") else "above"
            explicit_1d = (lhs_raw, direction)

        return ParsedInequality(
            raw=expression,
            lhs_raw=lhs_raw,
            rhs_raw=rhs_raw,
            operator=op_raw,  # type: ignore[arg-type]
            strict=strict,
            f_ast=f_ast,
            g_ast=g_ast,
            normalized_equation=f"({lhs_raw}) - ({rhs_raw}) = 0",
            explicit_1d=explicit_1d,
        )


class InequalityBudget:
    """
    Request-wide resource budget covering region-grid evaluation, implicit
    contour extraction/refinement, cross-boundary splitting, and normal probes.
    """

    def __init__(
        self,
        max_evaluations: int = 250_000,
        max_segments: int = 50_000,
        max_points: int = 100_000,
        max_resolution: int = 200,
    ):
        self.max_evaluations = max_evaluations
        self.max_segments = max_segments
        self.max_points = max_points
        self.max_resolution = max_resolution

        self.evaluations_used = 0
        self.segment_count = 0
        self.point_count = 0
        self.rejected_candidates = 0
        self.uncertain_boundaries = 0
        self.uncertain_domain_boundaries = 0

        self.budget_exhausted = False
        self.contour_incomplete = False
        self.stop_reasons: set[str] = set()

    @property
    def is_complete(self) -> bool:
        return not (
            self.budget_exhausted
            or self.contour_incomplete
            or self.uncertain_boundaries > 0
            or self.uncertain_domain_boundaries > 0
        )

    def remaining_evaluations(self) -> int:
        return max(0, self.max_evaluations - self.evaluations_used)

    def remaining_segments(self) -> int:
        return max(0, self.max_segments - self.segment_count)

    def remaining_points(self) -> int:
        return max(0, self.max_points - self.point_count)

    def reserve_evaluations(self, count: int) -> bool:
        if count <= 0:
            return True
        if self.evaluations_used + count > self.max_evaluations:
            self.budget_exhausted = True
            self.stop_reasons.add("evaluation_budget_exhausted")
            return False
        self.evaluations_used += count
        return True

    def consume_evaluation(self, count: int = 1) -> bool:
        return self.reserve_evaluations(count)

    def absorb_implicit_result(self, result: dict) -> None:
        meta = result.get("metadata", {})
        self.evaluations_used += int(meta.get("evaluations_used", 0))
        self.segment_count += int(result.get("total_segments", 0))
        self.point_count += int(result.get("total_points", 0))
        self.rejected_candidates += int(meta.get("rejected_candidates", 0))
        if meta.get("budget_exhausted"):
            self.budget_exhausted = True
        if not meta.get("is_complete", True):
            self.contour_incomplete = True
        for reason in meta.get("stop_reasons", []):
            self.stop_reasons.add(reason)


class InequalityEngine:
    """
    Engine for 1D explicit, 2D implicit, and compound AND inequalities.

    Combines cell-centre region masking with ImplicitEngine zero-level
    contours, AST-based domain-exclusion extraction, cross-boundary bisection
    splitting, and multi-scale normal-offset active-boundary filtering.
    """

    DEFAULT_RESOLUTION = 120
    MIN_RESOLUTION = 20
    MAX_RESOLUTION = 200
    MAX_CONDITIONS = 10
    MAX_BISECTION_STEPS = 8

    def __init__(
        self,
        base_engine: EquationEngine = equation_engine,
        implicit: ImplicitEngine = implicit_engine,
    ):
        self.base_engine = base_engine
        self.implicit_engine = implicit
        self.parser = InequalityParser()
        self.evaluator = ImplicitVectorEvaluator()

    @staticmethod
    def _contains_xy(node: ast.AST) -> bool:
        for sub in ast.walk(node):
            if isinstance(sub, ast.Name) and sub.id in ("x", "y"):
                return True
        return False

    def _extract_domain_candidates(
        self,
        node: ast.AST,
    ) -> list[tuple[Literal["pole", "domain_boundary"], str]]:
        """
        Extract candidate domain-exclusion equations `C(x, y) = 0` from the
        validated AST independently of zero-level contours.
        """
        candidates: list[tuple[Literal["pole", "domain_boundary"], str]] = []
        seen: set[tuple[str, str]] = set()

        def add_cand(kind: Literal["pole", "domain_boundary"], sub_node: ast.AST, expr_override: str | None = None) -> None:
            if not self._contains_xy(sub_node):
                return
            expr_str = expr_override if expr_override is not None else ast.unparse(sub_node)
            key = (kind, expr_str)
            if key not in seen:
                seen.add(key)
                candidates.append(key)

        def unwrap_pos_power(sub_node: ast.AST) -> ast.AST:
            while (
                isinstance(sub_node, ast.BinOp)
                and isinstance(sub_node.op, ast.Pow)
                and isinstance(sub_node.right, ast.Constant)
                and isinstance(sub_node.right.value, (int, float))
                and sub_node.right.value > 0
            ):
                sub_node = sub_node.left
            return sub_node

        for sub in ast.walk(node):
            if isinstance(sub, ast.BinOp):
                if isinstance(sub.op, (ast.Div, ast.Mod)):
                    add_cand("pole", unwrap_pos_power(sub.right))
                elif isinstance(sub.op, ast.Pow):
                    if isinstance(sub.right, ast.UnaryOp) and isinstance(sub.right.op, ast.USub):
                        add_cand("pole", unwrap_pos_power(sub.left))
                    elif isinstance(sub.right, ast.Constant) and isinstance(sub.right.value, (int, float)):
                        if sub.right.value < 0:
                            add_cand("pole", unwrap_pos_power(sub.left))
                        elif not float(sub.right.value).is_integer():
                            add_cand("domain_boundary", unwrap_pos_power(sub.left))
            elif isinstance(sub, ast.Call) and isinstance(sub.func, ast.Name) and len(sub.args) == 1:
                fn = sub.func.id
                arg = sub.args[0]
                if fn == "log":
                    add_cand("pole", arg)
                elif fn == "sqrt":
                    add_cand("domain_boundary", arg)
                elif fn == "tan":
                    add_cand("pole", arg, expr_override=f"cos({ast.unparse(arg)})")

        return candidates

    @staticmethod
    def _satisfies_single(val: float, strict: bool) -> bool:
        if not math.isfinite(val):
            return False
        return val > 0.0 if strict else val >= 0.0

    def _satisfies_all(
        self,
        parsed: list[ParsedInequality],
        x_val: float,
        y_val: float,
        budget: InequalityBudget,
    ) -> tuple[bool, bool]:
        """
        Evaluate all inequalities at `(x_val, y_val)`.
        Returns `(all_finite_and_satisfied, any_non_finite)`.
        """
        any_non_finite = False
        for ineq in parsed:
            if not budget.consume_evaluation(1):
                return False, True
            val = float(self.evaluator.evaluate(ineq.g_ast, x_val, y_val))
            if not math.isfinite(val):
                any_non_finite = True
                return False, True
            if not self._satisfies_single(val, ineq.strict):
                return False, False
        return True, any_non_finite

    def _split_segment_at_crossings(
        self,
        p_a: tuple[float, float],
        p_b: tuple[float, float],
        other_ineqs: list[ParsedInequality],
        budget: InequalityBudget,
    ) -> list[tuple[tuple[float, float], tuple[float, float]]]:
        """
        Split segment `(p_a, p_b)` at sign-change crossings of `other_ineqs`
        using safeguarded bisection so trimmed boundaries meet cleanly at intersections.
        """
        split_ts: list[float] = [0.0, 1.0]
        xa, ya = p_a
        xb, yb = p_b

        for other in other_ineqs:
            if not budget.consume_evaluation(2):
                break
            fa = float(self.evaluator.evaluate(other.g_ast, xa, ya))
            fb = float(self.evaluator.evaluate(other.g_ast, xb, yb))
            if not (math.isfinite(fa) and math.isfinite(fb)):
                continue
            if (fa > 0.0 and fb < 0.0) or (fa < 0.0 and fb > 0.0):
                t_lo, t_hi = 0.0, 1.0
                f_lo = fa
                for _ in range(self.MAX_BISECTION_STEPS):
                    if not budget.consume_evaluation(1):
                        break
                    t_mid = 0.5 * (t_lo + t_hi)
                    xm = xa + t_mid * (xb - xa)
                    ym = ya + t_mid * (yb - ya)
                    fm = float(self.evaluator.evaluate(other.g_ast, xm, ym))
                    if not math.isfinite(fm):
                        break
                    if abs(fm) <= 1e-12:
                        t_lo = t_hi = t_mid
                        break
                    if (f_lo > 0.0 and fm <= 0.0) or (f_lo < 0.0 and fm >= 0.0):
                        t_hi = t_mid
                    else:
                        t_lo, f_lo = t_mid, fm
                split_ts.append(0.5 * (t_lo + t_hi))

        split_ts.sort()
        dedup_ts: list[float] = [split_ts[0]]
        for t_val in split_ts[1:]:
            if t_val - dedup_ts[-1] > 1e-7:
                dedup_ts.append(t_val)
        if dedup_ts[-1] < 1.0:
            dedup_ts[-1] = 1.0

        sub_segments: list[tuple[tuple[float, float], tuple[float, float]]] = []
        for idx in range(len(dedup_ts) - 1):
            t0, t1 = dedup_ts[idx], dedup_ts[idx + 1]
            q0 = (xa + t0 * (xb - xa), ya + t0 * (yb - ya))
            q1 = (xa + t1 * (xb - xa), ya + t1 * (yb - ya))
            sub_segments.append((q0, q1))
        return sub_segments

    def _filter_active_zero_polylines(
        self,
        polylines: list[list[list[float]]],
        owner: ParsedInequality,
        all_ineqs: list[ParsedInequality],
        h_step: float,
        budget: InequalityBudget,
    ) -> list[list[list[float]]]:
        """
        Trim zero-level polylines of `owner` to segments that actively bound
        the compound intersection region.
        """
        others = [ineq for ineq in all_ineqs if ineq is not owner]
        if not others:
            return polylines

        active_polylines: list[list[list[float]]] = []
        for line in polylines:
            current_chain: list[list[float]] = []
            for k in range(len(line) - 1):
                p_a = (float(line[k][0]), float(line[k][1]))
                p_b = (float(line[k + 1][0]), float(line[k + 1][1]))
                for q_a, q_b in self._split_segment_at_crossings(
                    p_a, p_b, others, budget
                ):
                    dx = q_b[0] - q_a[0]
                    dy = q_b[1] - q_a[1]
                    seg_len = math.hypot(dx, dy)
                    if seg_len <= 1e-12:
                        continue
                    nx, ny = -dy / seg_len, dx / seg_len
                    mx, my = 0.5 * (q_a[0] + q_b[0]), 0.5 * (q_a[1] + q_b[1])

                    scales = (
                        min(0.15 * h_step, 0.25 * seg_len),
                        min(0.03 * h_step, 0.05 * seg_len),
                        min(0.005 * h_step, 0.01 * seg_len),
                    )
                    classified = False
                    is_active = False
                    saw_non_finite = False

                    for eps in scales:
                        if eps <= 1e-15:
                            continue
                        p1_ok, p1_nf = self._satisfies_all(
                            all_ineqs, mx + eps * nx, my + eps * ny, budget
                        )
                        p2_ok, p2_nf = self._satisfies_all(
                            all_ineqs, mx - eps * nx, my - eps * ny, budget
                        )
                        if budget.budget_exhausted:
                            break
                        if p1_nf or p2_nf:
                            saw_non_finite = True
                        if p1_ok != p2_ok:
                            # One side is inside the compound region, the other is outside.
                            # Confirm owner actually flips across the boundary at this scale.
                            if not budget.consume_evaluation(2):
                                break
                            g1 = float(self.evaluator.evaluate(owner.g_ast, mx + eps * nx, my + eps * ny))
                            g2 = float(self.evaluator.evaluate(owner.g_ast, mx - eps * nx, my - eps * ny))
                            if math.isfinite(g1) and math.isfinite(g2) and (
                                self._satisfies_single(g1, owner.strict)
                                != self._satisfies_single(g2, owner.strict)
                            ):
                                classified = True
                                is_active = True
                                break
                        elif not p1_nf and not p2_nf:
                            classified = True
                            is_active = False
                            break

                    if not classified and saw_non_finite:
                        budget.uncertain_boundaries += 1
                        budget.stop_reasons.add("uncertain_zero_boundary")

                    if is_active:
                        if not current_chain:
                            current_chain.append([q_a[0], q_a[1]])
                        elif (
                            math.hypot(
                                current_chain[-1][0] - q_a[0],
                                current_chain[-1][1] - q_a[1],
                            )
                            > 1e-7
                        ):
                            if len(current_chain) >= 2:
                                active_polylines.append(current_chain)
                            current_chain = [[q_a[0], q_a[1]]]
                        current_chain.append([q_b[0], q_b[1]])
                    else:
                        if len(current_chain) >= 2:
                            active_polylines.append(current_chain)
                        current_chain = []

            if len(current_chain) >= 2:
                active_polylines.append(current_chain)

        return active_polylines

    def _filter_active_domain_polylines(
        self,
        polylines: list[list[list[float]]],
        raw_kind: Literal["pole", "domain_boundary"],
        cand_ast: ast.AST,
        owner: ParsedInequality,
        all_ineqs: list[ParsedInequality],
        h_step: float,
        budget: InequalityBudget,
    ) -> tuple[Literal["pole", "domain_boundary", "removable_singularity"], bool, list[list[list[float]]]]:
        """
        Filter candidate domain-exclusion polylines so only segments bordering
        the solution region are kept, and determine `kind` + `included` semantics.

        Inconclusive segments (e.g. both sides non-finite or budget exhausted)
        are omitted conservatively and recorded in `budget.uncertain_domain_boundaries`.
        """
        others = [ineq for ineq in all_ineqs if ineq is not owner]
        kept_polylines: list[list[list[float]]] = []
        confirmed_kind: Literal["pole", "domain_boundary", "removable_singularity"] = raw_kind
        included_votes: list[bool] = []

        for line in polylines:
            current_chain: list[list[float]] = []
            for k in range(len(line) - 1):
                p_a = (float(line[k][0]), float(line[k][1]))
                p_b = (float(line[k + 1][0]), float(line[k + 1][1]))
                for q_a, q_b in self._split_segment_at_crossings(
                    p_a, p_b, others, budget
                ):
                    dx = q_b[0] - q_a[0]
                    dy = q_b[1] - q_a[1]
                    seg_len = math.hypot(dx, dy)
                    if seg_len <= 1e-12:
                        continue
                    nx, ny = -dy / seg_len, dx / seg_len
                    mx, my = 0.5 * (q_a[0] + q_b[0]), 0.5 * (q_a[1] + q_b[1])

                    scales = (
                        min(0.15 * h_step, 0.25 * seg_len),
                        min(0.03 * h_step, 0.05 * seg_len),
                        min(0.005 * h_step, 0.01 * seg_len),
                    )
                    classified = False
                    is_active = False
                    seg_kind: Literal["pole", "domain_boundary", "removable_singularity"] = raw_kind
                    mags_on_valid_side: list[float] = []

                    for eps in scales:
                        if eps <= 1e-15:
                            continue
                        p1_ok, p1_nf = self._satisfies_all(
                            all_ineqs, mx + eps * nx, my + eps * ny, budget
                        )
                        p2_ok, p2_nf = self._satisfies_all(
                            all_ineqs, mx - eps * nx, my - eps * ny, budget
                        )
                        if budget.budget_exhausted:
                            break

                        if p1_ok != p2_ok:
                            if not budget.consume_evaluation(2):
                                break
                            g1 = float(self.evaluator.evaluate(owner.g_ast, mx + eps * nx, my + eps * ny))
                            g2 = float(self.evaluator.evaluate(owner.g_ast, mx - eps * nx, my - eps * ny))
                            valid_g = g1 if p1_ok else g2
                            other_g = g2 if p1_ok else g1
                            if not math.isfinite(other_g) or not self._satisfies_single(
                                other_g, owner.strict
                            ):
                                classified = True
                                is_active = True
                                mags_on_valid_side.append(abs(valid_g))
                        elif p1_ok and p2_ok:
                            # Both normal sides satisfy the inequality (e.g. 1/(x-y)^2 > 1
                            # or removable (x-y)/(x-y) > 0). Record side magnitudes across
                            # shrinking eps; if |g| grows toward the candidate, it is a pole
                            # even if 1-ULP rounding makes g_mid huge-but-finite instead of NaN.
                            if not budget.consume_evaluation(4):
                                break
                            g_mid = float(self.evaluator.evaluate(owner.g_ast, mx, my))
                            c_mid = float(self.evaluator.evaluate(cand_ast, mx, my))
                            g1 = float(self.evaluator.evaluate(owner.g_ast, mx + eps * nx, my + eps * ny))
                            g2 = float(self.evaluator.evaluate(owner.g_ast, mx - eps * nx, my - eps * ny))
                            mags_on_valid_side.append(max(abs(g1), abs(g2)))
                            grows_now = (
                                len(mags_on_valid_side) >= 2
                                and mags_on_valid_side[-1] > 1.25 * mags_on_valid_side[0]
                                and mags_on_valid_side[-1] > 10.0
                            )
                            on_singular_locus = not math.isfinite(g_mid) or (
                                raw_kind == "pole"
                                and math.isfinite(c_mid)
                                and abs(c_mid) <= 1e-3 * max(1.0, h_step)
                            )
                            if grows_now or on_singular_locus:
                                classified = True
                                is_active = True
                            elif len(mags_on_valid_side) >= 2:
                                classified = True
                                is_active = False
                        elif not (p1_nf and p2_nf):
                            # At least one side is finite and fails the inequality, and neither
                            # side satisfies it (e.g. log(x-y) > 0 or sqrt(x-y) > 1 at x-y=0).
                            classified = True
                            is_active = False

                    if not classified:
                        budget.uncertain_domain_boundaries += 1
                        budget.stop_reasons.add("uncertain_domain_boundary")

                    if is_active:
                        grows_toward_boundary = (
                            len(mags_on_valid_side) >= 2
                            and mags_on_valid_side[-1] > 1.25 * mags_on_valid_side[0]
                            and mags_on_valid_side[-1] > 10.0
                        )
                        if grows_toward_boundary:
                            seg_kind = "pole"
                        elif raw_kind == "pole" and len(mags_on_valid_side) >= 2 and not grows_toward_boundary:
                            # Bounded non-growing values on both/adjacent sides (e.g. (x-y)/(x-y) > 0)
                            seg_kind = "removable_singularity"
                        confirmed_kind = seg_kind

                        if confirmed_kind in ("pole", "removable_singularity"):
                            included_votes.append(False)
                        else:
                            if not budget.consume_evaluation(len(all_ineqs)):
                                budget.uncertain_domain_boundaries += 1
                                budget.stop_reasons.add("uncertain_domain_boundary")
                                if len(current_chain) >= 2:
                                    kept_polylines.append(current_chain)
                                current_chain = []
                                continue
                            ok_mid = True
                            for item in all_ineqs:
                                gm = float(self.evaluator.evaluate(item.g_ast, mx, my))
                                if not self._satisfies_single(gm, item.strict):
                                    ok_mid = False
                                    break
                            included_votes.append(ok_mid)

                        if not current_chain:
                            current_chain.append([q_a[0], q_a[1]])
                        elif (
                            math.hypot(
                                current_chain[-1][0] - q_a[0],
                                current_chain[-1][1] - q_a[1],
                            )
                            > 1e-7
                        ):
                            if len(current_chain) >= 2:
                                kept_polylines.append(current_chain)
                            current_chain = [[q_a[0], q_a[1]]]
                        current_chain.append([q_b[0], q_b[1]])
                    else:
                        if len(current_chain) >= 2:
                            kept_polylines.append(current_chain)
                        current_chain = []

            if len(current_chain) >= 2:
                kept_polylines.append(current_chain)

        is_included = (
            confirmed_kind == "domain_boundary"
            and bool(included_votes)
            and all(included_votes)
        )
        return confirmed_kind, is_included, kept_polylines

    @staticmethod
    def _split_explicit_1d_branches(
        coordinates: list[dict],
        discontinuities: list[dict],
        strict: bool,
        shade_direction: Literal["above", "below"],
    ) -> list[dict]:
        """Split 1D coordinates at null gaps and breaking discontinuities."""
        break_xs = sorted(
            item["x"]
            for item in discontinuities
            if item["type"] in ("vertical_asymptote", "jump_discontinuity", "unknown")
            and math.isfinite(item["x"])
        )

        branches: list[list[dict]] = []
        current: list[dict] = []
        last_x: float | None = None
        cursor = 0

        for pt in coordinates:
            if pt["y"] is None or not math.isfinite(pt["x"]) or not math.isfinite(pt["y"]):
                if len(current) >= 2:
                    branches.append(current)
                current = []
                last_x = None
                continue

            if last_x is not None:
                while cursor < len(break_xs) and break_xs[cursor] <= last_x:
                    cursor += 1
                crossed = False
                while cursor < len(break_xs) and break_xs[cursor] <= pt["x"]:
                    crossed = True
                    cursor += 1
                if crossed:
                    if len(current) >= 2:
                        branches.append(current)
                    current = []

            current.append({"x": float(pt["x"]), "y": float(pt["y"])})
            last_x = float(pt["x"])

        if len(current) >= 2:
            branches.append(current)

        return [
            {
                "coordinates": branch,
                "strict": strict,
                "shade_direction": shade_direction,
            }
            for branch in branches
        ]

    def generate(
        self,
        expressions: list[str],
        x_min: float = -10.0,
        x_max: float = 10.0,
        y_min: float = -10.0,
        y_max: float = 10.0,
        resolution: int = DEFAULT_RESOLUTION,
        *,
        max_evaluations: int | None = None,
    ) -> dict:
        if not isinstance(expressions, list) or len(expressions) == 0:
            raise ValueError("At least one inequality expression is required")
        if len(expressions) > self.MAX_CONDITIONS:
            raise ValueError(
                f"Cannot combine more than {self.MAX_CONDITIONS} inequality conditions"
            )
        if not math.isfinite(float(x_min)) or not math.isfinite(float(x_max)):
            raise ValueError("x_min and x_max must be finite")
        if not math.isfinite(float(y_min)) or not math.isfinite(float(y_max)):
            raise ValueError("y_min and y_max must be finite")
        if x_min >= x_max:
            raise ValueError("x_min must be smaller than x_max")
        if y_min >= y_max:
            raise ValueError("y_min must be smaller than y_max")
        if isinstance(resolution, bool) or not isinstance(resolution, int):
            raise ValueError("Resolution must be an integer")
        if resolution < self.MIN_RESOLUTION or resolution > self.MAX_RESOLUTION:
            raise ValueError(
                f"Resolution must be between {self.MIN_RESOLUTION} and {self.MAX_RESOLUTION}"
            )

        parsed = [self.parser.parse(expr) for expr in expressions]
        x_min_f, x_max_f = float(x_min), float(x_max)
        y_min_f, y_max_f = float(y_min), float(y_max)

        budget = InequalityBudget(
            max_evaluations=max_evaluations if max_evaluations is not None else 250_000,
            max_resolution=self.MAX_RESOLUTION,
        )

        # 1. Cell-centre region grid evaluation
        dx = (x_max_f - x_min_f) / resolution
        dy = (y_max_f - y_min_f) / resolution
        h_step = min(dx, dy)

        grid_needed = len(parsed) * resolution * resolution
        region_grid: dict | None = None

        if budget.reserve_evaluations(grid_needed):
            x_centers = np.linspace(
                x_min_f + 0.5 * dx, x_max_f - 0.5 * dx, resolution, dtype=np.float64
            )
            y_centers = np.linspace(
                y_min_f + 0.5 * dy, y_max_f - 0.5 * dy, resolution, dtype=np.float64
            )
            grid_x, grid_y = np.meshgrid(x_centers, y_centers, indexing="xy")
            combined_mask = np.ones((resolution, resolution), dtype=bool)
            for ineq in parsed:
                g_grid = self.evaluator.evaluate(ineq.g_ast, grid_x, grid_y)
                if ineq.strict:
                    cond_ok = np.isfinite(g_grid) & (g_grid > 0.0)
                else:
                    cond_ok = np.isfinite(g_grid) & (g_grid >= 0.0)
                combined_mask &= cond_ok

            region_grid = {
                "x": [float(v) for v in x_centers],
                "y": [float(v) for v in y_centers],
                "mask": combined_mask.astype(int).tolist(),
            }

        # 2. Optional 1D explicit branch metadata for single-row y <op> f(x)
        explicit_branches: list[dict] | None = None
        if len(parsed) == 1 and parsed[0].explicit_1d is not None:
            rhs_expr, shade_dir = parsed[0].explicit_1d
            sample_count = max(2, min(10000, resolution * 2))
            if budget.reserve_evaluations(2 * sample_count):
                analysis_1d = self.base_engine.analyze_equation(
                    rhs_expr, x_min_f, x_max_f, sample_count
                )
                coords_1d = self.base_engine.generate_coordinates(
                    rhs_expr, x_min_f, x_max_f, sample_count, adaptive=False
                )
                if not analysis_1d["discontinuity_analysis"].get("is_complete", True):
                    budget.contour_incomplete = True
                explicit_branches = self._split_explicit_1d_branches(
                    coords_1d,
                    analysis_1d["discontinuities"],
                    parsed[0].strict,
                    shade_dir,
                )

        # 3. Zero-level boundaries via ImplicitEngine + active trimming for compound
        boundaries: list[dict] = []
        contour_res = min(resolution, self.implicit_engine.MAX_RESOLUTION)
        for ineq in parsed:
            if budget.remaining_evaluations() < contour_res * contour_res:
                budget.budget_exhausted = True
                budget.stop_reasons.add("evaluation_budget_exhausted")
                break
            c_res = self.implicit_engine.generate(
                ineq.normalized_equation,
                x_min=x_min_f,
                x_max=x_max_f,
                y_min=y_min_f,
                y_max=y_max_f,
                resolution=contour_res,
                max_evaluations=budget.remaining_evaluations(),
                max_segments=budget.remaining_segments(),
                max_points=budget.remaining_points(),
            )
            budget.absorb_implicit_result(c_res)
            polylines = c_res["polylines"]
            if len(parsed) > 1 and polylines:
                polylines = self._filter_active_zero_polylines(
                    polylines, ineq, parsed, h_step, budget
                )
            if polylines:
                boundaries.append({
                    "expression": ineq.raw,
                    "boundary_kind": "zero_level",
                    "strict": ineq.strict,
                    "included": not ineq.strict,
                    "polylines": polylines,
                })

        # 4. AST-based 2D domain-exclusion boundary extraction & active filtering
        domain_exclusions: list[dict] = []
        seen_domain_cands: set[tuple[str, str]] = set()
        for ineq in parsed:
            for raw_kind, cand_expr in self._extract_domain_candidates(ineq.f_ast):
                if (raw_kind, cand_expr) in seen_domain_cands:
                    continue
                seen_domain_cands.add((raw_kind, cand_expr))

                if budget.remaining_evaluations() < contour_res * contour_res:
                    budget.budget_exhausted = True
                    budget.stop_reasons.add("evaluation_budget_exhausted")
                    break

                d_res = self.implicit_engine.generate(
                    f"{cand_expr} = 0",
                    x_min=x_min_f,
                    x_max=x_max_f,
                    y_min=y_min_f,
                    y_max=y_max_f,
                    resolution=contour_res,
                    max_evaluations=budget.remaining_evaluations(),
                    max_segments=budget.remaining_segments(),
                    max_points=budget.remaining_points(),
                )
                budget.absorb_implicit_result(d_res)
                if not d_res["polylines"]:
                    continue

                cand_ast = self.parser.implicit_parser._parse_single_side(cand_expr)
                conf_kind, is_included, kept_lines = self._filter_active_domain_polylines(
                    d_res["polylines"],
                    raw_kind,
                    cand_ast,
                    ineq,
                    parsed,
                    h_step,
                    budget,
                )
                if kept_lines:
                    domain_exclusions.append({
                        "expression": f"{cand_expr} = 0",
                        "boundary_kind": "domain_exclusion",
                        "kind": conf_kind,
                        "included": is_included,
                        "strict": not is_included,
                        "polylines": kept_lines,
                    })

        kind_label: Literal["explicit_1d", "implicit_2d", "compound"] = (
            "compound"
            if len(parsed) > 1
            else ("explicit_1d" if explicit_branches is not None else "implicit_2d")
        )

        return {
            "expressions": list(expressions),
            "kind": kind_label,
            "strict": all(ineq.strict for ineq in parsed),
            "bounds": {
                "x_min": x_min_f,
                "x_max": x_max_f,
                "y_min": y_min_f,
                "y_max": y_max_f,
            },
            "resolution": resolution,
            "boundaries": boundaries,
            "domain_exclusions": domain_exclusions,
            "explicit_branches": explicit_branches,
            "region_grid": region_grid,
            "metadata": {
                "is_complete": budget.is_complete,
                "budget_exhausted": budget.budget_exhausted,
                "evaluations_used": budget.evaluations_used,
                "max_evaluations": budget.max_evaluations,
                "rejected_candidates": budget.rejected_candidates,
                "uncertain_boundaries": budget.uncertain_boundaries,
                "uncertain_domain_boundaries": budget.uncertain_domain_boundaries,
                "stop_reasons": sorted(budget.stop_reasons),
            },
        }


inequality_engine = InequalityEngine()
