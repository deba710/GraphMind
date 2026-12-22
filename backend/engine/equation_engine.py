
import ast
from collections.abc import Callable
import math
import operator
import re

import sympy as sp
from sympy.polys.polyerrors import BasePolynomialError
from engine.domain_analyzer import DomainAnalyzer


SYMPY_SOLVER_ERRORS = (
    ValueError,
    TypeError,
    NotImplementedError,
    ArithmeticError,
    RecursionError,
    sp.SympifyError,
    BasePolynomialError,
)


class SymbolicCandidateList(list):
    """
    List subclass preserving standard list behavior while attaching
    explicit completeness, truncation, and failure status metadata.
    """

    def __init__(
        self,
        iterable=(),
        *,
        status=None,
        is_complete=None,
        truncated=False,
        failed=False,
        max_candidates=None,
        reason=None,
    ):
        super().__init__(iterable)
        self.truncated = bool(truncated)
        self.failed = bool(failed)

        if status is None:
            if self.failed:
                status = "failed"
            elif self.truncated:
                status = "truncated"
            else:
                status = "complete"
        self.status = status

        if is_complete is None:
            self.is_complete = not (
                self.truncated or self.failed or self.status != "complete"
            )
        else:
            self.is_complete = bool(is_complete)

        self.max_candidates = max_candidates
        self.reason = reason


