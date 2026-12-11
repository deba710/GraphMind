
import math

import sympy as sp
from sympy.calculus.util import continuous_domain


class DomainAnalyzer:
    """
    Symbolic real-domain analyzer for GraphMind.

    Uses the existing EquationEngine for safe parsing and AST-to-SymPy
    conversion. SymPy is responsible for solving the real domain.

    Unsupported symbolic operations are reported as unresolved.
    They are never silently treated as all real numbers.
    """

    def __init__(self, equation_engine):
        self.equation_engine = equation_engine
        self.x_symbol = sp.Symbol("x", real=True)

    def _endpoint_value(self, value):
        """Convert a symbolic endpoint into a JSON-friendly value."""
        if value == sp.oo:
            return "oo"

        if value == -sp.oo:
            return "-oo"

        if value.is_number:
            try:
                numeric_value = float(value)

                if math.isfinite(numeric_value):
                    if numeric_value.is_integer():
                        return int(numeric_value)

                    return numeric_value
            except (TypeError, ValueError, OverflowError):
                pass

        return str(value)

    
    def _serialize_interval(self, interval):
      return {
        "type": "interval",
        "start": self._endpoint_value(interval.start),
        "end": self._endpoint_value(interval.end),
        "left_included": not bool(interval.left_open),
        "right_included": not bool(interval.right_open),
    }


    def _serialize_set(self, domain):
        """Convert supported SymPy sets into structured Python data."""

        if domain == sp.S.Reals:
            return {"type": "all_reals"}

        if domain == sp.S.EmptySet:
            return {"type": "empty"}

        if isinstance(domain, sp.Interval):
            return self._serialize_interval(domain)

        if isinstance(domain, sp.Union):
            return {
                "type": "union",
                "components": [
                    self._serialize_set(component)
                    for component in domain.args
                ],
            }

        if isinstance(domain, sp.FiniteSet):
            return {
                "type": "finite_set",
                "values": [
                    self._endpoint_value(value)
                    for value in domain
                ],
            }

        raise NotImplementedError(
            f"Unsupported domain set representation: {type(domain).__name__}"
        )

    def _extract_boundaries(self, domain):
        """Extract finite interval endpoints and their inclusion status."""
        boundaries = {}

        if domain == sp.S.Reals or domain == sp.S.EmptySet:
            return []

        if isinstance(domain, sp.Interval):
            intervals = [domain]

        elif isinstance(domain, sp.Union):
            intervals = [
                component
                for component in domain.args
                if isinstance(component, sp.Interval)
            ]

        else:
            return []

        for interval in intervals:
            endpoints = (
                (interval.start, not interval.left_open),
                (interval.end, not interval.right_open),
            )

            for endpoint, included in endpoints:
                if endpoint in (sp.oo, -sp.oo):
                    continue

                key = str(endpoint)

                if key not in boundaries:
                    boundaries[key] = {
                        "value": self._endpoint_value(endpoint),
                        "included": bool(included),
                    }
                else:
                    # A shared boundary is included if at least one
                    # interval includes that point.
                    boundaries[key]["included"] = (
                        boundaries[key]["included"] or bool(included)
                    )

        return sorted(
            boundaries.values(),
            key=lambda item: float(item["value"])
            if isinstance(item["value"], (int, float))
            else math.inf,
        )

    def analyze(self, equation):
        """
        Analyze the mathematical real domain of an equation.

        Returns a structured result with:
        - status
        - original equation
        - symbolic domain representation
        - finite domain boundaries

        A solver failure returns status='unresolved'.
        """

        try:
            ast_node = self.equation_engine.parse_equation(equation)

            symbolic_expression = (
                self.equation_engine.convert_to_sympy(ast_node)
            )

            domain = continuous_domain(
                symbolic_expression,
                self.x_symbol,
                sp.S.Reals,
            )

            serialized_domain = self._serialize_set(domain)
            boundaries = self._extract_boundaries(domain)

            return {
                "status": "success",
                "equation": equation,
                "domain": serialized_domain,
                "boundaries": boundaries,
            }

        except (NotImplementedError, ValueError, TypeError, sp.SympifyError) as error:
            return {
                "status": "unresolved",
                "equation": equation,
                "domain": None,
                "boundaries": [],
                "reason": str(error),
            }

        except Exception as error:
            # Unexpected symbolic solver failures must not be presented
            # as successful mathematical results.
            return {
                "status": "unresolved",
                "equation": equation,
                "domain": None,
                "boundaries": [],
                "reason": (
                    f"Unexpected domain-analysis error: "
                    f"{type(error).__name__}: {error}"
                ),
            }
