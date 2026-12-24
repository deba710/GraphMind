import logging
import math
import os

from fastapi import FastAPI, HTTPException, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator, model_validator

from engine.equation_engine import equation_engine
from engine.implicit_engine import implicit_engine
from engine.inequality_engine import inequality_engine
from engine.parametric_engine import parametric_engine
from engine.piecewise_engine import MAX_PIECES, piecewise_engine
from engine.polar_engine import polar_engine
from engine.surface3d_engine import surface3d_engine

logger = logging.getLogger("graphmind.api")

MAX_EQUATION_LENGTH = 500

DEFAULT_LOCAL_CORS_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
]


def parse_cors_origins(raw_origins: str | None) -> list[str]:
    if raw_origins is None:
        return list(DEFAULT_LOCAL_CORS_ORIGINS)

    return [
        origin.strip().rstrip("/")
        for origin in raw_origins.split(",")
        if origin.strip()
    ]


class GraphRequest(BaseModel):
    equation: str = Field(..., min_length=1, max_length=MAX_EQUATION_LENGTH)
    x_min: float = -10
    x_max: float = 10
    samples: int = Field(default=500, ge=2, le=10000)
    adaptive: bool = False

    @field_validator("equation")
    @classmethod
    def validate_equation_not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Equation cannot be empty")
        return value

    @field_validator("x_min", "x_max")
    @classmethod
    def validate_finite_bounds(cls, value: float) -> float:
        if not math.isfinite(value):
            raise ValueError("Interval bounds must be finite")
        return value

    @model_validator(mode="after")
    def validate_interval_order(self) -> "GraphRequest":
        if self.x_min >= self.x_max:
            raise ValueError("x_min must be smaller than x_max")
        return self


class ParametricGraphRequest(BaseModel):
    x_expression: str = Field(..., min_length=1, max_length=MAX_EQUATION_LENGTH)
    y_expression: str = Field(..., min_length=1, max_length=MAX_EQUATION_LENGTH)
    t_min: float = -10
    t_max: float = 10
    samples: int = Field(default=500, ge=2, le=10000)
    adaptive: bool = False

    @field_validator("x_expression", "y_expression")
    @classmethod
    def validate_expressions_not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Expression cannot be empty")
        return value

    @field_validator("t_min", "t_max")
    @classmethod
    def validate_finite_t_bounds(cls, value: float) -> float:
        if not math.isfinite(value):
            raise ValueError("Interval bounds must be finite")
        return value

    @model_validator(mode="after")
    def validate_t_interval_order(self) -> "ParametricGraphRequest":
        if self.t_min >= self.t_max:
            raise ValueError("t_min must be smaller than t_max")
        return self


class PolarGraphRequest(BaseModel):
    r_expression: str = Field(..., min_length=1, max_length=MAX_EQUATION_LENGTH)
    theta_min: float = 0.0
    theta_max: float = 2.0 * math.pi
    samples: int = Field(default=500, ge=2, le=10000)
    adaptive: bool = False

    @field_validator("r_expression")
    @classmethod
    def validate_r_expression_not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Expression cannot be empty")
        return value

    @field_validator("theta_min", "theta_max")
    @classmethod
    def validate_finite_theta_bounds(cls, value: float) -> float:
        if not math.isfinite(value):
            raise ValueError("Interval bounds must be finite")
        return value

    @model_validator(mode="after")
    def validate_theta_interval_order(self) -> "PolarGraphRequest":
        if self.theta_min >= self.theta_max:
            raise ValueError("theta_min must be smaller than theta_max")
        return self


class ImplicitGraphRequest(BaseModel):
    expression: str = Field(..., min_length=1, max_length=MAX_EQUATION_LENGTH)
    x_min: float = -10.0
    x_max: float = 10.0
    y_min: float = -10.0
    y_max: float = 10.0
    resolution: int = Field(
        default=implicit_engine.DEFAULT_RESOLUTION,
        ge=implicit_engine.MIN_RESOLUTION,
        le=implicit_engine.MAX_RESOLUTION,
    )

    @field_validator("expression")
    @classmethod
    def validate_implicit_expression_not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Expression cannot be empty")
        return value

    @field_validator("x_min", "x_max", "y_min", "y_max")
    @classmethod
    def validate_finite_implicit_bounds(cls, value: float) -> float:
        if not math.isfinite(value):
            raise ValueError("Bounds must be finite")
        return value

    @model_validator(mode="after")
    def validate_implicit_bounds_order(self) -> "ImplicitGraphRequest":
        if self.x_min >= self.x_max:
            raise ValueError("x_min must be smaller than x_max")
        if self.y_min >= self.y_max:
            raise ValueError("y_min must be smaller than y_max")
        return self


