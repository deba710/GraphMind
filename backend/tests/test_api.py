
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
