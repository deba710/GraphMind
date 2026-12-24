import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import type { PolarResponsePayload } from '../src/services/graphTypes.ts'
import type { PolarPlotState } from '../src/types/workspace.ts'
import {
  clearStalePolarError,
  INITIAL_POLAR_PLOT_STATE,
  isPolarAnalysisStale,
  transitionPolarFailure,
  transitionPolarLoading,
  transitionPolarSuccess,
} from '../src/utils/polarState.ts'

const FRONTEND_DIR = path.resolve(import.meta.dirname, '..')
const USE_POLAR_PLOT_SRC = fs.readFileSync(
  path.join(FRONTEND_DIR, 'src', 'hooks', 'usePolarPlot.ts'),
  'utf8',
)
const USE_WORKSPACE_STATE_SRC = fs.readFileSync(
  path.join(FRONTEND_DIR, 'src', 'hooks', 'useWorkspaceState.ts'),
  'utf8',
)

function makePolarResponse(
  overrides?: Partial<PolarResponsePayload>,
): PolarResponsePayload {
  return {
    success: true,
    r_expression: 'r = 2*cos(theta)',
    adaptive: false,
    total_points: 2,
    coordinates: [
      { theta: 0, r: 2, x: 2, y: 0 },
      { theta: Math.PI, r: -2, x: 2, y: 0 },
    ],
    interval: { theta_min: 0, theta_max: 2 * Math.PI },
    domain: {
      status: 'success',
      equation: '2*cos(theta)',
      domain: { type: 'all_reals' },
      boundaries: [],
    },
    theta_discontinuities: [],
    theta_discontinuity_analysis: {
      status: 'complete',
      is_complete: true,
      truncated: false,
      failed: false,
      max_candidates: 200,
    },
    sampling_metadata: {
      sampling_method: 'uniform',
      evaluations_used: 2,
      max_evaluations: 150000,
      max_depth_reached: 0,
      max_depth: 10,
      coordinate_count: 2,
      max_coordinates: 50000,
      is_complete: true,
      budget_exhausted: false,
      evaluation_budget_exhausted: false,
      coordinate_budget_exhausted: false,
      depth_limit_reached: false,
      stop_reasons: [],
    },
    ...overrides,
  }
}

describe('polarState transitions & retention', () => {
  it('preserves previous successful data and snapshots on loading and failure', () => {
    const initial = INITIAL_POLAR_PLOT_STATE
    assert.equal(initial.status, 'idle')
    assert.equal(initial.data, null)

    const response = makePolarResponse()
    const successState = transitionPolarSuccess(
      response,
      ' r = 2*cos(theta) ',
      { points: 500, adaptive: false },
    )
    assert.equal(successState.status, 'success')
    assert.equal(successState.data, response)
    assert.equal(successState.plottedExpression, 'r = 2*cos(theta)')
    assert.deepEqual(successState.plottedSampling, {
      points: 500,
      adaptive: false,
    })

    const loadingState = transitionPolarLoading(successState)
    assert.equal(loadingState.status, 'loading')
    assert.equal(loadingState.data, response)
    assert.equal(loadingState.plottedExpression, 'r = 2*cos(theta)')
    assert.deepEqual(loadingState.plottedSampling, {
      points: 500,
      adaptive: false,
    })

    const failedState = transitionPolarFailure(
      loadingState,
      'Network timeout',
      true,
    )
    assert.equal(failedState.status, 'error')
    assert.equal(failedState.data, response)
    assert.equal(failedState.error, 'Network timeout')
    assert.equal(failedState.retryable, true)
    assert.equal(failedState.plottedExpression, 'r = 2*cos(theta)')
    assert.deepEqual(failedState.plottedSampling, {
      points: 500,
      adaptive: false,
    })
  })

  it('clears stale errors when inputs become empty or invalid while preserving valid data', () => {
    const response = makePolarResponse()
    const erroredWithData: PolarPlotState = {
      status: 'error',
      data: response,
      error: 'Failed',
      retryable: true,
      plottedExpression: 'r = 2*cos(theta)',
      plottedSampling: { points: 500, adaptive: false },
    }

    assert.equal(clearStalePolarError(erroredWithData, true), erroredWithData)

    const cleared = clearStalePolarError(erroredWithData, false)
    assert.equal(cleared.status, 'success')
    assert.equal(cleared.data, response)
    assert.equal(cleared.error, null)
    assert.equal(cleared.retryable, false)

    const erroredWithoutData: PolarPlotState = {
      ...INITIAL_POLAR_PLOT_STATE,
      status: 'error',
      error: 'Failed',
      retryable: false,
    }
    const clearedIdle = clearStalePolarError(erroredWithoutData, false)
    assert.equal(clearedIdle.status, 'idle')
    assert.equal(clearedIdle.data, null)
    assert.equal(clearedIdle.error, null)
  })
})

