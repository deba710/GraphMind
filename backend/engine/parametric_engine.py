import ast
import math
import re

import sympy as sp

from engine.equation_engine import EquationEngine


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
    Safe numerical evaluator for validated parametric AST expressions.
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

    def safe_evaluate(self, node: ast.AST, t: float) -> float | None:
        try:
            value = float(self.evaluate_node(node, t))
            if not math.isfinite(value):
                return None
            return value
        except (ValueError, TypeError, ZeroDivisionError, OverflowError):
            return None
