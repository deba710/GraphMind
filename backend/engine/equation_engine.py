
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
        expression = re.sub(r"\)(?=x\b)", ")*", expression)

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

                try:
                    left_value = self.evaluate_node(denominator, left)
                    right_value = self.evaluate_node(denominator, right)

                    left_value = float(left_value)
                    right_value = float(right_value)

                except (
                    ValueError,
                    TypeError,
                    ZeroDivisionError,
                    OverflowError
                ):
                    continue

                if not math.isfinite(left_value):
                    continue

                if not math.isfinite(right_value):
                    continue

                if left_value == 0 or right_value == 0:
                    continue

                if left_value * right_value >= 0:
                    continue

                low = left
                high = right
                low_value = left_value

                for _ in range(60):

                    middle = (low + high) / 2

                    try:
                        middle_value = float(
                            self.evaluate_node(denominator, middle)
                        )
                    except (
                        ValueError,
                        TypeError,
                        ZeroDivisionError,
                        OverflowError
                    ):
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

        return roots

    def generate_coordinates(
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

        coordinates = []

        for x in x_values:

            try:
                y = float(self.evaluate_node(expression, x))

                if not math.isfinite(y):
                    y = None
                else:
                    y = round(y, 8)

            except (
                ValueError,
                TypeError,
                ZeroDivisionError,
                OverflowError
            ):
                y = None

            coordinates.append({
                "x": round(float(x), 8),
                "y": y
            })

        for root in denominator_roots:
            coordinates.append({
                "x": round(float(root), 8),
                "y": None
            })

        coordinates.sort(key=lambda point: point["x"])

        return coordinates


# This instance is imported by main.py.
equation_engine = EquationEngine()
