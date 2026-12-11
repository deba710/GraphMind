
import ast
import math
import operator
import re


class EquationEngine:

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

    # Adaptive sampling configuration
    MAX_ADAPTIVE_DEPTH = 8
    MAX_COORDINATES = 50000
    ABSOLUTE_TOLERANCE = 0.01
    RELATIVE_TOLERANCE = 0.01

    # Numerical root detection configuration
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

        # Golden-section search minimizes the absolute denominator.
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
                    self.safe_denominator_evaluate(
                        denominator, x
                    )
                    for x in search_x
                ]

                # Detect roots exactly at sampled positions.
                for x, value in zip(search_x, search_values):

                    if value == 0:
                        roots.append(x)

                # Detect roots where the denominator changes sign.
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

                # Detect roots that touch zero without changing sign.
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

                    previous_abs = abs(previous_value)
                    current_abs = abs(current_value)
                    next_abs = abs(next_value)

                    if not (
                        current_abs <= previous_abs
                        and current_abs <= next_abs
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
                        previous_abs,
                        current_abs,
                        next_abs,
                        1e-300
                    )

                    tolerance = self.ROOT_TOLERANCE * local_scale

                    if minimum_value <= tolerance:
                        roots.append(root_x)

        # Remove duplicate numerical roots.
        unique_roots = []

        for root in sorted(roots):

            if not unique_roots:
                unique_roots.append(root)
                continue

            if abs(root - unique_roots[-1]) > 1e-8:
                unique_roots.append(root)

        return unique_roots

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

    def find_discontinuity_candidates(
        self,
        equation,
        x_min=-10,
        x_max=10,
        samples=100
    ):
        """
        Find possible discontinuities caused by denominator zeros.

        This method identifies candidates only.
        It does not classify them as vertical asymptotes
        or removable discontinuities.
        """

        # Validate range
        if not math.isfinite(float(x_min)):
            raise ValueError("x_min must be finite")

        if not math.isfinite(float(x_max)):
            raise ValueError("x_max must be finite")

        if x_min >= x_max:
            raise ValueError("x_min must be smaller than x_max")

        # Validate sample count
        if isinstance(samples, bool) or not isinstance(samples, int):
            raise ValueError("Samples must be an integer")

        if samples < 2 or samples > 10000:
            raise ValueError("Samples must be between 2 and 10000")

        # Parse and validate the equation
        expression = self.parse_equation(equation)

        # Generate initial x-values
        step = (x_max - x_min) / (samples - 1)

        x_values = [
            x_min + index * step
            for index in range(samples)
        ]

        # Reuse existing denominator-root detection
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

        # Use rounded root positions to guarantee visible graph gaps.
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

        # Adaptive refinement is optional.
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


# Shared engine instance used by main.py.
equation_engine = EquationEngine()
