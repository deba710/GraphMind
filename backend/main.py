
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from engine.equation_engine import equation_engine

app = FastAPI(
    title="GraphMind API",
    description="Mathematical Graphing and Equation Discovery Engine",
    version="0.3.0"
)


class GraphRequest(BaseModel):
    equation: str
    x_min: float = -10
    x_max: float = 10
    samples: int = Field(default=500, ge=2, le=10000)
    adaptive: bool = False


@app.get("/")
def home():
    return {
        "project": "GraphMind",
        "message": "Mathematical Engine is running!",
        "status": "online"
    }


@app.post("/api/v1/graph")
def generate_graph(request: GraphRequest):

    try:
        analysis = equation_engine.analyze_equation(
            request.equation,
            request.x_min,
            request.x_max,
            request.samples
        )

        coordinates = equation_engine.generate_coordinates(
            request.equation,
            request.x_min,
            request.x_max,
            request.samples,
            adaptive=request.adaptive
        )

        return {
            "success": True,
            "equation": request.equation,
            "adaptive": request.adaptive,
            "total_points": len(coordinates),
            "coordinates": coordinates,
            "interval": analysis["interval"],
            "domain": analysis["domain"],
            "discontinuities": analysis["discontinuities"]
        }

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error)
        )
