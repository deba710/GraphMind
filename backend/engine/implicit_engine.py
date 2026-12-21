import ast
import io
import math
import operator
import re
import tokenize

import numpy as np

from engine.equation_engine import EquationEngine

MAX_IMPLICIT_EQUATION_LENGTH = 500
MAX_IMPLICIT_AST_DEPTH = 64
MAX_IMPLICIT_AST_NODES = 250


class ImplicitExpressionParser:
    """
    Safe AST parser for two-variable implicit equations `F(x, y) = 0`.

    Supports both `LHS = RHS` (normalized into `LHS - RHS`) and bare
    expressions `F(x, y)` (implicitly `F(x, y) = 0`), while reusing
    EquationEngine's operator, function, and constant whitelists.
    """

    ALLOWED_VARIABLES = frozenset({"x", "y"})

    def __init__(self, max_length: int = MAX_IMPLICIT_EQUATION_LENGTH):
        self.max_length = max_length

    def add_implicit_multiplication(self, expression: str) -> str:
        """
        Insert explicit `*` operators for valid implicit multiplication while
        preserving whitespace token boundaries and multi-letter function names.
        """
        tokens: list[tuple[int, str, tuple[int, int], tuple[int, int]]] = []
        try:
            for tok in tokenize.generate_tokens(io.StringIO(expression).readline):
                if tok.type in (
                    tokenize.NL,
                    tokenize.NEWLINE,
                    tokenize.INDENT,
                    tokenize.DEDENT,
                    tokenize.ENDMARKER,
                ):
                    continue
                if tok.type in (tokenize.ERRORTOKEN, tokenize.COMMENT):
                    raise ValueError("Invalid equation syntax")
                tokens.append((tok.type, tok.string, tok.start, tok.end))
        except (tokenize.TokenError, IndentationError) as error:
            raise ValueError("Invalid equation syntax") from error

        # Expand pure [xy]+ identifiers (e.g. "xy" -> "x * y") without touching
        # function names ("exp", "sin") or unknown identifiers ("unknown_var").
        expanded: list[tuple[str, str, tuple[int, int], tuple[int, int]]] = []
        for tok_type, tok_str, start, end in tokens:
            if tok_type == tokenize.NAME and re.fullmatch(r"[xy]+", tok_str):
                col = start[1]
                for idx, ch in enumerate(tok_str):
                    if idx > 0:
                        expanded.append(("OP", "*", (start[0], col), (start[0], col)))
                    expanded.append(
                        ("VAR", ch, (start[0], col), (start[0], col + 1))
                    )
                    col += 1
            elif tok_type == tokenize.NUMBER:
                expanded.append(("NUMBER", tok_str, start, end))
            elif tok_type == tokenize.NAME:
                if tok_str in EquationEngine.ALLOWED_FUNCTIONS:
                    expanded.append(("FUNC", tok_str, start, end))
                elif tok_str in EquationEngine.ALLOWED_CONSTANTS:
                    expanded.append(("CONST", tok_str, start, end))
                else:
                    expanded.append(("IDENT", tok_str, start, end))
            elif tok_type == tokenize.OP:
                mapped = "**" if tok_str == "^" else tok_str
                expanded.append(("OP", mapped, start, end))
            else:
                raise ValueError("Invalid equation syntax")

        parts: list[str] = []
        for idx, (kind, text, start, _end) in enumerate(expanded):
            if idx > 0:
                prev_kind, prev_text, _prev_start, prev_end = expanded[idx - 1]
                adjacent = prev_end == start

                need_mul = False
                if (
                    adjacent
                    and prev_kind == "NUMBER"
                    and kind in ("VAR", "CONST", "FUNC")
                ):
                    need_mul = True
                elif (
                    prev_kind in ("NUMBER", "VAR", "CONST")
                    or (prev_kind == "OP" and prev_text == ")")
                ) and (kind == "OP" and text == "("):
                    need_mul = True
                elif (
                    prev_kind == "OP"
                    and prev_text == ")"
                    and kind in ("NUMBER", "VAR", "CONST", "FUNC")
                ):
                    need_mul = True

                if need_mul:
                    parts.append("*")
                elif not adjacent:
                    parts.append(" ")

            parts.append(text)

        return "".join(parts)

    def _validate_node(
        self,
        node: ast.AST,
        depth: int,
        node_count: list[int],
    ) -> None:
        if depth > MAX_IMPLICIT_AST_DEPTH:
            raise ValueError("Equation exceeds maximum nesting depth")

        node_count[0] += 1
        if node_count[0] > MAX_IMPLICIT_AST_NODES:
            raise ValueError("Equation exceeds maximum expression complexity")

        if isinstance(node, ast.Constant):
            if isinstance(node.value, bool):
                raise ValueError("Boolean values are not allowed")
            if isinstance(node.value, (int, float)):
                if not math.isfinite(float(node.value)):
                    raise ValueError("Non-finite constants are not allowed")
                return
            raise ValueError("Invalid constant")

        if isinstance(node, ast.Name):
            if (
                node.id in self.ALLOWED_VARIABLES
                or node.id in EquationEngine.ALLOWED_CONSTANTS
            ):
                return
            raise ValueError(f"Unknown variable: {node.id}")

        if isinstance(node, ast.BinOp):
            if type(node.op) not in EquationEngine.BINARY_OPERATORS:
                raise ValueError("Unsupported operator")
            self._validate_node(node.left, depth + 1, node_count)
            self._validate_node(node.right, depth + 1, node_count)
            return

        if isinstance(node, ast.UnaryOp):
            if type(node.op) not in EquationEngine.UNARY_OPERATORS:
                raise ValueError("Unsupported unary operator")
            self._validate_node(node.operand, depth + 1, node_count)
            return

        if isinstance(node, ast.Call):
            if not isinstance(node.func, ast.Name):
                raise ValueError("Invalid function")
            if node.func.id not in EquationEngine.ALLOWED_FUNCTIONS:
                raise ValueError(f"Function not allowed: {node.func.id}")
            if len(node.args) != 1 or node.keywords:
                raise ValueError(
                    "Mathematical functions require exactly one argument"
                )
            self._validate_node(node.args[0], depth + 1, node_count)
            return

        raise ValueError("Unsupported mathematical expression")

    def validate_expression(self, node: ast.AST) -> None:
        self._validate_node(node, depth=1, node_count=[0])

    def _parse_single_side(self, side: str) -> ast.AST:
        normalized = self.add_implicit_multiplication(side.strip())
        try:
            tree = ast.parse(normalized, mode="eval")
        except (SyntaxError, ValueError) as error:
            raise ValueError("Invalid equation syntax") from error
        self.validate_expression(tree.body)
        return tree.body

    def parse(self, equation: str) -> ast.AST:
        if not isinstance(equation, str) or not equation.strip():
            raise ValueError("Equation cannot be empty")

        if len(equation) > self.max_length:
            raise ValueError(
                f"Equation exceeds maximum length of {self.max_length} characters"
            )

        cleaned = equation.strip()
        if "=" in cleaned:
            sides = cleaned.split("=")
            if len(sides) != 2:
                raise ValueError(
                    "Equation cannot contain multiple '=' operators"
                )
            lhs_raw, rhs_raw = sides[0].strip(), sides[1].strip()
            if not lhs_raw or not rhs_raw:
                raise ValueError("Both sides of '=' must be non-empty")

            lhs_ast = self._parse_single_side(lhs_raw)
            rhs_ast = self._parse_single_side(rhs_raw)
            combined = ast.BinOp(left=lhs_ast, op=ast.Sub(), right=rhs_ast)
            self.validate_expression(combined)
            return combined

        return self._parse_single_side(cleaned)