class EquationEngine:

    def __init__(self):
        self.domain_analyzer = DomainAnalyzer(self)

    ALLOWED_FUNCTIONS = {
        "sin": math.sin,
        "cos": math.cos,
        "tan": math.tan,
        "exp": math.exp,
        "log": math.log,
        "sqrt": math.sqrt,
        "abs": abs,
    }




    ALLOWED_CONSTANTS = {
        "pi": math.pi,
        "e": math.e,
    }

    BINARY_OPERATORS = {
        ast.Add: operator.add,
        ast.Sub: operator.sub,
        ast.Mult: operator.mul,
        ast.Div: operator.truediv,
        ast.Pow: operator.pow,
        ast.Mod: operator.mod,
    }

    UNARY_OPERATORS = {
        ast.UAdd: operator.pos,
        ast.USub: operator.neg,
    }

    MAX_ADAPTIVE_DEPTH = 8
    MAX_COORDINATES = 50000
    MAX_PERIODIC_CANDIDATES = 2000
    ABSOLUTE_TOLERANCE = 0.01
    RELATIVE_TOLERANCE = 0.01

    ROOT_SEARCH_SUBDIVISIONS = 8
    ROOT_TOLERANCE = 1e-10

    def evaluate_node(self, node, x):

        if isinstance(node, ast.Constant):

            if isinstance(node.value, bool):
                raise ValueError("Boolean values are not allowed")

            if isinstance(node.value, (int, float)):
                return node.value

            raise ValueError("Invalid constant")

        if isinstance(node, ast.Name):

            if node.id == "x":
                return x

            if node.id in self.ALLOWED_CONSTANTS:
                return self.ALLOWED_CONSTANTS[node.id]

            raise ValueError(f"Unknown variable: {node.id}")

        if isinstance(node, ast.BinOp):

            operator_type = type(node.op)

            if operator_type not in self.BINARY_OPERATORS:
                raise ValueError("Unsupported operator")

            left = self.evaluate_node(node.left, x)
            right = self.evaluate_node(node.right, x)

            return self.BINARY_OPERATORS[operator_type](left, right)

        if isinstance(node, ast.UnaryOp):

            operator_type = type(node.op)

            if operator_type not in self.UNARY_OPERATORS:
                raise ValueError("Unsupported unary operator")

            value = self.evaluate_node(node.operand, x)

            return self.UNARY_OPERATORS[operator_type](value)

        if isinstance(node, ast.Call):

            if not isinstance(node.func, ast.Name):
                raise ValueError("Invalid function")

            function_name = node.func.id

            if function_name not in self.ALLOWED_FUNCTIONS:
                raise ValueError(f"Function not allowed: {function_name}")

            if len(node.args) != 1 or node.keywords:
                raise ValueError(
                    "Mathematical functions require exactly one argument"
                )

            argument = self.evaluate_node(node.args[0], x)

            return self.ALLOWED_FUNCTIONS[function_name](argument)

        raise ValueError("Unsupported mathematical expression")

    def validate_expression(self, node):

        if isinstance(node, ast.Constant):

            if isinstance(node.value, bool):
                raise ValueError("Boolean values are not allowed")

            if isinstance(node.value, (int, float)):
                return

            raise ValueError("Invalid constant")

        if isinstance(node, ast.Name):

            if node.id == "x" or node.id in self.ALLOWED_CONSTANTS:
                return

            raise ValueError(f"Unknown variable: {node.id}")

        if isinstance(node, ast.BinOp):

            if type(node.op) not in self.BINARY_OPERATORS:
                raise ValueError("Unsupported operator")

            self.validate_expression(node.left)
            self.validate_expression(node.right)
            return

        if isinstance(node, ast.UnaryOp):

            if type(node.op) not in self.UNARY_OPERATORS:
                raise ValueError("Unsupported unary operator")

            self.validate_expression(node.operand)
            return

        if isinstance(node, ast.Call):

            if not isinstance(node.func, ast.Name):
                raise ValueError("Invalid function")

            if node.func.id not in self.ALLOWED_FUNCTIONS:
                raise ValueError(f"Function not allowed: {node.func.id}")

            if len(node.args) != 1 or node.keywords:
                raise ValueError(
                    "Mathematical functions require exactly one argument"
                )

            self.validate_expression(node.args[0])
            return

        raise ValueError("Unsupported mathematical expression")

    def add_implicit_multiplication(self, expression):

        expression = expression.replace(" ", "")

        expression = re.sub(r"(\d)(?=x\b)", r"\1*", expression)
        expression = re.sub(r"(\d|x|\))(?=\()", r"\1*", expression)
        expression = re.sub(r"\)(?=x\b)", r")*", expression)

        return expression

    def parse_equation(self, equation):

        if not isinstance(equation, str) or not equation.strip():
            raise ValueError("Equation cannot be empty")

        equation = equation.strip()
        equation = re.sub(r"^[yY]\s*=", "", equation)

        equation = self.add_implicit_multiplication(equation)
        equation = equation.replace("^", "**")

        try:
            tree = ast.parse(equation, mode="eval")
        except (SyntaxError, ValueError) as error:
            raise ValueError("Invalid equation syntax") from error

        self.validate_expression(tree.body)

        return tree.body

    # --------------------------------------------------
    # SYMPY CONVERSION
    # --------------------------------------------------

    def convert_to_sympy(self, node):
        """
        Convert our already-validated Python AST into
        a SymPy expression.

        This avoids asking SymPy to parse arbitrary user code.
        """

        x = sp.Symbol("x", real=True)

        if isinstance(node, ast.Constant):

            if isinstance(node.value, int):
                return sp.Integer(node.value)

            return sp.Float(node.value)

        if isinstance(node, ast.Name):

            if node.id == "x":
                return x

            if node.id == "pi":
                return sp.pi

            if node.id == "e":
                return sp.E

        if isinstance(node, ast.UnaryOp):

            value = self.convert_to_sympy(node.operand)

            if isinstance(node.op, ast.USub):
                return -value

            if isinstance(node.op, ast.UAdd):
                return value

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

        if isinstance(node, ast.Call):

            argument = self.convert_to_sympy(node.args[0])

            functions = {
                "sin": sp.sin,
                "cos": sp.cos,
                "tan": sp.tan,
                "exp": sp.exp,
                "log": sp.log,
                "sqrt": sp.sqrt,
                "abs": sp.Abs,
            }

            return functions[node.func.id](argument)

        raise ValueError("Cannot convert expression to symbolic form")

    # --------------------------------------------------
    # DENOMINATOR ROOT DETECTION
    # --------------------------------------------------

    def safe_denominator_evaluate(self, denominator, x):

        try:
            value = float(self.evaluate_node(denominator, x))

            if not math.isfinite(value):
                return None

            return value

        except (
            ValueError,
            TypeError,
            ZeroDivisionError,
            OverflowError
        ):
            return None

    def minimize_absolute_denominator(
        self,
        denominator,
        left,
        right
    ):

        ratio = (math.sqrt(5) - 1) / 2

        first = right - ratio * (right - left)
        second = left + ratio * (right - left)

        first_value = self.safe_denominator_evaluate(
            denominator, first
        )

        second_value = self.safe_denominator_evaluate(
            denominator, second
        )

        if first_value is None or second_value is None:
            return None

        first_value = abs(first_value)
        second_value = abs(second_value)

        for _ in range(80):

            if first_value <= second_value:

                right = second
                second = first
                second_value = first_value

                first = right - ratio * (right - left)

                value = self.safe_denominator_evaluate(
                    denominator, first
                )

                if value is None:
                    return None

                first_value = abs(value)

            else:

                left = first
                first = second
                first_value = second_value

                second = left + ratio * (right - left)

                value = self.safe_denominator_evaluate(
                    denominator, second
                )

                if value is None:
                    return None

                second_value = abs(value)

        midpoint = (left + right) / 2

        midpoint_value = self.safe_denominator_evaluate(
            denominator, midpoint
        )

        if midpoint_value is None:
            return None

        candidates = [
            (first, first_value),
            (second, second_value),
            (midpoint, abs(midpoint_value))
        ]

        return min(candidates, key=lambda item: item[1])

    def _ast_depends_on_x(self, node):
        return any(
            isinstance(child, ast.Name) and child.id == "x"
            for child in ast.walk(node)
        )

    def _iter_x_multiplicative_factors(self, node):
        if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Mult):
            yield from self._iter_x_multiplicative_factors(node.left)
            yield from self._iter_x_multiplicative_factors(node.right)
            return
        if self._ast_depends_on_x(node):
            yield node

    def _collect_denominator_specs(self, expression):
        """
        Collect AST expressions whose zeros cause division by zero or
        zero raised to a negative power.

        Each entry is `(target_node, exponent_node_or_none)`. When
        `exponent_node_or_none` is provided, roots are retained only when
        the exponent evaluates strictly negative at the root.
        """
        specs = []

        for node in ast.walk(expression):
            if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Div):
                for factor_node in self._iter_x_multiplicative_factors(node.right):
                    specs.append((factor_node, None))
            elif isinstance(node, ast.BinOp) and isinstance(node.op, ast.Pow):
                if not self._ast_depends_on_x(node.left):
                        continue
                if not self._ast_depends_on_x(node.right):
                    exponent_value = self.safe_evaluate(node.right, 0.0)
                    if exponent_value is not None and exponent_value < 0:
                        for factor_node in self._iter_x_multiplicative_factors(node.left):
                            specs.append((factor_node, None))
                else:
                    specs.append((node.left, node.right))

        return specs

    def _find_denominator_root_records(self, expression, x_values):

        denominator_specs = self._collect_denominator_specs(expression)

        root_records = []

        for factor_index, (denominator, exponent_node) in enumerate(
            denominator_specs
        ):

            candidate_records = []

            for index in range(len(x_values) - 1):

                left = x_values[index]
                right = x_values[index + 1]

                subdivisions = self.ROOT_SEARCH_SUBDIVISIONS

                search_x = [
                    left + (right - left) * step / subdivisions
                    for step in range(subdivisions + 1)
                ]

                search_values = [
                    self.safe_denominator_evaluate(denominator, x)
                    for x in search_x
                ]

                for x, value in zip(search_x, search_values):

                    if value == 0:
                        candidate_records.append({
                            "x": float(x),
                            "factor_index": factor_index,
                            "method": "grid",
                            "bracket": (float(x), float(x)),
                            "bracket_certified": False,
                        })

                bisected_subintervals = set()
                for sub_index in range(subdivisions):

                    low = search_x[sub_index]
                    high = search_x[sub_index + 1]

                    low_value = search_values[sub_index]
                    high_value = search_values[sub_index + 1]

                    if low_value is None or high_value is None:
                          continue

                    if low_value == 0 or high_value == 0:
                        continue

                    if low_value * high_value >= 0:
                        continue

                    undefined_midpoint = False

                    for _ in range(60):

                        middle = (low + high) / 2

                        middle_value = self.safe_denominator_evaluate(
                            denominator, middle
                        )

                        if middle_value is None:
                            undefined_midpoint = True
                            break

                        if middle_value == 0:
                            low = middle
                            high = middle
                            break

                        if low_value * middle_value < 0:
                            high = middle
                        else:
                            low = middle
                            low_value = middle_value

                    if undefined_midpoint:
                        continue

                    bisected_subintervals.add(sub_index)
                    candidate_records.append({
                        "x": float((low + high) / 2),
                        "factor_index": factor_index,
                        "method": "bisection",
                        "bracket": (
                            float(min(low, high)),
                            float(max(low, high)),
                        ),
                        "bracket_certified": False,
                    })

                for sub_index in range(1, subdivisions):

                    previous_value = search_values[sub_index - 1]
                    current_value = search_values[sub_index]
                    next_value = search_values[sub_index + 1]

                    if (
                        previous_value is None
                        or current_value is None
                        or next_value is None
                    ):
                        continue

                    if (
                        (sub_index - 1) in bisected_subintervals
                        or sub_index in bisected_subintervals
                    ):
                        continue

                    if not (
                        abs(current_value) <= abs(previous_value)
                        and abs(current_value) <= abs(next_value)
                    ):
                        continue

                    minimum = self.minimize_absolute_denominator(
                        denominator,
                        search_x[sub_index - 1],
                        search_x[sub_index + 1]
                    )

                    if minimum is None:
                        continue

                    root_x, minimum_value = minimum

                    local_scale = max(
                        abs(previous_value),
                        abs(current_value),
                        abs(next_value),
                        1e-300
                    )

                    if minimum_value <= self.ROOT_TOLERANCE * local_scale:
                        candidate_records.append({
                            "x": float(root_x),
                            "factor_index": factor_index,
                            "method": "minimum",
                            "bracket": None,
                            "bracket_certified": False,
                            "search_interval": (
                                float(min(search_x[sub_index - 1], search_x[sub_index + 1])),
                                float(max(search_x[sub_index - 1], search_x[sub_index + 1])),
                            ),
                        })

            if exponent_node is None:
                root_records.extend(candidate_records)
            else:
                for record in candidate_records:
                    exponent_value = self.safe_evaluate(
                        exponent_node,
                        record["x"],
                    )
                    if exponent_value is not None and exponent_value < 0:
                        root_records.append(record)

        method_priority = {"grid": 2, "bisection": 1, "minimum": 0}
        unique_records = []

        def are_same_raw_numeric_record(first, second):
            return (
                first["factor_index"] == second["factor_index"]
                and first["x"] == second["x"]
            )

        for record in sorted(
            root_records,
            key=lambda item: (item["x"], -method_priority[item["method"]]),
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

        return unique_records

    def find_denominator_roots(self, expression, x_values):
        roots = []
        for record in self._find_denominator_root_records(expression, x_values):
            x_val = record["x"]
            if not roots or x_val != roots[-1]:
                roots.append(x_val)
        return roots

    # --------------------------------------------------
    # SAFE NUMERICAL EVALUATION
    # --------------------------------------------------

    def safe_evaluate(self, expression, x):

        try:
            y = float(self.evaluate_node(expression, x))

            if not math.isfinite(y):
                return None

            return y

        except (
            ValueError,
            TypeError,
            ZeroDivisionError,
            OverflowError
        ):
            return None

    # --------------------------------------------------
    # ADAPTIVE SAMPLING
    # --------------------------------------------------

    def refine_interval(
        self,
        expression,
        x1,
        y1,
        x2,
        y2,
        depth,
        budget,
        on_budget_exhausted: Callable[[], None] | None = None,
    ):

        if y1 is None or y2 is None:
            return []

        if depth >= self.MAX_ADAPTIVE_DEPTH:
            return []

        budget_exhausted = budget[0] >= self.MAX_COORDINATES
        if budget_exhausted and on_budget_exhausted is None:
            return []

        midpoint_x = (x1 + x2) / 2

        if midpoint_x == x1 or midpoint_x == x2:
            return []

        midpoint_y = self.safe_evaluate(expression, midpoint_x)

        if midpoint_y is None:
            return []

        expected_y = (y1 + y2) / 2
        error = abs(midpoint_y - expected_y)

        scale = max(
            abs(y1),
            abs(y2),
            abs(midpoint_y),
            1.0
        )

        allowed_error = (
            self.ABSOLUTE_TOLERANCE
            + self.RELATIVE_TOLERANCE * scale
        )

        if error <= allowed_error:
            return []

        if budget_exhausted:
            if on_budget_exhausted is not None:
                on_budget_exhausted()
            return []

        budget[0] += 1

        left_points = self.refine_interval(
            expression,
            x1,
            y1,
            midpoint_x,
            midpoint_y,
            depth + 1,
            budget,
            on_budget_exhausted=on_budget_exhausted,
        )

        right_points = self.refine_interval(
            expression,
            midpoint_x,
            midpoint_y,
            x2,
            y2,
            depth + 1,
            budget,
            on_budget_exhausted=on_budget_exhausted,
        )

        return left_points + [
            {
                "x": round(float(midpoint_x), 8),
                "y": round(midpoint_y, 8)
            }
        ] + right_points

    # --------------------------------------------------
    # DISCONTINUITY CANDIDATES
    # --------------------------------------------------


    def _collect_candidates_from_set(
        self,
        solution_set,
        x_min,
        x_max,
        reason="symbolic_singularity",
        include_intervals=False
    ):
        """
        Collect exact symbolic points inside `[x_min, x_max]` from SymPy
        sets, including affine `ImageSet` lattices clipped to the interval.

        Returns a `SymbolicCandidateList` carrying explicit `is_complete`,
        `truncated`, and `status` metadata if periodic enumeration reaches
        `MAX_PERIODIC_CANDIDATES`.
        """
        candidates = []
        periodic_count = 0
        truncated = False
        truncation_reason = None
        failed = False
        failure_reason = None

        def mark_failed(message):
            nonlocal failed, failure_reason
            failed = True
            if failure_reason is None:
                failure_reason = message

        def point_within_bounds(
            numeric_value,
            symbolic_value,
            cur_min,
            cur_max,
            left_strict,
            right_strict,
            base_set_check,
        ):
            lower_ok = (
                numeric_value > cur_min
                if left_strict
                else numeric_value >= cur_min
            )
            upper_ok = (
                numeric_value < cur_max
                if right_strict
                else numeric_value <= cur_max
            )
            if not (lower_ok and upper_ok):
                return False

            if base_set_check is not None:
                try:
                    contains_res = base_set_check.contains(symbolic_value)
                except SYMPY_SOLVER_ERRORS as error:
                    mark_failed(
                        f"Complement base membership check failed: "
                        f"{type(error).__name__}: {error}"
                    )
                    return False

                if contains_res is sp.S.false:
                    return False
                if contains_res is not sp.S.true:
                    mark_failed(
                        "Complement base membership check is undecidable"
                    )

            return True

        def add_candidate(
            symbolic_value,
            is_periodic=False,
            cur_min=float(x_min),
            cur_max=float(x_max),
            left_strict=False,
            right_strict=False,
            base_set_check=None,
        ):
            nonlocal periodic_count, truncated, truncation_reason
            if symbolic_value in (sp.oo, -sp.oo, sp.zoo, sp.nan):
                return True

            if getattr(symbolic_value, "is_real", None) is False:
                return True

            try:
                numeric_value = float(sp.N(symbolic_value))
            except SYMPY_SOLVER_ERRORS as error:
                mark_failed(
                    f"Symbolic candidate evaluation failed: "
                    f"{type(error).__name__}: {error}"
                )
                return True

            if not math.isfinite(numeric_value):
                return True

            if point_within_bounds(
                numeric_value,
                symbolic_value,
                cur_min,
                cur_max,
                left_strict,
                right_strict,
                base_set_check,
            ):
                if is_periodic:
                    if periodic_count >= self.MAX_PERIODIC_CANDIDATES:
                        truncated = True
                        truncation_reason = (
                            f"Periodic enumeration truncated at safety "
                            f"limit ({self.MAX_PERIODIC_CANDIDATES})"
                        )
                        return False
                    periodic_count += 1

                candidates.append({
                    "x": numeric_value,
                    "symbolic_x": symbolic_value,
                    "reason": reason,
                })

            return True

        def eval_finite_endpoint(endpoint):
            if getattr(endpoint, "is_real", None) is False:
                mark_failed(
                    f"Non-real interval boundary in symbolic search: "
                    f"{endpoint}"
                )
                return None

            try:
                numeric_endpoint = float(sp.N(endpoint))
            except SYMPY_SOLVER_ERRORS as error:
                mark_failed(
                    f"Interval boundary evaluation failed: "
                    f"{type(error).__name__}: {error}"
                )
                return None

            if not math.isfinite(numeric_endpoint):
                mark_failed(
                    f"Non-finite interval boundary in symbolic search: "
                    f"{endpoint}"
                )
                return None

            return numeric_endpoint

        def intersect_interval(
            cur_min,
            cur_max,
            left_strict,
            right_strict,
            interval,
        ):
            next_min = cur_min
            next_left_strict = left_strict
            if interval.start != -sp.oo:
                start_val = eval_finite_endpoint(interval.start)
                if start_val is None:
                    return False, None
                if start_val > cur_min:
                    next_min = start_val
                    next_left_strict = bool(interval.left_open)
                elif start_val == cur_min:
                    next_left_strict = left_strict or bool(interval.left_open)

            next_max = cur_max
            next_right_strict = right_strict
            if interval.end != sp.oo:
                end_val = eval_finite_endpoint(interval.end)
                if end_val is None:
                    return False, None
                if end_val < cur_max:
                    next_max = end_val
                    next_right_strict = bool(interval.right_open)
                elif end_val == cur_max:
                    next_right_strict = right_strict or bool(
                        interval.right_open
                    )

            if next_min > next_max or (
                next_min == next_max
                and (next_left_strict or next_right_strict)
            ):
                return True, None

            return True, (
                next_min,
                next_max,
                next_left_strict,
                next_right_strict,
            )

        def inspect_complement_excluded(
            base_set,
            excluded_set,
            cur_min,
            cur_max,
            left_strict,
            right_strict,
            base_set_check,
        ):
            if base_set == sp.S.EmptySet:
                return

            if base_set == sp.S.Reals:
                inspect_set(
                    excluded_set,
                    cur_min,
                    cur_max,
                    left_strict,
                    right_strict,
                    base_set_check,
                )
                return

            if isinstance(base_set, sp.Interval):
                ok, bounds = intersect_interval(
                    cur_min,
                    cur_max,
                    left_strict,
                    right_strict,
                    base_set,
                )
                if not ok or bounds is None:
                    return
                sub_min, sub_max, sub_l_strict, sub_r_strict = bounds
                combined_check = (
                    sp.Intersection(base_set_check, base_set)
                    if base_set_check is not None
                    else base_set
                )
                inspect_set(
                    excluded_set,
                    sub_min,
                    sub_max,
                    sub_l_strict,
                    sub_r_strict,
                    combined_check,
                )
                return

            if isinstance(base_set, sp.FiniteSet):
                for point in base_set:
                    try:
                        if excluded_set.contains(point) is sp.S.true:
                            add_candidate(
                                point,
                                is_periodic=False,
                                cur_min=cur_min,
                                cur_max=cur_max,
                                left_strict=left_strict,
                                right_strict=right_strict,
                                base_set_check=base_set_check,
                            )
                    except SYMPY_SOLVER_ERRORS as error:
                        mark_failed(
                            f"Complement FiniteSet check failed: "
                            f"{type(error).__name__}: {error}"
                        )
                return

            if isinstance(base_set, sp.Union):
                for part in base_set.args:
                    inspect_complement_excluded(
                        part,
                        excluded_set,
                        cur_min,
                        cur_max,
                        left_strict,
                        right_strict,
                        base_set_check,
                    )
                return

            if (
                isinstance(base_set, sp.Complement)
                and len(base_set.args) == 2
            ):
                combined_check = (
                    sp.Intersection(base_set_check, base_set)
                    if base_set_check is not None
                    else base_set
                )
                inspect_complement_excluded(
                    base_set.args[0],
                    excluded_set,
                    cur_min,
                    cur_max,
                    left_strict,
                    right_strict,
                    combined_check,
                )
                return

            mark_failed(
                f"Unsupported Complement base set in symbolic search: "
                f"{type(base_set).__name__}"
            )

        def enumerate_affine_lattice(
            slope,
            intercept,
            cur_min,
            cur_max,
            left_strict,
            right_strict,
            base_set_check,
        ):
            if slope == 0:
                add_candidate(
                    intercept,
                    is_periodic=False,
                    cur_min=cur_min,
                    cur_max=cur_max,
                    left_strict=left_strict,
                    right_strict=right_strict,
                    base_set_check=base_set_check,
                )
                return

            try:
                slope_value = float(sp.N(slope))
                intercept_value = float(sp.N(intercept))
            except SYMPY_SOLVER_ERRORS as error:
                mark_failed(
                    f"Periodic lattice parameter evaluation failed: "
                    f"{type(error).__name__}: {error}"
                )
                return

            if (
                not math.isfinite(slope_value)
                or not math.isfinite(intercept_value)
                or slope_value == 0.0
            ):
                mark_failed(
                    "Degenerate or non-finite periodic lattice parameters in symbolic search"
                )
                return

            if truncated:
                return

            try:
                first_index = (
                    cur_min - intercept_value
                ) / slope_value

                last_index = (
                    cur_max - intercept_value
                ) / slope_value

                lower_index = math.ceil(
                    min(first_index, last_index)
                ) - 1

                upper_index = math.floor(
                    max(first_index, last_index)
                ) + 1

                if slope_value > 0:
                    index_sequence = range(lower_index, upper_index + 1)
                else:
                    # Traverse descending integers so negative slopes yield
                    # candidates in ascending numerical x order.
                    index_sequence = range(upper_index, lower_index - 1, -1)

                for integer_value in index_sequence:
                    exact_value = (
                        slope * sp.Integer(integer_value) + intercept
                    )

                    if not add_candidate(
                        exact_value,
                        is_periodic=True,
                        cur_min=cur_min,
                        cur_max=cur_max,
                        left_strict=left_strict,
                        right_strict=right_strict,
                        base_set_check=base_set_check,
                    ):
                        return

            except SYMPY_SOLVER_ERRORS as error:
                mark_failed(
                    f"Periodic lattice enumeration failed: "
                    f"{type(error).__name__}: {error}"
                )

        def inspect_set(
            current_set,
            cur_min=float(x_min),
            cur_max=float(x_max),
            left_strict=False,
            right_strict=False,
            base_set_check=None,
        ):
            if current_set in (sp.S.Reals, sp.S.EmptySet):
                return

            if isinstance(current_set, sp.Interval):
                if include_intervals:
                    for endpoint in (current_set.start, current_set.end):
                        if endpoint not in (sp.oo, -sp.oo):
                            add_candidate(
                                endpoint,
                                is_periodic=False,
                                cur_min=cur_min,
                                cur_max=cur_max,
                                left_strict=left_strict,
                                right_strict=right_strict,
                                base_set_check=base_set_check,
                            )
                return

            if isinstance(current_set, sp.Complement):
                if len(current_set.args) != 2:
                    mark_failed(
                        f"Unsupported Complement arity in symbolic search: "
                        f"{len(current_set.args)}"
                    )
                    return

                base_set, excluded_set = current_set.args
                if include_intervals:
                    inspect_set(
                        base_set,
                        cur_min,
                        cur_max,
                        left_strict,
                        right_strict,
                        base_set_check,
                    )
                    inspect_complement_excluded(
                        base_set,
                        excluded_set,
                        cur_min,
                        cur_max,
                        left_strict,
                        right_strict,
                        base_set_check,
                    )
                else:
                    mark_failed(
                        "Unsupported Complement representation in singularity search"
                    )
                return

            if isinstance(current_set, sp.Union):
                for part in current_set.args:
                    inspect_set(
                        part,
                        cur_min,
                        cur_max,
                        left_strict,
                        right_strict,
                        base_set_check,
                    )
                return

            if isinstance(current_set, sp.FiniteSet):
                for value in current_set:
                    add_candidate(
                        value,
                        is_periodic=False,
                        cur_min=cur_min,
                        cur_max=cur_max,
                        left_strict=left_strict,
                        right_strict=right_strict,
                        base_set_check=base_set_check,
                    )
                return

            if current_set == sp.S.Integers:
                enumerate_affine_lattice(
                    sp.Integer(1),
                    sp.Integer(0),
                    cur_min,
                    cur_max,
                    left_strict,
                    right_strict,
                    base_set_check,
                )
                return

            if isinstance(current_set, sp.ImageSet):
                if current_set.base_set != sp.S.Integers:
                    mark_failed(
                        "Unsupported ImageSet base set in symbolic search"
                    )
                    return

                lam = current_set.lamda

                if len(lam.variables) != 1:
                    mark_failed(
                        "Unsupported multivariable ImageSet in symbolic search"
                    )
                    return

                integer_variable = lam.variables[0]
                general_expression = lam.expr

                if general_expression.free_symbols - {integer_variable}:
                    mark_failed(
                        "Unsupported ImageSet with free parameters in symbolic search"
                    )
                    return

                # Validate linearity and lattice parameters even if already
                # truncated, so invalid subsequent ImageSets still mark failed.
                try:
                    slope = sp.simplify(
                        sp.diff(
                            general_expression,
                            integer_variable,
                        )
                    )
                    intercept = sp.simplify(
                        general_expression.subs(
                            integer_variable,
                            0,
                        )
                    )
                except SYMPY_SOLVER_ERRORS as error:
                    mark_failed(
                        f"Periodic lattice simplification failed: "
                        f"{type(error).__name__}: {error}"
                    )
                    return

                if integer_variable in slope.free_symbols:
                    mark_failed(
                        "Unsupported nonlinear ImageSet in symbolic search"
                    )
                    return

                if integer_variable in intercept.free_symbols:
                    mark_failed(
                        "Unsupported nonlinear ImageSet in symbolic search"
                    )
                    return

                enumerate_affine_lattice(
                    slope,
                    intercept,
                    cur_min,
                    cur_max,
                    left_strict,
                    right_strict,
                    base_set_check,
                )
                return

            mark_failed(
                f"Unsupported symbolic solution set: "
                f"{type(current_set).__name__}"
            )

        inspect_set(solution_set)
        candidates.sort(key=lambda item: item["x"])
        status = (
            "failed"
            if failed
            else ("truncated" if truncated else "complete")
        )
        reasons = [
            text
            for text in (failure_reason, truncation_reason)
            if text
        ]
        combined_reason = "; ".join(dict.fromkeys(reasons)) if reasons else None
        return SymbolicCandidateList(
            candidates,
            status=status,
            is_complete=not (failed or truncated),
            truncated=truncated,
            failed=failed,
            max_candidates=self.MAX_PERIODIC_CANDIDATES,
            reason=combined_reason,
        )

    def find_symbolic_singularity_candidates(
        self,
        symbolic_expression,
        x_symbol,
        x_min,
        x_max
    ):
        """
        Discover symbolic singularities, including periodic
        ImageSet solutions, and enumerate those inside the
        requested finite graph interval.

        Each result preserves both:
        - numeric x-coordinate
        - exact symbolic x-coordinate
        and carries explicit completeness, truncation, and failure metadata
        via `SymbolicCandidateList`.
        """

        try:
            singularity_set = sp.singularities(
                symbolic_expression,
                x_symbol
            )
        except SYMPY_SOLVER_ERRORS as error:
            return SymbolicCandidateList(
                [],
                status="failed",
                is_complete=False,
                truncated=False,
                failed=True,
                max_candidates=self.MAX_PERIODIC_CANDIDATES,
                reason=(
                    f"Symbolic singularity search failed: "
                    f"{type(error).__name__}: {error}"
                ),
            )

        return self._collect_candidates_from_set(
            singularity_set,
            x_min,
            x_max,
            reason="symbolic_singularity",
            include_intervals=False
        )

    def _find_raw_denominator_roots(
        self,
        equation,
        x_min=-10,
        x_max=10,
        samples=100
    ):

        if not math.isfinite(float(x_min)):
            raise ValueError("x_min must be finite")

        if not math.isfinite(float(x_max)):
            raise ValueError("x_max must be finite")

        if x_min >= x_max:
            raise ValueError("x_min must be smaller than x_max")

        if isinstance(samples, bool) or not isinstance(samples, int):
            raise ValueError("Samples must be an integer")

        if samples < 2 or samples > 10000:
            raise ValueError("Samples must be between 2 and 10000")

        expression = self.parse_equation(equation)

        step = (x_max - x_min) / (samples - 1)

        x_values = [
            x_min + index * step
            for index in range(samples)
        ]

        return self.find_denominator_roots(
            expression,
            x_values
        )

    def _find_raw_denominator_root_records(
        self,
        equation,
        x_min=-10,
        x_max=10,
        samples=100,
    ):
        if not isinstance(x_min, (int, float)) or isinstance(x_min, bool) or not math.isfinite(x_min):
            raise ValueError("x_min must be finite")

        if not isinstance(x_max, (int, float)) or isinstance(x_max, bool) or not math.isfinite(x_max):
            raise ValueError("x_max must be finite")

        if x_min >= x_max:
            raise ValueError("x_min must be smaller than x_max")

        if isinstance(samples, bool) or not isinstance(samples, int):
            raise ValueError("Samples must be an integer")

        if samples < 2 or samples > 10000:
            raise ValueError("Samples must be between 2 and 10000")

        expression = self.parse_equation(equation)

        step = (x_max - x_min) / (samples - 1)

        x_values = [
            x_min + index * step
            for index in range(samples)
        ]

        return self._find_denominator_root_records(
            expression,
            x_values
        )

    def _solve_algebraic_denominator_roots(
        self,
        denom_expr,
        x_symbol,
        on_error=None,
    ):
        """
        Solve only algebraic/polynomial multiplicative factors of `denom_expr`.
        Never invoke sp.solve() on factors containing transcendental or general
        SymPy Function nodes (exp, sin, cos, tan, log, etc.).
        """
        roots = []
        try:
            factors = sp.Mul.make_args(sp.factor_terms(denom_expr))
        except SYMPY_SOLVER_ERRORS as error:
            if on_error is not None:
                on_error(
                    f"Algebraic denominator factorization failed: "
                    f"{type(error).__name__}: {error}"
                )
            return roots

        for factor in factors:
            if not factor.has(x_symbol) or factor.has(sp.Function):
                continue
            try:
                solved = sp.solve(factor, x_symbol)
            except SYMPY_SOLVER_ERRORS as error:
                if on_error is not None:
                    on_error(
                        f"Algebraic denominator root solving failed: "
                        f"{type(error).__name__}: {error}"
                    )
                continue
            roots.extend(solved)

        return roots

    def find_discontinuity_candidates(
        self,
        equation,
        x_min=-10,
        x_max=10,
        samples=100
    ):

        roots = self._find_raw_denominator_roots(
            equation,
            x_min,
            x_max,
            samples
        )

        return [
            {
                "x": round(root, 8),
                "reason": "denominator_zero"
            }
            for root in roots
        ]

    # --------------------------------------------------
    # SYMBOLIC DISCONTINUITY CLASSIFICATION
    # --------------------------------------------------


    def classify_discontinuities(
        self,
        equation,
        x_min=-10,
        x_max=10,
        samples=100
    ):
        """
        Classify discontinuities using denominator roots,
        symbolic domain boundaries, and one-sided limits.

        Types:
        - vertical_asymptote
        - removable
        - jump_discontinuity
        - unknown

        Continuous domain endpoints are not reported.
        """

        from sympy.calculus.util import continuous_domain

        # Retain existing input validation and factor-attributed denominator detection.
        denominator_root_records = self._find_raw_denominator_root_records(
            equation,
            x_min,
            x_max,
            samples
        )

        expression = self.parse_equation(equation)
        symbolic_expression = self.convert_to_sympy(expression)
        x_symbol = sp.Symbol("x", real=True)

        periodic_truncated = False
        truncation_reason = None
        symbolic_failed = False
        failure_reason = None

        def record_search_failure(message):
            nonlocal symbolic_failed, failure_reason
            symbolic_failed = True
            if failure_reason is None:
                failure_reason = message

        def record_search_metadata(search_result):
            nonlocal periodic_truncated, truncation_reason
            if getattr(search_result, "truncated", False):
                periodic_truncated = True
                if truncation_reason is None:
                    truncation_reason = getattr(search_result, "reason", None)
            if getattr(search_result, "failed", False):
                record_search_failure(getattr(search_result, "reason", None))
            elif getattr(search_result, "is_complete", True) is False and not getattr(
                search_result, "truncated", False
            ):
                record_search_failure(
                    getattr(
                        search_result,
                        "reason",
                        "Incomplete symbolic search branch",
                    )
                )

        def build_classification_result(items):
            status = (
                "failed"
                if symbolic_failed
                else ("truncated" if periodic_truncated else "complete")
            )
            reasons = [
                text
                for text in (failure_reason, truncation_reason)
                if text
            ]
            combined_reason = "; ".join(dict.fromkeys(reasons)) if reasons else None
            return SymbolicCandidateList(
                items,
                status=status,
                is_complete=not (symbolic_failed or periodic_truncated),
                truncated=periodic_truncated,
                failed=symbolic_failed,
                max_candidates=self.MAX_PERIODIC_CANDIDATES,
                reason=combined_reason,
            )

        try:
            symbolic_domain = continuous_domain(
                symbolic_expression,
                x_symbol,
                sp.S.Reals
            )
        except SYMPY_SOLVER_ERRORS as error:
            symbolic_domain = None
            record_search_failure(
                f"Symbolic domain analysis failed: "
                f"{type(error).__name__}: {error}"
            )

        restriction_domains = []
        restriction_entries = []
        restriction_by_key = {}

        def register_domain(domain_set, source_expr=None):
            if domain_set is None or domain_set == sp.S.Reals:
                return
            key = str(domain_set)
            entry = restriction_by_key.get(key)
            if entry is None:
                entry = {
                    "domain_set": domain_set,
                    "source_exprs": [],
                    "_expr_keys": set(),
                }
                restriction_by_key[key] = entry
                restriction_domains.append(domain_set)
                restriction_entries.append(entry)
            if source_expr is not None:
                expr_key = str(source_expr)
                if expr_key not in entry["_expr_keys"]:
                    entry["_expr_keys"].add(expr_key)
                    entry["source_exprs"].append(source_expr)

        register_domain(symbolic_domain, source_expr=symbolic_expression)

        # Collect denominator roots as full-precision numeric candidates,
        # preserving originating AST factor index, method, and certified bracket.
        candidate_records = [
            {
                "x": float(root_record["x"]),
                "symbolic_x": None,
                "reason": "denominator_zero",
                "factor_index": root_record["factor_index"],
                "method": root_record["method"],
                "bracket": root_record.get("bracket"),
                "bracket_certified": bool(
                    root_record.get("bracket_certified", False)
                ),
                "search_interval": root_record.get("search_interval"),
            }
            for root_record in denominator_root_records
        ]

        # Collect domain exclusions from un-simplified AST sub-expressions
        # (e.g., tan(...), log(...), sqrt(...), and cancelled denominators)
        # so SymPy algebraic cancellations never discard original domain holes.
        restricted_call_names = {"tan", "log", "sqrt"}
        denominator_checks = []
        denominator_specs = self._collect_denominator_specs(expression)
        seen_subexpr_keys = {str(symbolic_expression)}
        recip_candidates_by_key = {}
        factor_symbolic_info = {}
        expr_key = str(symbolic_expression)

        for node in ast.walk(expression):
            if (
                isinstance(node, ast.Call)
                and isinstance(node.func, ast.Name)
                and node.func.id in restricted_call_names
            ):
                try:
                    sub_expr = self.convert_to_sympy(node)
                    sub_domain = continuous_domain(
                        sub_expr,
                        x_symbol,
                        sp.S.Reals
                    )
                    register_domain(sub_domain, source_expr=sub_expr)
                except SYMPY_SOLVER_ERRORS as error:
                    record_search_failure(
                        f"Symbolic sub-expression domain analysis failed: "
                        f"{type(error).__name__}: {error}"
                    )

        for factor_index, (denom_ast, exp_ast) in enumerate(denominator_specs):
            try:
                denom_sym = self.convert_to_sympy(denom_ast)
                exp_sym = (
                    self.convert_to_sympy(exp_ast)
                    if exp_ast is not None
                    else None
                )
                denominator_checks.append((denom_sym, exp_sym))
                algebraic_roots = self._solve_algebraic_denominator_roots(
                    denom_sym,
                    x_symbol,
                    on_error=record_search_failure,
                )

                recip_key = None
                if exp_sym is None:
                    recip_expr = sp.Integer(1) / denom_sym
                    recip_key = str(recip_expr)
                    if recip_key not in seen_subexpr_keys:
                        seen_subexpr_keys.add(recip_key)
                        recip_domain = continuous_domain(
                            recip_expr,
                            x_symbol,
                            sp.S.Reals
                        )
                        register_domain(recip_domain, source_expr=recip_expr)
                        recip_candidates = (
                            self.find_symbolic_singularity_candidates(
                                recip_expr,
                                x_symbol,
                                x_min,
                                x_max
                            )
                        )
                        record_search_metadata(recip_candidates)
                        for item in recip_candidates:
                            tagged_item = dict(item)
                            tagged_item["factor_index"] = factor_index
                            candidate_records.append(tagged_item)
                        recip_candidates_by_key[recip_key] = recip_candidates

                try:
                    denom_continuous_domain = continuous_domain(
                        denom_sym,
                        x_symbol,
                        sp.S.Reals,
                    )
                except SYMPY_SOLVER_ERRORS as error:
                    denom_continuous_domain = None
                    record_search_failure(
                        f"Denominator continuity analysis failed: "
                        f"{type(error).__name__}: {error}"
                    )

                factor_symbolic_info[factor_index] = {
                    "denom_sym": denom_sym,
                    "recip_key": recip_key,
                    "algebraic_roots": algebraic_roots,
                    "denom_continuous_domain": denom_continuous_domain,
                }
            except SYMPY_SOLVER_ERRORS as error:
                record_search_failure(
                    f"Symbolic denominator search failed: "
                    f"{type(error).__name__}: {error}"
                )

        for domain_set in restriction_domains:
            domain_candidates = self._collect_candidates_from_set(
                domain_set,
                x_min,
                x_max,
                reason="domain_exclusion",
                include_intervals=True
            )
            record_search_metadata(domain_candidates)
            candidate_records.extend(domain_candidates)

        # Add exact symbolic singularities, including periodic poles.
        symbolic_candidates = self.find_symbolic_singularity_candidates(
            symbolic_expression,
            x_symbol,
            x_min,
            x_max
        )
        record_search_metadata(symbolic_candidates)
        recip_candidates_by_key.setdefault(expr_key, symbolic_candidates)

        candidate_records.extend(symbolic_candidates)

        def is_exact_symbolic(value):
            return value is not None and not value.has(sp.Float)

        def is_proven_zero_of(denom_sym, sym_root):
            try:
                val = sp.simplify(denom_sym.subs(x_symbol, sym_root))
                return val == 0 or getattr(val, "is_zero", None) is True
            except SYMPY_SOLVER_ERRORS as error:
                record_search_failure(
                    f"Symbolic root verification failed: "
                    f"{type(error).__name__}: {error}"
                )
                return False

        def is_proven_factor_singularity(denom_sym, sym_root):
            try:
                val = sp.simplify(denom_sym.subs(x_symbol, sym_root))
                return (
                    val == 0
                    or getattr(val, "is_zero", None) is True
                    or val in (sp.oo, -sp.oo, sp.zoo)
                    or getattr(val, "is_infinite", None) is True
                )
            except SYMPY_SOLVER_ERRORS as error:
                record_search_failure(
                    f"Symbolic root verification failed: "
                    f"{type(error).__name__}: {error}"
                )
                return False

        def is_proven_multiple_root(denom_sym, sym_root):
            if not is_proven_zero_of(denom_sym, sym_root):
                return False
            try:
                deriv = sp.simplify(
                    sp.diff(denom_sym, x_symbol).subs(x_symbol, sym_root)
                )
                return deriv == 0 or getattr(deriv, "is_zero", None) is True
            except SYMPY_SOLVER_ERRORS as error:
                record_search_failure(
                    f"Symbolic derivative verification failed: "
                    f"{type(error).__name__}: {error}"
                )
                return False

        def certify_bisection_bracket(record, factor_info):
            if record.get("method") != "bisection":
                if record.get("bracket_certified", False):
                    return "continuous"
                return "unknown"

            bracket = record.get("bracket")
            if bracket is None:
                return "unknown"

            denom_domain = factor_info.get("denom_continuous_domain")
            if denom_domain is None:
                record_search_failure(
                    "Denominator continuity could not be established for bisection bracket"
                )
                return "unknown"

            if denom_domain == sp.S.Reals:
                return "continuous"

            low_b, high_b = bracket
            ulp_pad = 4.0 * math.ulp(max(1.0, abs(low_b), abs(high_b)))
            try:
                interval_set = sp.Interval(
                    sp.Rational(low_b - ulp_pad),
                    sp.Rational(high_b + ulp_pad),
                )
                subset_check = interval_set.is_subset(denom_domain)
            except SYMPY_SOLVER_ERRORS as error:
                record_search_failure(
                    f"Bisection bracket continuity check failed: "
                    f"{type(error).__name__}: {error}"
                )
                return "unknown"

            if subset_check is True:
                return "continuous"
            if subset_check is False:
                return "discontinuous"

            if isinstance(denom_domain, sp.Complement) and len(denom_domain.args) == 2:
                base_set, excluded_set = denom_domain.args
                try:
                    base_subset = interval_set.is_subset(base_set)
                except SYMPY_SOLVER_ERRORS as error:
                    record_search_failure(
                        f"Bisection base-domain continuity check failed: "
                        f"{type(error).__name__}: {error}"
                    )
                    return "unknown"

                if base_subset is False:
                    return "discontinuous"
                if base_subset is not True:
                    record_search_failure(
                        "Denominator base-domain continuity in bisection bracket is undecidable"
                    )
                    return "unknown"

                try:
                    disjoint_check = interval_set.is_disjoint(excluded_set)
                except SYMPY_SOLVER_ERRORS as error:
                    record_search_failure(
                        f"Bisection excluded-domain disjointness check failed: "
                        f"{type(error).__name__}: {error}"
                    )
                    return "unknown"

                if disjoint_check is True:
                    return "continuous"
                if disjoint_check is False:
                    return "discontinuous"

                if (
                    excluded_set == sp.S.Reals
                    or excluded_set.has(
                        sp.Complement,
                        sp.ConditionSet,
                        sp.Intersection,
                    )
                ):
                    record_search_failure(
                        "Excluded set in bisection bracket continuity check is undecidable"
                    )
                    return "unknown"

                # Do not rely solely on boundary/point collection when excluded_set
                # contains an Interval whose interior could enclose interval_set.
                for sub_interval in excluded_set.atoms(sp.Interval):
                    try:
                        sub_disjoint = interval_set.is_disjoint(sub_interval)
                    except SYMPY_SOLVER_ERRORS as error:
                        record_search_failure(
                            f"Bisection excluded-interval check failed: "
                            f"{type(error).__name__}: {error}"
                        )
                        return "unknown"
                    if sub_disjoint is False:
                        return "discontinuous"
                    if sub_disjoint is not True:
                        record_search_failure(
                            "Bisection excluded-interval disjointness is undecidable"
                        )
                        return "unknown"

                exclusions_in_bracket = self._collect_candidates_from_set(
                    excluded_set,
                    low_b - ulp_pad,
                    high_b + ulp_pad,
                    reason="continuity_check",
                    include_intervals=True,
                )
                if not getattr(exclusions_in_bracket, "is_complete", False):
                    record_search_failure(
                        getattr(
                            exclusions_in_bracket,
                            "reason",
                            "Incomplete denominator continuity check in bisection bracket",
                        )
                    )
                    return "unknown"

                if len(exclusions_in_bracket) == 0:
                    return "continuous"
                return "discontinuous"

            record_search_failure(
                "Denominator continuity in bisection bracket is undecidable"
            )
            return "unknown"

        def bracket_contains_numeric(record, target_x):
            if not record.get("bracket_certified"):
                return False
            bracket = record.get("bracket")
            if bracket is None:
                return False
            low_b, high_b = bracket
            ulp_pad = math.ulp(max(1.0, abs(record["x"]), abs(target_x)))
            return (low_b - ulp_pad) <= target_x <= (high_b + ulp_pad)

        # Certify bisection brackets only when the denominator factor is proven
        # continuous throughout the bracket, then recover exact symbolic roots
        # strictly within their originating denominator factor.
        for record in candidate_records:
            if record["symbolic_x"] is not None:
                continue

            factor_index = record.get("factor_index")
            factor_info = factor_symbolic_info.get(factor_index)
            if not factor_info:
                continue

            if record.get("method") == "bisection":
                continuity_status = certify_bisection_bracket(
                    record,
                    factor_info,
                )
                record["continuity_status"] = continuity_status
                record["bracket_certified"] = continuity_status == "continuous"

            denom_sym = factor_info["denom_sym"]
            factor_candidates = (
                recip_candidates_by_key.get(factor_info["recip_key"])
                if factor_info["recip_key"] is not None
                else None
            )

            factor_exact_roots = []
            seen_factor_root_keys = set()

            def register_factor_exact_root(sym_val, num_val):
                key = str(sym_val)
                if key not in seen_factor_root_keys:
                    seen_factor_root_keys.add(key)
                    factor_exact_roots.append((sym_val, num_val))

            if factor_candidates:
                for cand in factor_candidates:
                    sym_val = cand["symbolic_x"]
                    if is_exact_symbolic(sym_val):
                        register_factor_exact_root(sym_val, cand["x"])

            for possible_root in factor_info["algebraic_roots"]:
                if (
                    is_exact_symbolic(possible_root)
                    and possible_root.is_real is True
                ):
                    try:
                        numeric_root = float(sp.N(possible_root))
                    except SYMPY_SOLVER_ERRORS as error:
                        record_search_failure(
                            f"Symbolic root numeric conversion failed: "
                            f"{type(error).__name__}: {error}"
                        )
                        continue
                    if (
                        math.isfinite(numeric_root)
                        and x_min - 1e-6 <= numeric_root <= x_max + 1e-6
                    ):
                        register_factor_exact_root(possible_root, numeric_root)

            x_num = record["x"]
            factor_is_complete = bool(
                factor_candidates is not None
                and getattr(factor_candidates, "is_complete", False)
            )



            if record.get("method") == "grid" and record["symbolic_x"] is None:
                exact_grid_sym = (
                    sp.Integer(int(x_num))
                    if float(x_num).is_integer()
                    else sp.Rational(x_num)
                )
                if is_proven_factor_singularity(denom_sym, exact_grid_sym):
                    record["symbolic_x"] = exact_grid_sym
                    record["bracket_certified"] = True
                    continue

            if record.get("method") != "minimum":
                continue

            if not (factor_is_complete or (not denom_sym.has(sp.Function) and factor_exact_roots)):
                continue

            search_interval = record.get("search_interval")
            if search_interval is None:
                continue
            low_s, high_s = search_interval
            ulp_pad = 4.0 * math.ulp(max(1.0, abs(low_s), abs(high_s)))
            interval_candidates = [
                (sym_val, num_val)
                for sym_val, num_val in factor_exact_roots
                if (low_s - ulp_pad) <= num_val <= (high_s + ulp_pad)
            ]
            if not interval_candidates and factor_is_complete and factor_candidates:
                interval_candidates = [
                    (item["symbolic_x"], item["x"])
                    for item in factor_candidates
                    if item["symbolic_x"] is not None
                    and (low_s - ulp_pad) <= item["x"] <= (high_s + ulp_pad)
                ]
            if not interval_candidates and not denom_sym.has(sp.Function):
                for alg_root in factor_info["algebraic_roots"]:
                    if alg_root.is_real is not True:
                        continue
                    try:
                        alg_x = float(sp.N(alg_root))
                    except SYMPY_SOLVER_ERRORS:
                        continue
                    if (low_s - ulp_pad) <= alg_x <= (high_s + ulp_pad):
                        interval_candidates.append((alg_root, alg_x))
            if len(interval_candidates) == 1:
                nearest_sym, nearest_x = interval_candidates[0]
                if (
                    abs(nearest_x - x_num) <= 1e-6
                    and is_proven_factor_singularity(denom_sym, nearest_sym)
                ):
                    record["symbolic_x"] = nearest_sym
                    record["x"] = nearest_x

        def candidate_rank(candidate):
            symbolic_value = candidate["symbolic_x"]
            if is_exact_symbolic(symbolic_value):
                return 2
            if symbolic_value is not None:
                return 1
            return 0

        def are_same_candidate(first, second):
            if abs(first["x"] - second["x"]) > 1e-6:
                return False

            first_sym = first["symbolic_x"]
            second_sym = second["symbolic_x"]

            if first_sym is None and second_sym is None:
                return False

            if first_sym is None or second_sym is None:
                if not math.isclose(
                    first["x"],
                    second["x"],
                    rel_tol=1e-12,
                    abs_tol=1e-12
                ):
                    return False

                first_factor = first.get("factor_index")
                second_factor = second.get("factor_index")
                if (
                    first_factor is not None
                    and second_factor is not None
                    and first_factor != second_factor
                ):
                    return False

                numeric_side = first if first_sym is None else second
                symbolic_side = second if first_sym is None else first
                if not numeric_side.get("bracket_certified") or not bracket_contains_numeric(
                    numeric_side,
                    symbolic_side["x"],
                ):
                    return False

                num_factor = numeric_side.get("factor_index")
                if (
                    num_factor is not None
                    and symbolic_side["symbolic_x"] is not None
                    and symbolic_side.get("factor_index") != num_factor
                ):
                    factor_info = factor_symbolic_info.get(num_factor)
                    if factor_info is not None:
                        return is_proven_factor_singularity(
                            factor_info["denom_sym"],
                            symbolic_side["symbolic_x"],
                        )

                return True

            if first_sym == second_sym:
                return True

            try:
                difference = sp.simplify(first_sym - second_sym)

                if difference == 0 or difference.is_zero is True:
                    return True

            except SYMPY_SOLVER_ERRORS:
                pass

            return False

        # Process higher-rank exact symbolic candidates first so approximate
        # float or numeric candidates never mask distinct symbolic roots.
        candidate_records.sort(
            key=lambda item: (-candidate_rank(item), item["x"])
        )

        unique_candidates = []

        for candidate in candidate_records:
            matching_indices = [
                index
                for index, existing in enumerate(unique_candidates)
                if are_same_candidate(candidate, existing)
            ]

            if not matching_indices:
                unique_candidates.append(candidate)
                continue

            best_index = min(
                matching_indices,
                key=lambda index: (
                    -candidate_rank(unique_candidates[index]),
                    abs(candidate["x"] - unique_candidates[index]["x"]),
                )
            )
            winner = (
                candidate
                if candidate_rank(candidate) > candidate_rank(
                    unique_candidates[best_index]
                )
                else unique_candidates[best_index]
            )
            unique_candidates[best_index] = winner

            # Absorb duplicate numeric-only or symbolically equivalent entries
            # in matching_indices without collapsing distinct symbolic roots.
            if len(matching_indices) > 1:
                remove_indices = {
                    index
                    for index in matching_indices
                    if index != best_index
                    and (
                        unique_candidates[index]["symbolic_x"] is None
                        or (
                            winner["symbolic_x"] is not None
                            and are_same_candidate(
                                winner,
                                unique_candidates[index],
                            )
                        )
                    )
                }
                if remove_indices:
                    unique_candidates = [
                        item
                        for index, item in enumerate(unique_candidates)
                        if index not in remove_indices
                    ]

        unique_candidates.sort(key=lambda item: item["x"])

        if not unique_candidates:
            return build_classification_result([])

        def side_is_available(root, direction):
            """
            Check whether points approaching the candidate
            from a particular side belong to the real domain.
            """
            initial_step = max(
                (x_max - x_min) * 0.01,
                1e-7
            )

            symbolic_domain_available = False

            for attempt in range(12):
                distance = initial_step / (10 ** attempt)
                nearby_x = (
                    root
                    + direction * distance
                )

                nearby_value = self.safe_evaluate(
                    expression,
                    nearby_x
                )

                if (
                    nearby_value is not None
                    and math.isfinite(nearby_value)
                ):
                    return True

                if symbolic_domain is None:
                    continue

                try:
                    membership = symbolic_domain.contains(
                        sp.Float(nearby_x)
                    )

                    if membership is sp.S.true:
                        symbolic_domain_available = True

                    if membership is sp.S.false:
                        continue

                except SYMPY_SOLVER_ERRORS:
                    continue

            return symbolic_domain_available

        def is_non_scalar_limit(value):
            if not isinstance(value, sp.Expr):
                return True

            if isinstance(value, (sp.AccumBounds, sp.Limit, sp.Order)):
                return True

            if value.has(sp.AccumBounds, sp.Limit, sp.Order):
                return True

            return value.is_number is not True

        def is_infinite(value):
            if isinstance(value, sp.AccumBounds) or (
                isinstance(value, sp.Basic) and value.has(sp.AccumBounds)
            ):
                return False

            if (
                value in (sp.oo, -sp.oo, sp.zoo)
                or value.is_infinite is True
            ):
                return True

            if is_non_scalar_limit(value):
                return False

            if value.is_finite is True and value.is_real is True:
                return False

            try:
                simplified = sp.simplify(value)
            except SYMPY_SOLVER_ERRORS:
                return False

            return (
                simplified in (sp.oo, -sp.oo, sp.zoo)
                or simplified.is_infinite is True
            )

        def finite_real(value):
            if is_non_scalar_limit(value):
                return False

            return (
                value.is_finite is True
                and value.is_real is True
            )

        classifications = []

        for candidate in unique_candidates:
            if (
                candidate.get("method") == "bisection"
                and candidate.get("continuity_status") == "discontinuous"
            ):
                continue

            root = candidate["x"]

            symbolic_root = (
                candidate["symbolic_x"]
                if candidate["symbolic_x"] is not None
                else sp.Float(root)
            )

            # Recover exact denominator roots only when an exact
            # symbolic coordinate has not already been discovered and the
            # candidate is either already symbolic or has a certified bracket.
            if (
                not is_exact_symbolic(candidate["symbolic_x"])
                and (
                    candidate["symbolic_x"] is not None
                    or candidate.get("bracket_certified")
                )
            ):
                factor_info = factor_symbolic_info.get(
                    candidate.get("factor_index")
                )
                try:
                    if factor_info is not None:
                        target_denom = factor_info["denom_sym"]
                        exact_roots = factor_info["algebraic_roots"]
                    else:
                        target_denom = sp.denom(
                            sp.together(symbolic_expression)
                        )
                        exact_roots = self._solve_algebraic_denominator_roots(
                            target_denom,
                            x_symbol,
                            on_error=record_search_failure,
                        )

                    exact_candidates = []
                    for possible_root in exact_roots:
                        if (
                            not is_exact_symbolic(possible_root)
                            or possible_root.is_real is not True
                        ):
                            continue

                        try:
                            numeric_root = float(sp.N(possible_root))
                        except SYMPY_SOLVER_ERRORS as error:
                            record_search_failure(
                                f"Symbolic root numeric conversion failed: "
                                f"{type(error).__name__}: {error}"
                            )
                            continue
                        if math.isfinite(numeric_root):
                            exact_candidates.append((possible_root, numeric_root))

                    if exact_candidates:
                        best_root, best_numeric = min(
                            exact_candidates,
                            key=lambda item: abs(item[1] - root),
                        )
                        if (
                            math.isclose(
                                best_numeric,
                                root,
                                rel_tol=1e-12,
                                abs_tol=1e-12,
                            )
                            and (
                                candidate.get("bracket") is None
                                or bracket_contains_numeric(
                                    candidate,
                                    best_numeric,
                                )
                            )
                            and is_proven_zero_of(target_denom, best_root)
                        ):
                            symbolic_root = best_root

                except SYMPY_SOLVER_ERRORS as error:
                    record_search_failure(
                        f"Fallback exact-root recovery failed: "
                        f"{type(error).__name__}: {error}"
                    )

            if (
                candidate["symbolic_x"] is None
                and not candidate.get("bracket_certified")
                and not is_exact_symbolic(symbolic_root)
            ):
                if (
                    candidate.get("method") == "bisection"
                    and candidate.get("continuity_status") == "unknown"
                ):
                    factor_info = factor_symbolic_info.get(
                        candidate.get("factor_index")
                    )
                    if factor_info is not None:
                        exact_symbolic_match = any(
                            item["symbolic_x"] is not None
                            and is_exact_symbolic(item["symbolic_x"])
                            and math.isclose(
                                item["x"],
                                root,
                                rel_tol=1e-12,
                                abs_tol=1e-12,
                            )
                            and is_proven_factor_singularity(
                                factor_info["denom_sym"],
                                item["symbolic_x"],
                            )
                            for item in unique_candidates
                        )
                        if exact_symbolic_match:
                            continue

                classifications.append({
                    "x": round(root, 8),
                    "type": "unknown"
                })
                continue

            left_available = side_is_available(root, -1)
            right_available = side_is_available(root, 1)

            if not left_available and not right_available:
                continue

            left_limit = None
            right_limit = None

            try:
                if left_available:
                    left_limit = sp.limit(
                        symbolic_expression,
                        x_symbol,
                        symbolic_root,
                        dir="-"
                    )

                if right_available:
                    right_limit = sp.limit(
                        symbolic_expression,
                        x_symbol,
                        symbolic_root,
                        dir="+"
                    )

            except (*SYMPY_SOLVER_ERRORS, sp.PoleError):
                classifications.append({
                    "x": round(root, 8),
                    "type": "unknown"
                })
                continue

            available_limits = [
                value
                for value in (left_limit, right_limit)
                if value is not None
            ]

            # Any infinite one-sided limit indicates a vertical asymptote.
            if any(is_infinite(value) for value in available_limits):
                classifications.append({
                    "x": round(root, 8),
                    "type": "vertical_asymptote"
                })
                continue

            if not all(
                finite_real(value)
                for value in available_limits
            ):
                classifications.append({
                    "x": round(root, 8),
                    "type": "unknown"
                })
                continue

            if (
                not is_exact_symbolic(symbolic_root)
                and not symbolic_expression.has(sp.Float)
            ):
                classifications.append({
                    "x": round(root, 8),
                    "type": "unknown"
                })
                continue

            def evaluate_subexpression_defined(sub_expr, root_sym):
                try:
                    sub_val = sp.simplify(sub_expr.subs(x_symbol, root_sym))
                except SYMPY_SOLVER_ERRORS:
                    return None

                if (
                    sub_val.has(sp.nan, sp.zoo, sp.oo, -sp.oo)
                    or is_non_scalar_limit(sub_val)
                    or sub_val.is_real is False
                    or sub_val.is_finite is False
                ):
                    return False

                if sub_val.is_real is True and sub_val.is_finite is True:
                    try:
                        numeric_sub = float(sp.N(sub_val))
                        if math.isfinite(numeric_sub):
                            return True
                    except SYMPY_SOLVER_ERRORS:
                        return None

                return None

            if is_exact_symbolic(symbolic_root):
                point_value = None
                domain_excluded = False
                membership_unresolved = False

                for entry in restriction_entries:
                    domain_set = entry["domain_set"]
                    try:
                        membership = domain_set.contains(symbolic_root)
                    except SYMPY_SOLVER_ERRORS:
                        membership = None

                    if membership is sp.S.false:
                        domain_excluded = True
                        break

                    if membership is sp.S.true:
                        continue

                    source_exprs = entry["source_exprs"]
                    if not source_exprs:
                        membership_unresolved = True
                        continue

                    for sub_expr in source_exprs:
                        sub_status = evaluate_subexpression_defined(
                            sub_expr,
                            symbolic_root,
                        )
                        if sub_status is False:
                            domain_excluded = True
                            break
                        if sub_status is None:
                            membership_unresolved = True

                    if domain_excluded:
                        break

                if not domain_excluded:
                    for denom_sym, exp_sym in denominator_checks:
                        try:
                            denom_at_root = sp.simplify(
                                denom_sym.subs(x_symbol, symbolic_root)
                            )
                            if (
                                denom_at_root == 0
                                or getattr(denom_at_root, "is_zero", None) is True
                            ):
                                if exp_sym is None:
                                    domain_excluded = True
                                    break

                                exp_at_root = sp.simplify(
                                    exp_sym.subs(x_symbol, symbolic_root)
                                )
                                if (
                                    exp_at_root.is_real is True
                                    and exp_at_root.is_finite is True
                                ):
                                    if float(sp.N(exp_at_root)) < 0:
                                        domain_excluded = True
                                        break
                                else:
                                    membership_unresolved = True
                            elif getattr(denom_at_root, "is_zero", None) is None:
                                membership_unresolved = True
                        except SYMPY_SOLVER_ERRORS:
                            membership_unresolved = True
                            continue

                if not domain_excluded and membership_unresolved:
                    classifications.append({
                        "x": round(root, 8),
                        "type": "unknown"
                    })
                    continue

                if not domain_excluded:
                    try:
                        symbolic_point_value = sp.simplify(
                            symbolic_expression.subs(
                                x_symbol,
                                symbolic_root
                            )
                        )
                        if (
                            not symbolic_point_value.has(
                                sp.nan,
                                sp.zoo,
                                sp.oo,
                                -sp.oo
                            )
                            and not is_non_scalar_limit(symbolic_point_value)
                            and symbolic_point_value.is_real is not False
                            and symbolic_point_value.is_finite is not False
                        ):
                            numeric_point = float(sp.N(symbolic_point_value))
                            if math.isfinite(numeric_point):
                                point_value = numeric_point
                    except SYMPY_SOLVER_ERRORS:
                        point_value = self.safe_evaluate(expression, root)
            else:
                point_value = self.safe_evaluate(
                    expression,
                    root
                )

            if len(available_limits) == 2:
                try:
                    difference = sp.simplify(
                        left_limit - right_limit
                    )

                    if difference == 0 or getattr(difference, "is_zero", None) is True:
                        limits_equal = True
                    elif getattr(difference, "is_zero", None) is False:
                        limits_equal = False
                    else:
                        limits_equal = None

                except SYMPY_SOLVER_ERRORS:
                    limits_equal = None

                if limits_equal is False:
                    classifications.append({
                        "x": round(root, 8),
                        "type": "jump_discontinuity"
                    })
                    continue

                if limits_equal is None:
                    classifications.append({
                        "x": round(root, 8),
                        "type": "unknown"
                    })
                    continue

            # All available one-sided limits agree.
            limit_value_symbolic = available_limits[0]

            try:
                numeric_limit = float(
                    sp.N(limit_value_symbolic)
                )

                if not math.isfinite(numeric_limit):
                    raise ValueError("Non-finite limit")

            except SYMPY_SOLVER_ERRORS:
                classifications.append({
                    "x": round(root, 8),
                    "type": "unknown"
                })
                continue

            numeric_limit = round(numeric_limit, 8)

            # A domain endpoint is continuous when its defined
            # function value agrees with the available one-sided limit.
            if (
                point_value is not None
                and math.isclose(
                    point_value,
                    numeric_limit,
                    rel_tol=1e-8,
                    abs_tol=1e-8
                )
            ):
                if (
                    candidate["symbolic_x"] is None
                    and candidate.get("bracket_certified")
                    and not is_exact_symbolic(symbolic_root)
                ):
                    classifications.append({
                        "x": round(root, 8),
                        "type": "unknown"
                    })
                continue

            # Otherwise, the point is missing or has the wrong value.
            x_value = round(root, 8)

            classifications.append({
                "x": x_value,
                "type": "removable",
                "limit_value": numeric_limit,
                "missing_point": [
                    x_value,
                    numeric_limit
                ]
            })

        return build_classification_result(classifications)

    def analyze_equation(
        self,
        equation,
        x_min=-10,
        x_max=10,
        samples=100
    ):
        domain_analysis_result = self.domain_analyzer.analyze(equation)
        discontinuity_results = self.classify_discontinuities(
            equation,
            x_min,
            x_max,
            samples
        )

        truncated = bool(getattr(discontinuity_results, "truncated", False))
        failed = bool(getattr(discontinuity_results, "failed", False))
        if failed:
            status = "failed"
        elif truncated:
            status = "truncated"
        else:
            raw_status = getattr(discontinuity_results, "status", "complete")
            status = (
                raw_status
                if raw_status in ("complete", "truncated", "failed")
                else "failed"
            )

        is_complete = bool(
            getattr(
                discontinuity_results,
                "is_complete",
                status == "complete" and not truncated and not failed,
            )
            and status == "complete"
            and not truncated
            and not failed
        )

        return {
            "equation": equation,
            "interval": {
                "x_min": x_min,
                "x_max": x_max
            },
            "domain": domain_analysis_result,
            "discontinuities": discontinuity_results,
            "discontinuity_analysis": {
                "status": status,
                "is_complete": is_complete,
                "truncated": truncated,
                "failed": failed,
                "max_candidates": getattr(
                    discontinuity_results,
                    "max_candidates",
                    self.MAX_PERIODIC_CANDIDATES,
                ),
                "reason": getattr(discontinuity_results, "reason", None),
            },
        }

    def generate_coordinates(
        self,
        equation,
        x_min=-10,
        x_max=10,
        samples=100,
        adaptive=False,
        on_budget_exhausted: Callable[[], None] | None = None,
    ):

        if not math.isfinite(float(x_min)):
            raise ValueError("x_min must be finite")

        if not math.isfinite(float(x_max)):
            raise ValueError("x_max must be finite")

        if x_min >= x_max:
            raise ValueError("x_min must be less than x_max")

        if isinstance(samples, bool) or not isinstance(samples, int):
            raise ValueError("Samples must be an integer")

        if samples < 2 or samples > 10000:
            raise ValueError("Samples must be between 2 and 10000")

        expression = self.parse_equation(equation)

        step = (x_max - x_min) / (samples - 1)

        x_values = [
            x_min + index * step
            for index in range(samples)
        ]

        denominator_roots = self.find_denominator_roots(
            expression,
            x_values
        )

        all_x_values = sorted(set(x_values + denominator_roots))

        root_positions = {
            round(root, 8)
            for root in denominator_roots
        }

        base_points = []

        for x in all_x_values:

            rounded_x = round(x, 8)

            if rounded_x in root_positions:
                y = None
            else:
                y = self.safe_evaluate(expression, x)

            base_points.append({
                "x": float(x),
                "y": y
            })

        if adaptive:

            adaptive_points = []
            budget = [len(base_points)]

            for index in range(len(base_points) - 1):

                left = base_points[index]
                right = base_points[index + 1]

                new_points = self.refine_interval(
                    expression,
                    left["x"],
                    left["y"],
                    right["x"],
                    right["y"],
                    0,
                    budget,
                    on_budget_exhausted=on_budget_exhausted,
                )

                adaptive_points.extend(new_points)

            all_points = base_points + adaptive_points

        else:
            all_points = base_points

        all_points.sort(key=lambda point: point["x"])

        coordinates = []
        seen_x_values = set()

        for point in all_points:

            rounded_x = round(point["x"], 8)

            if rounded_x in seen_x_values:
                continue

            seen_x_values.add(rounded_x)

            coordinates.append({
                "x": rounded_x,
                "y": (
                    None
                    if point["y"] is None
                    else round(point["y"], 8)
                )
            })

        return coordinates


equation_engine = EquationEngine()
