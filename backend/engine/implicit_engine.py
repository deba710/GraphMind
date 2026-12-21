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