class ImplicitVectorEvaluator:
    """
    Safe vectorized NumPy evaluator for validated implicit ASTs `F(x, y)`.

    Supports scalar and NumPy-array inputs with standard NumPy broadcasting,
    converting domain errors, division by zero, and overflows into `NaN`.
    """

    NUMPY_FUNCTIONS = {
        "sin": np.sin,
        "cos": np.cos,
        "tan": np.tan,
        "exp": np.exp,
        "log": np.log,
        "sqrt": np.sqrt,
        "abs": np.abs,
    }

    BINARY_OPERATORS = {
        ast.Add: operator.add,
        ast.Sub: operator.sub,
        ast.Mult: operator.mul,
        ast.Div: operator.truediv,
        ast.Pow: np.power,
        ast.Mod: np.mod,
    }

    UNARY_OPERATORS = {
        ast.UAdd: operator.pos,
        ast.USub: operator.neg,
    }

    def evaluate_node(
        self,
        node: ast.AST,
        x: np.ndarray,
        y: np.ndarray,
    ) -> np.ndarray:
        if isinstance(node, ast.Constant):
            if isinstance(node.value, bool):
                raise ValueError("Boolean values are not allowed")
            if isinstance(node.value, (int, float)):
                return np.asarray(float(node.value), dtype=np.float64)
            raise ValueError("Invalid constant")

        if isinstance(node, ast.Name):
            if node.id == "x":
                return x
            if node.id == "y":
                return y
            if node.id in EquationEngine.ALLOWED_CONSTANTS:
                return np.asarray(
                    float(EquationEngine.ALLOWED_CONSTANTS[node.id]),
                    dtype=np.float64,
                )
            raise ValueError(f"Unknown variable: {node.id}")

        if isinstance(node, ast.BinOp):
            op_type = type(node.op)
            if op_type not in self.BINARY_OPERATORS:
                raise ValueError("Unsupported operator")
            left = self.evaluate_node(node.left, x, y)
            right = self.evaluate_node(node.right, x, y)
            return self.BINARY_OPERATORS[op_type](left, right)

        if isinstance(node, ast.UnaryOp):
            op_type = type(node.op)
            if op_type not in self.UNARY_OPERATORS:
                raise ValueError("Unsupported unary operator")
            operand = self.evaluate_node(node.operand, x, y)
            return self.UNARY_OPERATORS[op_type](operand)

        if isinstance(node, ast.Call):
            if not isinstance(node.func, ast.Name):
                raise ValueError("Invalid function")
            func_name = node.func.id
            if func_name not in self.NUMPY_FUNCTIONS:
                raise ValueError(f"Function not allowed: {func_name}")
            if len(node.args) != 1 or node.keywords:
                raise ValueError(
                    "Mathematical functions require exactly one argument"
                )
            argument = self.evaluate_node(node.args[0], x, y)
            return self.NUMPY_FUNCTIONS[func_name](argument)

        raise ValueError("Unsupported mathematical expression")

    @staticmethod
    def _to_real_float_array(value: object, name: str) -> np.ndarray:
        arr = np.asarray(value)
        if np.issubdtype(arr.dtype, np.bool_):
            raise ValueError(f"{name} must be numeric, not boolean")
        if np.issubdtype(arr.dtype, np.complexfloating):
            raise ValueError(f"{name} must be real-valued")
        try:
            return arr.astype(np.float64, copy=False)
        except (TypeError, ValueError) as error:
            raise ValueError(f"{name} must be numeric") from error

    def evaluate(
        self,
        node: ast.AST,
        x: float | int | np.ndarray,
        y: float | int | np.ndarray,
    ) -> float | np.ndarray:
        scalar_inputs = np.isscalar(x) and np.isscalar(y)
        x_arr = self._to_real_float_array(x, "x")
        y_arr = self._to_real_float_array(y, "y")

        target_shape = np.broadcast_shapes(x_arr.shape, y_arr.shape)
        x_b, y_b = np.broadcast_arrays(x_arr, y_arr)

        with np.errstate(divide="ignore", invalid="ignore", over="ignore", under="ignore"):
            raw = self.evaluate_node(node, x_b, y_b)
            raw_arr = np.broadcast_to(
                np.asarray(raw, dtype=np.float64),
                target_shape,
            )
            sanitized = np.where(np.isfinite(raw_arr), raw_arr, np.nan)

        if scalar_inputs:
            return float(sanitized.item())
        return sanitized


