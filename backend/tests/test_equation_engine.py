import math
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

def test_caret_exponent_notation():
    engine = EquationEngine()
    result = engine.generate_coordinates("x^2", 0, 2, 3)

    assert [point["y"] for point in result] == [0, 1, 4]


def test_uppercase_equation_label():
    engine = EquationEngine()
    result = engine.generate_coordinates("Y = x^2", 0, 2, 3)

    assert [point["y"] for point in result] == [0, 1, 4]


def test_equation_with_extra_spaces():
    engine = EquationEngine()
    result = engine.generate_coordinates("y   =   2x + 3", 0, 2, 3)

    assert [point["y"] for point in result] == [3, 5, 7]


def test_scientific_notation():
    engine = EquationEngine()
    result = engine.generate_coordinates("2e-3*x", 0, 2, 3)

    assert [point["y"] for point in result] == [0, 0.002, 0.004]
def test_unknown_variable_is_rejected(engine):
    with pytest.raises(ValueError):
        engine.generate_coordinates("x + y", -1, 1, 3)


def test_unsupported_python_import_is_rejected(engine):
    with pytest.raises(ValueError):
        engine.generate_coordinates(
            "__import__('os')", -1, 1, 3
        )


def test_function_without_argument_is_rejected(engine):
    with pytest.raises(ValueError):
        engine.generate_coordinates("sin()", -1, 1, 3)


def test_function_with_multiple_arguments_is_rejected(engine):
    with pytest.raises(ValueError):
        engine.generate_coordinates("sin(x, 2)", -1, 1, 3)

def test_sqrt_negative_value_returns_none(engine):
    result = engine.generate_coordinates("sqrt(x)", -1, 1, 3)

    assert result[0]["y"] is None
    assert result[1]["y"] == 0
    assert result[2]["y"] == 1


def test_log_zero_returns_none(engine):
    result = engine.generate_coordinates("log(x)", 0, 2, 3)

    assert result[0]["y"] is None
    assert result[1]["y"] == 0
    assert result[2]["y"] is not None


def test_tan_large_value_is_handled(engine):
    result = engine.generate_coordinates("tan(x)", 0, 2, 3)

    assert len(result) == 3
    assert all(
        point["y"] is None or math.isfinite(point["y"])
        for point in result
    )

def test_division_by_zero_creates_gap(engine):
    result = engine.generate_coordinates("1/x", -1, 1, 5)

    assert result[2]["y"] is None


def test_large_values_are_handled(engine):
    result = engine.generate_coordinates("x**100", 0, 10, 5)

    assert len(result) == 5
    assert all(
        point["y"] is None or math.isfinite(point["y"])
        for point in result
    )


    assert len(result) == 5
    assert all(
        point["y"] is None or math.isfinite(point["y"])
        for point in result
    )

def test_hidden_vertical_asymptote(engine):
    result = engine.generate_coordinates(
        "1/(x-0.1)", -1, 1, 5
    )

    assert any(
        point["y"] is None
        for point in result
    )

def test_adaptive_sampling_adds_points_for_curved_graph(engine):
    result = engine.generate_coordinates(
        "x**2",
        -1,
        1,
        3,
        adaptive=True
    )

    assert len(result) > 3
    assert result[0]["x"] == -1
    assert result[-1]["x"] == 1

    assert len(result) > 3


def test_linear_graph_does_not_need_extra_points(engine):
    result = engine.generate_coordinates(
        "2*x+1",
        -1,
        1,
        3
    )

    assert len(result) == 3
def test_even_multiplicity_vertical_asymptote(engine):
    result = engine.generate_coordinates(
        "1/(x-0.1)**2",
        -1,
        1,
        5
    )

    assert any(point["y"] is None for point in result)


def test_detect_discontinuity_candidate_at_zero():
    engine = EquationEngine()

    candidates = engine.find_discontinuity_candidates(
        "1/x", -1, 1, 5
    )

    assert len(candidates) == 1
    assert abs(candidates[0]["x"]) < 1e-8
    assert candidates[0]["reason"] == "denominator_zero"


def test_detect_discontinuity_candidate_at_decimal():
    engine = EquationEngine()

    candidates = engine.find_discontinuity_candidates(
        "1/(x-0.1)", -1, 1, 5
    )

    assert len(candidates) == 1
    assert abs(candidates[0]["x"] - 0.1) < 1e-6


def test_detect_even_multiplicity_discontinuity_candidate():
    engine = EquationEngine()

    candidates = engine.find_discontinuity_candidates(
        "1/(x-0.1)**2", -1, 1, 5
    )

    assert len(candidates) == 1
    assert abs(candidates[0]["x"] - 0.1) < 1e-6


def test_no_discontinuity_candidates_for_polynomial():
    engine = EquationEngine()

    candidates = engine.find_discontinuity_candidates(
        "x**2", -5, 5, 10
    )

    assert candidates == []



def test_classify_simple_vertical_asymptote(engine):
    result = engine.classify_discontinuities(
        "1/x",
        x_min=-1,
        x_max=1,
        samples=5
    )

    assert len(result) == 1
    assert result[0]["x"] == 0
    assert result[0]["type"] == "vertical_asymptote"


def test_classify_removable_discontinuity(engine):
    result = engine.classify_discontinuities(
        "(x**2-1)/(x-1)",
        x_min=0,
        x_max=2,
        samples=5
    )

    assert len(result) == 1
    assert result[0]["x"] == 1
    assert result[0]["type"] == "removable"


