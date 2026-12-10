
from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def test_home_endpoint():
    response = client.get("/")

    assert response.status_code == 200
    assert response.json()["project"] == "GraphMind"


def test_graph_endpoint():
    response = client.post(
        "/api/v1/graph",
        json={
            "equation": "x**2",
            "x_min": -1,
            "x_max": 1,
            "samples": 3
        }
    )

    assert response.status_code == 200

    data = response.json()

    assert data["success"] is True
    assert data["total_points"] == 3
    assert data["coordinates"][1]["y"] == 0


def test_invalid_equation():
    response = client.post(
        "/api/v1/graph",
        json={
            "equation": "x +",
            "x_min": -1,
            "x_max": 1,
            "samples": 3
        }
    )

    assert response.status_code == 400