class ImplicitBudget:
    """
    Shared computational budget for implicit 2D grid evaluation, edge root
    refinement, segment generation, and output polyline points.
    """

    def __init__(
        self,
        max_evaluations: int = 250_000,
        max_refinement_evaluations: int = 50_000,
        max_segments: int = 50_000,
        max_points: int = 100_000,
        max_resolution: int = 400,
    ):
        self.max_evaluations = max_evaluations
        self.max_refinement_evaluations = max_refinement_evaluations
        self.max_segments = max_segments
        self.max_points = max_points
        self.max_resolution = max_resolution

        self.grid_evaluations = 0
        self.refinement_evaluations = 0
        self.segment_count = 0
        self.point_count = 0
        self.rejected_candidates = 0

        self.grid_budget_exhausted = False
        self.refinement_budget_exhausted = False
        self.segment_budget_exhausted = False
        self.point_budget_exhausted = False
        self.stop_reasons: set[str] = set()

    @property
    def eval_count(self) -> int:
        return self.grid_evaluations + self.refinement_evaluations

    @property
    def budget_exhausted(self) -> bool:
        return (
            self.grid_budget_exhausted
            or self.refinement_budget_exhausted
            or self.segment_budget_exhausted
            or self.point_budget_exhausted
        )

    @property
    def is_complete(self) -> bool:
        return not self.budget_exhausted

    def reserve_grid(self, count: int) -> bool:
        if count <= 0:
            return True
        if self.eval_count + count > self.max_evaluations:
            self.grid_budget_exhausted = True
            self.stop_reasons.add("grid_evaluation_budget_exhausted")
            return False
        self.grid_evaluations += count
        return True

    def consume_refinement(self, count: int = 1) -> bool:
        if (
            self.refinement_evaluations + count > self.max_refinement_evaluations
            or self.eval_count + count > self.max_evaluations
        ):
            self.refinement_budget_exhausted = True
            self.stop_reasons.add("refinement_budget_exhausted")
            return False
        self.refinement_evaluations += count
        return True

    def reserve_segment(self) -> bool:
        if self.segment_count >= self.max_segments:
            self.segment_budget_exhausted = True
            self.stop_reasons.add("segment_budget_exhausted")
            return False
        self.segment_count += 1
        return True

    def reserve_points(self, count: int) -> bool:
        if self.point_count + count > self.max_points:
            self.point_budget_exhausted = True
            self.stop_reasons.add("point_budget_exhausted")
            return False
        self.point_count += count
        return True


