import ast
import math
import re

import sympy as sp
from sympy.calculus.util import continuous_domain
from sympy.polys.polyerrors import BasePolynomialError

from engine.domain_analyzer import DomainAnalyzer
from engine.equation_engine import EquationEngine, equation_engine
from engine.parametric_engine import ParametricBudget, ParametricEvaluator

MAX_POLAR_EQUATION_LENGTH = 500

SYMPY_SOLVER_ERRORS = (
    ValueError,
    TypeError,
    NotImplementedError,
    ArithmeticError,
    RecursionError,
    sp.SympifyError,
    BasePolynomialError,
)


class PolarExpressionParser:
    """
    Safe AST parser and SymPy converter for polar equations `r(theta)`.

    Reuses EquationEngine's operator, function, and constant whitelists while
    restricting the independent variable strictly to ASCII `theta`.
    """

    SYMPY_FUNCTIONS = {
        "sin": sp.sin,
        "cos": sp.cos,
        "tan": sp.tan,
        "exp": sp.exp,
        "log": sp.log,
        "sqrt": sp.sqrt,
        "abs": sp.Abs,
    }

    def __init__(
        self,
        variable: str = "theta",
        max_length: int = MAX_POLAR_EQUATION_LENGTH,
    ):
        self.variable = variable
        self.max_length = max_length
        self.theta_symbol = sp.Symbol(variable, real=True)

    def add_implicit_multiplication(self, expression: str) -> str:
        var = re.escape(self.variable)

        normalized = re.sub(rf"(\d)(?={var}\b)", r"\1*", expression)
        normalized = re.sub(rf"(\d|\b{var}|\))(?=\()", r"\1*", normalized)
        normalized = re.sub(rf"\)(?={var}\b)", r")*", normalized)

        return normalized

    def validate_expression(self, node: ast.AST) -> None:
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
                node.id == self.variable
                or node.id in EquationEngine.ALLOWED_CONSTANTS
            ):
                return
            raise ValueError(f"Unknown variable: {node.id}")

        if isinstance(node, ast.BinOp):
            if type(node.op) not in EquationEngine.BINARY_OPERATORS:
                raise ValueError("Unsupported operator")
            self.validate_expression(node.left)
            self.validate_expression(node.right)
            return

        if isinstance(node, ast.UnaryOp):
            if type(node.op) not in EquationEngine.UNARY_OPERATORS:
                raise ValueError("Unsupported unary operator")
            self.validate_expression(node.operand)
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
            self.validate_expression(node.args[0])
            return

        raise ValueError("Unsupported mathematical expression")

    def parse(self, equation: str) -> ast.AST:
        if not isinstance(equation, str) or not equation.strip():
            raise ValueError("Equation cannot be empty")

        if len(equation) > self.max_length:
            raise ValueError(
                f"Equation exceeds maximum length of {self.max_length} characters"
            )

        cleaned = equation.strip()
        var = re.escape(self.variable)
        cleaned = re.sub(
            rf"^[rR](?:\(\s*{var}\s*\))?\s*=\s*",
            "",
            cleaned,
        ).strip()
        if not cleaned:
            raise ValueError("Equation cannot be empty")

        cleaned = self.add_implicit_multiplication(cleaned)
        cleaned = cleaned.replace("^", "**")

        try:
            tree = ast.parse(cleaned, mode="eval")
        except (SyntaxError, ValueError) as error:
            raise ValueError("Invalid equation syntax") from error

        self.validate_expression(tree.body)
        return tree.body

    def convert_to_sympy(self, node: ast.AST) -> sp.Expr:
        if isinstance(node, ast.Constant):
            if isinstance(node.value, int):
                return sp.Integer(node.value)
            return sp.Float(node.value)

        if isinstance(node, ast.Name):
            if node.id == self.variable:
                return self.theta_symbol
            if node.id == "pi":
                return sp.pi
            if node.id == "e":
                return sp.E

        if isinstance(node, ast.UnaryOp):
            operand = self.convert_to_sympy(node.operand)
            if isinstance(node.op, ast.USub):
                return -operand
            if isinstance(node.op, ast.UAdd):
                return operand

        if isinstance(node, ast.BinOp):
            left = self.convert_to_sympy(node.left)
            right = self.convert_to_sympy(node.right)

            if isinstance(node.op, ast.Add):
                return left + right
            if isinstance(node.op, ast.Sub):
                return left - right
            if isinstance(node.op, ast.Mult):
                return left * right
            if isinstance(node.op, ast.Div):
                return left / right
            if isinstance(node.op, ast.Pow):
                return left ** right
            if isinstance(node.op, ast.Mod):
                return sp.Mod(left, right)

        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
            func_name = node.func.id
            if func_name in self.SYMPY_FUNCTIONS and len(node.args) == 1:
                argument = self.convert_to_sympy(node.args[0])
                return self.SYMPY_FUNCTIONS[func_name](argument)

        raise ValueError("Cannot convert expression to symbolic form")


