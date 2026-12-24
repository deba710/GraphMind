
import math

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


def test_parametric_api_preserves_shared_parameter_domains():
    # 1. x=1/t, y=t -> excludes 0
    r_inv = client.post(
        "/api/v1/parametric",
        json={"x_expression": "1/t", "y_expression": "t", "t_min": -2, "t_max": 2, "samples": 10},
    )
    assert r_inv.status_code == 200
    inv_shared = r_inv.json()["domain"]["shared_parameter_domain"]
    assert inv_shared["status"] == "success"
    assert inv_shared["domain"]["type"] == "union"
    assert inv_shared["boundaries"] == [{"value": 0, "included": False}]

    # 2. x=sqrt(t), y=t -> [0, oo)
    r_sqrt = client.post(
        "/api/v1/parametric",
        json={"x_expression": "sqrt(t)", "y_expression": "t", "t_min": -1, "t_max": 4, "samples": 10},
    )
    assert r_sqrt.status_code == 200
    sqrt_shared = r_sqrt.json()["domain"]["shared_parameter_domain"]
    assert sqrt_shared["domain"] == {
        "type": "interval",
        "start": 0,
        "end": "oo",
        "left_included": True,
        "right_included": False,
    }
    assert sqrt_shared["boundaries"] == [{"value": 0, "included": True}]

    # 3. x=log(t), y=t -> (0, oo)
    r_log = client.post(
        "/api/v1/parametric",
        json={"x_expression": "log(t)", "y_expression": "t", "t_min": -1, "t_max": 4, "samples": 10},
    )
    assert r_log.status_code == 200
    log_shared = r_log.json()["domain"]["shared_parameter_domain"]
    assert log_shared["domain"] == {
        "type": "interval",
        "start": 0,
        "end": "oo",
        "left_included": False,
        "right_included": False,
    }
    assert log_shared["boundaries"] == [{"value": 0, "included": False}]

    # 4. x=tan(t), y=t -> excludes tangent poles
    r_tan = client.post(
        "/api/v1/parametric",
        json={"x_expression": "tan(t)", "y_expression": "t", "t_min": -4, "t_max": 4, "samples": 20},
    )
    assert r_tan.status_code == 200
    tan_shared = r_tan.json()["domain"]["shared_parameter_domain"]
    assert tan_shared["domain"]["type"] == "complement"
    assert tan_shared["domain"]["base"] == {"type": "all_reals"}
    assert tan_shared["boundaries"] == []

    # 5. x=sqrt(t), y=log(1-t) -> [0, 1)
    r_bounded = client.post(
        "/api/v1/parametric",
        json={"x_expression": "sqrt(t)", "y_expression": "log(1-t)", "t_min": -1, "t_max": 2, "samples": 10},
    )
    assert r_bounded.status_code == 200
    bounded_shared = r_bounded.json()["domain"]["shared_parameter_domain"]
    assert bounded_shared["domain"] == {
        "type": "interval",
        "start": 0,
        "end": 1,
        "left_included": True,
        "right_included": False,
    }
    assert bounded_shared["boundaries"] == [
        {"value": 0, "included": True},
        {"value": 1, "included": False},
    ]

    # 6. x=cos(t), y=sin(t) -> all_reals
    r_trig = client.post(
        "/api/v1/parametric",
        json={"x_expression": "cos(t)", "y_expression": "sin(t)", "t_min": 0, "t_max": 6.28, "samples": 10},
    )
    assert r_trig.status_code == 200
    trig_shared = r_trig.json()["domain"]["shared_parameter_domain"]
    assert trig_shared["domain"] == {"type": "all_reals"}
    assert trig_shared["boundaries"] == []


def test_polar_circle_endpoint_and_defaults():
    response = client.post(
        "/api/v1/polar",
        json={"r_expression": "r = 2"},
    )
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert data["r_expression"] == "r = 2"
    assert data["adaptive"] is False
    assert data["total_points"] == 500
    assert data["interval"] == {"theta_min": 0.0, "theta_max": 2.0 * math.pi}
    assert len(data["coordinates"]) == 500
    first = data["coordinates"][0]
    assert set(first.keys()) == {"theta", "r", "x", "y"}
    assert first["theta"] == 0.0 and first["r"] == 2.0 and first["x"] == 2.0
    assert data["domain"]["status"] == "success"
    assert data["domain"]["domain"] == {"type": "all_reals"}
    assert data["theta_discontinuities"] == []
    assert data["theta_discontinuity_analysis"]["is_complete"] is True
    assert data["sampling_metadata"]["is_complete"] is True