class ImplicitEngine:
    """
    2D implicit equation contour engine for `F(x, y) = 0`.

    Uses NumPy-vectorized grid evaluation, Marching Squares with a bilinear
    asymptotic decider for saddle cells, safeguarded edge bisection with
    residual-based pole rejection, and graph-based polyline stitching.
    """

    DEFAULT_RESOLUTION = 150
    MIN_RESOLUTION = 2
    MAX_RESOLUTION = 400
    MAX_EVALUATIONS = 250_000
    MAX_REFINEMENT_EVALUATIONS = 50_000
    MAX_SEGMENTS = 50_000
    MAX_POINTS = 100_000
    MAX_BISECTION_STEPS = 12

    # Edge pairs for the 16 Marching Squares bitmasks (bit 0=BL, 1=BR, 2=TR, 3=TL).
    # Ambiguous saddle masks 5 and 10 are resolved dynamically by the asymptotic decider.
    _CASE_TABLE: dict[int, tuple[tuple[int, int], ...]] = {
        0: (),
        1: ((3, 0),),
        2: ((0, 1),),
        3: ((3, 1),),
        4: ((1, 2),),
        6: ((0, 2),),
        7: ((3, 2),),
        8: ((2, 3),),
        9: ((0, 2),),
        11: ((1, 2),),
        12: ((3, 1),),
        13: ((0, 1),),
        14: ((3, 0),),
        15: (),
    }

    def __init__(self):
        self.parser = ImplicitExpressionParser()
        self.evaluator = ImplicitVectorEvaluator()

    @staticmethod
    def _format_normalized_equation(equation: str) -> str:
        cleaned = equation.strip()
        if "=" in cleaned:
            lhs_raw, rhs_raw = (part.strip() for part in cleaned.split("=", 1))
            return f"({lhs_raw}) - ({rhs_raw}) = 0"
        return f"({cleaned}) = 0"

    @staticmethod
    def _resolve_saddle_pairs(
        mask: int,
        v0: float,
        v1: float,
        v2: float,
        v3: float,
    ) -> tuple[tuple[int, int], tuple[int, int]]:
        """
        Resolve ambiguous Marching Squares saddle cells (masks 5 and 10) using
        the bilinear asymptotic decider:
            B(u_s, v_s) = (v0*v2 - v1*v3) / (v0 - v1 + v2 - v3).
        """
        det = v0 * v2 - v1 * v3
        if mask == 5:
            # v0, v2 >= 0 and v1, v3 < 0 => denominator (v0 + v2 - v1 - v3) > 0.
            if det >= 0.0:
                return ((0, 1), (2, 3))
            return ((3, 0), (1, 2))
        # mask == 10: v0, v2 < 0 and v1, v3 >= 0 => denominator < 0.
        if det <= 0.0:
            return ((3, 0), (1, 2))
        return ((0, 1), (2, 3))

    def _refine_edge_crossing(
        self,
        node: ast.AST,
        xa: float,
        ya: float,
        fa: float,
        xb: float,
        yb: float,
        fb: float,
        budget: ImplicitBudget,
    ) -> tuple[float, float] | None:
        """
        Compute and refine a zero crossing along a cell edge.

        Starts from linear interpolation, refines via safeguarded bisection
        when both endpoints are non-zero, and applies a residual-based heuristic
        to reject likely poles/discontinuities (not a mathematical guarantee).
        """
        if fa == 0.0:
            return (float(xa), float(ya))
        if fb == 0.0:
            return (float(xb), float(yb))

        if (fa > 0.0 and fb > 0.0) or (fa < 0.0 and fb < 0.0):
            return None

        denom = fb - fa
        t_lin = -fa / denom if denom != 0.0 else 0.5
        t_lin = min(1.0, max(0.0, t_lin))
        x_lin = xa + t_lin * (xb - xa)
        y_lin = ya + t_lin * (yb - ya)

        t_lo, t_hi = 0.0, 1.0
        f_lo, f_hi = fa, fb
        best_x, best_y, best_f = x_lin, y_lin, None

        for _ in range(self.MAX_BISECTION_STEPS):
            if not budget.consume_refinement(1):
                if best_f is not None and math.isfinite(best_f):
                    return (float(best_x), float(best_y))
                return (float(x_lin), float(y_lin))

            t_mid = 0.5 * (t_lo + t_hi)
            x_mid = xa + t_mid * (xb - xa)
            y_mid = ya + t_mid * (yb - ya)
            f_mid = float(self.evaluator.evaluate(node, x_mid, y_mid))

            if not math.isfinite(f_mid):
                budget.rejected_candidates += 1
                return None

            best_x, best_y, best_f = x_mid, y_mid, f_mid

            if abs(f_mid) <= 1e-12:
                return (float(best_x), float(best_y))

            if (f_lo > 0.0 and f_mid <= 0.0) or (f_lo < 0.0 and f_mid >= 0.0):
                t_hi, f_hi = t_mid, f_mid
            else:
                t_lo, f_lo = t_mid, f_mid

            if t_hi - t_lo <= 1e-12:
                break

        if best_f is None:
            return (float(x_lin), float(y_lin))

        # Heuristic pole rejection: on a continuous root, bisection shrinks |f|
        # relative to the initial edge endpoint magnitudes; across a pole (e.g.
        # 1/(x - y) - 1 or tan(x) - y), |f_mid| diverges or stays large.
        min_edge_mag = min(abs(fa), abs(fb))
        if abs(best_f) > max(1e-3, 0.25 * min_edge_mag) and abs(best_f) >= min_edge_mag:
            budget.rejected_candidates += 1
            return None
        if abs(best_f) > 50.0 and abs(best_f) > 0.1 * min_edge_mag:
            budget.rejected_candidates += 1
            return None

        return (float(best_x), float(best_y))

    @staticmethod
    def _stitch_polylines(
        segments: list[tuple[tuple[float, float], tuple[float, float]]],
        tol: float,
        budget: ImplicitBudget,
    ) -> list[list[list[float]]]:
        """
        Stitch cell segments into ordered polylines (open branches and closed
        loops) using quantized endpoint matching within `tol`.
        """
        if not segments:
            return []

        def pt_key(pt: tuple[float, float]) -> tuple[int, int]:
            return (int(round(pt[0] / tol)), int(round(pt[1] / tol)))

        unique_segments: list[tuple[tuple[float, float], tuple[float, float]]] = []
        seen_seg_keys: set[tuple[tuple[int, int], tuple[int, int]]] = set()
        for p1, p2 in segments:
            k1, k2 = pt_key(p1), pt_key(p2)
            if k1 == k2:
                continue
            canonical = (k1, k2) if k1 <= k2 else (k2, k1)
            if canonical in seen_seg_keys:
                continue
            seen_seg_keys.add(canonical)
            unique_segments.append((p1, p2))

        if not unique_segments:
            return []

        adj: dict[tuple[int, int], list[int]] = {}
        seg_keys: list[tuple[tuple[int, int], tuple[int, int]]] = []
        for idx, (p1, p2) in enumerate(unique_segments):
            k1, k2 = pt_key(p1), pt_key(p2)
            seg_keys.append((k1, k2))
            adj.setdefault(k1, []).append(idx)
            adj.setdefault(k2, []).append(idx)

        used = [False] * len(unique_segments)
        polylines: list[list[list[float]]] = []

        def trace_from(start_seg_idx: int, start_at_first: bool) -> list[list[float]]:
            used[start_seg_idx] = True
            p_start, p_next = unique_segments[start_seg_idx]
            k_start, k_next = seg_keys[start_seg_idx]
            if not start_at_first:
                p_start, p_next = p_next, p_start
                k_start, k_next = k_next, k_start

            chain: list[list[float]] = [
                [p_start[0], p_start[1]],
                [p_next[0], p_next[1]],
            ]
            curr_pt = p_next
            curr_key = k_next
            prev_pt = p_start

            while True:
                if curr_key == k_start and len(chain) >= 3:
                    break

                candidates = [
                    s_idx for s_idx in adj.get(curr_key, ()) if not used[s_idx]
                ]
                if not candidates:
                    break

                # At junctions (degree > 2), pick the straightest continuation to
                # avoid jumping across intersecting branches.
                chosen_idx = candidates[0]
                if len(candidates) > 1:
                    vx = curr_pt[0] - prev_pt[0]
                    vy = curr_pt[1] - prev_pt[1]
                    v_len = math.hypot(vx, vy)
                    best_cos = -2.0
                    for cand_idx in candidates:
                        c1, c2 = unique_segments[cand_idx]
                        ck1, _ck2 = seg_keys[cand_idx]
                        nxt = c2 if ck1 == curr_key else c1
                        wx = nxt[0] - curr_pt[0]
                        wy = nxt[1] - curr_pt[1]
                        w_len = math.hypot(wx, wy)
                        if v_len > 0.0 and w_len > 0.0:
                            cos_ang = (vx * wx + vy * wy) / (v_len * w_len)
                            if cos_ang > best_cos:
                                best_cos = cos_ang
                                chosen_idx = cand_idx

                used[chosen_idx] = True
                c1, c2 = unique_segments[chosen_idx]
                ck1, ck2 = seg_keys[chosen_idx]
                if ck1 == curr_key:
                    nxt_pt, nxt_key = c2, ck2
                else:
                    nxt_pt, nxt_key = c1, ck1

                prev_pt = curr_pt
                curr_pt = nxt_pt
                curr_key = nxt_key
                chain.append([curr_pt[0], curr_pt[1]])

                if len(chain) > budget.max_points:
                    break

            return chain

        # Pass 1: Trace open branches starting from odd-degree endpoints (e.g. degree 1).
        for key, seg_list in adj.items():
            if len(seg_list) % 2 == 1:
                for s_idx in seg_list:
                    if used[s_idx]:
                        continue
                    chain = trace_from(s_idx, seg_keys[s_idx][0] == key)
                    if not budget.reserve_points(len(chain)):
                        return polylines
                    polylines.append(chain)

        # Pass 2: Trace remaining closed loops and even-degree intersections.
        for s_idx in range(len(unique_segments)):
            if used[s_idx]:
                continue
            chain = trace_from(s_idx, True)
            if not budget.reserve_points(len(chain)):
                return polylines
            polylines.append(chain)

        return polylines

    def generate(
        self,
        expression: str,
        x_min: float = -10.0,
        x_max: float = 10.0,
        y_min: float = -10.0,
        y_max: float = 10.0,
        resolution: int = DEFAULT_RESOLUTION,
        *,
        max_evaluations: int | None = None,
        max_refinement_evaluations: int | None = None,
        max_segments: int | None = None,
        max_points: int | None = None,
        max_resolution: int | None = None,
    ) -> dict:
        if not math.isfinite(float(x_min)) or not math.isfinite(float(x_max)):
            raise ValueError("x_min and x_max must be finite")
        if not math.isfinite(float(y_min)) or not math.isfinite(float(y_max)):
            raise ValueError("y_min and y_max must be finite")
        if x_min >= x_max:
            raise ValueError("x_min must be less than x_max")
        if y_min >= y_max:
            raise ValueError("y_min must be less than y_max")
        if isinstance(resolution, bool) or not isinstance(resolution, int):
            raise ValueError("Resolution must be an integer")

        effective_max_res = (
            max_resolution if max_resolution is not None else self.MAX_RESOLUTION
        )
        if resolution < self.MIN_RESOLUTION or resolution > effective_max_res:
            raise ValueError(
                f"Resolution must be between {self.MIN_RESOLUTION} and {effective_max_res}"
            )

        ast_node = self.parser.parse(expression)
        normalized_eq = self._format_normalized_equation(expression)

        budget = ImplicitBudget(
            max_evaluations=(
                max_evaluations if max_evaluations is not None else self.MAX_EVALUATIONS
            ),
            max_refinement_evaluations=(
                max_refinement_evaluations
                if max_refinement_evaluations is not None
                else self.MAX_REFINEMENT_EVALUATIONS
            ),
            max_segments=(
                max_segments if max_segments is not None else self.MAX_SEGMENTS
            ),
            max_points=(
                max_points if max_points is not None else self.MAX_POINTS
            ),
            max_resolution=effective_max_res,
        )

        x_min_f, x_max_f = float(x_min), float(x_max)
        y_min_f, y_max_f = float(y_min), float(y_max)

        grid_eval_needed = resolution * resolution
        if not budget.reserve_grid(grid_eval_needed):
            return {
                "expression": expression,
                "normalized_equation": normalized_eq,
                "bounds": {
                    "x_min": x_min_f,
                    "x_max": x_max_f,
                    "y_min": y_min_f,
                    "y_max": y_max_f,
                },
                "resolution": resolution,
                "polylines": [],
                "total_segments": 0,
                "total_points": 0,
                "metadata": {
                    "method": "marching_squares",
                    "grid_evaluations": budget.grid_evaluations,
                    "refinement_evaluations": budget.refinement_evaluations,
                    "evaluations_used": budget.eval_count,
                    "max_evaluations": budget.max_evaluations,
                    "max_refinement_evaluations": budget.max_refinement_evaluations,
                    "max_segments": budget.max_segments,
                    "max_points": budget.max_points,
                    "max_resolution": budget.max_resolution,
                    "is_complete": budget.is_complete,
                    "budget_exhausted": budget.budget_exhausted,
                    "rejected_candidates": budget.rejected_candidates,
                    "stop_reasons": sorted(budget.stop_reasons),
                },
            }

        xs = np.linspace(x_min_f, x_max_f, resolution, dtype=np.float64)
        ys = np.linspace(y_min_f, y_max_f, resolution, dtype=np.float64)
        grid_x, grid_y = np.meshgrid(xs, ys, indexing="xy")
        grid_z = self.evaluator.evaluate(ast_node, grid_x, grid_y)

        finite_mask = np.isfinite(grid_z)
        edge_cache: dict[tuple[str, int, int], tuple[float, float] | None] = {}
        segments: list[tuple[tuple[float, float], tuple[float, float]]] = []

        def get_edge_point(cell_j: int, cell_i: int, edge_id: int) -> tuple[float, float] | None:
            if edge_id == 0:
                key = ("h", cell_j, cell_i)
                xa, ya, fa = xs[cell_i], ys[cell_j], float(grid_z[cell_j, cell_i])
                xb, yb, fb = xs[cell_i + 1], ys[cell_j], float(grid_z[cell_j, cell_i + 1])
            elif edge_id == 1:
                key = ("v", cell_j, cell_i + 1)
                xa, ya, fa = xs[cell_i + 1], ys[cell_j], float(grid_z[cell_j, cell_i + 1])
                xb, yb, fb = xs[cell_i + 1], ys[cell_j + 1], float(grid_z[cell_j + 1, cell_i + 1])
            elif edge_id == 2:
                key = ("h", cell_j + 1, cell_i)
                xa, ya, fa = xs[cell_i], ys[cell_j + 1], float(grid_z[cell_j + 1, cell_i])
                xb, yb, fb = xs[cell_i + 1], ys[cell_j + 1], float(grid_z[cell_j + 1, cell_i + 1])
            else:
                key = ("v", cell_j, cell_i)
                xa, ya, fa = xs[cell_i], ys[cell_j], float(grid_z[cell_j, cell_i])
                xb, yb, fb = xs[cell_i], ys[cell_j + 1], float(grid_z[cell_j + 1, cell_i])

            if key in edge_cache:
                return edge_cache[key]

            pt = self._refine_edge_crossing(
                ast_node, float(xa), float(ya), fa, float(xb), float(yb), fb, budget
            )
            edge_cache[key] = pt
            return pt

        stop_cells = False
        for j in range(resolution - 1):
            if stop_cells:
                break
            for i in range(resolution - 1):
                if not (
                    finite_mask[j, i]
                    and finite_mask[j, i + 1]
                    and finite_mask[j + 1, i + 1]
                    and finite_mask[j + 1, i]
                ):
                    continue

                v0 = float(grid_z[j, i])
                v1 = float(grid_z[j, i + 1])
                v2 = float(grid_z[j + 1, i + 1])
                v3 = float(grid_z[j + 1, i])

                mask = (
                    (1 if v0 >= 0.0 else 0)
                    | (2 if v1 >= 0.0 else 0)
                    | (4 if v2 >= 0.0 else 0)
                    | (8 if v3 >= 0.0 else 0)
                )

                # Capture grid-aligned zero contours along all four domain
                # boundaries where v >= 0 with positive interior yields mask 15.
                if mask == 15:
                    if j == 0 and v0 == 0.0 and v1 == 0.0:
                        if not budget.reserve_segment():
                            stop_cells = True
                            break
                        segments.append(((float(xs[i]), float(ys[0])), (float(xs[i + 1]), float(ys[0]))))
                    if i == 0 and v0 == 0.0 and v3 == 0.0:
                        if not budget.reserve_segment():
                            stop_cells = True
                            break
                        segments.append(((float(xs[0]), float(ys[j])), (float(xs[0]), float(ys[j + 1]))))
                    if j == resolution - 2 and v2 == 0.0 and v3 == 0.0:
                        if not budget.reserve_segment():
                            stop_cells = True
                            break
                        segments.append(((float(xs[i]), float(ys[-1])), (float(xs[i + 1]), float(ys[-1]))))
                    if i == resolution - 2 and v1 == 0.0 and v2 == 0.0:
                        if not budget.reserve_segment():
                            stop_cells = True
                            break
                        segments.append(((float(xs[-1]), float(ys[j])), (float(xs[-1]), float(ys[j + 1]))))

                if mask == 0 or mask == 15:
                    continue

                if mask in (5, 10):
                    pairs = self._resolve_saddle_pairs(mask, v0, v1, v2, v3)
                else:
                    pairs = self._CASE_TABLE[mask]

                for e_a, e_b in pairs:
                    p_a = get_edge_point(j, i, e_a)
                    p_b = get_edge_point(j, i, e_b)
                    if p_a is None or p_b is None:
                        continue
                    if not budget.reserve_segment():
                        stop_cells = True
                        break
                    segments.append((p_a, p_b))

                if stop_cells:
                    break

        span = max(x_max_f - x_min_f, y_max_f - y_min_f, 1.0)
        stitch_tol = max(1e-12, 1e-9 * span)
        polylines = self._stitch_polylines(segments, stitch_tol, budget)
        total_segments = sum(max(0, len(line) - 1) for line in polylines)
        total_points = sum(len(line) for line in polylines)

        return {
            "expression": expression,
            "normalized_equation": normalized_eq,
            "bounds": {
                "x_min": x_min_f,
                "x_max": x_max_f,
                "y_min": y_min_f,
                "y_max": y_max_f,
            },
            "resolution": resolution,
            "polylines": polylines,
            "total_segments": total_segments,
            "total_points": total_points,
            "metadata": {
                "method": "marching_squares",
                "grid_evaluations": budget.grid_evaluations,
                "refinement_evaluations": budget.refinement_evaluations,
                "evaluations_used": budget.eval_count,
                "max_evaluations": budget.max_evaluations,
                "max_refinement_evaluations": budget.max_refinement_evaluations,
                "max_segments": budget.max_segments,
                "max_points": budget.max_points,
                "max_resolution": budget.max_resolution,
                "is_complete": budget.is_complete,
                "budget_exhausted": budget.budget_exhausted,
                "rejected_candidates": budget.rejected_candidates,
                "stop_reasons": sorted(budget.stop_reasons),
            },
        }


implicit_engine = ImplicitEngine()
