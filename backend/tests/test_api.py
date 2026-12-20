
from fastapi.testclient import TestClient

from engine.parametric_engine import parametric_engine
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
            "equation": "1/(x - cos(x))",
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


def test_health_endpoint():
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_cors_preflight_allows_configured_origin(monkeypatch):
    from main import create_app

    monkeypatch.setenv(
        "CORS_ORIGINS",
        "https://graphmind.vercel.app, https://custom.graphmind.dev/",
    )
    monkeypatch.delenv("CORS_ORIGIN_REGEX", raising=False)

    cors_client = TestClient(create_app())
    response = cors_client.options(
        "/api/v1/graph",
        headers={
            "Origin": "https://graphmind.vercel.app",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Content-Type",
        },
    )

    assert response.status_code == 200
    assert (
        response.headers.get("access-control-allow-origin")
        == "https://graphmind.vercel.app"
    )
    allow_methods = response.headers.get("access-control-allow-methods", "")
    assert "POST" in allow_methods
    assert "GET" in allow_methods


def test_cors_response_headers_for_allowed_origin_and_regex(monkeypatch):
    from main import create_app

    monkeypatch.setenv("CORS_ORIGINS", "https://graphmind.vercel.app")
    monkeypatch.setenv("CORS_ORIGIN_REGEX", r"https://graphmind-.*\.vercel\.app")

    cors_client = TestClient(create_app())

    exact_response = cors_client.get(
        "/health",
        headers={"Origin": "https://graphmind.vercel.app"},
    )
    assert exact_response.status_code == 200
    assert (
        exact_response.headers.get("access-control-allow-origin")
        == "https://graphmind.vercel.app"
    )
    assert "access-control-allow-credentials" not in exact_response.headers

    preview_response = cors_client.get(
        "/health",
        headers={"Origin": "https://graphmind-git-main.vercel.app"},
    )
    assert preview_response.status_code == 200
    assert (
        preview_response.headers.get("access-control-allow-origin")
        == "https://graphmind-git-main.vercel.app"
    )


def test_cors_disallowed_origin_omits_allow_origin(monkeypatch):
    from main import create_app

    monkeypatch.setenv("CORS_ORIGINS", "https://graphmind.vercel.app")
    monkeypatch.delenv("CORS_ORIGIN_REGEX", raising=False)

    cors_client = TestClient(create_app())

    preflight = cors_client.options(
        "/api/v1/graph",
        headers={
            "Origin": "https://evil.example.com",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Content-Type",
        },
    )
    assert preflight.status_code == 400
    assert "access-control-allow-origin" not in preflight.headers

    get_response = cors_client.get(
        "/health",
        headers={"Origin": "https://evil.example.com"},
    )
    assert get_response.status_code == 200
    assert "access-control-allow-origin" not in get_response.headers


def test_oversized_equation_rejected():
    response = client.post(
        "/api/v1/graph",
        json={"equation": "x+" * 251 + "1"},
    )

    assert response.status_code == 422


def test_blank_equation_rejected():
    response = client.post(
        "/api/v1/graph",
        json={"equation": "   "},
    )

    assert response.status_code == 422


def test_invalid_intervals_rejected():
    equal_bounds = client.post(
        "/api/v1/graph",
        json={"equation": "x**2", "x_min": 5, "x_max": 5},
    )
    assert equal_bounds.status_code == 422

    reversed_bounds = client.post(
        "/api/v1/graph",
        json={"equation": "x**2", "x_min": 10, "x_max": -10},
    )
    assert reversed_bounds.status_code == 422


def test_unexpected_exception_returns_safe_json_500(monkeypatch, caplog):
    from engine.equation_engine import equation_engine

    def raise_unexpected(*args, **kwargs):
        raise RuntimeError("sensitive internal detail")

    monkeypatch.setattr(equation_engine, "analyze_equation", raise_unexpected)

    response = client.post(
        "/api/v1/graph",
        json={"equation": "x**2"},
    )

    assert response.status_code == 500
    detail = response.json()["detail"]
    assert "sensitive internal detail" not in detail
    assert "Traceback" not in detail
    assert "Unhandled error while processing graph request" in caplog.text


def test_graph_endpoint_returns_complete_discontinuity_analysis_metadata():
    from engine.equation_engine import equation_engine

    response = client.post(
        "/api/v1/graph",
        json={
            "equation": "1/x",
            "x_min": -2,
            "x_max": 2,
            "samples": 50,
        },
    )

    assert response.status_code == 200
    data = response.json()

    assert data["success"] is True
    assert isinstance(data["coordinates"], list)
    assert isinstance(data["discontinuities"], list)
    assert data["interval"] == {"x_min": -2, "x_max": 2}
    assert data["domain"]["status"] == "success"

    meta = data["discontinuity_analysis"]
    assert meta == {
        "status": "complete",
        "is_complete": True,
        "truncated": False,
        "failed": False,
        "max_candidates": equation_engine.MAX_PERIODIC_CANDIDATES,
        "reason": None,
    }


