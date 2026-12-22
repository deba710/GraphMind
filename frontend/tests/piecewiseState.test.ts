import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import type { PiecewiseResponsePayload } from '../src/services/graphTypes.ts'
import type { PiecewisePlotState } from '../src/types/workspace.ts'
import {
  clearStalePiecewiseError,
  INITIAL_PIECEWISE_PLOT_STATE,
  isPiecewiseAnalysisStale,
  transitionPiecewiseFailure,
  transitionPiecewiseLoading,
  transitionPiecewiseSuccess,
} from '../src/utils/piecewiseState.ts'

const FRONTEND_DIR = path.resolve(import.meta.dirname, '..')
const USE_PIECEWISE_PLOT_SRC = fs.readFileSync(
  path.join(FRONTEND_DIR, 'src', 'hooks', 'usePiecewisePlot.ts'),
  'utf8',
)
const USE_WORKSPACE_STATE_SRC = fs.readFileSync(
  path.join(FRONTEND_DIR, 'src', 'hooks', 'useWorkspaceState.ts'),
  'utf8',
)

const SAMPLE_PIECES = [
  { expression: 'x^2', condition: 'x < 0' },
  { expression: '2x + 1', condition: 'x >= 0' },
]

const SAMPLE_INTERVAL = { xMin: -10, xMax: 10 }
const SAMPLE_SAMPLING = { points: 500, adaptive: false }

const SAMPLE_RESPONSE: PiecewiseResponsePayload = {
  success: true,
  interval: { x_min: -10, x_max: 10 },
  pieces: [
    {
      expression: 'x^2',
      condition: 'x < 0',
      clipped_interval: {
        start: -10,
        end: 0,
        left_included: false,
        right_included: false,
      },
      coordinates: [
        { x: -10, y: 100 },
        { x: 0, y: 0 },
      ],
      endpoints: [{ x: 0, y: 0, included: false, kind: 'open' }],
      unrepresented_endpoints: [],
      discontinuities: [],
      is_complete: true,
    },
    {
      expression: '2x + 1',
      condition: 'x >= 0',
      clipped_interval: {
        start: 0,
        end: 10,
        left_included: true,
        right_included: false,
      },
      coordinates: [
        { x: 0, y: 1 },
        { x: 10, y: 21 },
      ],
      endpoints: [{ x: 0, y: 1, included: true, kind: 'closed' }],
      unrepresented_endpoints: [],
      discontinuities: [],
      is_complete: true,
    },
  ],
  total_points: 4,
  metadata: {
    is_complete: true,
    piece_count: 2,
    point_budget_exhausted: false,
    max_total_points: 50000,
  },
}