class PolarEvaluator:
    """
    Safe numerical evaluator for validated polar ASTs `r(theta)`.

    Preserves negative radii, handles undefined/non-finite evaluations safely,
    and integrates with ParametricBudget.
    """

    def __init__(self, variable: str = "theta"):
        self.variable = variable

    def evaluate_node(self, node: ast.AST, theta: float) -> float | int:
        if isinstance(node, ast.Constant):
            if isinstance(node.value, bool):
                raise ValueError("Boolean values are not allowed")
            if isinstance(node.value, (int, float)):
                return node.value
            raise ValueError("Invalid constant")

        if isinstance(node, ast.Name):
            if node.id == self.variable:
                return theta
            if node.id in EquationEngine.ALLOWED_CONSTANTS:
                return EquationEngine.ALLOWED_CONSTANTS[node.id]
            raise ValueError(f"Unknown variable: {node.id}")

        if isinstance(node, ast.BinOp):
            operator_type = type(node.op)
            if operator_type not in EquationEngine.BINARY_OPERATORS:
                raise ValueError("Unsupported operator")
            left = self.evaluate_node(node.left, theta)
            right = self.evaluate_node(node.right, theta)
            return EquationEngine.BINARY_OPERATORS[operator_type](left, right)

        if isinstance(node, ast.UnaryOp):
            operator_type = type(node.op)
            if operator_type not in EquationEngine.UNARY_OPERATORS:
                raise ValueError("Unsupported unary operator")
            operand = self.evaluate_node(node.operand, theta)
            return EquationEngine.UNARY_OPERATORS[operator_type](operand)

        if isinstance(node, ast.Call):
            if not isinstance(node.func, ast.Name):
                raise ValueError("Invalid function")
            function_name = node.func.id
            if function_name not in EquationEngine.ALLOWED_FUNCTIONS:
                raise ValueError(f"Function not allowed: {function_name}")
            if len(node.args) != 1 or node.keywords:
                raise ValueError(
                    "Mathematical functions require exactly one argument"
                )
            argument = self.evaluate_node(node.args[0], theta)
            return EquationEngine.ALLOWED_FUNCTIONS[function_name](argument)

        raise ValueError("Unsupported mathematical expression")

    def safe_evaluate(
        self,
        node: ast.AST,
        theta: float,
        budget: ParametricBudget | None = None,
    ) -> float | None:
        if budget is not None and not budget.consume_eval():
            return None
        if not math.isfinite(theta):
            return None
        try:
            raw_value = self.evaluate_node(node, theta)
            if isinstance(raw_value, complex):
                return None
            value = float(raw_value)
            if not math.isfinite(value):
                return None
            return value
        except (ValueError, TypeError, ZeroDivisionError, OverflowError):
            return None


