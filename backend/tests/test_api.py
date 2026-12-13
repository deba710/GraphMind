
from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def test_home_endpoint():
    response = client.get("/")

    assert response.status_code == 200
    assert response.json()["status"] == "online"


def test_graph_endpoint():
    response = client.post(
        "/api/v1/graph",
        json={
            "equation": "x**2",
            "x_min": -2,
            "x_max": 2,
            "samples": 5
        }
    )

    assert response.status_code == 200

    data = response.json()

    assert data["success"] is True
    assert data["equation"] == "x**2"
    assert data["adaptive"] is False
    assert data["total_points"] == 5
    assert len(data["coordinates"]) == 5


def test_invalid_equation():
    response = client.post(
        "/api/v1/graph",
        json={
            "equation": "unknown_function(x)"
        }
    )

    assert response.status_code == 400


def test_adaptive_graph_endpoint():
    response = client.post(
        "/api/v1/graph",
        json={
            "equation": "x**2",
            "x_min": -1,
            "x_max": 1,
            "samples": 3,
            "adaptive": True
        }
    )

    assert response.status_code == 200

    data = response.json()

    assert data["success"] is True
    assert data["adaptive"] is True
    assert data["total_points"] > 3


def test_linear_graph_with_adaptive_sampling():
    response = client.post(
        "/api/v1/graph",
        json={
            "equation": "2*x+1",
            "x_min": -1,
            "x_max": 1,
            "samples": 3,
            "adaptive": True
        }
    )

    assert response.status_code == 200
    assert response.json()["total_points"] == 3


def test_polynomial_response_includes_domain():
    response = client.post(
        "/api/v1/graph",
        json={
            "equation": "x**2",
            "x_min": -5,
            "x_max": 5,
            "samples": 20
        }
    )

    assert response.status_code == 200

    data = response.json()

    assert data["success"] is True
    assert data["equation"] == "x**2"
    assert data["adaptive"] is False
    assert "total_points" in data
    assert "coordinates" in data
    assert data["interval"] == {"x_min": -5, "x_max": 5}
    assert data["domain"]["status"] == "success"
    assert data["domain"]["domain"] == {"type": "all_reals"}
    assert data["discontinuities"] == []


def test_reciprocal_response_includes_domain_and_asymptote():
    response = client.post(
        "/api/v1/graph",
        json={
            "equation": "1/x",
            "x_min": -2,
            "x_max": 2,
            "samples": 100
        }
    )

    assert response.status_code == 200

    data = response.json()
    boundaries = data["domain"]["boundaries"]

    assert data["domain"]["status"] == "success"
    assert data["domain"]["domain"]["type"] == "union"
    assert boundaries == [{"value": 0, "included": False}]
    assert any(
        item["type"] == "vertical_asymptote"
        and abs(item["x"]) < 1e-6
        for item in data["discontinuities"]
    )


def test_square_root_response_has_continuous_boundary():
    response = client.post(
        "/api/v1/graph",
        json={
            "equation": "sqrt(x)",
            "x_min": -1,
            "x_max": 4,
            "samples": 100
        }
    )

    assert response.status_code == 200

    data = response.json()

    assert data["domain"]["status"] == "success"
    assert data["domain"]["domain"] == {
        "type": "interval",
        "start": 0,
        "end": "oo",
        "left_included": True,
        "right_included": False
    }
    assert data["discontinuities"] == []


def test_removable_discontinuity_response_includes_limit():
    response = client.post(
        "/api/v1/graph",
        json={
            "equation": "(x**2 - 1)/(x - 1)",
            "x_min": 0,
            "x_max": 2,
            "samples": 100
        }
    )

    assert response.status_code == 200

    removable = [
        item
        for item in response.json()["discontinuities"]
        if item["type"] == "removable"
    ]

    assert len(removable) == 1
    assert removable[0]["x"] == 1.0
    assert removable[0]["limit_value"] == 2.0
    assert removable[0]["missing_point"] == [1.0, 2.0]


def test_tangent_response_includes_periodic_asymptotes():
    response = client.post(
        "/api/v1/graph",
        json={
            "equation": "tan(x)",
            "x_min": -4,
            "x_max": 4,
            "samples": 500
        }
    )

    assert response.status_code == 200

    data = response.json()
    asymptotes = [
        item["x"]
        for item in data["discontinuities"]
        if item["type"] == "vertical_asymptote"
    ]

    assert sorted(asymptotes) == [-1.57079633, 1.57079633]


def test_supplied_interval_is_preserved():
    response = client.post(
        "/api/v1/graph",
        json={
            "equation": "x**2",
            "x_min": -3.25,
            "x_max": 7.75,
            "samples": 123
        }
    )

    assert response.status_code == 200
    assert response.json()["interval"] == {
        "x_min": -3.25,
        "x_max": 7.75
    }


def test_adaptive_response_retains_extra_points_and_analysis():
    response = client.post(
        "/api/v1/graph",
        json={
            "equation": "x**2",
            "x_min": -1,
            "x_max": 1,
            "samples": 3,
            "adaptive": True
        }
    )

    assert response.status_code == 200

    data = response.json()

    assert data["adaptive"] is True
    assert data["total_points"] > 3
    assert data["domain"]["status"] == "success"
    assert "discontinuities" in data


def test_unresolved_domain_remains_unresolved():
    response = client.post(
        "/api/v1/graph",
        json={
            "equation": "tan(x)",
            "x_min": -4,
            "x_max": 4,
            "samples": 500
        }
    )

    assert response.status_code == 200

    domain = response.json()["domain"]

    assert domain["status"] == "unresolved"
    assert domain["domain"] is None

def test_samples_below_minimum_rejected():
    response = client.post(
        "/api/v1/graph",
        json={
            "equation": "x**2",
            "samples": 1
        }
    )

    assert response.status_code == 422


def test_samples_above_maximum_rejected():
    response = client.post(
        "/api/v1/graph",
        json={
            "equation": "x**2",
            "samples": 10001
        }
    )

    assert response.status_code == 422