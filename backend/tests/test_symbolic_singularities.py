import math

from engine.equation_engine import equation_engine


def get_vertical_asymptotes(equation, x_min, x_max):
    result = equation_engine.classify_discontinuities(
        equation,
        x_min,
        x_max,
        500
    )

    return sorted(
        item["x"]
        for item in result
        if item["type"] == "vertical_asymptote"
    )


def assert_positions(actual, expected, tolerance=1e-5):
    assert len(actual) == len(expected)

    for actual_x, expected_x in zip(actual, expected):
        assert math.isclose(
            actual_x,
            expected_x,
            abs_tol=tolerance
        )


def test_tan_x_detects_periodic_vertical_asymptotes():
    actual = get_vertical_asymptotes("tan(x)", -4, 4)

    expected = [
        -math.pi / 2,
        math.pi / 2,
    ]

    assert_positions(actual, expected)


def test_tan_2x_detects_periodic_vertical_asymptotes():
    actual = get_vertical_asymptotes("tan(2*x)", -2, 2)

    expected = [
    -math.pi / 4,
    math.pi / 4,
]

    assert_positions(actual, expected)


def test_reciprocal_sine_detects_all_singularities():
    actual = get_vertical_asymptotes("1/sin(x)", -4, 4)

    expected = [
        -math.pi,
        0,
        math.pi,
    ]

    assert_positions(actual, expected)


def test_reciprocal_cosine_detects_all_singularities():
    actual = get_vertical_asymptotes("1/cos(2*x)", -2, 2)

    expected = [
    -math.pi / 4,
    math.pi / 4,
]

    assert_positions(actual, expected)


def test_two_nearby_vertical_asymptotes():
    actual = get_vertical_asymptotes(
        "1/((x-1/10)*(x-3/10))",
        -0.5,
        0.5
    )

    expected = [
        0.1,
        0.3,
    ]

    assert_positions(actual, expected)