def test_polar_cardioid_and_negative_radius():
    cardioid = client.post(
        "/api/v1/polar",
        json={
            "r_expression": "r(theta) = 1 + cos(theta)",
            "theta_min": 0.0,
            "theta_max": 2.0 * math.pi,
            "samples": 101,
        },
    )
    assert cardioid.status_code == 200
    c_data = cardioid.json()
    assert c_data["theta_discontinuities"] == []
    origin = [
        pt for pt in c_data["coordinates"]
        if math.isclose(pt["theta"], math.pi, abs_tol=1e-9)
    ]
    assert len(origin) == 1 and origin[0]["r"] == 0.0

    neg = client.post(
        "/api/v1/polar",
        json={"r_expression": "r = -2", "samples": 9},
    )
    assert neg.status_code == 200
    n_data = neg.json()
    assert n_data["coordinates"][0]["r"] == -2.0
    assert n_data["coordinates"][0]["x"] == -2.0


def test_polar_adaptive_sampling_and_custom_interval():
    response = client.post(
        "/api/v1/polar",
        json={
            "r_expression": "r = 2*cos(3*theta)",
            "theta_min": -math.pi,
            "theta_max": math.pi,
            "samples": 16,
            "adaptive": True,
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["adaptive"] is True
    assert data["total_points"] > 16
    assert data["sampling_metadata"]["sampling_method"] == "adaptive"
    assert data["sampling_metadata"]["max_depth_reached"] >= 1
    assert data["sampling_metadata"]["is_complete"] is True


def test_polar_discontinuous_and_domain_restricted_equations():
    pole_resp = client.post(
        "/api/v1/polar",
        json={"r_expression": "r = 1/cos(theta)", "samples": 50},
    )
    assert pole_resp.status_code == 200
    p_data = pole_resp.json()
    assert any(d["kind"] == "singularity" for d in p_data["theta_discontinuities"])
    assert any(pt["r"] is None and pt["x"] is None for pt in p_data["coordinates"])

    sqrt_resp = client.post(
        "/api/v1/polar",
        json={
            "r_expression": "r = sqrt(theta)",
            "theta_min": -2.0,
            "theta_max": 2.0,
            "samples": 20,
        },
    )
    assert sqrt_resp.status_code == 200
    s_data = sqrt_resp.json()
    assert s_data["domain"]["domain"]["type"] == "interval"
    assert s_data["domain"]["domain"]["start"] == 0


def test_polar_invalid_expressions_and_validation_errors():
    for bad_expr in ("r = x + 1", "r = t", "r = r + 1", "r = unknown(theta)", "r = (theta + 1"):
        resp = client.post("/api/v1/polar", json={"r_expression": bad_expr})
        assert resp.status_code == 400

    for bad_payload in (
        {"r_expression": "   "},
        {"r_expression": "1+" * 251 + "1"},
        {"r_expression": "r = 2", "theta_min": 2.0, "theta_max": 2.0},
        {"r_expression": "r = 2", "theta_min": 5.0, "theta_max": -5.0},
        {"r_expression": "r = 2", "theta_min": "nan", "theta_max": 2.0},
        {"r_expression": "r = 2", "theta_min": 0.0, "theta_max": "inf"},
        {"r_expression": "r = 2", "samples": 1},
        {"r_expression": "r = 2", "samples": 10001},
    ):
        resp = client.post("/api/v1/polar", json=bad_payload)
        assert resp.status_code == 422


def test_polar_budget_exhaustion_and_unexpected_exception(monkeypatch):
    from engine.polar_engine import polar_engine

    monkeypatch.setattr(polar_engine, "MAX_POLAR_EVALUATIONS", 30)
    limited = client.post(
        "/api/v1/polar",
        json={"r_expression": "r = 2*cos(3*theta)", "samples": 50, "adaptive": True},
    )
    assert limited.status_code == 200
    meta = limited.json()["sampling_metadata"]
    assert meta["evaluations_used"] <= 30
    assert meta["evaluation_budget_exhausted"] is True
    assert meta["budget_exhausted"] is True
    assert meta["is_complete"] is False

    def boom(*_args, **_kwargs):
        raise RuntimeError("Sensitive polar internal failure")

    monkeypatch.setattr(polar_engine, "generate_polar_coordinates", boom)
    err_resp = client.post("/api/v1/polar", json={"r_expression": "r = 2"})
    assert err_resp.status_code == 500
    assert err_resp.json() == {"detail": "Internal server error while processing polar request"}
    assert "Sensitive polar internal failure" not in err_resp.text


def test_implicit_circle_endpoint_and_defaults():
    response = client.post(
        "/api/v1/implicit",
        json={"expression": "x^2+y^2=25"},
    )
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert data["expression"] == "x^2+y^2=25"
    assert data["normalized_equation"] == "(x^2+y^2) - (25) = 0"
    assert data["bounds"] == {
        "x_min": -10.0,
        "x_max": 10.0,
        "y_min": -10.0,
        "y_max": 10.0,
    }
    assert data["resolution"] == 150
    assert len(data["polylines"]) == 1
    loop = data["polylines"][0]
    assert loop[0] == loop[-1]
    assert data["total_segments"] > 0
    assert data["total_points"] == data["total_segments"] + 1
    assert data["metadata"]["method"] == "marching_squares"
    assert data["metadata"]["evaluations_used"] >= 150 * 150
    assert data["metadata"]["is_complete"] is True
    assert data["metadata"]["budget_exhausted"] is False


def test_implicit_hyperbola_and_xy_branches():
    hyp = client.post(
        "/api/v1/implicit",
        json={
            "expression": "x^2 - y^2 = 4",
            "x_min": -6.0,
            "x_max": 6.0,
            "y_min": -6.0,
            "y_max": 6.0,
            "resolution": 60,
        },
    )
    assert hyp.status_code == 200
    h_data = hyp.json()
    assert len(h_data["polylines"]) == 2
    assert h_data["resolution"] == 60

    rect_hyp = client.post(
        "/api/v1/implicit",
        json={
            "expression": "xy = 1",
            "x_min": -5.0,
            "x_max": 5.0,
            "y_min": -5.0,
            "y_max": 5.0,
            "resolution": 60,
        },
    )
    assert rect_hyp.status_code == 200
    r_data = rect_hyp.json()
    assert len(r_data["polylines"]) == 2
    assert r_data["metadata"]["is_complete"] is True


def test_implicit_invalid_expressions_bounds_and_types():
    for bad_expr in (
        "x = y = 1",
        "x^2 + y^2 =",
        "unknown + x",
        "t + x",
        "import os",
        "x.__class__",
    ):
        resp = client.post("/api/v1/implicit", json={"expression": bad_expr})
        assert resp.status_code == 400

    for bad_payload in (
        {},
        {"expression": ""},
        {"expression": "   "},
        {"expression": "x+" * 251 + "y"},
        {"expression": "x^2 + y^2 = 25", "x_min": 2.0, "x_max": 2.0},
        {"expression": "x^2 + y^2 = 25", "x_min": 5.0, "x_max": -5.0},
        {"expression": "x^2 + y^2 = 25", "y_min": 3.0, "y_max": 3.0},
        {"expression": "x^2 + y^2 = 25", "y_min": 4.0, "y_max": -4.0},
        {"expression": "x^2 + y^2 = 25", "x_min": "nan", "x_max": 5.0},
        {"expression": "x^2 + y^2 = 25", "y_min": -5.0, "y_max": "inf"},
        {"expression": "x^2 + y^2 = 25", "resolution": 1},
        {"expression": "x^2 + y^2 = 25", "resolution": 401},
        {"expression": "x^2 + y^2 = 25", "resolution": "abc"},
        {"expression": "x^2 + y^2 = 25", "x_min": "abc"},
    ):
        resp = client.post("/api/v1/implicit", json=bad_payload)
        assert resp.status_code == 422


def test_implicit_budget_exhaustion_and_unexpected_exception(monkeypatch):
    from engine.implicit_engine import implicit_engine

    monkeypatch.setattr(implicit_engine, "MAX_SEGMENTS", 6)
    limited = client.post(
        "/api/v1/implicit",
        json={"expression": "x^2 + y^2 = 25", "resolution": 40},
    )
    assert limited.status_code == 200
    l_data = limited.json()
    assert l_data["total_segments"] <= 6
    assert l_data["metadata"]["is_complete"] is False
    assert l_data["metadata"]["budget_exhausted"] is True

    def boom(*_args, **_kwargs):
        raise RuntimeError("Sensitive implicit internal failure")

    monkeypatch.setattr(implicit_engine, "generate", boom)
    err_resp = client.post("/api/v1/implicit", json={"expression": "x^2 + y^2 = 25"})
    assert err_resp.status_code == 500
    assert err_resp.json() == {"detail": "Internal server error while processing implicit request"}


def test_piecewise_endpoint_jumps_open_closed_and_isolated_point():
    response = client.post(
        "/api/v1/piecewise",
        json={
            "pieces": [
                {"expression": "x^2", "condition": "x < 0"},
                {"expression": "2x + 1", "condition": "0 <= x < 3"},
                {"expression": "5", "condition": "x = 3"},
                {"expression": "4", "condition": "x > 3"},
            ],
            "x_min": -4.0,
            "x_max": 5.0,
            "samples": 180,
            "adaptive": False,
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert data["interval"] == {"x_min": -4.0, "x_max": 5.0}
    assert len(data["pieces"]) == 4
    assert data["total_points"] > 0
    assert data["metadata"]["is_complete"] is True
    assert data["metadata"]["piece_count"] == 4
    assert data["metadata"]["point_budget_exhausted"] is False

    # Branch 0: x^2 for x < 0 -> open endpoint at (0, 0)
    assert any(
        ep["x"] == 0.0 and ep["y"] == 0.0 and ep["included"] is False and ep["kind"] == "open"
        for ep in data["pieces"][0]["endpoints"]
    )
    # Branch 1: 2x + 1 for 0 <= x < 3 -> closed at (0, 1) and open at (3, 7)
    assert any(
        ep["x"] == 0.0 and ep["y"] == 1.0 and ep["included"] is True and ep["kind"] == "closed"
        for ep in data["pieces"][1]["endpoints"]
    )
    assert any(
        ep["x"] == 3.0 and ep["y"] == 7.0 and ep["included"] is False and ep["kind"] == "open"
        for ep in data["pieces"][1]["endpoints"]
    )
    # Branch 2: isolated point x = 3 -> closed at (3, 5)
    assert data["pieces"][2]["coordinates"] == []
    assert data["pieces"][2]["endpoints"] == [
        {"x": 3.0, "y": 5.0, "included": True, "kind": "closed"}
    ]


def test_piecewise_endpoint_overlapping_and_invalid_inputs():
    overlap = client.post(
        "/api/v1/piecewise",
        json={
            "pieces": [
                {"expression": "x", "condition": "x <= 1"},
                {"expression": "x + 2", "condition": "x >= 1"},
            ],
        },
    )
    assert overlap.status_code == 400
    assert "overlap" in overlap.json()["detail"].lower()

    bad_expr = client.post(
        "/api/v1/piecewise",
        json={"pieces": [{"expression": "unknown_fn(x)", "condition": "x >= 0"}]},
    )
    assert bad_expr.status_code == 400

    bad_cond = client.post(
        "/api/v1/piecewise",
        json={"pieces": [{"expression": "x", "condition": "x >< 0"}]},
    )
    assert bad_cond.status_code == 400

    for bad_payload in (
        {"pieces": []},
        {"pieces": [{"expression": "x", "condition": f"x == {i}"} for i in range(21)]},
        {"pieces": [{"expression": "   ", "condition": "x > 0"}]},
        {"pieces": [{"expression": "x", "condition": "   "}]},
        {"pieces": [{"expression": "x" * 501, "condition": "x > 0"}]},
        {"pieces": [{"expression": "x", "condition": "x > 0"}], "x_min": 5.0, "x_max": 5.0},
        {"pieces": [{"expression": "x", "condition": "x > 0"}], "samples": 1},
        {"pieces": [{"expression": "x", "condition": "x > 0"}], "samples": 10001},
    ):
        resp = client.post("/api/v1/piecewise", json=bad_payload)
        assert resp.status_code == 422


def test_piecewise_endpoint_global_point_cap_with_adaptive(monkeypatch):
    import engine.piecewise_engine as pw_mod

    monkeypatch.setattr(pw_mod, "MAX_PIECEWISE_TOTAL_POINTS", 120)
    response = client.post(
        "/api/v1/piecewise",
        json={
            "pieces": [
                {"expression": "sin(10*x)", "condition": "x < 0"},
                {"expression": "cos(10*x)", "condition": "0 <= x < 5"},
                {"expression": "x^2", "condition": "x >= 5"},
            ],
            "x_min": -5.0,
            "x_max": 10.0,
            "samples": 300,
            "adaptive": True,
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert data["total_points"] <= 120
    assert data["metadata"]["point_budget_exhausted"] is True
    assert data["metadata"]["is_complete"] is False
    assert data["metadata"]["max_total_points"] == 120


def test_piecewise_unexpected_exception_is_sanitized(monkeypatch):
    from engine.piecewise_engine import piecewise_engine

    def boom(*_args, **_kwargs):
        raise RuntimeError("Sensitive piecewise failure")

    monkeypatch.setattr(piecewise_engine, "generate", boom)
    resp = client.post(
        "/api/v1/piecewise",
        json={"pieces": [{"expression": "x", "condition": "x >= 0"}]},
    )
    assert resp.status_code == 500
    assert resp.json() == {"detail": "Internal server error while processing piecewise request"}


def test_inequality_endpoint_explicit_and_implicit_single():
    explicit_resp = client.post(
        "/api/v1/inequality",
        json={
            "expressions": ["y > x^2"],
            "x_min": -4.0,
            "x_max": 4.0,
            "y_min": -1.0,
            "y_max": 10.0,
            "resolution": 40,
        },
    )
    assert explicit_resp.status_code == 200
    e_data = explicit_resp.json()
    assert e_data["success"] is True
    assert e_data["expressions"] == ["y > x^2"]
    assert e_data["resolution"] == 40
    assert e_data["strict"] is True
    assert len(e_data["region_grid"]["mask"]) == 40
    assert len(e_data["region_grid"]["mask"][0]) == 40
    assert len(e_data["boundaries"]) >= 1
    assert all(b["strict"] is True for b in e_data["boundaries"])
    assert e_data["domain_exclusions"] == []
    assert e_data["metadata"]["is_complete"] is True
    assert e_data["kind"] == "explicit_1d"
    assert isinstance(e_data["explicit_branches"], list)
    assert len(e_data["explicit_branches"]) >= 1
    assert all(
        "coordinates" in br and "strict" in br and "shade_direction" in br
        for br in e_data["explicit_branches"]
    )
    assert e_data["explicit_branches"][0]["strict"] is True
    assert e_data["explicit_branches"][0]["shade_direction"] == "above"

    implicit_resp = client.post(
        "/api/v1/inequality",
        json={
            "expressions": ["x^2 + y^2 <= 25"],
            "x_min": -6.0,
            "x_max": 6.0,
            "y_min": -6.0,
            "y_max": 6.0,
            "resolution": 40,
        },
    )
    assert implicit_resp.status_code == 200
    i_data = implicit_resp.json()
    assert i_data["success"] is True
    assert i_data["kind"] == "implicit_2d"
    assert i_data["explicit_branches"] is None
    assert i_data["strict"] is False
    assert len(i_data["boundaries"]) >= 1
    assert all(b["strict"] is False for b in i_data["boundaries"])


def test_inequality_endpoint_compound_mixed_strictness_and_domain_exclusions():
    compound_resp = client.post(
        "/api/v1/inequality",
        json={
            "expressions": ["y > x^2", "y <= 2x + 1"],
            "x_min": -3.0,
            "x_max": 4.0,
            "y_min": -1.0,
            "y_max": 10.0,
            "resolution": 40,
        },
    )
    assert compound_resp.status_code == 200
    c_data = compound_resp.json()
    assert c_data["success"] is True
    assert c_data["kind"] == "compound"
    assert c_data["explicit_branches"] is None
    assert c_data["strict"] is None
    assert "region_grid" in c_data
    assert "domain_exclusions" in c_data
    assert "metadata" in c_data
    strict_flags = {b["strict"] for b in c_data["boundaries"]}
    assert strict_flags == {True, False}

    pole_resp = client.post(
        "/api/v1/inequality",
        json={
            "expressions": ["1/(x - y) > 1"],
            "x_min": -4.0,
            "x_max": 4.0,
            "y_min": -4.0,
            "y_max": 4.0,
            "resolution": 40,
        },
    )
    assert pole_resp.status_code == 200
    p_data = pole_resp.json()
    assert p_data["success"] is True
    assert len(p_data["domain_exclusions"]) >= 1
    assert all(ex["included"] is False for ex in p_data["domain_exclusions"])


def test_inequality_endpoint_validation_budget_and_sanitized_500(monkeypatch):
    from engine.inequality_engine import inequality_engine

    for bad_payload in (
        {"expressions": []},
        {"expressions": ["y > x"] * 11},
        {"expressions": ["   "]},
        {"expressions": ["y > " + "x" * 500]},
        {"expressions": ["y > x"], "x_min": 5.0, "x_max": 5.0},
        {"expressions": ["y > x"], "y_min": 2.0, "y_max": 1.0},
        {"expressions": ["y > x"], "resolution": 19},
        {"expressions": ["y > x"], "resolution": 201},
    ):
        resp = client.post("/api/v1/inequality", json=bad_payload)
        assert resp.status_code == 422

    bad_expr = client.post("/api/v1/inequality", json={"expressions": ["y > unknown_fn(x)"]})
    assert bad_expr.status_code == 400

    not_ineq = client.post("/api/v1/inequality", json={"expressions": ["y = x^2"]})
    assert not_ineq.status_code == 400

    orig_generate = inequality_engine.generate

    def limited_generate(*args, **kwargs):
        kwargs["max_evaluations"] = 25
        return orig_generate(*args, **kwargs)

    monkeypatch.setattr(inequality_engine, "generate", limited_generate)
    budget_resp = client.post(
        "/api/v1/inequality",
        json={"expressions": ["x^2 + y^2 <= 25"], "resolution": 40},
    )
    assert budget_resp.status_code == 200
    b_data = budget_resp.json()
    assert b_data["metadata"]["is_complete"] is False
    assert b_data["metadata"]["budget_exhausted"] is True

    def boom(*_args, **_kwargs):
        raise RuntimeError("Sensitive inequality failure")

    monkeypatch.setattr(inequality_engine, "generate", boom)
    err_resp = client.post("/api/v1/inequality", json={"expressions": ["y > x^2"]})
    assert err_resp.status_code == 500
    assert err_resp.json() == {"detail": "Internal server error while processing inequality request"}
    assert "Sensitive inequality failure" not in err_resp.text


def test_explicit_3d_surface_defaults_and_contract():
    response = client.post(
        "/api/v1/3d/explicit",
        json={"expression": "z = x^2 + y^2"},
    )
    assert response.status_code == 200
    data = response.json()

    assert data["schema_version"] == "1.0"
    assert data["success"] is True
    assert data["coordinate_system"] == "z_up_right_handed"
    assert data["expression"] == "z = x^2 + y^2"
    assert data["normalized_expression"] == "x**2 + y**2"
    assert data["nx"] == 61
    assert data["ny"] == 61
    assert data["bounds"] == {
        "x_min": -5.0,
        "x_max": 5.0,
        "y_min": -5.0,
        "y_max": 5.0,
        "z_min": 0.0,
        "z_max": 50.0,
    }
    assert len(data["x_values"]) == 61
    assert len(data["y_values"]) == 61
    assert len(data["z_grid"]) == 61
    assert all(len(row) == 61 for row in data["z_grid"])
    assert data["z_grid"][30][30] == 0.0
    assert data["metadata"] == {
        "method": "uniform_grid",
        "evaluations_used": 3721,
        "max_evaluations": 100_000,
        "finite_points": 3721,
        "null_points": 0,
        "is_complete": True,
        "budget_exhausted": False,
        "stop_reasons": [],
    }


def test_explicit_3d_surface_asymmetric_prefixes_and_singularities():
    asym = client.post(
        "/api/v1/3d/explicit",
        json={
            "expression": "F(x, y) = 2x + 10y",
            "x_min": 0.0,
            "x_max": 2.0,
            "y_min": 1.0,
            "y_max": 4.0,
            "nx": 3,
            "ny": 4,
        },
    )
    assert asym.status_code == 200
    a_data = asym.json()
    assert a_data["normalized_expression"] == "2*x + 10*y"
    assert a_data["nx"] == 3
    assert a_data["ny"] == 4
    assert len(a_data["z_grid"]) == 4
    assert len(a_data["z_grid"][0]) == 3
    # row_y=2 (y=3.0), col_x=1 (x=1.0) => 2*1 + 10*3 = 32.0
    assert a_data["z_grid"][2][1] == 32.0

    bare_pole = client.post(
        "/api/v1/3d/explicit",
        json={
            "expression": "1 / (x^2 + y^2)",
            "x_min": -1.0,
            "x_max": 1.0,
            "y_min": -1.0,
            "y_max": 1.0,
            "nx": 3,
            "ny": 3,
        },
    )
    assert bare_pole.status_code == 200
    p_data = bare_pole.json()
    assert p_data["z_grid"][1][1] is None
    assert p_data["metadata"]["finite_points"] == 8
    assert p_data["metadata"]["null_points"] == 1
    assert p_data["metadata"]["is_complete"] is True

    all_null = client.post(
        "/api/v1/3d/explicit",
        json={
            "expression": "sqrt(-x^2 - y^2 - 1)",
            "x_min": -1.0,
            "x_max": 1.0,
            "y_min": -1.0,
            "y_max": 1.0,
            "nx": 3,
            "ny": 3,
        },
    )
    assert all_null.status_code == 200
    n_data = all_null.json()
    assert n_data["bounds"]["z_min"] is None
    assert n_data["bounds"]["z_max"] is None
    assert n_data["metadata"]["finite_points"] == 0
    assert n_data["metadata"]["null_points"] == 9
    assert n_data["metadata"]["is_complete"] is True


def test_explicit_3d_surface_float32_masking():
    resp = client.post(
        "/api/v1/3d/explicit",
        json={
            "expression": "exp(-95 * x)",
            "x_min": -1.0,
            "x_max": 1.0,
            "y_min": -1.0,
            "y_max": 1.0,
            "nx": 3,
            "ny": 2,
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["z_grid"][0] == [None, 1.0, None]
    assert data["bounds"]["z_min"] == 1.0
    assert data["bounds"]["z_max"] == 1.0
    assert data["metadata"]["finite_points"] == 2
    assert data["metadata"]["null_points"] == 4
    assert data["metadata"]["is_complete"] is False
    assert data["metadata"]["budget_exhausted"] is False
    assert data["metadata"]["stop_reasons"] == ["float32_out_of_range_masked_to_null"]


def test_explicit_3d_surface_validation_errors_and_sanitized_500(monkeypatch):
    from engine.surface3d_engine import surface3d_engine

    # 400: invalid math expressions, z on RHS, malformed prefixes, Float32 collapse
    for bad_expr in (
        "unknown_fn(x, y)",
        "z = x + z",
        "f(x, z) = x + y",
        "f(y, x) = x + y",
        "f(x, y, z) = x + y",
        "g(x, y) = x + y",
        "z =",
    ):
        resp = client.post("/api/v1/3d/explicit", json={"expression": bad_expr})
        assert resp.status_code == 400

    collapse_resp = client.post(
        "/api/v1/3d/explicit",
        json={
            "expression": "x + y",
            "x_min": 1.0,
            "x_max": 1.0 + 1e-10,
            "y_min": -1.0,
            "y_max": 1.0,
            "nx": 3,
            "ny": 3,
        },
    )
    assert collapse_resp.status_code == 400

    # 422: blank/overlong expression, invalid bounds/types, invalid dimensions, grid cap
    for invalid_payload in (
        {"expression": "   "},
        {"expression": "x + " + "1" * 500},
        {"expression": "x + y", "x_min": 5.0, "x_max": 5.0},
        {"expression": "x + y", "y_min": 3.0, "y_max": 1.0},
        {"expression": "x + y", "x_min": True, "x_max": 5.0},
        {"expression": "x + y", "y_min": "-5", "y_max": 5.0},
        {"expression": "x + y", "nx": True, "ny": 5},
        {"expression": "x + y", "nx": 5, "ny": False},
        {"expression": "x + y", "nx": "5", "ny": 5},
        {"expression": "x + y", "nx": 2.5, "ny": 5},
        {"expression": "x + y", "nx": 5.0, "ny": 5},
        {"expression": "x + y", "nx": 1, "ny": 5},
        {"expression": "x + y", "nx": 5, "ny": 1},
        {"expression": "x + y", "nx": 500, "ny": 500},
    ):
        resp = client.post("/api/v1/3d/explicit", json=invalid_payload)
        assert resp.status_code == 422

    import pytest
    from pydantic import ValidationError
    from main import ExplicitSurface3DRequest

    for non_finite in (float("nan"), float("inf"), float("-inf")):
        with pytest.raises(ValidationError):
            ExplicitSurface3DRequest(expression="x + y", x_min=non_finite)
        with pytest.raises(ValidationError):
            ExplicitSurface3DRequest(expression="x + y", y_max=non_finite)

    # 500: sanitized internal error
    def boom(*_args, **_kwargs):
        raise RuntimeError("Sensitive 3D engine secret")

    monkeypatch.setattr(surface3d_engine, "generate", boom)
    err_resp = client.post(
        "/api/v1/3d/explicit",
        json={"expression": "x^2 + y^2"},
    )
    assert err_resp.status_code == 500
    assert err_resp.json() == {
        "detail": "Internal server error while processing explicit 3D surface request"
    }
    assert "Sensitive 3D engine secret" not in err_resp.text


def test_non_standard_json_nan_and_infinity_return_422():
    import json

    def reject_non_standard_constant(token: str):
        raise ValueError(f"Non-standard JSON constant emitted: {token}")

    for field in ("x_min", "x_max", "y_min", "y_max"):
        for token in ("NaN", "Infinity", "-Infinity"):
            raw_body = f'{{"expression": "x + y", "{field}": {token}}}'
            resp = client.post(
                "/api/v1/3d/explicit",
                content=raw_body,
                headers={"Content-Type": "application/json"},
            )
            assert resp.status_code == 422
            parsed = json.loads(
                resp.text,
                parse_constant=reject_non_standard_constant,
            )
            assert isinstance(parsed["detail"], list)
            assert len(parsed["detail"]) >= 1

    # Existing 2D endpoint also returns clean 422 for non-standard JSON literals
    for token in ("NaN", "Infinity", "-Infinity"):
        resp_2d = client.post(
            "/api/v1/graph",
            content=f'{{"equation": "x^2", "x_min": {token}}}',
            headers={"Content-Type": "application/json"},
        )
        assert resp_2d.status_code == 422
        parsed_2d = json.loads(
            resp_2d.text,
            parse_constant=reject_non_standard_constant,
        )
        assert isinstance(parsed_2d["detail"], list)

    # Ordinary 422 validation preserves standard detail structure
    ordinary_422 = client.post(
        "/api/v1/3d/explicit",
        json={"expression": "x + y", "x_min": 5.0, "x_max": -5.0},
    )
    assert ordinary_422.status_code == 422
    ordinary_data = ordinary_422.json()
    assert isinstance(ordinary_data["detail"], list)
    assert len(ordinary_data["detail"]) >= 1
    assert "msg" in ordinary_data["detail"][0]