describe('isPolarAnalysisStale', () => {
  it('detects changes to expression, theta interval, sample count, and adaptive flag', () => {
    const response = makePolarResponse()
    const plotState = transitionPolarSuccess(response, 'r = 2*cos(theta)', {
      points: 500,
      adaptive: false,
    })

    assert.equal(
      isPolarAnalysisStale({
        plotState,
        rExpression: 'r = 2*cos(theta)',
        thetaInterval: { xMin: 0, xMax: 2 * Math.PI },
        isThetaIntervalValid: true,
        sampling: { points: 500, adaptive: false },
      }),
      false,
    )

    // Expression changed
    assert.equal(
      isPolarAnalysisStale({
        plotState,
        rExpression: 'r = 3*cos(theta)',
        thetaInterval: { xMin: 0, xMax: 2 * Math.PI },
        isThetaIntervalValid: true,
        sampling: { points: 500, adaptive: false },
      }),
      true,
    )

    // Theta interval changed or invalid
    assert.equal(
      isPolarAnalysisStale({
        plotState,
        rExpression: 'r = 2*cos(theta)',
        thetaInterval: { xMin: 0, xMax: 4 * Math.PI },
        isThetaIntervalValid: true,
        sampling: { points: 500, adaptive: false },
      }),
      true,
    )
    assert.equal(
      isPolarAnalysisStale({
        plotState,
        rExpression: 'r = 2*cos(theta)',
        thetaInterval: { xMin: 0, xMax: 2 * Math.PI },
        isThetaIntervalValid: false,
        sampling: { points: 500, adaptive: false },
      }),
      true,
    )

    // Sampling changed
    assert.equal(
      isPolarAnalysisStale({
        plotState,
        rExpression: 'r = 2*cos(theta)',
        thetaInterval: { xMin: 0, xMax: 2 * Math.PI },
        isThetaIntervalValid: true,
        sampling: { points: 1000, adaptive: false },
      }),
      true,
    )
    assert.equal(
      isPolarAnalysisStale({
        plotState,
        rExpression: 'r = 2*cos(theta)',
        thetaInterval: { xMin: 0, xMax: 2 * Math.PI },
        isThetaIntervalValid: true,
        sampling: { points: 500, adaptive: true },
      }),
      true,
    )
  })
})

describe('usePolarPlot & useWorkspaceState contracts', () => {
  it('implements AbortController cancellation, generation guards, 400ms debounce, and mode deactivation cleanup', () => {
    assert.match(USE_POLAR_PLOT_SRC, /fetchPolarGraph\(/)
    assert.match(USE_POLAR_PLOT_SRC, /AUTO_REPLOT_DEBOUNCE_MS\s*=\s*400/)
    assert.match(USE_POLAR_PLOT_SRC, /new AbortController\(\)/)
    assert.match(USE_POLAR_PLOT_SRC, /generation !== generationRef\.current/)
    assert.match(USE_POLAR_PLOT_SRC, /if \(!isActive\)/)
    assert.match(USE_POLAR_PLOT_SRC, /transitionPolarFailure\(/)
    assert.match(USE_POLAR_PLOT_SRC, /transitionPolarSuccess\(/)
    assert.match(USE_POLAR_PLOT_SRC, /clearStalePolarError\(/)
  })

  it('wires polar expression, theta interval [0, 2*pi], reset, and mode isolation into useWorkspaceState', () => {
    assert.match(USE_WORKSPACE_STATE_SRC, /usePolarPlot\(/)
    assert.match(USE_WORKSPACE_STATE_SRC, /isActive:\s*graphMode === 'polar'/)
    assert.match(USE_WORKSPACE_STATE_SRC, /defaultMin:\s*'0'/)
    assert.match(USE_WORKSPACE_STATE_SRC, /defaultMax:\s*String\(2 \* Math\.PI\)/)
    assert.match(USE_WORKSPACE_STATE_SRC, /polarPlot\.resetPlot\(\)/)
    assert.match(USE_WORKSPACE_STATE_SRC, /polarPlot\.plotNow\(\)/)
  })
})