def test_graph_endpoint_preserves_truncated_analysis_metadata_in_json():
    from engine.equation_engine import equation_engine

    response = client.post(
        "/api/v1/graph",
        json={
            "equation": "tan(10000*x)",
            "x_min": -100,
            "x_max": 100,
            "samples": 50,
        },
    )

    assert response.status_code == 200
    data = response.json()

    assert data["success"] is True
    assert isinstance(data["coordinates"], list)
    assert isinstance(data["discontinuities"], list)
    assert 0 < len(data["discontinuities"]) <= equation_engine.MAX_PERIODIC_CANDIDATES

    meta = data["discontinuity_analysis"]
    assert meta["status"] == "truncated"
    assert meta["is_complete"] is False
    assert meta["truncated"] is True
    assert meta["failed"] is False
    assert meta["max_candidates"] == equation_engine.MAX_PERIODIC_CANDIDATES
    assert meta["reason"] is not None


def test_graph_endpoint_preserves_failed_analysis_metadata_in_json(monkeypatch):
    import sympy as sp

    def raise_solver_error(*_args, **_kwargs):
        raise NotImplementedError("Simulated solver failure")

    monkeypatch.setattr(sp, "singularities", raise_solver_error)

    response = client.post(
        "/api/v1/graph",
        json={
            "equation": "x**2",
            "x_min": -2,
            "x_max": 2,
            "samples": 20,
        },
    )

    assert response.status_code == 200
    data = response.json()

    assert data["success"] is True
    assert data["discontinuities"] == []
    assert isinstance(data["discontinuities"], list)
    assert data["domain"]["status"] == "success"

    meta = data["discontinuity_analysis"]
    assert meta["status"] == "failed"
    assert meta["is_complete"] is False
    assert meta["failed"] is True
    assert meta["truncated"] is False
    assert "NotImplementedError" in meta["reason"]


def test_graph_endpoint_preserves_both_truncated_and_failed_flags():
    from engine.equation_engine import equation_engine

    response = client.post(
        "/api/v1/graph",
        json={
            "equation": "tan(10000*x) + 1/(x - cos(x))",
            "x_min": -100,
            "x_max": 100,
            "samples": 50,
        },
    )

    assert response.status_code == 200
    data = response.json()

    assert isinstance(data["discontinuities"], list)
    assert 0 < len(data["discontinuities"]) <= equation_engine.MAX_PERIODIC_CANDIDATES + 1

    meta = data["discontinuity_analysis"]
    assert meta["status"] == "failed"
    assert meta["is_complete"] is False
    assert meta["truncated"] is True
    assert meta["failed"] is True
    assert meta["reason"] is not None


def test_parametric_circle_endpoint():
    import math

    response = client.post(
        "/api/v1/parametric",
        json={
            "x_expression": "cos(t)",
            "y_expression": "sin(t)",
            "t_min": 0,
            "t_max": 2 * math.pi,
            "samples": 50,
            "adaptive": False,
        },
    )

    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert data["x_expression"] == "cos(t)"
    assert data["y_expression"] == "sin(t)"
    assert data["adaptive"] is False
    assert data["total_points"] == 50
    assert len(data["coordinates"]) == 50
    assert data["t_discontinuities"] == []
    assert data["t_discontinuity_analysis"]["is_complete"] is True
    assert data["sampling_metadata"]["is_complete"] is True
    assert data["domain"]["shared_parameter_domain"]["status"] == "success"


def test_parametric_parabola_adaptive_endpoint():
    response = client.post(
        "/api/v1/parametric",
        json={
            "x_expression": "t",
            "y_expression": "t^2",
            "t_min": -2,
            "t_max": 2,
            "samples": 5,
            "adaptive": True,
        },
    )

    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert data["adaptive"] is True
    assert data["total_points"] > 5
    assert data["sampling_metadata"]["sampling_method"] == "adaptive"
    assert data["domain"]["x_component_domain"]["domain"] == {"type": "all_reals"}
    assert data["domain"]["y_component_domain"]["domain"] == {"type": "all_reals"}


