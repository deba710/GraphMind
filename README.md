# GraphMind

[![Live Demo](https://img.shields.io/badge/Live_App-Vercel-087f83?style=flat-square)](https://graphmind-public.vercel.app/)
[![Backend API](https://img.shields.io/badge/API-FastAPI-009688?style=flat-square)](https://graphmind-u5h7.onrender.com/health)
[![Frontend](https://img.shields.io/badge/Frontend-React_19_%7C_TypeScript_%7C_Plotly.js-1b2828?style=flat-square)](#technology-stack)
[![Backend](https://img.shields.io/badge/Backend-Python_3.12_%7C_SymPy-1b2828?style=flat-square)](#technology-stack)

GraphMind is a full-stack mathematical graphing and symbolic equation-analysis platform. It pairs a React, TypeScript, and Plotly.js workspace with a FastAPI and SymPy engine designed to evaluate expressions safely without `eval()`, sample curves adaptively, analyze real-number domains and discontinuities, and render Cartesian, Parametric, Implicit, Piecewise, and Inequality graphs.

- **Live Frontend:** https://graphmind-public.vercel.app/
- **Backend API:** https://graphmind-u5h7.onrender.com/ ([Health check](https://graphmind-u5h7.onrender.com/health))
- **Repository:** https://github.com/deba710/GraphMind

---

## Overview & Problem Statement

Many lightweight browser plotters evaluate arbitrary user strings with `eval()`, connect consecutive numeric samples straight across poles or jumps, and perform little or no symbolic analysis. GraphMind separates interactive visualization from mathematical computation:

1. **Safe evaluation without `eval()`:** User expressions are syntax-checked on the frontend with dedicated recursive-descent/lexical validators, then parsed on the backend using Python's `ast` module with strict node, operator, constant, and function whitelists.
2. **Discontinuity-aware plotting:** Across explicit, parametric, and piecewise modes, the backend combines numerical root-finding, SymPy `singularities` enumeration, and one-sided `sympy.limit` checks. The frontend splits Plotly traces at `null` coordinates and singularity locations so curves never draw false connecting lines across asymptotes or jumps.
3. **Five interactive frontend graph modes:** Supports **Cartesian** (`y = f(x)`), **Parametric** (`x(t), y(t)`), **Implicit** (`F(x, y) = 0`), **Piecewise** (conditional branches), and **Inequality** (1D explicit, 2D implicit, and compound `AND` inequalities). **Polar** (`r(theta)`) is implemented on the backend (`POST /api/v1/polar`) and is not yet integrated into the frontend UI.

---

## Current Implemented Features

### Graph Modes (Frontend + Backend)
- **Cartesian (`y = f(x)`):** Multi-equation management with per-equation visibility, color palettes, adaptive or uniform sampling (`2–10000` points), symbolic domain serialization, removable-hole markers, and asymptote guides.
- **Parametric (`x(t), y(t)`):** Independent `x(t)` and `y(t)` expressions over `[t_min, t_max]`, strict `t`-ordered curve rendering (preserving loops and self-intersections), equal aspect ratio, and component-wise parameter domain/discontinuity analysis.
- **Implicit (`F(x, y) = 0`):** Supports both `LHS = RHS` and bare `F(x, y)` expressions over independent `[x_min, x_max]` and `[y_min, y_max]` bounds (`2–400` grid resolution), Marching Squares contour extraction with bilinear saddle disambiguation, and equal aspect ratio.
- **Piecewise Functions:** Supports `1–20` conditional branches (`x < 0`, `0 <= x < 3`, `3 >= x > 0`, isolated points `x = 2`, constant symbolic bounds like `pi` and `e`), sweep-line overlap validation, open/closed endpoint markers, per-branch discontinuity breaks, and a `50,000`-point request-wide generation budget.
- **Inequalities:**
  - **Explicit 1D inequalities** (e.g., `y > x^2`, `y <= 2x + 1`).
  - **Implicit 2D inequalities** (e.g., `x^2 + y^2 <= 25`, `1/(x - y) > 1`) with equal aspect ratio.
  - **Compound inequalities (`AND`)**: Combine `1–10` inequality conditions with logical `AND` over `[x_min, x_max] × [y_min, y_max]` at `20–200` grid resolution. When `region_grid` is returned, it renders as a shaded `heatmap`; when `region_grid` is `null` (for incomplete or budget-limited results), region shading is omitted and the Analysis Panel reports `Unavailable (not plotted)`. Zero-level boundaries render as solid lines for inclusive operators (`<=`, `>=`) and dashed lines for strict operators (`<`, `>`), while domain exclusions render as dotted lines (`#dc2626`) with `connectgaps: false`.
- **Polar (Backend only):** `POST /api/v1/polar` evaluates `r(theta)` over `[theta_min, theta_max]` and returns `theta`, `r`, `x`, `y` coordinates alongside polar discontinuity analysis. Not yet wired into the frontend mode selector.

### Analysis Panel & Workspace UX (Frontend)
- **Mode-aware Analysis Panel (`frontend/src/components/analysis/AnalysisPanel.tsx`):** Displays real-domain intervals, boundary inclusion, discontinuity classifications, sampling/evaluation budgets, piecewise branch/endpoint summaries, inequality boundary/exclusion summaries, and explicit warnings for incomplete or budget-exhausted results (`Outdated`, `Partial`, `Error`, and `region_grid` unavailability).
- **Interactive Plotly.js Canvas:** Lazy-loaded `plotly.js-dist-min` with drag-pan, scroll-zoom, pinch-zoom, toolbar **Zoom in / Zoom out / Reset viewport**, and responsive resizing via `ResizeObserver`.
- **Concurrency & State Preservation:** Mode-isolated `AbortController` request cancellation, generation guards, 30-second timeouts, retry handling, and preservation of the last successful graph when a subsequent request fails (while clearly marking the analysis status as `Error` / `Showing the last successful graph.`).
- **Workspace Controls:** Light/dark theme persistence (`localStorage`), expandable canvas, and toggles for grid lines, coordinate axes, and tick labels.

---

## Architecture & Data Flow

```mermaid
flowchart TD
    A["User input (Cartesian / Parametric / Implicit / Piecewise / Inequality)"] --> B["Mode-specific React editor & syntax/bounds validators"]
    B --> C["API client (graphApi.ts with AbortController & runtime validation)"]
    C -->|"POST /api/v1/{mode}"| D["FastAPI (Pydantic validation & CORSMiddleware)"]
    D --> E["AST validation and restricted SymPy / NumPy evaluation"]
    E --> F["Mode engine (sampling, Marching Squares, sweep-line, or region grid)"]
    F --> G["JSON response (coordinates / polylines / region_grid & metadata)"]
    G --> H["Plotly transformation & AnalysisPanel formatters"]
    H --> I["Interactive Plotly.js graph & Analysis sidebar"]
```

---

## Technology Stack

| Area | Stack | Purpose |
| --- | --- | --- |
| **Frontend UI** | React `19.3`, TypeScript `~7.0`, Vite `8.4` | Component architecture, strict typing, bundling & dev proxy |
| **Styling & Icons** | Tailwind CSS `4.3`, Lucide React | Responsive workspace layout, light/dark themes, icons |
| **Math Typography** | KaTeX `0.19` | Mathematical labels and interval typography |
| **Graphing** | Plotly.js (`plotly.js-dist-min` `4.3`) | Interactive curves, heatmaps, markers, zoom/pan, hover readouts |
| **Backend API** | Python `3.12.10`, FastAPI `0.167`, Pydantic `2.14`, Uvicorn `0.56` | HTTP API, request validation, CORS, ASGI serving |
| **Math Engine** | SymPy `1.14`, NumPy `2.5`, SciPy `1.18` | Symbolic domain/limit analysis and numerical computation |
| **Testing & Linting** | `pytest` `9.2`, `httpx2` `2.18`, Node `node:test`, `oxlint` `1.94` | Backend API/engine tests, frontend unit tests, static linting |

---

## API Reference

All `POST` endpoints return:
- `400 Bad Request` on invalid mathematical syntax, invalid conditions, or engine `ValueError` (`{ "detail": "..." }`).
- `422 Unprocessable Entity` on Pydantic schema validation errors (blank/oversized expressions, non-finite or inverted bounds, out-of-range `samples`/`resolution`).
- `500 Internal Server Error` with a sanitized JSON message.

### `GET /` and `GET /health`
- `GET /` returns basic service metadata (`200 OK`).
- `GET /health` returns `{"status": "ok"}` (`200 OK`) for deployment health checks.

### `POST /api/v1/graph`
Evaluates an explicit Cartesian equation `y = f(x)` over `[x_min, x_max]` and returns sampled coordinates, symbolic domain analysis, and discontinuity classifications.

- **Request (`GraphRequest`):** `equation` (required, `1–500` chars, non-blank), `x_min` (default `-10`, finite, `< x_max`), `x_max` (default `10`, finite, `> x_min`), `samples` (default `500`, `2–10000`), `adaptive` (default `false`).

```json
{
  "equation": "1/x",
  "x_min": -10,
  "x_max": 10,
  "samples": 500,
  "adaptive": false
}
```

### `POST /api/v1/parametric`
Evaluates parametric curves `(x(t), y(t))` over `[t_min, t_max]` and returns `t`-ordered coordinates, shared/component parameter domains, discontinuity metadata, and sampling completeness.

- **Request (`ParametricGraphRequest`):** `x_expression` (required, `1–500` chars, non-blank), `y_expression` (required, `1–500` chars, non-blank), `t_min` (default `-10`, finite, `< t_max`), `t_max` (default `10`, finite, `> t_min`), `samples` (default `500`, `2–10000`), `adaptive` (default `false`).

```json
{
  "x_expression": "cos(t)",
  "y_expression": "sin(t)",
  "t_min": 0,
  "t_max": 6.283185307179586,
  "samples": 500,
  "adaptive": false
}
```

### `POST /api/v1/polar` _(Backend only)_
Evaluates polar equations `r(theta)` over `[theta_min, theta_max]` and converts them into `(theta, r, x, y)` coordinates with polar discontinuity analysis. Not yet integrated into the frontend UI.

- **Request (`PolarGraphRequest`):** `r_expression` (required, `1–500` chars, non-blank), `theta_min` (default `0.0`, finite, `< theta_max`), `theta_max` (default `2 * pi`, finite, `> theta_min`), `samples` (default `500`, `2–10000`), `adaptive` (default `false`).

```json
{
  "r_expression": "2 + 2*cos(theta)",
  "theta_min": 0,
  "theta_max": 6.283185307179586,
  "samples": 500,
  "adaptive": false
}
```

### `POST /api/v1/implicit`
Extracts zero-level contour polylines for `F(x, y) = 0` over `[x_min, x_max] × [y_min, y_max]` using Marching Squares with bilinear saddle disambiguation and evaluation budget tracking.

- **Request (`ImplicitGraphRequest`):** `expression` (required, `1–500` chars, non-blank), `x_min` (default `-10.0`, finite, `< x_max`), `x_max` (default `10.0`, finite, `> x_min`), `y_min` (default `-10.0`, finite, `< y_max`), `y_max` (default `10.0`, finite, `> y_min`), `resolution` (default `150`, `2–400`).

```json
{
  "expression": "x^2 + y^2 = 25",
  "x_min": -10,
  "x_max": 10,
  "y_min": -10,
  "y_max": 10,
  "resolution": 150
}
```

### `POST /api/v1/piecewise`
Evaluates `1–20` conditional branches over `[x_min, x_max]`, validating interval overlaps via sweep-line and returning per-branch coordinates, open/closed endpoints, discontinuity markers, and a `50,000`-point budget status.

- **Request (`PiecewiseGraphRequest`):** `pieces` (required, `1–20` items of `{ expression, condition }`, each `1–500` chars, non-blank), `x_min` (default `-10.0`, finite, `< x_max`), `x_max` (default `10.0`, finite, `> x_min`), `samples` (default `500`, `2–10000`), `adaptive` (default `false`).

```json
{
  "pieces": [
    { "expression": "x^2", "condition": "x < 0" },
    { "expression": "2x + 1", "condition": "0 <= x < 3" },
    { "expression": "5", "condition": "x >= 3" }
  ],
  "x_min": -10,
  "x_max": 10,
  "samples": 500,
  "adaptive": false
}
```

### `POST /api/v1/inequality`
Evaluates explicit 1D, implicit 2D, or compound `AND` inequalities (`<`, `<=`, `>`, `>=`) over `[x_min, x_max] × [y_min, y_max]`, returning `kind`, `region_grid` (or `null` when unavailable/budget-limited), zero-level `boundaries`, `domain_exclusions`, `explicit_branches`, and budget/uncertainty `metadata`.

- **Request (`InequalityGraphRequest`):** `expressions` (required, `1–10` strings combined with `AND`, each `1–500` chars, non-blank), `x_min` (default `-10.0`, finite, `< x_max`), `x_max` (default `10.0`, finite, `> x_min`), `y_min` (default `-10.0`, finite, `< y_max`), `y_max` (default `10.0`, finite, `> y_min`), `resolution` (default `120`, `20–200`).

```json
{
  "expressions": ["y > x^2", "y < 2*x + 3"],
  "x_min": -5,
  "x_max": 5,
  "y_min": -2,
  "y_max": 10,
  "resolution": 120
}
```

---

## Project Directory Structure

```text
GraphMind/
├── .gitignore
├── README.md
├── backend/
│   ├── .python-version
│   ├── main.py
│   ├── requirements.txt
│   ├── requirements-dev.txt
│   ├── engine/
│   │   ├── domain_analyzer.py
│   │   ├── equation_engine.py
│   │   ├── implicit_engine.py
│   │   ├── inequality_engine.py
│   │   ├── parametric_engine.py
│   │   ├── piecewise_engine.py
│   │   └── polar_engine.py
│   └── tests/                 # pytest engine & API suites
└── frontend/
    ├── .env.example
    ├── .oxlintrc.json
    ├── index.html
    ├── package.json
    ├── tsconfig.json
    ├── vercel.json
    ├── vite.config.ts
    ├── src/
    │   ├── App.tsx
    │   ├── index.css
    │   ├── main.tsx
    │   ├── components/
    │   │   ├── analysis/      # AnalysisPanel & AnalysisSection
    │   │   ├── common/        # MathText
    │   │   ├── equation/      # Cartesian, Parametric, Implicit, Piecewise, Inequality editors
    │   │   ├── graph/         # GraphWorkspace & PlotlyCanvas
    │   │   └── layout/        # AppHeader & Workspace
    │   ├── hooks/             # Workspace state, theme, and per-mode plot hooks
    │   ├── services/          # graphApi.ts & runtime response validators
    │   ├── types/             # Workspace & analysis TypeScript types
    │   ├── utils/             # Plotly transforms, formatters, and state transitions
    │   └── validation/        # Client-side expression, interval, and mode validators
    └── tests/                 # node:test unit & integration contract suites
```

---

## Local Setup (Windows PowerShell)

### Prerequisites
- **Python:** `3.12.10` (see `backend/.python-version`)
- **Node.js:** `>=22.12.0` (required by Vite 8 and declared in `frontend/package.json`)

### 1. Backend Setup

**Fresh installation (first-time setup):**

```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
```

> For production runtime only (without `pytest`/`httpx2`), install `pip install -r requirements.txt`.

**Normal development startup:**

```powershell
cd backend
.\venv\Scripts\Activate.ps1
python -m uvicorn main:app --reload
```

### 2. Frontend Setup

In a separate PowerShell terminal:

```powershell
cd frontend
npm install
npm run dev
```

By default in local development (`npm run dev`), leaving `VITE_API_BASE_URL` unset routes `/api/*` requests through Vite's proxy (`frontend/vite.config.ts`) to `http://127.0.0.1:8000`. In production on Vercel, leaving `VITE_API_BASE_URL` unset routes `/api/*` and `/health` same-origin through `frontend/vercel.json` rewrites. To target a different backend explicitly, create `frontend/.env` from `frontend/.env.example`:

```env
VITE_API_BASE_URL=http://127.0.0.1:8000
```

---

## Development & Verification

### Backend Tests

From `backend/` (with `venv` activated, or directly via `.\venv\Scripts\python.exe`):

```powershell
.\venv\Scripts\python.exe -m pytest -v
```

### Frontend Tests, Typecheck, Lint & Production Build

From `frontend/`:

```powershell
# Run all frontend unit and integration-contract tests
$testFiles = Get-ChildItem tests -Filter *.test.ts | ForEach-Object { "tests/$($_.Name)" }
node --test $testFiles

# TypeScript check
npx tsc -b

# Static linter (oxlint)
npm run lint

# Typecheck + production bundle (dist/)
npm run build
```

---

## Production Deployment Architecture

GraphMind is deployed with a split static-frontend and ASGI-backend architecture:

| Service | Platform | Configuration |
| --- | --- | --- |
| **Frontend** | Vercel | Root Directory: `frontend` · Node.js: `22.x` · Build: `npm run build` · Output: `dist` |
| **Backend** | Render | Root Directory: `backend` · Python: `3.12.10` · Build: `pip install -r requirements.txt` · Start: `uvicorn main:app --host 0.0.0.0 --port $PORT` · Health Check: `/health` |

### Environment Variables
- **Vercel (`frontend`)**:
  - **Production API Route (`frontend/vercel.json`):** Same-origin rewrites forward `/api/:path*` and `/health` to `https://graphmind-u5h7.onrender.com` without requiring a Vercel environment variable.
  - `VITE_API_BASE_URL` _(optional)_ — Public HTTPS URL of an alternate Render backend (no trailing slash, path, query, or hash). When unset, the frontend uses relative same-origin paths.
- **Render (`backend`)**:
  - `PYTHON_VERSION` — `3.12.10`
  - `CORS_ORIGINS` — Comma-separated allowed frontend origins (e.g. `https://graphmind-public.vercel.app`)
  - `CORS_ORIGIN_REGEX` _(optional)_ — Regex matching Vercel preview/branch origins if preview deployments need API access

---

## Current Limitations

- **Polar UI not yet integrated:** `POST /api/v1/polar` is implemented and tested on the backend, but Polar mode is not yet exposed in the frontend mode selector.
- **Render free-tier cold starts:** After periods of inactivity, the first request to the Render backend may experience a cold-start delay (30+ seconds) or temporary `502`/`503` gateway responses while the service wakes.
- **Numerical & budget bounds:** Implicit (`2–400` resolution) and Inequality (`20–200` resolution, `250,000` evaluation cap) rely on bounded numerical grids and normal probing; incomplete or uncertain results are surfaced explicitly in the Analysis Panel.
- **No license file:** No `LICENSE` file is currently present in the repository.

---

## Author & Links

- **Author:** Debangan Bera ([@deba710](https://github.com/deba710))
- **Repository:** https://github.com/deba710/GraphMind
- **Live Frontend:** https://graphmind-public.vercel.app/
- **Backend API:** https://graphmind-u5h7.onrender.com/
