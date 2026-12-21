import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import type { ImplicitResponsePayload } from '../src/services/graphTypes.ts'
import type { ImplicitBounds, ImplicitPlotState } from '../src/types/workspace.ts'
import {
  clearStaleImplicitError,
  INITIAL_IMPLICIT_PLOT_STATE,
  isImplicitAnalysisStale,
  transitionImplicitFailure,
  transitionImplicitLoading,
  transitionImplicitSuccess,
} from '../src/utils/implicitState.ts'

const FRONTEND_DIR = path.resolve(import.meta.dirname, '..')
const USE_IMPLICIT_PLOT_SRC = fs.readFileSync(
  path.join(FRONTEND_DIR, 'src', 'hooks', 'useImplicitPlot.ts'),
  'utf8',
)
const IMPLICIT_EDITOR_SRC = fs.readFileSync(
  path.join(
    FRONTEND_DIR,
    'src',
    'components',
    'equation',
    'ImplicitEditor.tsx',
  ),
  'utf8',
)
const EQUATION_PANEL_SRC = fs.readFileSync(
  path.join(
    FRONTEND_DIR,
    'src',
    'components',
    'equation',
    'EquationPanel.tsx',
  ),
  'utf8',
)
const USE_WORKSPACE_STATE_SRC = fs.readFileSync(
  path.join(FRONTEND_DIR, 'src', 'hooks', 'useWorkspaceState.ts'),
  'utf8',
)

const SAMPLE_BOUNDS: ImplicitBounds = {
  xMin: -10,
  xMax: 10,
  yMin: -10,
  yMax: 10,
}

const SAMPLE_RESPONSE: ImplicitResponsePayload = {
  success: true,
  expression: 'x^2+y^2=25',
  normalized_equation: '(x^2+y^2) - (25) = 0',
  bounds: { x_min: -10, x_max: 10, y_min: -10, y_max: 10 },
  resolution: 150,
  polylines: [
    [
      [5, 0],
      [0, 5],
      [-5, 0],
      [0, -5],
      [5, 0],
    ],
  ],
  total_segments: 4,
  total_points: 5,
  metadata: {
    method: 'marching_squares',
    grid_evaluations: 22500,
    refinement_evaluations: 32,
    evaluations_used: 22532,
    max_evaluations: 250000,
    max_refinement_evaluations: 50000,
    max_segments: 50000,
    max_points: 100000,
    max_resolution: 400,
    is_complete: true,
    budget_exhausted: false,
    rejected_candidates: 0,
    stop_reasons: [],
  },
}

describe('implicit plot state transitions and staleness', () => {
  it('preserves previous successful plot on loading and failure', () => {
    const ok: ImplicitPlotState = transitionImplicitSuccess(
      SAMPLE_RESPONSE,
      'x^2+y^2=25',
      SAMPLE_BOUNDS,
      150,
    )
    const loading = transitionImplicitLoading(ok)
    assert.equal(loading.status, 'loading')
    assert.equal(loading.data, SAMPLE_RESPONSE)

    const failed = transitionImplicitFailure(loading, 'Network error', true)
    assert.equal(failed.status, 'error')
    assert.equal(failed.data, SAMPLE_RESPONSE)
    assert.equal(failed.error, 'Network error')
    assert.equal(failed.retryable, true)
    assert.equal(failed.plottedExpression, 'x^2+y^2=25')

    const cleared = clearStaleImplicitError(failed, false)
    assert.equal(cleared.status, 'success')
    assert.equal(cleared.error, null)
    assert.equal(cleared.data, SAMPLE_RESPONSE)

    const clearedNoData = clearStaleImplicitError(
      transitionImplicitFailure(INITIAL_IMPLICIT_PLOT_STATE, 'Bad', false),
      false,
    )
    assert.equal(clearedNoData.status, 'idle')
  })

  it('detects staleness on expression, bounds, or resolution changes', () => {
    const ok = transitionImplicitSuccess(
      SAMPLE_RESPONSE,
      'x^2+y^2=25',
      SAMPLE_BOUNDS,
      150,
    )
    assert.equal(
      isImplicitAnalysisStale({
        plotState: ok,
        expression: 'x^2+y^2=25',
        bounds: SAMPLE_BOUNDS,
        isXIntervalValid: true,
        isYIntervalValid: true,
        resolution: 150,
      }),
      false,
    )
    assert.equal(
      isImplicitAnalysisStale({
        plotState: ok,
        expression: 'x^2-y^2=4',
        bounds: SAMPLE_BOUNDS,
        isXIntervalValid: true,
        isYIntervalValid: true,
        resolution: 150,
      }),
      true,
    )
    assert.equal(
      isImplicitAnalysisStale({
        plotState: ok,
        expression: 'x^2+y^2=25',
        bounds: { ...SAMPLE_BOUNDS, yMax: 20 },
        isXIntervalValid: true,
        isYIntervalValid: true,
        resolution: 150,
      }),
      true,
    )
    assert.equal(
      isImplicitAnalysisStale({
        plotState: ok,
        expression: 'x^2+y^2=25',
        bounds: SAMPLE_BOUNDS,
        isXIntervalValid: true,
        isYIntervalValid: true,
        resolution: 200,
      }),
      true,
    )
  })
})

describe('implicit lifecycle, mode switching, and UI integration guards', () => {
  it('implements AbortController cancellation, generation guard, debounce, and cleanup in useImplicitPlot', () => {
    assert.ok(USE_IMPLICIT_PLOT_SRC.includes('new AbortController()'))
    assert.ok(USE_IMPLICIT_PLOT_SRC.includes('generation !== generationRef.current'))
    assert.ok(USE_IMPLICIT_PLOT_SRC.includes('AUTO_REPLOT_DEBOUNCE_MS = 400'))
    assert.ok(USE_IMPLICIT_PLOT_SRC.includes('if (abortControllerRef.current === controller)'))
    assert.ok(USE_IMPLICIT_PLOT_SRC.includes('fetchImplicitGraph'))
  })

  it('wires Implicit mode selector, X/Y bounds, and 2-400 resolution control in EquationPanel and workspace', () => {
    assert.ok(EQUATION_PANEL_SRC.includes("onChangeGraphMode('implicit')"))
    assert.ok(EQUATION_PANEL_SRC.includes('min={2}'))
    assert.ok(EQUATION_PANEL_SRC.includes('max={400}'))
    assert.ok(EQUATION_PANEL_SRC.includes('ImplicitEditor'))
    assert.ok(IMPLICIT_EDITOR_SRC.includes('aria-invalid={isSyntaxInvalid}'))
    assert.ok(IMPLICIT_EDITOR_SRC.includes('role="alert"'))
    assert.ok(USE_WORKSPACE_STATE_SRC.includes("graphMode === 'implicit'"))
    assert.ok(USE_WORKSPACE_STATE_SRC.includes('Math.min(400, Math.max(2'))
  })
})
