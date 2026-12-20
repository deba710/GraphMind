import ast
from dataclasses import dataclass, field
import math
import re

import sympy as sp
from sympy.calculus.util import continuous_domain
from sympy.polys.polyerrors import BasePolynomialError

from engine.domain_analyzer import DomainAnalyzer
from engine.equation_engine import EquationEngine, equation_engine


SYMPY_SOLVER_ERRORS = (
    ValueError,
    TypeError,
    NotImplementedError,
    ArithmeticError,
    RecursionError,
    sp.SympifyError,
    BasePolynomialError,
)


@dataclass
class ParametricBudget:
    """
    Shared evaluation and coordinate budget for a single parametric operation.
    """

    max_evaluations: int = 150_000
    max_coordinates: int = 50_000
    eval_count: int = 0
    coordinate_count: int = 0
    eval_budget_exhausted: bool = False
    coordinate_budget_exhausted: bool = False
    depth_limit_reached: bool = False
    max_depth_reached: int = 0
    stop_reasons: set[str] = field(default_factory=set)

    def consume_eval(self) -> bool:
        if self.eval_count >= self.max_evaluations:
            self.eval_budget_exhausted = True
            self.stop_reasons.add("evaluation_budget_exhausted")
            return False
        self.eval_count += 1
        return True

    def reserve_coordinate(self) -> bool:
        if self.coordinate_count >= self.max_coordinates:
            self.coordinate_budget_exhausted = True
            self.stop_reasons.add("coordinate_budget_exhausted")
            return False
        self.coordinate_count += 1
        return True


