
import re
import ast
import math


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

    def evaluate_node(self, node, x):

        if isinstance(node, ast.Constant):
            if isinstance(node.value, bool) or not isinstance(
                node.value, (int, float)
            ):
                raise ValueError("Only numerical constants are allowed.")

            return node.value

        if isinstance(node, ast.Name):

            if node.id == "x":
                return x

            if node.id in self.ALLOWED_CONSTANTS:
                return self.ALLOWED_CONSTANTS[node.id]

            raise ValueError(f"Unknown variable or constant: {node.id}")

        if isinstance(node, ast.BinOp):

            left = self.evaluate_node(node.left, x)
            right = self.evaluate_node(node.right, x)

            operations = {
                ast.Add: lambda a, b: a + b,
                ast.Sub: lambda a, b: a - b,
                ast.Mult: lambda a, b: a * b,
                ast.Div: lambda a, b: a / b,
                ast.Pow: lambda a, b: a ** b,
                ast.Mod: lambda a, b: a % b,
            }

            operation = operations.get(type(node.op))

            if operation is None:
                raise ValueError("Unsupported mathematical operator.")

            return operation(left, right)

        if isinstance(node, ast.UnaryOp):

            value = self.evaluate_node(node.operand, x)

            if isinstance(node.op, ast.UAdd):
                return value

            if isinstance(node.op, ast.USub):
                return -value

            raise ValueError("Unsupported unary operator.")

        if isinstance(node, ast.Call):

            if not isinstance(node.func, ast.Name):
                raise ValueError("Invalid function call.")

            function = self.ALLOWED_FUNCTIONS.get(node.func.id)

            if function is None:
                raise ValueError(f"Unsupported function: {node.func.id}")

            if node.keywords or len(node.args) != 1:
                raise ValueError(
                    "Functions must have exactly one argument."
                )

            argument = self.evaluate_node(node.args[0], x)

            return function(argument)

        raise ValueError("Unsupported expression.")

    def validate_expression(self, node):

        if isinstance(node, ast.Constant):

            if isinstance(node.value, bool) or not isinstance(
                node.value, (int, float)
            ):
                raise ValueError("Only numerical constants are allowed.")

            return

        if isinstance(node, ast.Name):

            if node.id != "x" and node.id not in self.ALLOWED_CONSTANTS:
                raise ValueError(
                    f"Unknown variable or constant: {node.id}"
                )

            return

        if isinstance(node, ast.BinOp):

            allowed_operators = (
                ast.Add,
                ast.Sub,
                ast.Mult,
                ast.Div,
                ast.Pow,
                ast.Mod,
            )

            if not isinstance(node.op, allowed_operators):
                raise ValueError("Unsupported mathematical operator.")

            self.validate_expression(node.left)
            self.validate_expression(node.right)

            return

        if isinstance(node, ast.UnaryOp):

            if not isinstance(node.op, (ast.UAdd, ast.USub)):
                raise ValueError("Unsupported unary operator.")

            self.validate_expression(node.operand)

            return

        if isinstance(node, ast.Call):

            if not isinstance(node.func, ast.Name):
                raise ValueError("Invalid function call.")

            if node.func.id not in self.ALLOWED_FUNCTIONS:
                raise ValueError(f"Unsupported function: {node.func.id}")

            if node.keywords or len(node.args) != 1:
                raise ValueError(
                    "Functions must have exactly one argument."
                )

            self.validate_expression(node.args[0])

            return

        raise ValueError("Unsupported expression.")

    def add_implicit_multiplication(self, equation):

        pattern = (
            r"\s*((?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?"
            r"|[A-Za-z_]\w*|\*\*|.)"
        )

        tokens = re.findall(pattern, equation)

        result = []

        number_pattern = (
            r"(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?"
        )

        for i, token in enumerate(tokens):

            result.append(token)

            if i == len(tokens) - 1:
                continue

            next_token = tokens[i + 1]

            left_is_number = bool(
                re.fullmatch(number_pattern, token)
            )

            left_is_name = bool(
                re.fullmatch(r"[A-Za-z_]\w*", token)
            )

            left_is_closing = token == ")"

            right_is_name = bool(
                re.fullmatch(r"[A-Za-z_]\w*", next_token)
            )

            right_is_opening = next_token == "("

            right_is_number = bool(
                re.fullmatch(number_pattern, next_token)
            )

            if left_is_number and (
                right_is_name or right_is_opening
            ):
                result.append("*")

            elif left_is_name and right_is_opening:

                if token not in self.ALLOWED_FUNCTIONS:
                    result.append("*")

            elif left_is_closing and (
                right_is_name or right_is_opening or right_is_number
            ):
                result.append("*")

        return "".join(result)

    def parse_equation(self, equation):

        equation = equation.strip()

        equation = re.sub(
            r"^[yY]\s*=\s*",
            "",
            equation
        )

        equation = equation.replace("^", "**")

        if not equation:
            raise ValueError("Equation cannot be empty.")

        equation = self.add_implicit_multiplication(equation)

        try:
            tree = ast.parse(equation, mode="eval")

        except SyntaxError as exc:
            raise ValueError(
                "Invalid mathematical expression."
            ) from exc

        self.validate_expression(tree.body)

        return tree.body

    def generate_coordinates(
        self,
        equation,
        x_min,
        x_max,
        samples
    ):

        if x_min >= x_max:
            raise ValueError(
                "x_min must be smaller than x_max."
            )

        if not 2 <= samples <= 10000:
            raise ValueError(
                "Samples must be between 2 and 10000."
            )

        expression = self.parse_equation(equation)

        coordinates = []

        step = (x_max - x_min) / (samples - 1)

        for i in range(samples):

            x = x_min + i * step

            try:
                y = self.evaluate_node(expression, x)

                if not math.isfinite(y):
                    y = None

            except (
                ValueError,
                TypeError,
                OverflowError,
                ZeroDivisionError
            ):
                y = None

            coordinates.append({
                "x": round(x, 8),
                "y": round(y, 8) if y is not None else None
            })

        return coordinates


equation_engine = EquationEngine()
