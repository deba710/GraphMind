
import ast
import math
import operator
import re

import sympy as sp
from engine.domain_analyzer import DomainAnalyzer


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

    def find_denominator_roots(self, expression, x_values):

        denominator_nodes = [
            node.right
            for node in ast.walk(expression)
            if isinstance(node, ast.BinOp)
            and isinstance(node.op, ast.Div)
        ]

        roots = []

        for denominator in denominator_nodes:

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
                        roots.append(x)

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

                    for _ in range(60):

                        middle = (low + high) / 2

                        middle_value = self.safe_denominator_evaluate(
                            denominator, middle
                        )

                        if middle_value is None:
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

                    roots.append((low + high) / 2)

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
                        roots.append(root_x)

        unique_roots = []

        for root in sorted(roots):

            if not unique_roots:
                unique_roots.append(root)
                continue

            if abs(root - unique_roots[-1]) > 1e-8:
                unique_roots.append(root)

        return unique_roots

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
        budget
    ):

        if y1 is None or y2 is None:
            return []

        if depth >= self.MAX_ADAPTIVE_DEPTH:
            return []

        if budget[0] >= self.MAX_COORDINATES:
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

        budget[0] += 1

        left_points = self.refine_interval(
            expression,
            x1,
            y1,
            midpoint_x,
            midpoint_y,
            depth + 1,
            budget
        )

        right_points = self.refine_interval(
            expression,
            midpoint_x,
            midpoint_y,
            x2,
            y2,
            depth + 1,
            budget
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
        """

        try:
            singularity_set = sp.singularities(
                symbolic_expression,
                x_symbol
            )
        except (
            ValueError,
            TypeError,
            NotImplementedError,
            sp.SympifyError
        ):
            return []

        candidates = []

        def add_candidate(symbolic_value):
            try:
                numeric_value = float(sp.N(symbolic_value))

                if not math.isfinite(numeric_value):
                    return

                if x_min <= numeric_value <= x_max:
                    candidates.append({
                        "x": numeric_value,
                        "symbolic_x": symbolic_value,
                        "reason": "symbolic_singularity"
                    })

            except (
                TypeError,
                ValueError,
                OverflowError
            ):
                return

        def inspect_set(solution_set):

            if isinstance(solution_set, sp.Union):
                for part in solution_set.args:
                    inspect_set(part)

                return

            if isinstance(solution_set, sp.FiniteSet):
                for value in solution_set:
                    add_candidate(value)

                return

            if isinstance(solution_set, sp.ImageSet):

                if solution_set.base_set != sp.S.Integers:
                    return

                lam = solution_set.lamda

                if len(lam.variables) != 1:
                    return

                integer_variable = lam.variables[0]
                general_expression = lam.expr

                # Only handle affine expressions in the integer
                # parameter: a*n + b.
                slope = sp.simplify(
                    sp.diff(
                        general_expression,
                        integer_variable
                    )
                )

                intercept = sp.simplify(
                    general_expression.subs(
                        integer_variable,
                        0
                    )
                )

                if integer_variable in slope.free_symbols:
                    return

                if integer_variable in intercept.free_symbols:
                    return

                if slope == 0:
                    add_candidate(intercept)
                    return

                try:
                    slope_value = float(sp.N(slope))
                    intercept_value = float(sp.N(intercept))

                    if (
                        not math.isfinite(slope_value)
                        or not math.isfinite(intercept_value)
                    ):
                        return

                    first_index = (
                        x_min - intercept_value
                    ) / slope_value

                    last_index = (
                        x_max - intercept_value
                    ) / slope_value

                    lower_index = math.ceil(
                        min(first_index, last_index)
                    )

                    upper_index = math.floor(
                        max(first_index, last_index)
                    )

                    for integer_value in range(
                        lower_index,
                        upper_index + 1
                    ):
                        exact_value = sp.simplify(
                            general_expression.subs(
                                integer_variable,
                                integer_value
                            )
                        )

                        add_candidate(exact_value)

                except (
                    TypeError,
                    ValueError,
                    OverflowError
                ):
                    return

        inspect_set(singularity_set)

        candidates.sort(key=lambda item: item["x"])

        return candidates

    def find_discontinuity_candidates(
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

        roots = self.find_denominator_roots(
            expression,
            x_values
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

        # Retain existing input validation and denominator detection.
        denominator_candidates = self.find_discontinuity_candidates(
            equation,
            x_min,
            x_max,
            samples
        )

        expression = self.parse_equation(equation)
        symbolic_expression = self.convert_to_sympy(expression)
        x_symbol = sp.Symbol("x", real=True)

        # Obtain the symbolic real domain.
        domain_result = self.domain_analyzer.analyze(equation)

        try:
            symbolic_domain = continuous_domain(
                symbolic_expression,
                x_symbol,
                sp.S.Reals
            )
        except (
            ValueError,
            TypeError,
            NotImplementedError,
            sp.SympifyError
        ):
            symbolic_domain = None


        # Collect denominator roots as numeric candidates.
        candidate_records = [
            {
                "x": float(candidate["x"]),
                "symbolic_x": None,
                "reason": candidate.get("reason", "denominator_zero")
            }
            for candidate in denominator_candidates
        ]

        # Add finite boundaries from symbolic domain analysis.
        if domain_result["status"] == "success":
            for boundary in domain_result["boundaries"]:
                value = boundary["value"]

                if isinstance(value, (int, float)):
                    if x_min <= value <= x_max:
                        candidate_records.append({
                            "x": float(value),
                            "symbolic_x": sp.Float(value),
                            "reason": "domain_boundary"
                        })

        # Add exact symbolic singularities, including periodic poles.
        symbolic_candidates = self.find_symbolic_singularity_candidates(
            symbolic_expression,
            x_symbol,
            x_min,
            x_max
        )

        candidate_records.extend(symbolic_candidates)

        # Sort candidates by their numeric coordinates.
        candidate_records.sort(key=lambda item: item["x"])

        # Deduplicate numerically identical candidates.
        # Prefer exact symbolic coordinates whenever available.
        unique_candidates = []

        for candidate in candidate_records:

            duplicate_index = None

            for index, existing in enumerate(unique_candidates):
                if abs(candidate["x"] - existing["x"]) <= 1e-6:
                    duplicate_index = index
                    break

            if duplicate_index is None:
                unique_candidates.append(candidate)

            elif (
                candidate["symbolic_x"] is not None
                and unique_candidates[duplicate_index]["symbolic_x"] is None
            ):
                unique_candidates[duplicate_index] = candidate

        if not unique_candidates:
            return []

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

                except (TypeError, ValueError):
                    continue

            return symbolic_domain_available

        def is_infinite(value):
            return (
                value in (sp.oo, -sp.oo, sp.zoo)
                or value.is_infinite is True
            )

        def finite_real(value):
            return (
                value.is_finite is True
                and value.is_real is True
            )

        classifications = []

        for candidate in unique_candidates:
            root = candidate["x"]

            symbolic_root = (
                candidate["symbolic_x"]
                if candidate["symbolic_x"] is not None
                else sp.Float(root)
            )

            # Recover exact denominator roots only when an exact
            # symbolic coordinate has not already been discovered.
            if candidate["symbolic_x"] is None:
                try:
                    denominator = sp.denom(
                        sp.together(symbolic_expression)
                    )

                    exact_roots = sp.solve(
                        denominator,
                        x_symbol
                    )

                    for possible_root in exact_roots:
                        if possible_root.is_real is not True:
                            continue

                        numeric_root = float(sp.N(possible_root))

                        if abs(numeric_root - root) <= 1e-6:
                            symbolic_root = possible_root
                            break

                except (
                    ValueError,
                    TypeError,
                    NotImplementedError,
                    OverflowError
                ):
                    pass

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

            except (
                ValueError,
                TypeError,
                NotImplementedError,
                OverflowError,
                RecursionError
            ):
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

            point_value = self.safe_evaluate(
                expression,
                root
            )

            if len(available_limits) == 2:
                difference = sp.simplify(
                    left_limit - right_limit
                )

                if difference != 0:
                    classifications.append({
                        "x": round(root, 8),
                        "type": "jump_discontinuity"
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

            except (TypeError, ValueError, OverflowError):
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

        return classifications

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

        return {
            "equation": equation,
            "interval": {
                "x_min": x_min,
                "x_max": x_max
            },
            "domain": domain_analysis_result,
            "discontinuities": discontinuity_results
        }

    def generate_coordinates(
        self,
        equation,
        x_min=-10,
        x_max=10,
        samples=100,
        adaptive=False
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
                    budget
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