class PiecewiseBranchRequest(BaseModel):
    expression: str = Field(..., min_length=1, max_length=MAX_EQUATION_LENGTH)
    condition: str = Field(..., min_length=1, max_length=MAX_EQUATION_LENGTH)

    @field_validator("expression", "condition")
    @classmethod
    def validate_piecewise_fields_not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Expression and condition cannot be empty")
        return value


class PiecewiseGraphRequest(BaseModel):
    pieces: list[PiecewiseBranchRequest] = Field(..., min_length=1, max_length=MAX_PIECES)
    x_min: float = -10.0
    x_max: float = 10.0
    samples: int = Field(default=500, ge=2, le=10000)
    adaptive: bool = False

    @field_validator("x_min", "x_max")
    @classmethod
    def validate_finite_piecewise_bounds(cls, value: float) -> float:
        if not math.isfinite(value):
            raise ValueError("Interval bounds must be finite")
        return value

    @model_validator(mode="after")
    def validate_piecewise_interval_order(self) -> "PiecewiseGraphRequest":
        if self.x_min >= self.x_max:
            raise ValueError("x_min must be smaller than x_max")
        return self


class InequalityGraphRequest(BaseModel):
    expressions: list[str] = Field(
        ...,
        min_length=1,
        max_length=inequality_engine.MAX_CONDITIONS,
    )
    x_min: float = -10.0
    x_max: float = 10.0
    y_min: float = -10.0
    y_max: float = 10.0
    resolution: int = Field(
        default=inequality_engine.DEFAULT_RESOLUTION,
        ge=inequality_engine.MIN_RESOLUTION,
        le=inequality_engine.MAX_RESOLUTION,
    )

    @field_validator("expressions")
    @classmethod
    def validate_inequality_expressions(cls, values: list[str]) -> list[str]:
        for value in values:
            if not value.strip():
                raise ValueError("Inequality expression cannot be empty")
            if len(value) > MAX_EQUATION_LENGTH:
                raise ValueError(
                    f"Inequality expression exceeds maximum length of {MAX_EQUATION_LENGTH}"
                )
        return values

    @field_validator("x_min", "x_max", "y_min", "y_max")
    @classmethod
    def validate_finite_inequality_bounds(cls, value: float) -> float:
        if not math.isfinite(value):
            raise ValueError("Bounds must be finite")
        return value

    @model_validator(mode="after")
    def validate_inequality_bounds_order(self) -> "InequalityGraphRequest":
        if self.x_min >= self.x_max:
            raise ValueError("x_min must be smaller than x_max")
        if self.y_min >= self.y_max:
            raise ValueError("y_min must be smaller than y_max")
        return self


class ExplicitSurface3DRequest(BaseModel):
    expression: str = Field(..., min_length=1, max_length=MAX_EQUATION_LENGTH)
    x_min: float = -5.0
    x_max: float = 5.0
    y_min: float = -5.0
    y_max: float = 5.0
    nx: int = Field(
        default=surface3d_engine.DEFAULT_NX,
        ge=2,
        le=surface3d_engine.MAX_POINTS,
    )
    ny: int = Field(
        default=surface3d_engine.DEFAULT_NY,
        ge=2,
        le=surface3d_engine.MAX_POINTS,
    )

    @field_validator("expression")
    @classmethod
    def validate_surface3d_expression_not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Expression cannot be empty")
        return value

    @field_validator("x_min", "x_max", "y_min", "y_max", mode="before")
    @classmethod
    def validate_surface3d_strict_bounds(cls, value: object) -> float:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise ValueError("Bounds must be finite numbers")
        fval = float(value)
        if not math.isfinite(fval):
            raise ValueError("Bounds must be finite")
        return fval

    @field_validator("nx", "ny", mode="before")
    @classmethod
    def validate_surface3d_strict_dimensions(cls, value: object) -> int:
        if isinstance(value, bool) or not isinstance(value, int):
            raise ValueError("Grid dimensions nx and ny must be integers")
        return value

    @model_validator(mode="after")
    def validate_surface3d_bounds_and_grid_cap(self) -> "ExplicitSurface3DRequest":
        if self.x_min >= self.x_max:
            raise ValueError("x_min must be smaller than x_max")
        if self.y_min >= self.y_max:
            raise ValueError("y_min must be smaller than y_max")
        if self.nx * self.ny > surface3d_engine.MAX_POINTS:
            raise ValueError(
                f"Grid size nx * ny ({self.nx * self.ny}) exceeds maximum of {surface3d_engine.MAX_POINTS} points"
            )
        return self


