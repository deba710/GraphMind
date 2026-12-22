import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import type { InequalityResponsePayload } from '../src/services/graphTypes.ts'
import type { ImplicitBounds, InequalityPlotState } from '../src/types/workspace.ts'
import {
  clearStaleInequalityError,
  INITIAL_INEQUALITY_PLOT_STATE,
  isInequalityAnalysisStale,
  transitionInequalityFailure,
  transitionInequalityLoading,
  transitionInequalitySuccess,
} from '../src/utils/inequalityState.ts'

const FRONTEND_DIR = path.resolve(import.meta.dirname, '..')
const USE_INEQUALITY_PLOT_SRC = fs.readFileSync(
  path.join(FRONTEND_DIR, 'src', 'hooks', 'useInequalityPlot.ts'),
  'utf8',
)
const USE_WORKSPACE_STATE_SRC = fs.readFileSync(
  path.join(FRONTEND_DIR, 'src', 'hooks', 'useWorkspaceState.ts'),
  'utf8',
)

const SAMPLE_EXPRESSIONS = ['y > x^2', 'y <= 2x + 1']
const SAMPLE_BOUNDS: ImplicitBounds = {
  xMin: -10,
  xMax: 10,
  yMin: -10,
  yMax: 10,
}

const SAMPLE_RESPONSE: InequalityResponsePayload = {
  success: true,
  expressions: SAMPLE_EXPRESSIONS,
  kind: 'compound',
  bounds: { x_min: -10, x_max: 10, y_min: -10, y_max: 10 },
  resolution: 120,
  strict: null,
  region_grid: {
    x: [-5, 5],
    y: [-5, 5],
    mask: [
      [0, 1],
      [1, 0],
    ],
  },
  boundaries: [
    {
      expression: 'y > x^2',
      boundary_kind: 'zero_level',
      strict: true,
      included: false,
      polylines: [
        [
          [-1, 1],
          [0, 0],
          [1, 1],
        ],
      ],
    },
  ],
  domain_exclusions: [],
  explicit_branches: null,
  metadata: {
    is_complete: true,
    budget_exhausted: false,
    evaluations_used: 14400,
    max_evaluations: 250000,
    rejected_candidates: 0,
    uncertain_boundaries: 0,
    uncertain_domain_boundaries: 0,
    stop_reasons: [],
  },
}

describe('inequality plot state transitions and staleness', () => {
  it('preserves previous successful plot and snapshots on loading and failure', () => {
    const ok: InequalityPlotState = transitionInequalitySuccess(
      SAMPLE_RESPONSE,
      SAMPLE_EXPRESSIONS,
      SAMPLE_BOUNDS,
      120,
    )
    assert.equal(ok.status, 'success')
    assert.equal(ok.data, SAMPLE_RESPONSE)
    assert.deepEqual(ok.plottedExpressions, SAMPLE_EXPRESSIONS)
    assert.equal(ok.plottedResolution, 120)

    const loading = transitionInequalityLoading(ok)
    assert.equal(loading.status, 'loading')
    assert.equal(loading.data, SAMPLE_RESPONSE)
    assert.equal(loading.error, null)

    const failed = transitionInequalityFailure(loading, 'Timeout', true)
    assert.equal(failed.status, 'error')
    assert.equal(failed.data, SAMPLE_RESPONSE)
    assert.equal(failed.error, 'Timeout')
    assert.equal(failed.retryable, true)
    assert.equal(failed.plottedResolution, 120)

    const initialFail = transitionInequalityFailure(
      INITIAL_INEQUALITY_PLOT_STATE,
      'Invalid syntax',
      false,
    )
    assert.equal(initialFail.data, null)
    assert.equal(initialFail.retryable, false)
  })

  it('clears stale execution error when inputs become invalid while retaining valid data', () => {
    const ok = transitionInequalitySuccess(
      SAMPLE_RESPONSE,
      SAMPLE_EXPRESSIONS,
      SAMPLE_BOUNDS,
      120,
    )
    const errWithData = transitionInequalityFailure(ok, 'Server 500', true)
    const clearedWithData = clearStaleInequalityError(errWithData, false)
    assert.equal(clearedWithData.status, 'success')
    assert.equal(clearedWithData.data, SAMPLE_RESPONSE)
    assert.equal(clearedWithData.error, null)

    const errNoData = transitionInequalityFailure(
      INITIAL_INEQUALITY_PLOT_STATE,
      'Server 500',
      false,
    )
    const clearedNoData = clearStaleInequalityError(errNoData, false)
    assert.equal(clearedNoData.status, 'idle')
    assert.equal(clearedNoData.error, null)
  })

  it('detects stale analysis when expressions, bounds, or resolution change', () => {
    const ok = transitionInequalitySuccess(
      SAMPLE_RESPONSE,
      SAMPLE_EXPRESSIONS,
      SAMPLE_BOUNDS,
      120,
    )
    assert.equal(
      isInequalityAnalysisStale({
        plotState: ok,
        expressions: SAMPLE_EXPRESSIONS,
        bounds: SAMPLE_BOUNDS,
        resolution: 120,
      }),
      false,
    )
    assert.equal(
      isInequalityAnalysisStale({
        plotState: ok,
        expressions: ['y > x^2'],
        bounds: SAMPLE_BOUNDS,
        resolution: 120,
      }),
      true,
    )
    assert.equal(
      isInequalityAnalysisStale({
        plotState: ok,
        expressions: SAMPLE_EXPRESSIONS,
        bounds: { ...SAMPLE_BOUNDS, yMax: 20 },
        resolution: 120,
      }),
      true,
    )
    assert.equal(
      isInequalityAnalysisStale({
        plotState: ok,
        expressions: SAMPLE_EXPRESSIONS,
        bounds: SAMPLE_BOUNDS,
        resolution: 160,
      }),
      true,
    )
  })
})

describe('useInequalityPlot and useWorkspaceState contracts', () => {
  it('implements AbortController cancellation, generation guards, 400ms debounce, and mode deactivation reset', () => {
    assert.match(USE_INEQUALITY_PLOT_SRC, /new AbortController\(\)/)
    assert.match(USE_INEQUALITY_PLOT_SRC, /generationRef\.current/)
    assert.match(USE_INEQUALITY_PLOT_SRC, /AUTO_REPLOT_DEBOUNCE_MS = 400/)
    assert.match(
      USE_INEQUALITY_PLOT_SRC,
      /if \(abortControllerRef\.current === controller\)/,
    )
    assert.match(USE_INEQUALITY_PLOT_SRC, /!isActive && plotState\.status === 'loading'/)
  })

  it('wires inequality state, separate 20..200 resolution, validation, reset, and mode isolation into useWorkspaceState', () => {
    assert.match(USE_WORKSPACE_STATE_SRC, /useInequalityPlot\(/)
    assert.match(USE_WORKSPACE_STATE_SRC, /DEFAULT_INEQUALITY_RESOLUTION/)
    assert.match(USE_WORKSPACE_STATE_SRC, /MIN_INEQUALITY_RESOLUTION/)
    assert.match(USE_WORKSPACE_STATE_SRC, /MAX_INEQUALITY_RESOLUTION/)
    assert.match(USE_WORKSPACE_STATE_SRC, /inequalityPlot\.resetPlot\(\)/)
    assert.match(USE_WORKSPACE_STATE_SRC, /isActive: graphMode === 'inequality'/)
  })
})
