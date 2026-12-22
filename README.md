# GraphMind

[![Live Demo](https://img.shields.io/badge/Live_App-Vercel-087f83?style=flat-square)](https://graphmind-public.vercel.app/)
[![Backend API](https://img.shields.io/badge/API-FastAPI-009688?style=flat-square)](https://graphmind-u5h7.onrender.com/health)
[![Frontend](https://img.shields.io/badge/Frontend-React_19_%7C_TypeScript_%7C_Plotly.js-1b2828?style=flat-square)](#technology-stack)
[![Backend](https://img.shields.io/badge/Backend-Python_3.12_%7C_SymPy-1b2828?style=flat-square)](#technology-stack)

GraphMind is a full-stack mathematical graphing and symbolic equation-analysis platform. It pairs a React, TypeScript, and Plotly.js workspace with a FastAPI and SymPy engine designed to evaluate expressions safely, sample curves adaptively, analyze real-number domains, and render discontinuities without connecting graphs across asymptotes or undefined regions.

- **Live Frontend:** https://graphmind-public.vercel.app/
- **Backend API:** https://graphmind-u5h7.onrender.com/ ([Health check](https://graphmind-u5h7.onrender.com/health))
- **Repository:** https://github.com/deba710/GraphMind

---

## Overview & Problem Statement

Many lightweight browser plotters evaluate arbitrary user strings with `eval()`, connect consecutive numeric samples straight across poles or jumps, and perform little or no symbolic analysis. GraphMind separates interactive visualization from mathematical computation:

1. **Safe evaluation without `eval()`:** User expressions are syntax-checked on the frontend with a lexical tokenizer and recursive-descent parser, then parsed on the backend using Python's `ast` module with strict node, operator, constant, and single-argument function whitelists.
2. **Discontinuity-aware plotting:** The backend combines numerical root-finding on denominators, SymPy `singularities` enumeration (including periodic trigonometric poles), and one-sided `sympy.limit` checks. The frontend splits Plotly traces at both `null` coordinates and straddled asymptote/jump locations so curves never draw false connecting lines across singularities.
3. **Readable asymptote framing:** Near vertical asymptotes (such as `tan(x)` under adaptive sampling), extreme finite y-values are preserved in the trace data while a percentile/IQR initial y-range keeps the main curve legible until the user zooms or pans.

---

## Screenshots

> _Optional screenshots of the light/dark GraphMind workspace can be added here later._

---

## Current Implemented Features

### Equation Workspace (Frontend)
- **Multi-equation management:** Add, edit, toggle visibility, and delete equations with stable IDs and distinct palette colors; resetting the last remaining equation clears it instead of removing the row (`frontend/src/hooks/useEquations.ts`).
- **Safe client-side syntax validation:** Immediate feedback distinguishing empty inputs, syntax-checked expressions, and syntax errors, plus a collapsible inline syntax reference (`frontend/src/validation/expressionValidator.ts`, `frontend/src/components/equation/EquationEditor.tsx`).
- **Interval & sampling controls:** String-backed `x min` and `x max` controls supporting negative numbers, decimals, and temporary empty states without snapping to zero, with strict finite `x_min < x_max` checks, configurable sample counts (`2–10000`), and an `Adaptive` sampling toggle (`frontend/src/hooks/useIntervalState.ts`, `frontend/src/components/equation/EquationPanel.tsx`).

### Interactive Graph Workspace (Frontend)
- **Plotly.js rendering:** Lazy-loaded `plotly.js-dist-min` canvas supporting drag-pan, scroll-zoom, toolbar **Zoom in / Zoom out / Reset viewport**, and responsive resizing via `ResizeObserver` (`frontend/src/components/graph/PlotlyCanvas.tsx`, `frontend/src/components/graph/GraphWorkspace.tsx`).
- **Discontinuity-safe traces:** Sets `connectgaps: false`, collapses undefined regions, and inserts `null` breaks whenever samples cross backend-reported `vertical_asymptote`, `jump_discontinuity`, or `unknown` singularities (`frontend/src/utils/plotlyTransform.ts`).
- **Concurrency & error handling:** Parallel per-equation `POST /api/v1/graph` requests with `AbortController` cancellation, generation tracking to discard stale responses, 30-second request timeouts, and structured FastAPI/network error banners (`frontend/src/hooks/useGraphPlot.ts`, `frontend/src/services/graphApi.ts`).
- **Workspace UX:** Light and dark themes persisted in `localStorage`, expandable center canvas mode, and header toggles for grid lines, coordinate axes, and tick labels (`frontend/src/hooks/useTheme.ts`, `frontend/src/components/layout/AppHeader.tsx`).

### Computational Engine & API (Backend)
- **AST-restricted parser & evaluator:** Converts validated Python AST expressions into both fast numerical evaluation and SymPy symbolic expressions (`backend/engine/equation_engine.py`).
- **Adaptive coordinate sampling:** Optional recursive midpoint subdivision (`MAX_ADAPTIVE_DEPTH = 8`, `MAX_COORDINATES = 50000`) guided by absolute and relative linearity tolerances (`backend/engine/equation_engine.py`).
- **Symbolic real-domain analysis:** Computes real-number domains via `sympy.calculus.util.continuous_domain`, serializing intervals, unions, finite sets, and boundary inclusion—explicitly returning `status: "unresolved"` when a domain set representation is unsupported (`backend/engine/domain_analyzer.py`).
- **Discontinuity classification:** Detects denominator roots (subdivision, bisection, golden-section minimization) and symbolic singularities, classifying them via one-sided `sympy.limit` into `vertical_asymptote`, `removable` (with `limit_value` and `missing_point`), `jump_discontinuity`, or `unknown`.
- **Production hardening:** `CORSMiddleware` via environment variables, `GET /health`, Pydantic bounds on equation length (`1–500`), interval finiteness/ordering, and structured `400`/`422`/`500` JSON responses (`backend/main.py`).

> **Note on Analysis Panel:** While the backend already computes and returns `domain` and `discontinuities` in every `/api/v1/graph` response, the right-hand **Analysis** panel in the UI (`frontend/src/components/analysis/AnalysisPanel.tsx`) currently displays placeholder sections awaiting Milestone F4 integration.

---

## Architecture & Data Flow

```mermaid
flowchart TD
    A["User input (equations, x-interval, sampling)"] --> B["React equation editor & syntax/interval validators"]
    B --> C["API client (graphApi.ts with AbortController)"]
    C -->|"POST /api/v1/graph"| D["FastAPI (Pydantic validation & CORSMiddleware)"]
    D --> E["AST validation and restricted evaluation"]
    E --> F["SymPy domain/discontinuity analysis & coordinate generation"]
    F --> G["JSON response (coordinates, domain, discontinuities)"]
    G --> H["Plotly transformation (gap splitting & y-range framing)"]
    H --> I["Interactive Plotly.js graph"]
```

---

## Technology Stack

| Area | Stack | Purpose |
| --- | --- | --- |
| **Frontend UI** | React `19.3`, TypeScript `~7.0`, Vite `8.4` | Component architecture, strict typing, bundling & dev proxy |
| **Styling & Icons** | Tailwind CSS `4.3`, Lucide React | Workspace layout, light/dark themes, scientific icons |
| **Math Typography** | KaTeX `0.19` | Mathematical labels (`y =`, axis symbols, interval badges) |
| **Graphing** | Plotly.js (`plotly.js-dist-min` `4.3`) | Interactive Cartesian plotting, zoom/pan, hover readouts |
| **Backend API** | Python `3.12.10`, FastAPI `0.167`, Pydantic `2.14`, Uvicorn `0.56` | HTTP API, request validation, CORS, ASGI serving |
| **Math Engine** | SymPy `1.14`, NumPy `2.5`, SciPy `1.18` | Symbolic domain/limit analysis and numerical computation |
| **Testing & Linting** | `pytest` `9.2`, `httpx2` `2.18`, Node `node:test`, `oxlint` `1.94` | Backend API/engine tests, frontend unit tests, static linting |

---

## Supported Mathematical Syntax

Validated consistently by both `frontend/src/validation/expressionValidator.ts` and `backend/engine/equation_engine.py`:

| Category | Supported Syntax | Notes |
| --- | --- | --- |
| **Variable & Assignment** | `x`, optional leading `y =` or `Y =` | Lowercase `x` only |
| **Constants** | `pi`, `e` | Lowercase only |
| **Numbers** | Integers, decimals (`3.14`, `.5`), scientific notation (`1e-5`, `1E-5`) | Decimal literals only |
| **Binary Operators** | `+`, `-`, `*`, `/`, `^`, `**`, `%` | Both `^` and `**` map to exponentiation |
| **Unary Operators** | `+`, `-` | e.g. `-x^2`, `x^-2` |
| **Functions (1 argument)** | `sin`, `cos`, `tan`, `exp`, `log`, `sqrt`, `abs` | Must use parentheses, e.g. `sin(x)` |
| **Implicit Multiplication** | `2x`, `3(x+1)`, `x(x+1)`, `(x+1)x`, `(x+1)(x-2)` | Explicit `*` is required before functions and constants (e.g. `2*sin(x)`, `2*pi`) |

---

## API Reference

### `GET /`
Returns basic service status (`200 OK`):

```json
{
  "project": "GraphMind",
  "message": "Mathematical Engine is running!",
  "status": "online"
}
```

### `GET /health`
Lightweight unauthenticated health check for deployment probes (`200 OK`):

```json
{
  "status": "ok"
}
```

### `POST /api/v1/graph`
Evaluates an equation over `[x_min, x_max]` and returns sampled coordinates alongside symbolic domain and discontinuity analysis.

**Request Body (`GraphRequest`):**

| Field | Type | Default | Constraints |
| --- | --- | --- | --- |
| `equation` | `string` | _required_ | `1–500` chars, non-blank |
| `x_min` | `number` | `-10` | Finite, `< x_max` |
| `x_max` | `number` | `10` | Finite, `> x_min` |
| `samples` | `integer` | `500` | `2–10000` |
| `adaptive` | `boolean` | `false` | Enables adaptive subdivision |

**Example Request:**

```json
{
  "equation": "1/x",
  "x_min": -10,
  "x_max": 10,
  "samples": 3,
  "adaptive": false
}
```

**Example Response (`200 OK`):**

```json
{
  "success": true,
  "equation": "1/x",
  "adaptive": false,
  "total_points": 3,
  "coordinates": [
    { "x": -10.0, "y": -0.1 },
    { "x": 0.0, "y": null },
    { "x": 10.0, "y": 0.1 }
  ],
  "interval": {
    "x_min": -10.0,
    "x_max": 10.0
  },
  "domain": {
    "status": "success",
    "equation": "1/x",
    "domain": {
      "type": "union",
      "components": [
        { "type": "interval", "start": "-oo", "end": 0, "left_included": false, "right_included": false },
        { "type": "interval", "start": 0, "end": "oo", "left_included": false, "right_included": false }
      ]
    },
    "boundaries": [{ "value": 0, "included": false }]
  },
  "discontinuities": [
    { "x": 0.0, "type": "vertical_asymptote" }
  ]
}
```

**Error Responses:**
- `400 Bad Request`: Invalid mathematical syntax or engine `ValueError` (`{ "detail": "..." }`).
- `422 Unprocessable Entity`: Request schema validation failure (blank/oversized equation, non-finite or inverted interval, `samples` out of range).
- `500 Internal Server Error`: Safe generic JSON `{ "detail": "Internal server error while processing graph request" }` with details logged server-side.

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
│   │   ├── __init__.py
│   │   ├── domain_analyzer.py
│   │   └── equation_engine.py
│   └── tests/
│       ├── test_api.py
│       ├── test_discontinuity_limits.py
│       ├── test_domain_analyzer.py
│       ├── test_domain_aware_discontinuities.py
│       ├── test_equation_engine.py
│       ├── test_symbolic_singularities.py
│       └── test_unified_analysis.py
└── frontend/
    ├── .env.example
    ├── .gitignore
    ├── .oxlintrc.json
    ├── index.html
    ├── package.json
    ├── package-lock.json
    ├── tsconfig.json
    ├── tsconfig.app.json
    ├── tsconfig.node.json
    ├── tsconfig.test.json
    ├── vite.config.ts
    ├── public/
    │   ├── favicon.svg
    │   └── icons.svg
    ├── src/
    │   ├── App.tsx
    │   ├── index.css
    │   ├── main.tsx
    │   ├── vite-env.d.ts
    │   ├── components/
    │   │   ├── analysis/
    │   │   ├── common/
    │   │   ├── equation/
    │   │   ├── graph/
    │   │   └── layout/
    │   ├── hooks/
    │   ├── services/
    │   ├── types/
    │   ├── utils/
    │   └── validation/
    └── tests/
        ├── expressionValidator.test.ts
        ├── graphApi.test.ts
        └── plotlyTransform.test.ts
```

---

## Local Setup

### Prerequisites
- **Python:** `3.12.10` (see `backend/.python-version`)
- **Node.js:** `>=22.12.0` (required by Vite 8 and declared in `frontend/package.json`)

### 1. Backend Setup

**Windows (PowerShell):**

```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
uvicorn main:app --reload --port 8000
```

**macOS / Linux:**

```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements-dev.txt
uvicorn main:app --reload --port 8000
```

> For production runtime only (without `pytest`/`httpx2`), install `pip install -r requirements.txt`.

### 2. Frontend Setup

In a separate terminal:

```powershell
cd frontend
npm install
npm run dev
```

By default in local development (`npm run dev`), leaving `VITE_API_BASE_URL` unset routes `/api/*` requests through Vite's proxy (`frontend/vite.config.ts`) to `http://127.0.0.1:8000`. In production on Vercel, leaving `VITE_API_BASE_URL` unset routes `/api/*` and `/health` same-origin through `frontend/vercel.json` rewrites. To target a different backend explicitly (optional locally and in production), create `frontend/.env` from `frontend/.env.example`:

```env
VITE_API_BASE_URL=http://127.0.0.1:8000
```

---

## Testing, Linting & Production Build

### Backend Tests (96 tests)

From `backend/` with the virtual environment activated:

```powershell
pytest -v
```

Or without activating (Windows PowerShell):

```powershell
Set-Location backend
.\venv\Scripts\python.exe -m pytest -v
```

### Frontend Unit Tests, Linting & Build

From `frontend/`:

```powershell
# Run frontend unit tests (57 tests via Node's built-in test runner)
node --test tests\expressionValidator.test.ts tests\plotlyTransform.test.ts tests\graphApi.test.ts

# Run static linter (oxlint)
npm run lint

# Typecheck (tsc -b) and build production bundle (dist/)
npm run build
```

*(On macOS/Linux, replace `\` with `/` in the `node --test` paths.)*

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
  - `VITE_API_BASE_URL` _(optional)_ — Public HTTPS URL of an alternate Render backend (no trailing slash, path, query, or hash), useful for a staging Preview backend. When unset, the frontend uses relative same-origin paths.
- **Render (`backend`)**:
  - `PYTHON_VERSION` — `3.12.10`
  - `CORS_ORIGINS` — Comma-separated allowed frontend origins (e.g. `https://graphmind-public.vercel.app`)
  - `CORS_ORIGIN_REGEX` _(optional)_ — Regex matching Vercel preview/branch origins if preview deployments need API access

---

## Current Limitations

- **Frontend Analysis panel is a placeholder:** The backend computes and returns `domain` and `discontinuities`, but the right-hand UI panel (`AnalysisPanel.tsx`) and plot markers for holes/asymptotes are not wired yet.
- **Render free-tier cold starts:** After periods of inactivity, the first request to the Render backend may experience a cold-start delay (30+ seconds) or temporary `502`/`503` gateway responses while the service wakes.
- **Implicit multiplication scope:** `2x` and `3(x+1)` are supported, whereas constants and named functions require explicit `*` (e.g. `2*sin(x)` and `2*pi`).
- **Single-equation API requests:** `/api/v1/graph` evaluates one equation per request; multi-equation workspaces issue parallel requests from the frontend.
- **No license file:** No `LICENSE` file is currently present in the repository.

---

## Future Roadmap

Planned next steps building on the existing F1–F3 foundation:

- **F4 — Analysis Panel & Visual Markers:** Display structured real-domain intervals, boundaries, discontinuity classifications, and limits in the right-hand Analysis panel, and render visual markers (such as open-circle markers at removable discontinuities and asymptote guides) on the Plotly canvas.
- **Extended Mathematical & Workspace Features:** Expanded function/expression support, richer coordinate inspection, and saved/shareable graph states.

---

## Author & Links

- **Author:** Debangan Bera ([@deba710](https://github.com/deba710))
- **Repository:** https://github.com/deba710/GraphMind
- **Live Frontend:** https://graphmind-public.vercel.app/
- **Backend API:** https://graphmind-u5h7.onrender.com/