def _sanitize_validation_errors(value: object) -> object:
    if isinstance(value, float):
        if math.isnan(value):
            return "NaN"
        if math.isinf(value):
            return "Infinity" if value > 0 else "-Infinity"
        return value
    if isinstance(value, (list, tuple)):
        return [_sanitize_validation_errors(item) for item in value]
    if isinstance(value, dict):
        return {k: _sanitize_validation_errors(v) for k, v in value.items()}
    return value


def create_app() -> FastAPI:
    application = FastAPI(
        title="GraphMind API",
        description="Mathematical Graphing and Equation Discovery Engine",
        version="0.3.0",
    )

    @application.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        _request: Request,
        exc: RequestValidationError,
    ):
        return JSONResponse(
            status_code=422,
            content={
                "detail": jsonable_encoder(
                    _sanitize_validation_errors(exc.errors())
                )
            },
        )

    allowed_origins = parse_cors_origins(os.getenv("CORS_ORIGINS"))
    origin_regex_raw = os.getenv("CORS_ORIGIN_REGEX")
    allowed_origin_regex = (
        origin_regex_raw.strip()
        if origin_regex_raw and origin_regex_raw.strip()
        else None
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_origin_regex=allowed_origin_regex,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type"],
    )

    @application.get("/")
    def home():
        return {
            "project": "GraphMind",
            "message": "Mathematical Engine is running!",
            "status": "online",
        }

    @application.get("/health")
    def health():
        return {"status": "ok"}

    @application.post("/api/v1/graph")
    def generate_graph(request: GraphRequest):
        try:
            analysis = equation_engine.analyze_equation(
                request.equation,
                request.x_min,
                request.x_max,
                request.samples,
            )

            coordinates = equation_engine.generate_coordinates(
                request.equation,
                request.x_min,
                request.x_max,
                request.samples,
                adaptive=request.adaptive,
            )

            return {
                "success": True,
                "equation": request.equation,
                "adaptive": request.adaptive,
                "total_points": len(coordinates),
                "coordinates": coordinates,
                "interval": analysis["interval"],
                "domain": analysis["domain"],
                "discontinuities": analysis["discontinuities"],
                "discontinuity_analysis": analysis["discontinuity_analysis"],
            }

        except ValueError as error:
            raise HTTPException(
                status_code=400,
                detail=str(error),
            ) from error
        except HTTPException:
            raise
        except Exception as error:
            logger.exception("Unhandled error while processing graph request")
            raise HTTPException(
                status_code=500,
                detail="Internal server error while processing graph request",
            ) from error

    @application.post("/api/v1/parametric")
    def generate_parametric_graph(request: ParametricGraphRequest):
        try:
            result = parametric_engine.generate_parametric_coordinates(
                x_equation=request.x_expression,
                y_equation=request.y_expression,
                t_min=request.t_min,
                t_max=request.t_max,
                base_samples=request.samples,
                adaptive=request.adaptive,
            )

            return {
                "success": True,
                "x_expression": result["x_equation"],
                "y_expression": result["y_equation"],
                "adaptive": result["adaptive"],
                "total_points": result["total_points"],
                "coordinates": result["coordinates"],
                "interval": result["interval"],
                "domain": result["domain"],
                "t_discontinuities": result["t_discontinuities"],
                "t_discontinuity_analysis": result["t_discontinuity_analysis"],
                "sampling_metadata": result["sampling_metadata"],
            }

        except ValueError as error:
            raise HTTPException(
                status_code=400,
                detail=str(error),
            ) from error
        except HTTPException:
            raise
        except Exception as error:
            logger.exception("Unhandled error while processing parametric request")
            raise HTTPException(
                status_code=500,
                detail="Internal server error while processing parametric request",
            ) from error

    @application.post("/api/v1/polar")
    def generate_polar_graph(request: PolarGraphRequest):
        try:
            result = polar_engine.generate_polar_coordinates(
                r_equation=request.r_expression,
                theta_min=request.theta_min,
                theta_max=request.theta_max,
                base_samples=request.samples,
                adaptive=request.adaptive,
            )

            return {
                "success": True,
                "r_expression": result["r_equation"],
                "adaptive": result["adaptive"],
                "total_points": result["total_points"],
                "coordinates": result["coordinates"],
                "interval": result["interval"],
                "domain": result["domain"],
                "theta_discontinuities": result["theta_discontinuities"],
                "theta_discontinuity_analysis": result[
                    "theta_discontinuity_analysis"
                ],
                "sampling_metadata": result["sampling_metadata"],
            }

        except ValueError as error:
            raise HTTPException(
                status_code=400,
                detail=str(error),
            ) from error
        except HTTPException:
            raise
        except Exception as error:
            logger.exception("Unhandled error while processing polar request")
            raise HTTPException(
                status_code=500,
                detail="Internal server error while processing polar request",
            ) from error

    @application.post("/api/v1/implicit")
    def generate_implicit_graph(request: ImplicitGraphRequest):
        try:
            result = implicit_engine.generate(
                expression=request.expression,
                x_min=request.x_min,
                x_max=request.x_max,
                y_min=request.y_min,
                y_max=request.y_max,
                resolution=request.resolution,
            )

            return {
                "success": True,
                "expression": result["expression"],
                "normalized_equation": result["normalized_equation"],
                "bounds": result["bounds"],
                "resolution": result["resolution"],
                "polylines": result["polylines"],
                "total_segments": result["total_segments"],
                "total_points": result["total_points"],
                "metadata": result["metadata"],
            }

        except ValueError as error:
            raise HTTPException(
                status_code=400,
                detail=str(error),
            ) from error
        except HTTPException:
            raise
        except Exception as error:
            logger.exception("Unhandled error while processing implicit request")
            raise HTTPException(
                status_code=500,
                detail="Internal server error while processing implicit request",
            ) from error

    @application.post("/api/v1/piecewise")
    def generate_piecewise_graph(request: PiecewiseGraphRequest):
        try:
            result = piecewise_engine.generate(
                pieces=[piece.model_dump() for piece in request.pieces],
                x_min=request.x_min,
                x_max=request.x_max,
                samples=request.samples,
                adaptive=request.adaptive,
            )

            return {
                "success": True,
                "interval": result["interval"],
                "pieces": result["pieces"],
                "total_points": result["total_points"],
                "metadata": result["metadata"],
            }

        except ValueError as error:
            raise HTTPException(
                status_code=400,
                detail=str(error),
            ) from error
        except HTTPException:
            raise
        except Exception as error:
            logger.exception("Unhandled error while processing piecewise request")
            raise HTTPException(
                status_code=500,
                detail="Internal server error while processing piecewise request",
            ) from error

    @application.post("/api/v1/inequality")
    def generate_inequality_graph(request: InequalityGraphRequest):
        try:
            result = inequality_engine.generate(
                expressions=request.expressions,
                x_min=request.x_min,
                x_max=request.x_max,
                y_min=request.y_min,
                y_max=request.y_max,
                resolution=request.resolution,
            )

            return {
                "success": True,
                "expressions": result["expressions"],
                "kind": result["kind"],
                "bounds": result["bounds"],
                "resolution": result["resolution"],
                "strict": result["strict"] if len(request.expressions) == 1 else None,
                "region_grid": result["region_grid"],
                "boundaries": result["boundaries"],
                "domain_exclusions": result["domain_exclusions"],
                "explicit_branches": result["explicit_branches"],
                "metadata": result["metadata"],
            }

        except ValueError as error:
            raise HTTPException(
                status_code=400,
                detail=str(error),
            ) from error
        except HTTPException:
            raise
        except Exception as error:
            logger.exception("Unhandled error while processing inequality request")
            raise HTTPException(
                status_code=500,
                detail="Internal server error while processing inequality request",
            ) from error

    @application.post("/api/v1/3d/explicit")
    def generate_explicit_surface_3d(request: ExplicitSurface3DRequest):
        try:
            return surface3d_engine.generate(
                expression=request.expression,
                x_min=request.x_min,
                x_max=request.x_max,
                y_min=request.y_min,
                y_max=request.y_max,
                nx=request.nx,
                ny=request.ny,
            )

        except ValueError as error:
            raise HTTPException(
                status_code=400,
                detail=str(error),
            ) from error
        except HTTPException:
            raise
        except Exception as error:
            logger.exception(
                "Unhandled error while processing explicit 3D surface request"
            )
            raise HTTPException(
                status_code=500,
                detail="Internal server error while processing explicit 3D surface request",
            ) from error

    return application


app = create_app()