def test_parametric_lissajous_preserves_self_intersections():
    import math

    response = client.post(
        "/api/v1/parametric",
        json={
            "x_expression": "cos(3t)",
            "y_expression": "sin(2t)",
            "t_min": 0,
            "t_max": 2 * math.pi,
            "samples": 120,
            "adaptive": False,
        },
    )

    assert response.status_code == 200
    data = response.json()
    coords = data["coordinates"]
    assert len(coords) == 120
    assert [pt["t"] for pt in coords] == sorted(pt["t"] for pt in coords)
    origin_hits = [
        pt for pt in coords
        if pt["x"] is not None
        and pt["y"] is not None
        and abs(pt["x"]) < 0.15
        and abs(pt["y"]) < 0.15
    ]
    assert len(origin_hits) >= 2


def test_parametric_reciprocal_t_singularity_preserves_both_branches():
    response = client.post(
        "/api/v1/parametric",
        json={
            "x_expression": "1/t",
            "y_expression": "t",
            "t_min": -1,
            "t_max": 1,
            "samples": 21,
            "adaptive": True,
        },
    )

    assert response.status_code == 200
    data = response.json()
    assert any(
        abs(item["t"]) < 1e-12 and item["component"] == "x"
        for item in data["t_discontinuities"]
    )
    zero_pts = [pt for pt in data["coordinates"] if pt["t"] == 0.0]
    assert len(zero_pts) == 1
    assert zero_pts[0]["x"] is None
    assert zero_pts[0]["y"] == 0.0
    assert any(pt["t"] < 0 and pt["x"] is not None for pt in data["coordinates"])
    assert any(pt["t"] > 0 and pt["x"] is not None for pt in data["coordinates"])


def test_parametric_invalid_variables_and_unsafe_expressions_return_400():
    bad_payloads = [
        {"x_expression": "x + 1", "y_expression": "t"},
        {"x_expression": "t", "y_expression": "__import__('os')"},
        {"x_expression": "unknown_fn(t)", "y_expression": "t"},
        {"x_expression": "(lambda a: a)(t)", "y_expression": "t"},
    ]
    for payload in bad_payloads:
        response = client.post("/api/v1/parametric", json=payload)
        assert response.status_code == 400


def test_parametric_validation_errors_return_422():
    invalid_payloads = [
        {"x_expression": "   ", "y_expression": "t"},
        {"x_expression": "t", "y_expression": ""},
        {"x_expression": "t", "y_expression": "t", "t_min": 5, "t_max": 5},
        {"x_expression": "t", "y_expression": "t", "t_min": 5, "t_max": -5},
        {"x_expression": "t", "y_expression": "t", "t_min": "NaN", "t_max": 1},
        {"x_expression": "t", "y_expression": "t", "t_min": -1, "t_max": "inf"},
        {"x_expression": "t", "y_expression": "t", "samples": 1},
        {"x_expression": "t", "y_expression": "t", "samples": 10001},
        {"x_expression": "t+" * 260 + "t", "y_expression": "t"},
    ]
    for payload in invalid_payloads:
        response = client.post("/api/v1/parametric", json=payload)
        assert response.status_code == 422


def test_parametric_sample_boundaries_2_and_10000_succeed():
    low_res = client.post(
        "/api/v1/parametric",
        json={"x_expression": "t", "y_expression": "t", "t_min": 0, "t_max": 1, "samples": 2},
    )
    assert low_res.status_code == 200
    assert low_res.json()["total_points"] == 2

    high_res = client.post(
        "/api/v1/parametric",
        json={"x_expression": "t", "y_expression": "t", "t_min": 0, "t_max": 1, "samples": 10000},
    )
    assert high_res.status_code == 200
    assert high_res.json()["total_points"] == 10000


def test_parametric_budget_exhaustion_preserves_incomplete_metadata(monkeypatch):
    monkeypatch.setattr(parametric_engine, "MAX_PARAMETRIC_EVALUATIONS", 40)

    response = client.post(
        "/api/v1/parametric",
        json={
            "x_expression": "cos(20*t)",
            "y_expression": "sin(20*t)",
            "t_min": 0,
            "t_max": 6.28,
            "samples": 20,
            "adaptive": True,
        },
    )

    assert response.status_code == 200
    data = response.json()
    meta = data["sampling_metadata"]
    assert meta["evaluations_used"] <= 40
    assert meta["evaluation_budget_exhausted"] is True
    assert meta["budget_exhausted"] is True
    assert meta["is_complete"] is False


def test_parametric_unexpected_exception_returns_safe_json_500(monkeypatch):
    def boom(*_args, **_kwargs):
        raise RuntimeError("Simulated parametric failure with internal details")

    monkeypatch.setattr(parametric_engine, "generate_parametric_coordinates", boom)

    response = client.post(
        "/api/v1/parametric",
        json={"x_expression": "t", "y_expression": "t"},
    )

    assert response.status_code == 500
    body = response.json()
    assert body == {"detail": "Internal server error while processing parametric request"}
    assert "Simulated parametric failure" not in response.text
