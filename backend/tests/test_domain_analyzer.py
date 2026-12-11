
import pytest

from engine.equation_engine import equation_engine
from engine.domain_analyzer import DomainAnalyzer


@pytest.fixture
def analyzer():
    return DomainAnalyzer(equation_engine)


def test_square_root_domain(analyzer):
    result = analyzer.analyze("sqrt(x)")

    assert result["status"] == "success"
    assert result["domain"] == {
        "type": "interval",
        "start": 0,
        "end": "oo",
        "left_included": True,
        "right_included": False,
    }


def test_shifted_square_root_domain(analyzer):
    result = analyzer.analyze("sqrt(x-2)")

    assert result["status"] == "success"
    assert result["domain"]["start"] == 2
    assert result["domain"]["left_included"] is True


def test_linear_square_root_domain(analyzer):
    result = analyzer.analyze("sqrt(3*x+6)")

    assert result["status"] == "success"
    assert result["domain"]["start"] == -2


def test_square_root_of_square_has_all_real_domain(analyzer):
    result = analyzer.analyze("sqrt(x**2)")

    assert result["status"] == "success"
    assert result["domain"] == {"type": "all_reals"}
    assert result["boundaries"] == []


def test_logarithm_domain(analyzer):
    result = analyzer.analyze("log(x)")

    assert result["status"] == "success"
    assert result["domain"]["start"] == 0
    assert result["domain"]["left_included"] is False


def test_shifted_logarithm_domain(analyzer):
    result = analyzer.analyze("log(x-3)")

    assert result["status"] == "success"
    assert result["domain"]["start"] == 3
    assert result["domain"]["left_included"] is False


def test_logarithm_of_square_excludes_zero(analyzer):
    result = analyzer.analyze("log(x**2)")

    assert result["status"] == "success"
    assert result["domain"]["type"] == "union"
    assert len(result["domain"]["components"]) == 2

    assert result["boundaries"] == [
        {"value": 0, "included": False}
    ]


def test_bounded_square_root_domain(analyzer):
    result = analyzer.analyze("sqrt(1-x**2)")

    assert result["status"] == "success"
    assert result["domain"] == {
        "type": "interval",
        "start": -1,
        "end": 1,
        "left_included": True,
        "right_included": True,
    }


def test_reciprocal_square_root_domain(analyzer):
    result = analyzer.analyze("1/sqrt(x)")

    assert result["status"] == "success"
    assert result["domain"]["start"] == 0
    assert result["domain"]["left_included"] is False


def test_square_root_with_denominator_domain(analyzer):
    result = analyzer.analyze("sqrt(x)/(x-1)")

    assert result["status"] == "success"
    assert result["domain"]["type"] == "union"

    components = result["domain"]["components"]

    assert len(components) == 2

    assert components[0]["start"] == 0
    assert components[0]["end"] == 1
    assert components[0]["left_included"] is True
    assert components[0]["right_included"] is False

    assert components[1]["start"] == 1
    assert components[1]["end"] == "oo"
    assert components[1]["left_included"] is False


def test_polynomial_has_all_real_domain(analyzer):
    result = analyzer.analyze("x**2 + 3*x + 2")

    assert result["status"] == "success"
    assert result["domain"] == {"type": "all_reals"}


def test_invalid_expression_is_not_reported_as_success(analyzer):
    result = analyzer.analyze("import os")

    assert result["status"] == "unresolved"
    assert result["domain"] is None


def test_domain_analysis_returns_boundary_information(analyzer):
    result = analyzer.analyze("sqrt(x-4)")

    assert result["status"] == "success"
    assert result["boundaries"] == [
        {"value": 4, "included": True}
    ]