describe('piecewise plot state transitions and staleness', () => {
  it('preserves previous successful plot and snapshots on loading and failure', () => {
    const ok: PiecewisePlotState = transitionPiecewiseSuccess(
      SAMPLE_RESPONSE,
      SAMPLE_PIECES,
      SAMPLE_INTERVAL,
      SAMPLE_SAMPLING,
    )
    assert.equal(ok.status, 'success')
    assert.equal(ok.data, SAMPLE_RESPONSE)
    assert.deepEqual(ok.plottedPieces, SAMPLE_PIECES)

    const loading = transitionPiecewiseLoading(ok)
    assert.equal(loading.status, 'loading')
    assert.equal(loading.data, SAMPLE_RESPONSE)
    assert.equal(loading.error, null)
    assert.deepEqual(loading.plottedPieces, SAMPLE_PIECES)

    const failed = transitionPiecewiseFailure(
      loading,
      'Overlapping intervals',
      false,
    )
    assert.equal(failed.status, 'error')
    assert.equal(failed.data, SAMPLE_RESPONSE)
    assert.equal(failed.error, 'Overlapping intervals')
    assert.equal(failed.retryable, false)
    assert.deepEqual(failed.plottedSampling, SAMPLE_SAMPLING)

    const initialFail = transitionPiecewiseFailure(
      INITIAL_PIECEWISE_PLOT_STATE,
      'Network error',
      true,
    )
    assert.equal(initialFail.data, null)
    assert.equal(initialFail.retryable, true)
  })

  it('clears stale execution error when inputs become invalid while retaining valid data', () => {
    const ok = transitionPiecewiseSuccess(
      SAMPLE_RESPONSE,
      SAMPLE_PIECES,
      SAMPLE_INTERVAL,
      SAMPLE_SAMPLING,
    )
    const errWithData = transitionPiecewiseFailure(ok, 'Server 500', true)
    const clearedWithData = clearStalePiecewiseError(errWithData, false)
    assert.equal(clearedWithData.status, 'success')
    assert.equal(clearedWithData.data, SAMPLE_RESPONSE)
    assert.equal(clearedWithData.error, null)

    const errNoData = transitionPiecewiseFailure(
      INITIAL_PIECEWISE_PLOT_STATE,
      'Server 500',
      false,
    )
    const clearedNoData = clearStalePiecewiseError(errNoData, false)
    assert.equal(clearedNoData.status, 'idle')
    assert.equal(clearedNoData.error, null)
  })

  it('detects stale analysis when branches, interval, or sampling change', () => {
    const ok = transitionPiecewiseSuccess(
      SAMPLE_RESPONSE,
      SAMPLE_PIECES,
      SAMPLE_INTERVAL,
      SAMPLE_SAMPLING,
    )
    assert.equal(
      isPiecewiseAnalysisStale({
        plotState: ok,
        pieces: SAMPLE_PIECES,
        interval: SAMPLE_INTERVAL,
        sampling: SAMPLE_SAMPLING,
      }),
      false,
    )
    assert.equal(
      isPiecewiseAnalysisStale({
        plotState: ok,
        pieces: [{ expression: 'x', condition: 'x < 0' }],
        interval: SAMPLE_INTERVAL,
        sampling: SAMPLE_SAMPLING,
      }),
      true,
    )
    assert.equal(
      isPiecewiseAnalysisStale({
        plotState: ok,
        pieces: SAMPLE_PIECES,
        interval: { xMin: -5, xMax: 5 },
        sampling: SAMPLE_SAMPLING,
      }),
      true,
    )
    assert.equal(
      isPiecewiseAnalysisStale({
        plotState: ok,
        pieces: SAMPLE_PIECES,
        interval: SAMPLE_INTERVAL,
        sampling: { points: 500, adaptive: true },
      }),
      true,
    )
  })
})

describe('usePiecewisePlot and useWorkspaceState contracts', () => {
  it('implements AbortController cancellation, generation guards, 400ms debounce, and mode deactivation reset', () => {
    assert.match(USE_PIECEWISE_PLOT_SRC, /new AbortController\(\)/)
    assert.match(USE_PIECEWISE_PLOT_SRC, /generationRef\.current/)
    assert.match(USE_PIECEWISE_PLOT_SRC, /AUTO_REPLOT_DEBOUNCE_MS = 400/)
    assert.match(
      USE_PIECEWISE_PLOT_SRC,
      /if \(abortControllerRef\.current === controller\)/,
    )
    assert.match(USE_PIECEWISE_PLOT_SRC, /!isActive && plotState\.status === 'loading'/)
  })

  it('wires piecewise state, validation, reset, and mode isolation into useWorkspaceState', () => {
    assert.match(USE_WORKSPACE_STATE_SRC, /usePiecewisePlot\(/)
    assert.match(USE_WORKSPACE_STATE_SRC, /validatePiecewiseBranches\(/)
    assert.match(USE_WORKSPACE_STATE_SRC, /MAX_PIECEWISE_BRANCHES/)
    assert.match(USE_WORKSPACE_STATE_SRC, /piecewisePlot\.resetPlot\(\)/)
    assert.match(USE_WORKSPACE_STATE_SRC, /isActive: graphMode === 'piecewise'/)
  })
})