class ParametricExpressionParser:
    """
    Safe AST parser and SymPy converter for parametric equations in `t`.

    Reuses EquationEngine's operator, function, and constant whitelists while
    rejecting `x`, unknown variables, and unsupported Python AST constructs.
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

    def __init__(self, variable: str = "t"):
        self.variable = variable
        self.t_symbol = sp.Symbol(variable, real=True)

    def add_implicit_multiplication(self, expression: str) -> str:
        collapsed = expression.replace(" ", "")
        var = re.escape(self.variable)

        collapsed = re.sub(rf"(\d)(?={var}\b)", r"\1*", collapsed)
        collapsed = re.sub(rf"(\d|\b{var}|\))(?=\()", r"\1*", collapsed)
        collapsed = re.sub(rf"\)(?={var}\b)", r")*", collapsed)

        return collapsed

    def validate_expression(self, node: ast.AST) -> None:
        if isinstance(node, ast.Constant):
            if isinstance(node.value, bool):
                raise ValueError("Boolean values are not allowed")
            if isinstance(node.value, (int, float)):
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

        cleaned = equation.strip()
        var = re.escape(self.variable)
        cleaned = re.sub(
            rf"^[xXyY](?:\(\s*{var}\s*\))?\s*=",
            "",
            cleaned,
        )
        if not cleaned.strip():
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
                return self.t_symbol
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


class ParametricEvaluator:
    """
    Safe numerical evaluator and denominator-root finder for parametric ASTs.
    """

    def __init__(self, variable: str = "t"):
        self.variable = variable

    def evaluate_node(self, node: ast.AST, t: float) -> float | int:
        if isinstance(node, ast.Constant):
            if isinstance(node.value, bool):
                raise ValueError("Boolean values are not allowed")
            if isinstance(node.value, (int, float)):
                return node.value
            raise ValueError("Invalid constant")

        if isinstance(node, ast.Name):
            if node.id == self.variable:
                return t
            if node.id in EquationEngine.ALLOWED_CONSTANTS:
                return EquationEngine.ALLOWED_CONSTANTS[node.id]
            raise ValueError(f"Unknown variable: {node.id}")

        if isinstance(node, ast.BinOp):
            operator_type = type(node.op)
            if operator_type not in EquationEngine.BINARY_OPERATORS:
                raise ValueError("Unsupported operator")
            left = self.evaluate_node(node.left, t)
            right = self.evaluate_node(node.right, t)
            return EquationEngine.BINARY_OPERATORS[operator_type](left, right)

        if isinstance(node, ast.UnaryOp):
            operator_type = type(node.op)
            if operator_type not in EquationEngine.UNARY_OPERATORS:
                raise ValueError("Unsupported unary operator")
            operand = self.evaluate_node(node.operand, t)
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
            argument = self.evaluate_node(node.args[0], t)
            return EquationEngine.ALLOWED_FUNCTIONS[function_name](argument)

        raise ValueError("Unsupported mathematical expression")

    def safe_evaluate(
        self,
        node: ast.AST,
        t: float,
        budget: ParametricBudget | None = None,
    ) -> float | None:
        if budget is not None and not budget.consume_eval():
            return None
        try:
            value = float(self.evaluate_node(node, t))
            if not math.isfinite(value):
                return None
            return value
        except (ValueError, TypeError, ZeroDivisionError, OverflowError):
            return None

    def _ast_depends_on_variable(self, node: ast.AST) -> bool:
        return any(
            isinstance(child, ast.Name) and child.id == self.variable
            for child in ast.walk(node)
        )

    def _iter_variable_multiplicative_factors(self, node: ast.AST):
        if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Mult):
            yield from self._iter_variable_multiplicative_factors(node.left)
            yield from self._iter_variable_multiplicative_factors(node.right)
            return
        if self._ast_depends_on_variable(node):
            yield node

    def _evaluate_constant_ast(self, node: ast.AST) -> float | None:
        """
        Statically evaluate an AST subtree that has no variable references,
        without consuming the `t`-evaluation budget.
        """
        if self._ast_depends_on_variable(node):
            return None
        try:
            value = float(self.evaluate_node(node, 0.0))
            if not math.isfinite(value):
                return None
            return value
        except (ValueError, TypeError, ZeroDivisionError, OverflowError):
            return None

    def _collect_denominator_specs(
        self,
        expression: ast.AST,
    ) -> list[tuple[ast.AST, ast.AST | None]]:
        specs: list[tuple[ast.AST, ast.AST | None]] = []
        for node in ast.walk(expression):
            if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Div):
                for factor_node in self._iter_variable_multiplicative_factors(
                    node.right
                ):
                    specs.append((factor_node, None))
            elif isinstance(node, ast.BinOp) and isinstance(node.op, ast.Pow):
                if not self._ast_depends_on_variable(node.left):
                    continue
                if not self._ast_depends_on_variable(node.right):
                    exponent_value = self._evaluate_constant_ast(node.right)
                    if exponent_value is not None and exponent_value < 0:
                        for factor_node in (
                            self._iter_variable_multiplicative_factors(
                                node.left
                            )
                        ):
                            specs.append((factor_node, None))
                else:
                    specs.append((node.left, node.right))
        return specs

    def _minimize_absolute_denominator(
        self,
        denominator: ast.AST,
        left: float,
        right: float,
        budget: ParametricBudget | None = None,
    ) -> tuple[float, float] | None:
        ratio = (math.sqrt(5) - 1) / 2
        first = right - ratio * (right - left)
        second = left + ratio * (right - left)

        first_raw = self.safe_evaluate(denominator, first, budget=budget)
        second_raw = self.safe_evaluate(denominator, second, budget=budget)
        if first_raw is None or second_raw is None:
            return None

        first_val = abs(first_raw)
        second_val = abs(second_raw)

        for _ in range(80):
            if budget is not None and budget.eval_budget_exhausted:
                return None
            if first_val <= second_val:
                right = second
                second = first
                second_val = first_val
                first = right - ratio * (right - left)
                nxt = self.safe_evaluate(denominator, first, budget=budget)
                if nxt is None:
                    return None
                first_val = abs(nxt)
            else:
                left = first
                first = second
                first_val = second_val
                second = left + ratio * (right - left)
                nxt = self.safe_evaluate(denominator, second, budget=budget)
                if nxt is None:
                    return None
                second_val = abs(nxt)

        midpoint = (left + right) / 2
        mid_raw = self.safe_evaluate(denominator, midpoint, budget=budget)
        if mid_raw is None:
            return None
        return midpoint, abs(mid_raw)

    def _find_t_denominator_root_records(
        self,
        expression: ast.AST,
        t_values: list[float],
        budget: ParametricBudget | None = None,
    ) -> tuple[list[dict], bool]:
        denominator_specs = self._collect_denominator_specs(expression)
        root_records: list[dict] = []
        subdivisions = EquationEngine.ROOT_SEARCH_SUBDIVISIONS
        root_tol = EquationEngine.ROOT_TOLERANCE

        for factor_index, (denominator, exponent_node) in enumerate(
            denominator_specs
        ):
            candidate_records: list[dict] = []

            for index in range(len(t_values) - 1):
                if budget is not None and budget.eval_budget_exhausted:
                    break

                left = t_values[index]
                right = t_values[index + 1]
                search_t = [
                    left + (right - left) * step / subdivisions
                    for step in range(subdivisions + 1)
                ]
                search_values = [
                    self.safe_evaluate(denominator, t_val, budget=budget)
                    for t_val in search_t
                ]

                for t_val, value in zip(search_t, search_values):
                    if value == 0:
                        candidate_records.append({
                            "t": float(t_val),
                            "factor_index": factor_index,
                            "denominator_ast": denominator,
                            "method": "grid",
                            "bracket": (float(t_val), float(t_val)),
                            "bracket_certified": False,
                        })

                bisected_subintervals: set[int] = set()
                for sub_index in range(subdivisions):
                    if budget is not None and budget.eval_budget_exhausted:
                        break
                    low = search_t[sub_index]
                    high = search_t[sub_index + 1]
                    low_val = search_values[sub_index]
                    high_val = search_values[sub_index + 1]

                    if low_val is None or high_val is None:
                        continue
                    if low_val == 0 or high_val == 0:
                        continue
                    if low_val * high_val >= 0:
                        continue

                    for _ in range(60):
                        middle = (low + high) / 2
                        middle_val = self.safe_evaluate(
                            denominator,
                            middle,
                            budget=budget,
                        )
                        if middle_val is None:
                            break
                        if middle_val == 0:
                            low = middle
                            high = middle
                            break
                        if low_val * middle_val < 0:
                            high = middle
                        else:
                            low = middle
                            low_val = middle_val

                    bisected_subintervals.add(sub_index)
                    candidate_records.append({
                        "t": float((low + high) / 2),
                        "factor_index": factor_index,
                        "denominator_ast": denominator,
                        "method": "bisection",
                        "bracket": (
                            float(min(low, high)),
                            float(max(low, high)),
                        ),
                        "bracket_certified": False,
                    })

                for sub_index in range(1, subdivisions):
                    if budget is not None and budget.eval_budget_exhausted:
                        break
                    prev_val = search_values[sub_index - 1]
                    curr_val = search_values[sub_index]
                    next_val = search_values[sub_index + 1]

                    if prev_val is None or curr_val is None or next_val is None:
                        continue
                    if (
                        (sub_index - 1) in bisected_subintervals
                        or sub_index in bisected_subintervals
                    ):
                        continue
                    if not (
                        abs(curr_val) <= abs(prev_val)
                        and abs(curr_val) <= abs(next_val)
                    ):
                        continue

                    minimum = self._minimize_absolute_denominator(
                        denominator,
                        search_t[sub_index - 1],
                        search_t[sub_index + 1],
                        budget=budget,
                    )
                    if minimum is None:
                        continue
                    root_t, minimum_val = minimum
                    local_scale = max(
                        abs(prev_val),
                        abs(curr_val),
                        abs(next_val),
                        1e-300,
                    )
                    if minimum_val <= root_tol * local_scale:
                        candidate_records.append({
                            "t": float(root_t),
                            "factor_index": factor_index,
                            "denominator_ast": denominator,
                            "method": "minimum",
                            "bracket": None,
                            "bracket_certified": False,
                            "search_interval": (
                                float(
                                    min(
                                        search_t[sub_index - 1],
                                        search_t[sub_index + 1],
                                    )
                                ),
                                float(
                                    max(
                                        search_t[sub_index - 1],
                                        search_t[sub_index + 1],
                                    )
                                ),
                            ),
                        })

            if exponent_node is None:
                root_records.extend(candidate_records)
            else:
                for record in candidate_records:
                    exp_val = self.safe_evaluate(
                        exponent_node,
                        record["t"],
                        budget=budget,
                    )
                    if exp_val is not None and exp_val < 0:
                        root_records.append(record)

        method_priority = {"grid": 2, "bisection": 1, "minimum": 0}
        unique_records: list[dict] = []

        def are_same_raw_numeric_record(first: dict, second: dict) -> bool:
            return (
                first["factor_index"] == second["factor_index"]
                and first["t"] == second["t"]
            )

        for record in sorted(
            root_records,
            key=lambda item: (item["t"], -method_priority[item["method"]]),
        ):
            if not unique_records:
                unique_records.append(record)
                continue
            if not are_same_raw_numeric_record(record, unique_records[-1]):
                unique_records.append(record)
            elif (
                method_priority[record["method"]]
                > method_priority[unique_records[-1]["method"]]
            ):
                unique_records[-1] = record

        eval_exhausted = bool(budget is not None and budget.eval_budget_exhausted)
        return unique_records, eval_exhausted


class ParametricEngine:
    """
    Parametric curve coordinate generator, domain analyzer, and singularity
    tracker operating on `(x(t), y(t))` over `[t_min, t_max]`.
    """

    MAX_ADAPTIVE_DEPTH = EquationEngine.MAX_ADAPTIVE_DEPTH
    MAX_COORDINATES = EquationEngine.MAX_COORDINATES
    MAX_PARAMETRIC_EVALUATIONS = 150_000
    ABSOLUTE_TOLERANCE = EquationEngine.ABSOLUTE_TOLERANCE
    RELATIVE_TOLERANCE = EquationEngine.RELATIVE_TOLERANCE
    MIN_SINGULARITY_SPAN_RATIO = 1e-12
    TURNING_ANGLE_COS_THRESHOLD = math.cos(math.radians(15.0))

    def __init__(self, base_engine: EquationEngine = equation_engine):
        self.base_engine = base_engine
        self.parser = ParametricExpressionParser("t")
        self.evaluator = ParametricEvaluator("t")
        self.domain_analyzer = DomainAnalyzer(base_engine, variable="t")

    @staticmethod
    def _is_exact_symbolic(value) -> bool:
        return (
            value is not None
            and isinstance(value, sp.Basic)
            and not value.has(sp.Float)
        )

    @staticmethod
    def _symbolic_equal(first, second) -> bool:
        if first is None or second is None:
            return False
        if first == second:
            return True
        try:
            diff = sp.simplify(first - second)
            return diff == 0 or getattr(diff, "is_zero", None) is True
        except SYMPY_SOLVER_ERRORS:
            return False

    def _is_proven_zero(self, sym_expr: sp.Expr, sym_t: sp.Basic) -> bool:
        try:
            sub_val = sp.simplify(sym_expr.subs(self.parser.t_symbol, sym_t))
            return sub_val == 0 or getattr(sub_val, "is_zero", None) is True
        except SYMPY_SOLVER_ERRORS:
            return False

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
                self.parser.t_symbol,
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

    def _analyze_component(
        self,
        raw_equation: str,
        ast_node: ast.AST,
        sym_expr: sp.Expr,
        uniform_t: list[float],
        t_min: float,
        t_max: float,
        component_label: str,
        budget: ParametricBudget,
    ) -> dict:
        t_sym = self.parser.t_symbol
        domain_result, raw_domain = self.domain_analyzer._analyze_sympy_with_raw(
            raw_equation,
            sym_expr,
        )

        truncated = False
        failed = False
        reasons: list[str] = []

        if domain_result.get("status") == "unresolved":
            failed = True
            if domain_result.get("reason"):
                reasons.append(domain_result["reason"])

        symbolic_candidates = self.base_engine.find_symbolic_singularity_candidates(
            sym_expr,
            t_sym,
            t_min,
            t_max,
        )
        if getattr(symbolic_candidates, "truncated", False):
            truncated = True
        if getattr(symbolic_candidates, "failed", False):
            failed = True
        if getattr(symbolic_candidates, "reason", None):
            reasons.append(symbolic_candidates.reason)

        # Build initial confirmed candidate pool from symbolic singularities.
        merged_singularities: list[dict] = []

        def add_symbolic_candidate(
            t_num: float,
            sym_val: sp.Basic | None,
            kind: str,
            source: str,
        ) -> None:
            for existing in merged_singularities:
                if sym_val is not None and existing.get("symbolic_t") is not None:
                    if self._symbolic_equal(sym_val, existing["symbolic_t"]):
                        return
                elif existing["t"] == t_num and existing["kind"] == kind:
                    return
            merged_singularities.append({
                "t": float(t_num),
                "symbolic_t": sym_val,
                "component": component_label,
                "kind": kind,
                "source": source,
                "bracket": None,
            })

        for cand in symbolic_candidates:
            add_symbolic_candidate(
                cand["x"],
                cand.get("symbolic_x"),
                "singularity",
                "symbolic",
            )

        included_boundaries: list[dict] = []
        if raw_domain is not None:
            for boundary in self.domain_analyzer.extract_symbolic_boundaries(
                raw_domain
            ):
                sym_b = boundary.get("symbolic_value")
                try:
                    num_b = float(sp.N(sym_b))
                except SYMPY_SOLVER_ERRORS:
                    failed = True
                    reasons.append(
                        f"Boundary conversion failed for {boundary.get('value')}"
                    )
                    continue
                if not math.isfinite(num_b) or num_b < t_min or num_b > t_max:
                    continue

                if boundary["included"] is True and boundary.get("status") != "unresolved":
                    included_boundaries.append({
                        "t": num_b,
                        "symbolic_t": sym_b,
                    })
                elif boundary["included"] is False:
                    add_symbolic_candidate(
                        num_b,
                        sym_b,
                        "excluded_boundary",
                        "domain_boundary",
                    )
                else:
                    failed = True
                    reasons.append(
                        f"Unresolved domain boundary at {boundary.get('value')}"
                    )
                    add_symbolic_candidate(
                        num_b,
                        sym_b,
                        "uncertain",
                        "domain_boundary",
                    )

        # Numerical t-denominator root search sharing the global budget.
        numeric_records, eval_exhausted = self.evaluator._find_t_denominator_root_records(
            ast_node,
            uniform_t,
            budget=budget,
        )
        if eval_exhausted:
            truncated = True
            reasons.append(
                "Evaluation budget exhausted during numerical singularity search"
            )

        for record in numeric_records:
            denom_sym = self.parser.convert_to_sympy(record["denominator_ast"])
            t_num = record["t"]
            method = record["method"]

            if method == "bisection":
                certified, cert_reason = self._certify_bisection_bracket(
                    record,
                    denom_sym,
                )
                record["bracket_certified"] = certified
                if cert_reason:
                    failed = True
                    reasons.append(cert_reason)

                if certified:
                    low_b, high_b = record["bracket"]
                    ulp_pad = math.ulp(max(1.0, abs(low_b), abs(high_b)))
                    matches = [
                        cand
                        for cand in merged_singularities
                        if cand.get("symbolic_t") is not None
                        and (low_b - ulp_pad) <= cand["t"] <= (high_b + ulp_pad)
                        and self._is_proven_zero(denom_sym, cand["symbolic_t"])
                    ]
                    if len(matches) == 1:
                        continue

                    merged_singularities.append({
                        "t": float(t_num),
                        "symbolic_t": None,
                        "component": component_label,
                        "kind": "uncertain",
                        "source": "numeric_bracket",
                        "bracket": list(record["bracket"]),
                    })
                    failed = True
                    reasons.append(
                        f"Certified bracket at t={t_num} lacks exact symbolic root"
                    )
                    continue

                merged_singularities.append({
                    "t": float(t_num),
                    "symbolic_t": None,
                    "component": component_label,
                    "kind": "uncertain",
                    "source": "numeric_uncertain",
                    "bracket": list(record["bracket"]),
                })
                failed = True
                reasons.append(
                    f"Uncertified bisection bracket at t={t_num}"
                )
                continue

            if method == "grid":
                exact_grid_sym = (
                    sp.Integer(int(t_num))
                    if float(t_num).is_integer()
                    else sp.Rational(t_num)
                )
                if self._is_proven_zero(denom_sym, exact_grid_sym):
                    add_symbolic_candidate(
                        float(t_num),
                        exact_grid_sym,
                        "singularity",
                        "symbolic",
                    )
                else:
                    merged_singularities.append({
                        "t": float(t_num),
                        "symbolic_t": None,
                        "component": component_label,
                        "kind": "uncertain",
                        "source": "numeric_uncertain",
                        "bracket": list(record["bracket"]),
                    })
                    failed = True
                    reasons.append(
                        f"Uncertified grid zero at t={t_num}"
                    )
                continue

            # method == "minimum"
            search_interval = record.get("search_interval")
            if search_interval is not None:
                low_s, high_s = search_interval
                ulp_pad = 4.0 * math.ulp(max(1.0, abs(low_s), abs(high_s)))
                matches = [
                    cand
                    for cand in merged_singularities
                    if cand.get("symbolic_t") is not None
                    and (low_s - ulp_pad) <= cand["t"] <= (high_s + ulp_pad)
                    and self._is_proven_zero(denom_sym, cand["symbolic_t"])
                ]
                if len(matches) == 1:
                    continue

            merged_singularities.append({
                "t": float(t_num),
                "symbolic_t": None,
                "component": component_label,
                "kind": "uncertain",
                "source": "numeric_uncertain",
                "bracket": (
                    list(search_interval)
                    if search_interval is not None
                    else None
                ),
            })
            failed = True
            reasons.append(
                f"Uncertified minimum candidate at t={t_num}"
            )

        status = "failed" if failed else ("truncated" if truncated else "complete")
        is_complete = status == "complete" and not truncated and not failed

        return {
            "domain_result": domain_result,
            "raw_domain": raw_domain,
            "discontinuities": merged_singularities,
            "included_boundaries": included_boundaries,
            "analysis_meta": {
                "status": status,
                "is_complete": is_complete,
                "truncated": truncated,
                "failed": failed,
                "max_candidates": self.base_engine.MAX_PERIODIC_CANDIDATES,
                "reason": "; ".join(dict.fromkeys(reasons)) if reasons else None,
            },
        }

    def _merge_component_discontinuities(
        self,
        x_items: list[dict],
        y_items: list[dict],
    ) -> list[dict]:
        merged: list[dict] = [dict(item) for item in x_items]
        kind_priority = {"singularity": 2, "excluded_boundary": 1, "uncertain": 0}

        for y_item in y_items:
            matched_idx = None
            for idx, existing in enumerate(merged):
                if (
                    y_item.get("symbolic_t") is not None
                    and existing.get("symbolic_t") is not None
                    and self._symbolic_equal(
                        y_item["symbolic_t"],
                        existing["symbolic_t"],
                    )
                ):
                    matched_idx = idx
                    break
                if (
                    y_item.get("symbolic_t") is None
                    and existing.get("symbolic_t") is None
                    and y_item["t"] == existing["t"]
                ):
                    matched_idx = idx
                    break

            if matched_idx is None:
                merged.append(dict(y_item))
            else:
                target = merged[matched_idx]
                target["component"] = "both"
                if kind_priority[y_item["kind"]] > kind_priority[target["kind"]]:
                    target["kind"] = y_item["kind"]
                if target.get("bracket") is None and y_item.get("bracket") is not None:
                    target["bracket"] = y_item["bracket"]

        merged.sort(key=lambda item: item["t"])
        return merged

    def _compute_shared_domain(
        self,
        x_eq: str,
        y_eq: str,
        x_res: dict,
        x_raw: sp.Set | None,
        y_res: dict,
        y_raw: sp.Set | None,
    ) -> dict:
        combined_eq = f"({x_eq}, {y_eq})"
        if (
            x_res.get("status") != "success"
            or y_res.get("status") != "success"
            or x_raw is None
            or y_raw is None
        ):
            reasons = [
                res.get("reason")
                for res in (x_res, y_res)
                if res.get("status") == "unresolved" and res.get("reason")
            ]
            return {
                "status": "unresolved",
                "equation": combined_eq,
                "domain": None,
                "boundaries": [],
                "reason": (
                    "; ".join(reasons)
                    if reasons
                    else "Component domain could not be resolved"
                ),
            }

        try:
            shared_set = sp.Intersection(x_raw, y_raw)
            serialized_domain = self.domain_analyzer._serialize_set(shared_set)
            boundaries = self.domain_analyzer._extract_boundaries(shared_set)
            return {
                "status": "success",
                "equation": combined_eq,
                "domain": serialized_domain,
                "boundaries": boundaries,
            }
        except SYMPY_SOLVER_ERRORS as error:
            return {
                "status": "unresolved",
                "equation": combined_eq,
                "domain": None,
                "boundaries": [],
                "reason": str(error),
            }
        except RuntimeError as error:
            return {
                "status": "unresolved",
                "equation": combined_eq,
                "domain": None,
                "boundaries": [],
                "reason": (
                    f"Domain solver runtime error: "
                    f"{type(error).__name__}: {error}"
                ),
            }

    @staticmethod
    def _aggregate_discontinuity_meta(x_meta: dict, y_meta: dict) -> dict:
        truncated = bool(x_meta["truncated"] or y_meta["truncated"])
        failed = bool(x_meta["failed"] or y_meta["failed"])
        status = "failed" if failed else ("truncated" if truncated else "complete")
        reasons = [
            text for text in (x_meta.get("reason"), y_meta.get("reason")) if text
        ]
        return {
            "status": status,
            "is_complete": status == "complete" and not truncated and not failed,
            "truncated": truncated,
            "failed": failed,
            "max_candidates": max(
                x_meta["max_candidates"],
                y_meta["max_candidates"],
            ),
            "reason": "; ".join(dict.fromkeys(reasons)) if reasons else None,
        }

    def analyze_parametric(
        self,
        x_equation: str,
        y_equation: str,
        t_min: float = -10.0,
        t_max: float = 10.0,
        base_samples: int = 500,
        budget: ParametricBudget | None = None,
    ) -> dict:
        x_ast = self.parser.parse(x_equation)
        y_ast = self.parser.parse(y_equation)
        x_sym = self.parser.convert_to_sympy(x_ast)
        y_sym = self.parser.convert_to_sympy(y_ast)

        step = (t_max - t_min) / (base_samples - 1)
        uniform_t = [t_min + i * step for i in range(base_samples)]

        active_budget = budget or ParametricBudget(
            max_evaluations=self.MAX_PARAMETRIC_EVALUATIONS,
            max_coordinates=self.MAX_COORDINATES,
        )

        x_comp = self._analyze_component(
            x_equation,
            x_ast,
            x_sym,
            uniform_t,
            t_min,
            t_max,
            "x",
            active_budget,
        )
        y_comp = self._analyze_component(
            y_equation,
            y_ast,
            y_sym,
            uniform_t,
            t_min,
            t_max,
            "y",
            active_budget,
        )

        merged_discontinuities = self._merge_component_discontinuities(
            x_comp["discontinuities"],
            y_comp["discontinuities"],
        )
        discontinuity_meta = self._aggregate_discontinuity_meta(
            x_comp["analysis_meta"],
            y_comp["analysis_meta"],
        )
        shared_domain = self._compute_shared_domain(
            x_equation,
            y_equation,
            x_comp["domain_result"],
            x_comp["raw_domain"],
            y_comp["domain_result"],
            y_comp["raw_domain"],
        )

        return {
            "x_ast": x_ast,
            "y_ast": y_ast,
            "uniform_t": uniform_t,
            "domain": {
                "x_component_domain": x_comp["domain_result"],
                "y_component_domain": y_comp["domain_result"],
                "shared_parameter_domain": shared_domain,
            },
            "included_boundaries": (
                x_comp["included_boundaries"] + y_comp["included_boundaries"]
            ),
            "t_discontinuities": merged_discontinuities,
            "t_discontinuity_analysis": discontinuity_meta,
        }

    @staticmethod
    def _is_near_singularity(t_val: float, disc_list: list[dict], comp: str) -> bool:
        for item in disc_list:
            if item["component"] not in (comp, "both"):
                continue
            if item["kind"] == "uncertain":
                continue
            t_sing = item["t"]
            tol = math.ulp(max(1.0, abs(t_sing)))
            if abs(t_val - t_sing) <= tol:
                return True
        return False

    def _evaluate_pair(
        self,
        t_val: float,
        x_ast: ast.AST,
        y_ast: ast.AST,
        discontinuities: list[dict],
        budget: ParametricBudget,
        force_x_none: bool = False,
        force_y_none: bool = False,
    ) -> dict:
        if force_x_none or self._is_near_singularity(t_val, discontinuities, "x"):
            x_val = None
        else:
            x_val = self.evaluator.safe_evaluate(x_ast, t_val, budget=budget)

        if force_y_none or self._is_near_singularity(t_val, discontinuities, "y"):
            y_val = None
        else:
            y_val = self.evaluator.safe_evaluate(y_ast, t_val, budget=budget)

        return {"t": float(t_val), "x": x_val, "y": y_val}

    def _interval_hits_discontinuity(
        self,
        t1: float,
        t2: float,
        discontinuities: list[dict],
    ) -> tuple[bool, bool]:
        has_confirmed = False
        has_uncertain = False
        for item in discontinuities:
            bracket = item.get("bracket")
            if bracket is not None:
                if max(t1, bracket[0]) <= min(t2, bracket[1]):
                    has_uncertain = True
            t_d = item["t"]
            if t1 < t_d < t2:
                if item["kind"] == "uncertain":
                    has_uncertain = True
                else:
                    has_confirmed = True
        return has_confirmed, has_uncertain

    def _refine_parametric_interval(
        self,
        x_ast: ast.AST,
        y_ast: ast.AST,
        p1: dict,
        p2: dict,
        depth: int,
        t_span_total: float,
        discontinuities: list[dict],
        budget: ParametricBudget,
    ) -> list[dict]:
        t1 = p1["t"]
        t2 = p2["t"]
        if t2 <= t1:
            return []

        has_confirmed, has_uncertain = self._interval_hits_discontinuity(
            t1,
            t2,
            discontinuities,
        )

        min_sing_span = max(
            self.MIN_SINGULARITY_SPAN_RATIO * max(1.0, t_span_total),
            16.0 * math.ulp(max(1.0, abs(t1), abs(t2))),
        )
        if (has_confirmed or has_uncertain) and (t2 - t1) <= min_sing_span:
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

        if budget.eval_count + 6 > budget.max_evaluations:
            budget.eval_budget_exhausted = True
            budget.stop_reasons.add("evaluation_budget_exhausted")
            return []

        dt = t2 - t1
        t_q1 = t1 + 0.25 * dt
        t_mid = t1 + 0.5 * dt
        t_q3 = t1 + 0.75 * dt

        if t_q1 <= t1 or t_mid <= t_q1 or t_q3 <= t_mid or t2 <= t_q3:
            return []

        pq1 = self._evaluate_pair(t_q1, x_ast, y_ast, discontinuities, budget)
        pmid = self._evaluate_pair(t_mid, x_ast, y_ast, discontinuities, budget)
        pq3 = self._evaluate_pair(t_q3, x_ast, y_ast, discontinuities, budget)

        probes = [pq1, pmid, pq3]
        all_pts = [p1, pq1, pmid, pq3, p2]
        valid_flags = [
            pt["x"] is not None and pt["y"] is not None for pt in all_pts
        ]
        p1_is_known_sing = self._is_near_singularity(
            t1, discontinuities, "x"
        ) or self._is_near_singularity(t1, discontinuities, "y")
        p2_is_known_sing = self._is_near_singularity(
            t2, discontinuities, "x"
        ) or self._is_near_singularity(t2, discontinuities, "y")
        interior_and_non_sing_flags = [
            flag
            for idx, flag in enumerate(valid_flags)
            if not (idx == 0 and p1_is_known_sing)
            and not (idx == 4 and p2_is_known_sing)
        ]
        mixed_validity = any(interior_and_non_sing_flags) and not all(
            interior_and_non_sing_flags
        )

        needs_subdivision = mixed_validity or has_confirmed or has_uncertain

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
                    # Endpoint singularity with valid interior/opposite points:
                    # check linearity across the valid sub-chord [geom_pts[0], geom_pts[-1]].
                    g0, g_end = geom_pts[0], geom_pts[-1]
                    dt_geom = g_end["t"] - g0["t"]
                    if dt_geom > 0:
                        for mid_pt in geom_pts[1:-1]:
                            alpha = (mid_pt["t"] - g0["t"]) / dt_geom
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
                self._refine_parametric_interval(
                    x_ast,
                    y_ast,
                    left_pt,
                    right_pt,
                    depth + 1,
                    t_span_total,
                    discontinuities,
                    budget,
                )
            )
        return admitted

    def generate_parametric_coordinates(
        self,
        x_equation: str,
        y_equation: str,
        t_min: float = -10.0,
        t_max: float = 10.0,
        base_samples: int = 500,
        adaptive: bool = False,
        max_evaluations: int | None = None,
        max_coordinates: int | None = None,
    ) -> dict:
        if not math.isfinite(float(t_min)):
            raise ValueError("t_min must be finite")
        if not math.isfinite(float(t_max)):
            raise ValueError("t_max must be finite")
        if t_min >= t_max:
            raise ValueError("t_min must be less than t_max")
        if isinstance(base_samples, bool) or not isinstance(base_samples, int):
            raise ValueError("Samples must be an integer")
        if base_samples < 2 or base_samples > 10000:
            raise ValueError("Samples must be between 2 and 10000")

        budget = ParametricBudget(
            max_evaluations=(
                max_evaluations
                if max_evaluations is not None
                else self.MAX_PARAMETRIC_EVALUATIONS
            ),
            max_coordinates=(
                max_coordinates
                if max_coordinates is not None
                else self.MAX_COORDINATES
            ),
        )

        analysis = self.analyze_parametric(
            x_equation,
            y_equation,
            t_min=t_min,
            t_max=t_max,
            base_samples=base_samples,
            budget=budget,
        )

        x_ast = analysis["x_ast"]
        y_ast = analysis["y_ast"]
        uniform_t = analysis["uniform_t"]
        discontinuities = analysis["t_discontinuities"]
        discontinuity_meta = dict(analysis["t_discontinuity_analysis"])
        included_boundaries = analysis["included_boundaries"]

        base_points: list[dict] = []
        special_t_index: dict[float, int] = {}

        # Priority 1a: Singularities & excluded/uncertain boundaries.
        for item in discontinuities:
            t_val = float(item["t"])
            comp = item["component"]
            if t_val in special_t_index:
                existing_pt = base_points[special_t_index[t_val]]
                if comp in ("x", "both"):
                    existing_pt["x"] = None
                if comp in ("y", "both"):
                    existing_pt["y"] = None
                continue
            if not budget.reserve_coordinate():
                discontinuity_meta["is_complete"] = False
                discontinuity_meta["truncated"] = True
                if discontinuity_meta["status"] == "complete":
                    discontinuity_meta["status"] = "truncated"
                break
            special_t_index[t_val] = len(base_points)
            base_points.append(
                self._evaluate_pair(
                    t_val,
                    x_ast,
                    y_ast,
                    discontinuities,
                    budget,
                    force_x_none=comp in ("x", "both"),
                    force_y_none=comp in ("y", "both"),
                )
            )

        # Priority 1b: Continuous included domain boundaries (e.g. sqrt(t) at t=0).
        for boundary in included_boundaries:
            t_val = float(boundary["t"])
            if t_val in special_t_index:
                continue
            if not budget.reserve_coordinate():
                break
            special_t_index[t_val] = len(base_points)
            base_points.append(
                self._evaluate_pair(
                    t_val,
                    x_ast,
                    y_ast,
                    discontinuities,
                    budget,
                )
            )

        # Priority 2: Uniform base samples (skipping within 4 ULP of special points).
        special_t_values = list(special_t_index.keys())
        for t_val in uniform_t:
            if any(
                abs(t_val - sp_t) <= 4.0 * math.ulp(max(1.0, abs(sp_t)))
                for sp_t in special_t_values
            ):
                continue
            if not budget.reserve_coordinate():
                break
            base_points.append(
                self._evaluate_pair(
                    t_val,
                    x_ast,
                    y_ast,
                    discontinuities,
                    budget,
                )
            )

        base_points.sort(key=lambda pt: pt["t"])

        # Priority 3: Adaptive 2D geometric refinement.
        adaptive_points: list[dict] = []
        if adaptive:
            t_span_total = t_max - t_min
            for idx in range(len(base_points) - 1):
                adaptive_points.extend(
                    self._refine_parametric_interval(
                        x_ast,
                        y_ast,
                        base_points[idx],
                        base_points[idx + 1],
                        0,
                        t_span_total,
                        discontinuities,
                        budget,
                    )
                )

        all_points = base_points + adaptive_points
        all_points.sort(key=lambda pt: pt["t"])

        coordinates: list[dict] = []
        prev_t: float | None = None
        for pt in all_points:
            t_val = float(pt["t"])
            if prev_t is not None and t_val == prev_t:
                if pt["x"] is None:
                    coordinates[-1]["x"] = None
                if pt["y"] is None:
                    coordinates[-1]["y"] = None
                continue
            prev_t = t_val
            coordinates.append({
                "t": t_val,
                "x": None if pt["x"] is None else round(pt["x"], 8),
                "y": None if pt["y"] is None else round(pt["y"], 8),
            })

        serialized_discontinuities = [
            {
                "t": float(item["t"]),
                "component": item["component"],
                "kind": item["kind"],
                "source": item["source"],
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
            "x_equation": x_equation,
            "y_equation": y_equation,
            "adaptive": adaptive,
            "total_points": len(coordinates),
            "coordinates": coordinates,
            "interval": {"t_min": t_min, "t_max": t_max},
            "domain": analysis["domain"],
            "t_discontinuities": serialized_discontinuities,
            "t_discontinuity_analysis": discontinuity_meta,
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


parametric_engine = ParametricEngine()
