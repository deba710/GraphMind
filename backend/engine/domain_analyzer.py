
import math

import sympy as sp
from sympy.calculus.util import continuous_domain
from sympy.polys.polyerrors import BasePolynomialError


SYMPY_SOLVER_ERRORS = (
    NotImplementedError,
    ValueError,
    TypeError,
    ArithmeticError,
    RecursionError,
    sp.SympifyError,
    BasePolynomialError,
)


class DomainAnalyzer:
    """
    Symbolic real-domain analyzer for GraphMind.

    Uses the existing EquationEngine for safe parsing and AST-to-SymPy
    conversion. SymPy is responsible for solving the real domain.

    Unsupported symbolic operations are reported as unresolved.
    They are never silently treated as all real numbers.
    """

    def __init__(self, equation_engine, variable: str = "x"):
        self.equation_engine = equation_engine
        self.variable = variable
        self.x_symbol = sp.Symbol(variable, real=True)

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


    def _serialize_image_set(self, image_set):
        """Serialize an affine integer-lattice ImageSet over Z."""
        base_sets = getattr(image_set, "base_sets", ())
        if len(base_sets) != 1 or base_sets[0] != sp.S.Integers:
            raise NotImplementedError(
                "Unsupported ImageSet base set: only univariate integer lattices over Integers are supported"
            )

        lamda = getattr(image_set, "lamda", None)
        if not isinstance(lamda, sp.Lambda) or len(lamda.variables) != 1:
            raise NotImplementedError(
                "Unsupported ImageSet mapping: expected a univariate Lambda"
            )

        parameter = lamda.variables[0]
        expr = lamda.expr

        if expr.free_symbols - {parameter}:
            raise NotImplementedError(
                "Unsupported ImageSet expression: unexpected free symbols"
            )

        slope = sp.simplify(sp.diff(expr, parameter))
        if slope.has(parameter) or slope.has(sp.Derivative):
            raise NotImplementedError(
                "Unsupported ImageSet expression: nonlinear integer mapping"
            )

        offset = sp.simplify(expr - slope * parameter)
        if offset.has(parameter) or offset.has(sp.Derivative):
            raise NotImplementedError(
                "Unsupported ImageSet expression: nonlinear integer mapping"
            )

        if slope.is_real is not True or slope.is_finite is not True:
            raise NotImplementedError(
                "Unsupported ImageSet step: expected a finite real constant"
            )

        if offset.is_real is not True or offset.is_finite is not True:
            raise NotImplementedError(
                "Unsupported ImageSet offset: expected a finite real constant"
            )

        step = sp.simplify(sp.Abs(slope))
        if step.is_positive is not True:
            raise NotImplementedError(
                "Unsupported ImageSet step: step must be strictly positive"
            )

        return {
            "type": "integer_lattice",
            "offset": str(offset),
            "step": str(step),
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

        if isinstance(domain, sp.Complement):
            if len(domain.args) != 2:
                raise NotImplementedError(
                    f"Unsupported Complement arity: {len(domain.args)}"
                )

            base, excluded = domain.args
            return {
                "type": "complement",
                "base": self._serialize_set(base),
                "excluded": self._serialize_set(excluded),
            }

        if isinstance(domain, sp.ImageSet):
            return self._serialize_image_set(domain)

        raise NotImplementedError(
            f"Unsupported domain set representation: {type(domain).__name__}"
        )

    def _check_membership(self, set_obj, point):
        """
        Check symbolic set membership with a strict three-state outcome:
        True for confirmed members (sp.S.true), False for confirmed
        non-members (sp.S.false), and None when membership is unresolved.
        """
        try:
            membership = set_obj.contains(point)
        except SYMPY_SOLVER_ERRORS:
            return None

        if membership is sp.S.true:
            return True

        if membership is sp.S.false:
            return False

        return None

    def _merge_boundary(
        self,
        boundaries,
        endpoint,
        included,
        force_excluded=False,
        status=None,
    ):
        if endpoint in (sp.oo, -sp.oo, sp.zoo, sp.nan):
            return

        if force_excluded:
            normalized_included = False
            normalized_status = status
        elif included is None:
            normalized_included = None
            normalized_status = "unresolved"
        else:
            normalized_included = bool(included)
            normalized_status = status

        key = str(endpoint)
        if key not in boundaries:
            entry = {
                "value": self._endpoint_value(endpoint),
                "included": normalized_included,
                "symbolic_value": endpoint,
            }
            if normalized_status == "unresolved":
                entry["status"] = "unresolved"
            boundaries[key] = entry
            return

        existing = boundaries[key]
        if force_excluded:
            existing["included"] = False
            if normalized_status == "unresolved":
                existing["status"] = "unresolved"
            else:
                existing.pop("status", None)
            return

        # In unions, a shared boundary is included if at least one
        # component confirms inclusion; otherwise uncertainty propagates.
        existing_included = existing["included"]
        if existing_included is True or normalized_included is True:
            existing["included"] = True
            existing.pop("status", None)
        elif (
            existing_included is None
            or normalized_included is None
            or existing.get("status") == "unresolved"
            or normalized_status == "unresolved"
        ):
            existing["included"] = (
                None
                if (existing_included is None or normalized_included is None)
                else False
            )
            existing["status"] = "unresolved"
        else:
            existing["included"] = False
            existing.pop("status", None)

    def _collect_finite_excluded_points(self, excluded_set):
        """
        Collect only finite explicitly excluded points (FiniteSet), never
        enumerating infinite periodic ImageSet exclusions.
        """
        if isinstance(excluded_set, sp.FiniteSet):
            return list(excluded_set)

        if isinstance(excluded_set, sp.Union):
            points = []
            for part in excluded_set.args:
                points.extend(self._collect_finite_excluded_points(part))
            return points

        return []

    def _collect_boundaries_map(self, domain):
        boundaries = {}

        if domain == sp.S.Reals or domain == sp.S.EmptySet:
            return boundaries

        if isinstance(domain, sp.Interval):
            for endpoint, included in (
                (domain.start, not domain.left_open),
                (domain.end, not domain.right_open),
            ):
                self._merge_boundary(boundaries, endpoint, included)
            return boundaries

        if isinstance(domain, sp.Union):
            for component in domain.args:
                component_boundaries = self._collect_boundaries_map(component)
                for item in component_boundaries.values():
                    self._merge_boundary(
                        boundaries,
                        item["symbolic_value"],
                        item["included"],
                        status=item.get("status"),
                    )
            return boundaries

        if isinstance(domain, sp.Complement) and len(domain.args) == 2:
            base, excluded = domain.args
            boundaries = self._collect_boundaries_map(base)

            for item in boundaries.values():
                if item["included"] is False:
                    continue

                in_excluded = self._check_membership(
                    excluded,
                    item["symbolic_value"],
                )
                if in_excluded is True:
                    item["included"] = False
                    if item.get("status") == "unresolved":
                        item.pop("status", None)
                elif in_excluded is None:
                    item["included"] = None
                    item["status"] = "unresolved"

            for point in self._collect_finite_excluded_points(excluded):
                in_base = self._check_membership(base, point)
                if in_base is True:
                    self._merge_boundary(
                        boundaries,
                        point,
                        included=False,
                        force_excluded=True,
                    )
                elif in_base is False:
                    continue
                else:
                    key = str(point)
                    if (
                        key in boundaries
                        and boundaries[key].get("status") != "unresolved"
                    ):
                        boundaries[key]["included"] = False
                    else:
                        self._merge_boundary(
                            boundaries,
                            point,
                            included=None,
                            status="unresolved",
                        )
            return boundaries

        return boundaries

    def extract_symbolic_boundaries(self, domain):
        """
        Extract finite interval endpoints with both JSON-friendly numeric
        values and original exact SymPy boundary expressions.

        Supports Interval, Union, and Complement domains while never
        enumerating infinite periodic exclusions.
        """
        boundaries = self._collect_boundaries_map(domain)

        return sorted(
            boundaries.values(),
            key=lambda item: float(item["value"])
            if isinstance(item["value"], (int, float))
            else math.inf,
        )

    def _extract_boundaries(self, domain):
        """Extract finite interval endpoints and their inclusion status."""
        extracted = []
        for boundary in self.extract_symbolic_boundaries(domain):
            item = {
                "value": boundary["value"],
                "included": boundary["included"],
            }
            if (
                boundary.get("status") == "unresolved"
                or boundary["included"] is None
            ):
                item["status"] = "unresolved"
            extracted.append(item)
        return extracted

    def _is_expression_defined_and_real_at(
        self,
        symbolic_expression: sp.Expr,
        point: sp.Basic,
    ) -> bool:
        """
        Return True only when every subexpression of `symbolic_expression`
        evaluates to a proven finite real value at `point`.
        """
        try:
            for subexpr in sp.preorder_traversal(symbolic_expression):
                value = subexpr.subs(self.x_symbol, point)
                if value.is_real is not True or value.is_finite is not True:
                    return False
        except SYMPY_SOLVER_ERRORS:
            return False
        return True

    def _repair_spurious_open_endpoints(
        self,
        domain: sp.Set,
        symbolic_expression: sp.Expr,
    ) -> sp.Set:
        """
        Close finite open endpoints produced by SymPy's periodic trig domain
        reduction (e.g. Interval.Ropen(3*pi/2, 2*pi) for sqrt(cos(x))) when
        the expression and all of its subexpressions are proven finite real
        at the endpoint.
        """
        if isinstance(domain, sp.Interval):
            left_open = domain.left_open
            right_open = domain.right_open
            if (
                left_open
                and domain.start.is_finite is True
                and self._is_expression_defined_and_real_at(
                    symbolic_expression, domain.start
                )
            ):
                left_open = False
            if (
                right_open
                and domain.end.is_finite is True
                and self._is_expression_defined_and_real_at(
                    symbolic_expression, domain.end
                )
            ):
                right_open = False
            if left_open != domain.left_open or right_open != domain.right_open:
                return sp.Interval(
                    domain.start,
                    domain.end,
                    left_open=left_open,
                    right_open=right_open,
                )
            return domain

        if isinstance(domain, sp.Union):
            repaired_args = [
                self._repair_spurious_open_endpoints(arg, symbolic_expression)
                for arg in domain.args
            ]
            if any(
                repaired is not orig
                for repaired, orig in zip(repaired_args, domain.args)
            ):
                return sp.Union(*repaired_args)
            return domain

        if isinstance(domain, sp.Complement) and len(domain.args) == 2:
            base, excluded = domain.args
            repaired_base = self._repair_spurious_open_endpoints(
                base, symbolic_expression
            )
            if repaired_base is not base:
                return sp.Complement(repaired_base, excluded)
            return domain

        return domain

    def _analyze_sympy_with_raw(
        self,
        equation: str,
        symbolic_expression: sp.Expr,
    ) -> tuple[dict, sp.Set | None]:
        """
        Analyze an already-converted SymPy expression in `self.x_symbol`.

        Returns `(json_safe_result, raw_sympy_domain_or_none)` so callers that
        need set operations (such as parametric domain intersection) can use
        the raw SymPy `Set` without leaking it into JSON-serialized outputs.
        """
        try:
            domain = continuous_domain(
                symbolic_expression,
                self.x_symbol,
                sp.S.Reals,
            )
            domain = self._repair_spurious_open_endpoints(
                domain,
                symbolic_expression,
            )

            serialized_domain = self._serialize_set(domain)
            boundaries = self._extract_boundaries(domain)

            return (
                {
                    "status": "success",
                    "equation": equation,
                    "domain": serialized_domain,
                    "boundaries": boundaries,
                },
                domain,
            )

        except SYMPY_SOLVER_ERRORS as error:
            return (
                {
                    "status": "unresolved",
                    "equation": equation,
                    "domain": None,
                    "boundaries": [],
                    "reason": str(error),
                },
                None,
            )

        except RuntimeError as error:
            # Known SymPy runtime solver failures must not masquerade as
            # valid domains, while programming bugs (NameError, KeyError,
            # AttributeError) still propagate.
            return (
                {
                    "status": "unresolved",
                    "equation": equation,
                    "domain": None,
                    "boundaries": [],
                    "reason": (
                        f"Domain solver runtime error: "
                        f"{type(error).__name__}: {error}"
                    ),
                },
                None,
            )

    def analyze_sympy_expression(
        self,
        equation: str,
        symbolic_expression: sp.Expr,
    ) -> dict:
        """
        Analyze an already-converted SymPy expression and return only
        JSON-safe domain data.
        """
        result, _ = self._analyze_sympy_with_raw(equation, symbolic_expression)
        return result

    def analyze(self, equation: str) -> dict:
        """
        Analyze the mathematical real domain of a Cartesian x-equation.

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
        except SYMPY_SOLVER_ERRORS as error:
            return {
                "status": "unresolved",
                "equation": equation,
                "domain": None,
                "boundaries": [],
                "reason": str(error),
            }
        except RuntimeError as error:
            return {
                "status": "unresolved",
                "equation": equation,
                "domain": None,
                "boundaries": [],
                "reason": (
                    f"Domain solver runtime error: "
                    f"{type(error).__name__}: {error}"
                ),
            }

        return self.analyze_sympy_expression(equation, symbolic_expression)
