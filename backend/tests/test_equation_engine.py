
import pytest

from engine.equation_engine import EquationEngine


@pytest.fixture
def engine():
    return EquationEngine()


def test_polynomial_equation(engine):
    result = engine.generate_coordinates(
        "x**2 - 4*x + 3", -1, 1, 3
    )

    assert result == [
        {"x": -1, "y": 8},
        {"x": 0, "y": 3},
        {"x": 1, "y": 0},
    ]


def test_division_by_zero(engine):
    result = engine.generate_coordinates("1/x", -1, 1, 3)

    assert result == [
        {"x": -1, "y": -1},
        {"x": 0, "y": None},
        {"x": 1, "y": 1},
    ]


def test_trigonometric_function(engine):
    result = engine.generate_coordinates("sin(x)", 0, 1, 2)

    assert result[0]["y"] == 0
    assert result[1]["y"] == pytest.approx(0.84147098)


def test_invalid_syntax(engine):
    with pytest.raises(ValueError):
        engine.generate_coordinates("x +", -1, 1, 3)


def test_invalid_range(engine):
    with pytest.raises(ValueError):
        engine.generate_coordinates("x**2", 5, -5, 10)


def test_invalid_sample_count(engine):
    with pytest.raises(ValueError):
        engine.generate_coordinates("x**2", -1, 1, 1)

def test_implicit_multiplication_number_and_variable():
    engine = EquationEngine()
    result = engine.generate_coordinates("2x", 0, 2, 3)

    assert result[0]["y"] == 0
    assert result[1]["y"] == 2
    assert result[2]["y"] == 4


def test_implicit_multiplication_number_and_parentheses():
    engine = EquationEngine()
    result = engine.generate_coordinates("3(x+1)", 0, 2, 3)

    assert result[0]["y"] == 3
    assert result[1]["y"] == 6
    assert result[2]["y"] == 9


def test_implicit_multiplication_variable_and_parentheses():
    engine = EquationEngine()
    result = engine.generate_coordinates("x(x+2)", 0, 2, 3)

    assert result[0]["y"] == 0
    assert result[1]["y"] == 3
    assert result[2]["y"] == 8


def test_implicit_multiplication_between_parentheses():
    engine = EquationEngine()
    result = engine.generate_coordinates("(x+1)(x+2)", 0, 2, 3)

    assert result[0]["y"] == 2
    assert result[1]["y"] == 6
    assert result[2]["y"] == 12