class PolarEngine:
    """
    Dedicated polar equation engine for `r = r(theta)`.

    Analyzes `r(theta)` directly in `theta` space (preventing SymPy cancellation
    with `cos(theta)`/`sin(theta)`), converts finite radii to `(x, y)` pairs,
    and performs singularity-aware adaptive refinement with angular step bounds.
    """

    MAX_ADAPTIVE_DEPTH = 10
    MAX_COORDINATES = 50_000
    MAX_POLAR_EVALUATIONS = 150_000
    ABSOLUTE_TOLERANCE = 1e-3
    RELATIVE_TOLERANCE = 1e-3
    TURNING_ANGLE_COS_THRESHOLD = 0.996
    MIN_SINGULARITY_SPAN_RATIO = 1e-7
    MAX_ANGULAR_STEP = math.pi / 4.0

    def __init__(self, base_engine: EquationEngine = equation_engine):
        self.base_engine = base_engine
        self.parser = PolarExpressionParser()
        self.evaluator = PolarEvaluator()
        self.root_finder = ParametricEvaluator(variable="theta")
        self.domain_analyzer = DomainAnalyzer(base_engine, variable="theta")

    @staticmethod
    def _symbolic_equal(first, second) -> bool:
        if first is None or second is None:
            return False
        try:
            return bool(sp.simplify(first - second) == 0)
        except SYMPY_SOLVER_ERRORS:
            return False

    @staticmethod
    def _is_proven_zero(expr: sp.Expr, sym_theta: sp.Basic, theta_var: sp.Symbol) -> bool:
        try:
            return bool(sp.simplify(expr.subs(theta_var, sym_theta)) == 0)
        except SYMPY_SOLVER_ERRORS:
            return False

    @staticmethod
    def _classify_limit_value(limit_val: sp.Basic) -> str:
        if isinstance(limit_val, sp.AccumBounds):
            return "oscillatory"
        if limit_val in (sp.oo, -sp.oo, sp.zoo) or getattr(limit_val, "is_infinite", False):
            return "infinite"
        if limit_val.has(sp.oo, -sp.oo, sp.zoo, sp.nan, sp.I):
            return "non_real"
        if getattr(limit_val, "is_real", None) is True and getattr(limit_val, "is_finite", None) is True:
            return "finite"
        try:
            num = complex(sp.N(limit_val))
            if math.isfinite(num.real) and abs(num.imag) <= 1e-12:
                return "finite"
        except (SYMPY_SOLVER_ERRORS, OverflowError, TypeError):
            pass
        return "uncertain"

    def _classify_polar_discontinuity(
        self,
        r_sym: sp.Expr,
        theta_sym: sp.Symbol,
        point_sym: sp.Basic | None,
        theta_num: float,
    ) -> tuple[str, float | None]:
        """
        Classify a discontinuity in r(theta) using one-sided SymPy limits.

        Returns `(kind, limit_value)` where `kind` is one of:
        - `"singularity"` (pole / infinite divergence)
        - `"removable"` (equal finite one-sided limits)
        - `"jump_discontinuity"` (unequal finite one-sided limits)
        - `"uncertain"` (oscillatory, undecidable, or solver failure)
        """
        target = point_sym if point_sym is not None else sp.nsimplify(theta_num, rational=True)
        try:
            left_limit = sp.limit(r_sym, theta_sym, target, "-")
            right_limit = sp.limit(r_sym, theta_sym, target, "+")
        except (SYMPY_SOLVER_ERRORS, RuntimeError):
            return "uncertain", None

        left_kind = self._classify_limit_value(left_limit)
        right_kind = self._classify_limit_value(right_limit)

        if left_kind == "infinite" or right_kind == "infinite":
            return "singularity", None

        if left_kind == "finite" and right_kind == "finite":
            try:
                diff = sp.simplify(left_limit - right_limit)
            except (SYMPY_SOLVER_ERRORS, RuntimeError):
                return "uncertain", None

            if diff == 0:
                try:
                    lim_float = float(sp.N(left_limit))
                    if math.isfinite(lim_float):
                        return "removable", lim_float
                except (SYMPY_SOLVER_ERRORS, OverflowError):
                    pass
                return "removable", None

            if diff.is_zero is False:
                return "jump_discontinuity", None

            try:
                left_f = float(sp.N(left_limit))
                right_f = float(sp.N(right_limit))
                if math.isfinite(left_f) and math.isfinite(right_f):
                    if abs(left_f - right_f) > 1e-9 * max(1.0, abs(left_f), abs(right_f)):
                        return "jump_discontinuity", None
            except (SYMPY_SOLVER_ERRORS, OverflowError):
                pass
            return "uncertain", None

        return "uncertain", None

    def _certify_bisection_bracket(
        self,
        record: dict,
        denom_sym: sp.Expr,
    ) -> tuple[bool, str | None]:
        bracket = record.get("bracket")
        if bracket is None:
            return False, None

        try:
            denom_domain = continuous_domain(
                denom_sym,
                self.parser.theta_symbol,
                sp.S.Reals,
            )
        except (SYMPY_SOLVER_ERRORS, RuntimeError) as error:
            return (
                False,
                f"Denominator continuity check failed: {type(error).__name__}: {error}",
            )

        if denom_domain == sp.S.Reals:
            return True, None

        low_b, high_b = bracket
        ulp_pad = 4.0 * math.ulp(max(1.0, abs(low_b), abs(high_b)))
        try:
            interval_set = sp.Interval(
                sp.Rational(low_b - ulp_pad),
                sp.Rational(high_b + ulp_pad),
            )
            subset_check = interval_set.is_subset(denom_domain)
        except SYMPY_SOLVER_ERRORS as error:
            return (
                False,
                f"Bisection bracket continuity check failed: {type(error).__name__}: {error}",
            )

        if subset_check is True:
            return True, None
        if subset_check is False:
            return False, None

        if isinstance(denom_domain, sp.Complement) and len(denom_domain.args) == 2:
            base_set, excluded_set = denom_domain.args
            try:
                base_ok = interval_set.is_subset(base_set) is True
                disjoint_ok = interval_set.is_disjoint(excluded_set) is True
            except SYMPY_SOLVER_ERRORS as error:
                return (
                    False,
                    f"Complement bracket continuity check failed: {type(error).__name__}: {error}",
                )
            if base_ok and disjoint_ok:
                return True, None

        return False, "Denominator continuity in bisection bracket is undecidable"

    def analyze_polar(
        self,
        r_equation: str,
        theta_min: float = 0.0,
        theta_max: float = 2.0 * math.pi,
        base_samples: int = 500,
        budget: ParametricBudget | None = None,
    ) -> dict:
        if budget is None:
            budget = ParametricBudget(
                max_evaluations=self.MAX_POLAR_EVALUATIONS,
                max_coordinates=self.MAX_COORDINATES,
            )

        r_ast = self.parser.parse(r_equation)
        r_sym = self.parser.convert_to_sympy(r_ast)
        theta_sym = self.parser.theta_symbol

        uniform_theta = [
            theta_min + (theta_max - theta_min) * index / (base_samples - 1)
            for index in range(base_samples)
        ]

        domain_result, raw_domain = self.domain_analyzer._analyze_sympy_with_raw(
            r_equation,
            r_sym,
        )

        truncated = False
        failed = False
        reasons: list[str] = []

        if domain_result.get("status") == "unresolved":
            failed = True
            if domain_result.get("reason"):
                reasons.append(domain_result["reason"])

        symbolic_candidates = self.base_engine.find_symbolic_singularity_candidates(
            r_sym,
            theta_sym,
            theta_min,
            theta_max,
        )
        if getattr(symbolic_candidates, "truncated", False):
            truncated = True
        if getattr(symbolic_candidates, "failed", False):
            failed = True
        if getattr(symbolic_candidates, "reason", None):
            reasons.append(symbolic_candidates.reason)

        discontinuities: list[dict] = []

        kind_priority = {
            "uncertain": 4,
            "singularity": 3,
            "jump_discontinuity": 3,
            "removable": 3,
            "excluded_boundary": 2,
        }

        def add_candidate(
            theta_num: float,
            sym_val: sp.Basic | None,
            kind: str,
            source: str,
            bracket: list[float] | None = None,
            limit_value: float | None = None,
        ) -> None:
            tol = 4.0 * math.ulp(max(1.0, abs(theta_num)))
            for existing in discontinuities:
                matched = False
                if sym_val is not None and existing.get("symbolic_theta") is not None:
                    matched = self._symbolic_equal(sym_val, existing["symbolic_theta"])
                else:
                    existing_tol = max(tol, 4.0 * math.ulp(max(1.0, abs(existing["theta"]))))
                    matched = abs(existing["theta"] - theta_num) <= existing_tol

                if matched:
                    if kind_priority.get(kind, 0) > kind_priority.get(existing["kind"], 0):
                        existing["kind"] = kind
                        existing["source"] = source
                    if existing.get("symbolic_theta") is None and sym_val is not None:
                        existing["symbolic_theta"] = sym_val
                    if existing.get("bracket") is None and bracket is not None:
                        existing["bracket"] = bracket
                    if existing.get("limit_value") is None and limit_value is not None:
                        existing["limit_value"] = limit_value
                    return

            discontinuities.append({
                "theta": float(theta_num),
                "symbolic_theta": sym_val,
                "kind": kind,
                "source": source,
                "bracket": bracket,
                **({"limit_value": limit_value} if limit_value is not None else {}),
            })

        for cand in symbolic_candidates:
            theta_num = float(cand["x"])
            sym_val = cand.get("symbolic_x")
            if math.isfinite(theta_num) and theta_min <= theta_num <= theta_max:
                cand_kind, lim_val = self._classify_polar_discontinuity(
                    r_sym,
                    theta_sym,
                    sym_val,
                    theta_num,
                )
                if cand_kind == "uncertain":
                    failed = True
                    reasons.append(
                        f"Discontinuity classification uncertain near theta = {theta_num}"
                    )
                add_candidate(
                    theta_num,
                    sym_val,
                    cand_kind,
                    "symbolic_singularity",
                    limit_value=lim_val,
                )

        included_boundaries: list[dict] = []
        if raw_domain is not None:
            for boundary in self.domain_analyzer.extract_symbolic_boundaries(
                raw_domain
            ):
                sym_val = boundary.get("symbolic_value")
                try:
                    val_num = float(sp.N(sym_val))
                except SYMPY_SOLVER_ERRORS:
                    failed = True
                    reasons.append(
                        f"Boundary conversion failed for {boundary.get('value')}"
                    )
                    continue

                if not math.isfinite(val_num) or not (theta_min <= val_num <= theta_max):
                    continue

                if boundary.get("status") == "unresolved" or boundary.get("included") is None:
                    failed = True
                    reasons.append(
                        f"Unresolved domain boundary at {boundary.get('value')}"
                    )
                    add_candidate(
                        val_num,
                        sym_val,
                        "uncertain",
                        "unresolved_domain_boundary",
                    )
                elif boundary.get("included") is False:
                    add_candidate(
                        val_num,
                        sym_val,
                        "excluded_boundary",
                        "domain_boundary",
                    )
                else:
                    included_boundaries.append({
                        "theta": float(val_num),
                        "symbolic_theta": sym_val,
                    })

        root_records, root_truncated = self.root_finder._find_t_denominator_root_records(
            r_ast,
            uniform_theta,
            budget=budget,
        )
        if root_truncated:
            truncated = True
            reasons.append("Evaluation budget exhausted during denominator root search")

        for record in root_records:
            theta_num = float(record["t"])
            if not math.isfinite(theta_num) or not (theta_min <= theta_num <= theta_max):
                continue

            denom_sym: sp.Expr | None = None
            try:
                denom_sym = self.parser.convert_to_sympy(record["denominator_ast"])
            except SYMPY_SOLVER_ERRORS:
                denom_sym = None

            # Skip numerical record only when its actual root location matches an
            # existing symbolic candidate within method-appropriate tolerance.
            # The broader 1e-6 minimum-root tolerance requires an exact symbolic
            # coordinate and proven zero on the originating denominator factor.
            covered_by_symbolic = False
            bracket = record.get("bracket")
            tight_tol = max(
                1e-10 * max(1.0, abs(theta_num)),
                4.0 * math.ulp(max(1.0, abs(theta_num))),
            )
            for existing in discontinuities:
                if existing["source"] != "symbolic_singularity":
                    continue
                if (
                    denom_sym is not None
                    and existing.get("symbolic_theta") is not None
                ):
                    tol = (
                        1e-6 * max(1.0, abs(theta_num))
                        if record["method"] == "minimum"
                        else tight_tol
                    )
                    if (
                        abs(existing["theta"] - theta_num) <= tol
                        and self._is_proven_zero(
                            denom_sym, existing["symbolic_theta"], theta_sym
                        )
                    ):
                        covered_by_symbolic = True
                        break
                elif abs(existing["theta"] - theta_num) <= tight_tol:
                    covered_by_symbolic = True
                    break
            if covered_by_symbolic:
                continue

            if record["method"] == "bisection" and denom_sym is not None:
                certified, reason = self._certify_bisection_bracket(record, denom_sym)
                if reason:
                    reasons.append(reason)
                low_b, high_b = bracket
                if certified:
                    add_candidate(
                        theta_num,
                        None,
                        "singularity",
                        "certified_bisection_root",
                        bracket=[float(low_b), float(high_b)],
                    )
                else:
                    failed = True
                    add_candidate(
                        theta_num,
                        None,
                        "uncertain",
                        "uncertified_bisection_root",
                        bracket=[float(low_b), float(high_b)],
                    )
            else:
                low_b, high_b = bracket if bracket is not None else (theta_num, theta_num)
                truncated = True
                add_candidate(
                    theta_num,
                    None,
                    "uncertain",
                    f"numerical_{record['method']}_candidate",
                    bracket=[float(low_b), float(high_b)],
                )

        discontinuities.sort(key=lambda item: item["theta"])

        if failed:
            status = "failed"
        elif truncated:
            status = "truncated"
        else:
            status = "complete"

        discontinuity_analysis = {
            "status": status,
            "is_complete": not (failed or truncated),
            "truncated": truncated,
            "failed": failed,
            "max_candidates": self.base_engine.MAX_PERIODIC_CANDIDATES,
            **({"reason": "; ".join(dict.fromkeys(reasons))} if reasons else {}),
        }

        return {
            "r_ast": r_ast,
            "r_sym": r_sym,
            "uniform_theta": uniform_theta,
            "domain": domain_result,
            "theta_discontinuities": discontinuities,
            "theta_discontinuity_analysis": discontinuity_analysis,
            "included_boundaries": included_boundaries,
        }

    @staticmethod
    def _is_near_discontinuity(theta_val: float, discontinuities: list[dict]) -> bool:
        tol = 4.0 * math.ulp(max(1.0, abs(theta_val)))
        for item in discontinuities:
            if abs(theta_val - item["theta"]) <= tol:
                return True
        return False

    def _evaluate_polar_point(
        self,
        theta_val: float,
        r_ast: ast.AST,
        discontinuities: list[dict],
        budget: ParametricBudget,
        force_none: bool = False,
    ) -> dict:
        if force_none or self._is_near_discontinuity(theta_val, discontinuities):
            return {"theta": float(theta_val), "r": None, "x": None, "y": None}

        r_val = self.evaluator.safe_evaluate(r_ast, theta_val, budget=budget)
        if r_val is None:
            return {"theta": float(theta_val), "r": None, "x": None, "y": None}

        try:
            x_val = r_val * math.cos(theta_val)
            y_val = r_val * math.sin(theta_val)
        except (ValueError, OverflowError):
            return {"theta": float(theta_val), "r": None, "x": None, "y": None}

        if not (math.isfinite(x_val) and math.isfinite(y_val)):
            return {"theta": float(theta_val), "r": None, "x": None, "y": None}

        if x_val == 0.0:
            x_val = 0.0
        if y_val == 0.0:
            y_val = 0.0
        if r_val == 0.0:
            r_val = 0.0

        return {
            "theta": float(theta_val),
            "r": r_val,
            "x": x_val,
            "y": y_val,
        }

    @staticmethod
    def _interval_hits_discontinuity(
        theta1: float,
        theta2: float,
        discontinuities: list[dict],
    ) -> tuple[bool, bool]:
        has_confirmed = False
        has_uncertain = False
        for item in discontinuities:
            d_theta = item["theta"]
            bracket = item.get("bracket")
            hits = theta1 <= d_theta <= theta2
            if not hits and bracket is not None:
                hits = theta1 <= bracket[1] and theta2 >= bracket[0]
            if hits:
                if item["kind"] == "uncertain":
                    has_uncertain = True
                else:
                    has_confirmed = True
        return has_confirmed, has_uncertain

    def _refine_polar_interval(
        self,
        r_ast: ast.AST,
        p1: dict,
        p2: dict,
        depth: int,
        theta_span_total: float,
        discontinuities: list[dict],
        budget: ParametricBudget,
    ) -> list[dict]:
        theta1 = p1["theta"]
        theta2 = p2["theta"]
        if theta2 <= theta1:
            return []

        has_confirmed, has_uncertain = self._interval_hits_discontinuity(
            theta1,
            theta2,
            discontinuities,
        )

        min_sing_span = max(
            self.MIN_SINGULARITY_SPAN_RATIO * max(1.0, theta_span_total),
            16.0 * math.ulp(max(1.0, abs(theta1), abs(theta2))),
        )
        if (has_confirmed or has_uncertain) and (theta2 - theta1) <= min_sing_span:
            budget.stop_reasons.add(
                "uncertain_bracket_limit"
                if has_uncertain
                else "singularity_proximity_limit"
            )
            return []

        if depth >= self.MAX_ADAPTIVE_DEPTH:
            budget.depth_limit_reached = True
            budget.stop_reasons.add("depth_limit_reached")
            return []

        if budget.coordinate_count >= budget.max_coordinates:
            budget.coordinate_budget_exhausted = True
            budget.stop_reasons.add("coordinate_budget_exhausted")
            return []

        if budget.eval_count + 3 > budget.max_evaluations:
            budget.eval_budget_exhausted = True
            budget.stop_reasons.add("evaluation_budget_exhausted")
            return []

        dt = theta2 - theta1
        theta_q1 = theta1 + 0.25 * dt
        theta_mid = theta1 + 0.5 * dt
        theta_q3 = theta1 + 0.75 * dt

        if (
            theta_q1 <= theta1
            or theta_mid <= theta_q1
            or theta_q3 <= theta_mid
            or theta2 <= theta_q3
        ):
            return []

        pq1 = self._evaluate_polar_point(theta_q1, r_ast, discontinuities, budget)
        pmid = self._evaluate_polar_point(theta_mid, r_ast, discontinuities, budget)
        pq3 = self._evaluate_polar_point(theta_q3, r_ast, discontinuities, budget)

        probes = [pq1, pmid, pq3]
        all_pts = [p1, pq1, pmid, pq3, p2]
        valid_flags = [
            pt["x"] is not None and pt["y"] is not None for pt in all_pts
        ]
        p1_is_sing = self._is_near_discontinuity(theta1, discontinuities)
        p2_is_sing = self._is_near_discontinuity(theta2, discontinuities)
        interior_and_non_sing_flags = [
            flag
            for idx, flag in enumerate(valid_flags)
            if not (idx == 0 and p1_is_sing)
            and not (idx == 4 and p2_is_sing)
        ]
        mixed_validity = any(interior_and_non_sing_flags) and not all(
            interior_and_non_sing_flags
        )

        needs_subdivision = (
            dt > self.MAX_ANGULAR_STEP
            or mixed_validity
            or has_confirmed
            or has_uncertain
        )

        if not needs_subdivision:
            geom_pts = [
                pt
                for pt in all_pts
                if pt["x"] is not None and pt["y"] is not None
            ]
            if len(geom_pts) >= 3:
                scale = max(
                    max(abs(pt["x"]), abs(pt["y"]))
                    for pt in geom_pts
                )
                scale = max(scale, 1.0)
                allowed_err = (
                    self.ABSOLUTE_TOLERANCE + self.RELATIVE_TOLERANCE * scale
                )

                if all(valid_flags):
                    for alpha, probe in ((0.25, pq1), (0.5, pmid), (0.75, pq3)):
                        exp_x = (1.0 - alpha) * p1["x"] + alpha * p2["x"]
                        exp_y = (1.0 - alpha) * p1["y"] + alpha * p2["y"]
                        err = math.hypot(probe["x"] - exp_x, probe["y"] - exp_y)
                        if err > allowed_err:
                            needs_subdivision = True
                            break
                else:
                    g0, g_end = geom_pts[0], geom_pts[-1]
                    dt_geom = g_end["theta"] - g0["theta"]
                    if dt_geom > 0:
                        for mid_pt in geom_pts[1:-1]:
                            alpha = (mid_pt["theta"] - g0["theta"]) / dt_geom
                            exp_x = (1.0 - alpha) * g0["x"] + alpha * g_end["x"]
                            exp_y = (1.0 - alpha) * g0["y"] + alpha * g_end["y"]
                            err = math.hypot(
                                mid_pt["x"] - exp_x,
                                mid_pt["y"] - exp_y,
                            )
                            if err > allowed_err:
                                needs_subdivision = True
                                break

                if not needs_subdivision:
                    for idx in range(len(geom_pts) - 2):
                        a, b, c = geom_pts[idx], geom_pts[idx + 1], geom_pts[idx + 2]
                        v1x, v1y = b["x"] - a["x"], b["y"] - a["y"]
                        v2x, v2y = c["x"] - b["x"], c["y"] - b["y"]
                        len1 = math.hypot(v1x, v1y)
                        len2 = math.hypot(v2x, v2y)
                        if len1 > 1e-12 and len2 > 1e-12:
                            cos_theta = (v1x * v2x + v1y * v2y) / (len1 * len2)
                            if cos_theta < self.TURNING_ANGLE_COS_THRESHOLD:
                                needs_subdivision = True
                                break

                if (
                    not needs_subdivision
                    and depth == 0
                    and budget.eval_count < budget.max_evaluations
                ):
                    # Non-resonant golden-ratio probe helps detect high-frequency
                    # periodic aliasing on coarse base grids (finite probing cannot
                    # guarantee catching arbitrary frequencies).
                    alpha_gold = 0.6180339887498949
                    theta_gold = theta1 + alpha_gold * dt
                    if theta1 < theta_gold < theta2:
                        p_gold = self._evaluate_polar_point(
                            theta_gold, r_ast, discontinuities, budget
                        )
                        if (
                            p_gold["x"] is not None
                            and p_gold["y"] is not None
                            and all(valid_flags)
                        ):
                            exp_x = (1.0 - alpha_gold) * p1["x"] + alpha_gold * p2["x"]
                            exp_y = (1.0 - alpha_gold) * p1["y"] + alpha_gold * p2["y"]
                            if math.hypot(p_gold["x"] - exp_x, p_gold["y"] - exp_y) > allowed_err:
                                needs_subdivision = True

        if not needs_subdivision:
            return []

        admitted: list[dict] = []
        kept_probes: list[dict] = []
        for probe in probes:
            if budget.reserve_coordinate():
                admitted.append(probe)
                kept_probes.append(probe)

        if not kept_probes:
            return []

        budget.max_depth_reached = max(budget.max_depth_reached, depth + 1)

        if len(kept_probes) < 3:
            return admitted

        sub_pairs = (
            (p1, pq1),
            (pq1, pmid),
            (pmid, pq3),
            (pq3, p2),
        )
        for left_pt, right_pt in sub_pairs:
            admitted.extend(
                self._refine_polar_interval(
                    r_ast,
                    left_pt,
                    right_pt,
                    depth + 1,
                    theta_span_total,
                    discontinuities,
                    budget,
                )
            )
        return admitted

    def generate_polar_coordinates(
        self,
        r_equation: str,
        theta_min: float = 0.0,
        theta_max: float = 2.0 * math.pi,
        base_samples: int = 500,
        adaptive: bool = False,
        max_evaluations: int | None = None,
        max_coordinates: int | None = None,
    ) -> dict:
        if not math.isfinite(float(theta_min)):
            raise ValueError("theta_min must be finite")
        if not math.isfinite(float(theta_max)):
            raise ValueError("theta_max must be finite")
        if theta_min >= theta_max:
            raise ValueError("theta_min must be less than theta_max")
        if isinstance(base_samples, bool) or not isinstance(base_samples, int):
            raise ValueError("Samples must be an integer")
        if base_samples < 2 or base_samples > 10000:
            raise ValueError("Samples must be between 2 and 10000")

        budget = ParametricBudget(
            max_evaluations=(
                max_evaluations
                if max_evaluations is not None
                else self.MAX_POLAR_EVALUATIONS
            ),
            max_coordinates=(
                max_coordinates
                if max_coordinates is not None
                else self.MAX_COORDINATES
            ),
        )

        analysis = self.analyze_polar(
            r_equation,
            theta_min=theta_min,
            theta_max=theta_max,
            base_samples=base_samples,
            budget=budget,
        )

        r_ast = analysis["r_ast"]
        uniform_theta = analysis["uniform_theta"]
        discontinuities = analysis["theta_discontinuities"]
        discontinuity_meta = dict(analysis["theta_discontinuity_analysis"])
        included_boundaries = analysis["included_boundaries"]

        base_points: list[dict] = []
        special_theta_index: dict[float, int] = {}

        # Priority 1a: Singularities & excluded/uncertain boundaries.
        for item in discontinuities:
            theta_val = float(item["theta"])
            if theta_val in special_theta_index:
                existing_pt = base_points[special_theta_index[theta_val]]
                existing_pt["r"] = None
                existing_pt["x"] = None
                existing_pt["y"] = None
                continue
            if not budget.reserve_coordinate():
                discontinuity_meta["is_complete"] = False
                discontinuity_meta["truncated"] = True
                if discontinuity_meta["status"] == "complete":
                    discontinuity_meta["status"] = "truncated"
                break
            special_theta_index[theta_val] = len(base_points)
            base_points.append(
                self._evaluate_polar_point(
                    theta_val,
                    r_ast,
                    discontinuities,
                    budget,
                    force_none=True,
                )
            )

        # Priority 1b: Continuous included domain boundaries (e.g. sqrt(theta) at 0).
        for boundary in included_boundaries:
            theta_val = float(boundary["theta"])
            if theta_val in special_theta_index:
                continue
            if not budget.reserve_coordinate():
                break
            special_theta_index[theta_val] = len(base_points)
            base_points.append(
                self._evaluate_polar_point(
                    theta_val,
                    r_ast,
                    discontinuities,
                    budget,
                )
            )

        # Priority 2: Uniform base samples (skipping within 4 ULP of special points).
        special_theta_values = list(special_theta_index.keys())
        for theta_val in uniform_theta:
            if any(
                abs(theta_val - sp_t) <= 4.0 * math.ulp(max(1.0, abs(sp_t)))
                for sp_t in special_theta_values
            ):
                continue
            if not budget.reserve_coordinate():
                break
            base_points.append(
                self._evaluate_polar_point(
                    theta_val,
                    r_ast,
                    discontinuities,
                    budget,
                )
            )

        base_points.sort(key=lambda pt: pt["theta"])

        # Priority 3: Adaptive geometric + angular refinement.
        adaptive_points: list[dict] = []
        if adaptive:
            theta_span_total = theta_max - theta_min
            for idx in range(len(base_points) - 1):
                adaptive_points.extend(
                    self._refine_polar_interval(
                        r_ast,
                        base_points[idx],
                        base_points[idx + 1],
                        0,
                        theta_span_total,
                        discontinuities,
                        budget,
                    )
                )

        all_points = base_points + adaptive_points
        all_points.sort(key=lambda pt: pt["theta"])

        coordinates: list[dict] = []
        prev_theta: float | None = None
        for pt in all_points:
            theta_val = float(pt["theta"])
            if prev_theta is not None and theta_val == prev_theta:
                if pt["r"] is None or pt["x"] is None or pt["y"] is None:
                    coordinates[-1]["r"] = None
                    coordinates[-1]["x"] = None
                    coordinates[-1]["y"] = None
                continue
            prev_theta = theta_val
            coordinates.append({
                "theta": theta_val,
                "r": None if pt["r"] is None else float(pt["r"]),
                "x": None if pt["x"] is None else float(pt["x"]),
                "y": None if pt["y"] is None else float(pt["y"]),
            })

        serialized_discontinuities = [
            {
                "theta": float(item["theta"]),
                "kind": item["kind"],
                "source": item["source"],
                **(
                    {"limit_value": item["limit_value"]}
                    if item.get("limit_value") is not None
                    else {}
                ),
                **(
                    {"bracket": item["bracket"]}
                    if item.get("bracket") is not None
                    else {}
                ),
            }
            for item in discontinuities
        ]

        sampling_complete = not (
            budget.eval_budget_exhausted
            or budget.coordinate_budget_exhausted
            or budget.depth_limit_reached
        )

        return {
            "r_equation": r_equation,
            "adaptive": adaptive,
            "total_points": len(coordinates),
            "coordinates": coordinates,
            "interval": {"theta_min": theta_min, "theta_max": theta_max},
            "domain": analysis["domain"],
            "theta_discontinuities": serialized_discontinuities,
            "theta_discontinuity_analysis": discontinuity_meta,
            "sampling_metadata": {
                "sampling_method": "adaptive" if adaptive else "uniform",
                "evaluations_used": budget.eval_count,
                "max_evaluations": budget.max_evaluations,
                "max_depth_reached": budget.max_depth_reached,
                "max_depth": self.MAX_ADAPTIVE_DEPTH,
                "coordinate_count": len(coordinates),
                "max_coordinates": budget.max_coordinates,
                "is_complete": sampling_complete,
                "budget_exhausted": (
                    budget.eval_budget_exhausted
                    or budget.coordinate_budget_exhausted
                ),
                "evaluation_budget_exhausted": budget.eval_budget_exhausted,
                "coordinate_budget_exhausted": budget.coordinate_budget_exhausted,
                "depth_limit_reached": budget.depth_limit_reached,
                "stop_reasons": sorted(budget.stop_reasons),
            },
        }


polar_engine = PolarEngine()