def test_classify_even_multiplicity_vertical_asymptote(engine):
    result = engine.classify_discontinuities(
        "1/(x-0.1)**2",
        x_min=-1,
        x_max=1,
        samples=5
    )

    assert len(result) == 1
    assert result[0]["x"] == 0.1
    assert result[0]["type"] == "vertical_asymptote"


def test_polynomial_has_no_discontinuities(engine):
    result = engine.classify_discontinuities(
        "x**2",
        x_min=-2,
        x_max=2,
        samples=5
    )

    assert result == []


def test_classify_second_removable_discontinuity(engine):
    result = engine.classify_discontinuities(
        "(x**2-4)/(x-2)",
        x_min=0,
        x_max=4,
        samples=5
    )

    assert len(result) == 1
    assert result[0]["type"] == "removable"


def test_classify_sin_x_over_x(engine):
    result = engine.classify_discontinuities(
        "sin(x)/x",
        x_min=-1,
        x_max=1,
        samples=5
    )

    assert len(result) == 1
    assert result[0]["type"] == "removable"


def test_classify_jump_discontinuity(engine):
    result = engine.classify_discontinuities(
        "1/x",
        x_min=-1,
        x_max=1,
        samples=5
    )

    assert result[0]["type"] == "vertical_asymptote"


def test_classify_decimal_vertical_asymptote(engine):
    result = engine.classify_discontinuities(
        "1/(x-0.123456)**2",
        x_min=-1,
        x_max=1,
        samples=5
    )

    assert len(result) == 1
    assert result[0]["type"] == "vertical_asymptote"


def test_classify_negative_first_power_vertical_asymptote(engine):
    result = engine.classify_discontinuities(
        "(x - 1)**(-1)",
        x_min=0,
        x_max=2,
        samples=100
    )

    assert result == [{"x": 1.0, "type": "vertical_asymptote"}]


def test_classify_negative_second_power_vertical_asymptote(engine):
    result = engine.classify_discontinuities(
        "(x - 1)**(-2)",
        x_min=0,
        x_max=2,
        samples=100
    )

    assert result == [{"x": 1.0, "type": "vertical_asymptote"}]


def test_classify_transcendental_negative_power_pole(engine):
    result = engine.classify_discontinuities(
        "(x - cos(x))**(-1)",
        x_min=0,
        x_max=2,
        samples=100
    )

    assert len(result) == 1
    assert result[0]["type"] == "vertical_asymptote"
    assert abs(result[0]["x"] - 0.73908513) < 1e-6


def test_coordinate_gap_inserted_for_removable_hole_between_samples(engine):
    coords = engine.generate_coordinates(
        "(x**2 - 0.01)/(x - 0.1)", -1, 1, 5
    )

    gap_points = [pt for pt in coords if pt["y"] is None]
    assert gap_points == [{"x": 0.1, "y": None}]
    assert len(coords) == 6
    assert all(pt["y"] is not None for pt in coords if pt["x"] != 0.1)


def test_coordinate_gap_inserted_for_jump_between_samples(engine):
    coords = engine.generate_coordinates(
        "abs(x - 0.1)/(x - 0.1)", -1, 1, 5
    )

    gap_points = [pt for pt in coords if pt["y"] is None]
    assert gap_points == [{"x": 0.1, "y": None}]
    assert [pt["y"] for pt in coords if pt["x"] < 0.1] == [-1, -1, -1]
    assert [pt["y"] for pt in coords if pt["x"] > 0.1] == [1, 1]


def test_coordinate_gaps_preserved_with_adaptive_sampling_and_negative_power(engine):
    adaptive_irrational = engine.generate_coordinates(
        "1/(x**2 - 2)", -2, 2, 5, adaptive=True
    )
    none_x = sorted(pt["x"] for pt in adaptive_irrational if pt["y"] is None)
    assert len(none_x) == 2
    assert math.isclose(none_x[0], -math.sqrt(2), abs_tol=1e-7)
    assert math.isclose(none_x[1], math.sqrt(2), abs_tol=1e-7)

    neg_power_coords = engine.generate_coordinates(
        "(x - 0.1)**(-2)", -1, 1, 5
    )
    assert [pt for pt in neg_power_coords if pt["y"] is None] == [
        {"x": 0.1, "y": None}
    ]


def test_adaptive_budget_exhausted_callback_signals_only_genuine_refinement_blocks(monkeypatch):
    import copy

    scoped = copy.copy(EquationEngine())
    scoped.MAX_COORDINATES = 5

    # 1. Curved graph needing refinement at budget limit invokes callback.
    curved_calls = []
    curved_coords = scoped.generate_coordinates(
        "x**2",
        -2,
        2,
        5,
        adaptive=True,
        on_budget_exhausted=lambda: curved_calls.append(True),
    )
    assert len(curved_coords) == 5
    assert len(curved_calls) >= 1

    # 2. Linear graph already meeting tolerance at budget limit does NOT invoke callback.
    linear_calls = []
    linear_coords = scoped.generate_coordinates(
        "2*x + 1",
        -2,
        2,
        5,
        adaptive=True,
        on_budget_exhausted=lambda: linear_calls.append(True),
    )
    assert len(linear_coords) == 5
    assert linear_calls == []

    # 3. No valid midpoint (singularity at midpoint -> None) does NOT invoke callback.
    scoped_two = copy.copy(EquationEngine())
    scoped_two.MAX_COORDINATES = 2
    invalid_mid_calls = []
    scoped_two.generate_coordinates(
        "log(abs(x - 0.5))",
        0,
        1,
        2,
        adaptive=True,
        on_budget_exhausted=lambda: invalid_mid_calls.append(True),
    )
    assert invalid_mid_calls == []
