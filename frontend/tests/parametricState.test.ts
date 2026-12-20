import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import type { ParametricResponsePayload } from '../src/services/graphTypes.ts'
import type { ParametricPlotState } from '../src/types/workspace.ts'
import {
  clearStaleParametricError,
  INITIAL_PARAMETRIC_PLOT_STATE,
  isParametricAnalysisStale,
  transitionParametricFailure,
  transitionParametricLoading,
  transitionParametricSuccess,
} from '../src/utils/parametricState.ts'

const FRONTEND_DIR = path.resolve(import.meta.dirname, '..')
const PARAMETRIC_EDITOR_SRC = fs.readFileSync(
  path.join(
    FRONTEND_DIR,
    'src',
    'components',
    'equation',
    'ParametricEditor.tsx',
  ),
  'utf8',
)

function makeMockParametricData(
  overrides: Partial<ParametricResponsePayload> = {},
): ParametricResponsePayload {
  return {
    success: true,
    x_expression: 'cos(t)',
    y_expression: 'sin(t)',
    adaptive: false,
    total_points: 2,
    coordinates: [
      { t: 0, x: 1, y: 0 },
      { t: Math.PI, x: -1, y: 0 },
    ],
    interval: { t_min: 0, t_max: Math.PI },
    domain: {
      x_component_domain: {
        status: 'success',
        equation: 'cos(t)',
        domain: { type: 'all_reals' },
        boundaries: [],
      },
      y_component_domain: {
        status: 'success',
        equation: 'sin(t)',
        domain: { type: 'all_reals' },
        boundaries: [],
      },
      shared_parameter_domain: {
        status: 'success',
        equation: 'x(t)=cos(t), y(t)=sin(t)',
        domain: { type: 'all_reals' },
        boundaries: [],
      },
    },
    t_discontinuities: [],
    t_discontinuity_analysis: {
      status: 'complete',
      is_complete: true,
      truncated: false,
      failed: false,
      max_candidates: 2000,
    },
    sampling_metadata: {
      sampling_method: 'uniform',
      evaluations_used: 4,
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

describe('parametric state transitions & retention', () => {
  it('retains previous successful data, expressions, and sampling config after a subsequent failure', () => {
    const initialData = makeMockParametricData({ total_points: 505 })
    const successState = transitionParametricSuccess(
      initialData,
      'cos(t)',
      'sin(t)',
      { points: 500, adaptive: false },
    )

    const loadingNext = transitionParametricLoading(successState)
    assert.equal(loadingNext.status, 'loading')
    assert.equal(loadingNext.data, initialData)
    assert.deepEqual(loadingNext.plottedSampling, {
      points: 500,
      adaptive: false,
    })

    const failedNext = transitionParametricFailure(
      loadingNext,
      'Request timed out',
      true,
    )
    assert.equal(failedNext.status, 'error')
    assert.equal(failedNext.error, 'Request timed out')
    assert.equal(failedNext.retryable, true)
    assert.equal(failedNext.data, initialData)
    assert.equal(failedNext.plottedXExpression, 'cos(t)')
    assert.equal(failedNext.plottedYExpression, 'sin(t)')
    assert.deepEqual(failedNext.plottedSampling, {
      points: 500,
      adaptive: false,
    })
  })

  it('keeps initial failure state empty when no previous successful data exists', () => {
    const loadingInitial = transitionParametricLoading(
      INITIAL_PARAMETRIC_PLOT_STATE,
    )
    const failedInitial = transitionParametricFailure(
      loadingInitial,
      'Invalid equation syntax',
      false,
    )

    assert.deepEqual(failedInitial, {
      status: 'error',
      data: null,
      error: 'Invalid equation syntax',
      retryable: false,
      plottedXExpression: null,
      plottedYExpression: null,
      plottedSampling: null,
    })
  })

  it('replaces data and plotted sampling snapshot on a subsequent successful request and clears on reset', () => {
    const firstData = makeMockParametricData()
    const firstSuccess = transitionParametricSuccess(
      firstData,
      'cos(t)',
      'sin(t)',
      { points: 500, adaptive: false },
    )

    const secondData = makeMockParametricData({
      x_expression: 't',
      y_expression: 't^2',
      adaptive: true,
      total_points: 1200,
    })
    const secondSuccess = transitionParametricSuccess(
      secondData,
      't',
      't^2',
      { points: 800, adaptive: true },
    )

    assert.equal(secondSuccess.data, secondData)
    assert.equal(secondSuccess.plottedXExpression, 't')
    assert.equal(secondSuccess.plottedYExpression, 't^2')
    assert.deepEqual(secondSuccess.plottedSampling, {
      points: 800,
      adaptive: true,
    })
    assert.notEqual(secondSuccess.data, firstSuccess.data)

    assert.deepEqual(INITIAL_PARAMETRIC_PLOT_STATE, {
      status: 'idle',
      data: null,
      error: null,
      retryable: false,
      plottedXExpression: null,
      plottedYExpression: null,
      plottedSampling: null,
    })
  })
})

describe('isParametricAnalysisStale', () => {
  it('marks analysis outdated when only requested sample count or adaptive mode changes (without comparing total_points)', () => {
    // total_points=505 differs from requested points=500 (e.g. boundary/singularity points)
    const data = makeMockParametricData({ total_points: 505, adaptive: false })
    const plotState = transitionParametricSuccess(data, 'cos(t)', 'sin(t)', {
      points: 500,
      adaptive: false,
    })

    // Exact match -> not stale even though total_points (505) !== points (500)
    assert.equal(
      isParametricAnalysisStale({
        plotState,
        xExpression: 'cos(t)',
        yExpression: 'sin(t)',
        tInterval: { xMin: 0, xMax: Math.PI },
        isTIntervalValid: true,
        sampling: { points: 500, adaptive: false },
      }),
      false,
    )

    // Changing only requested sample count -> stale
    assert.equal(
      isParametricAnalysisStale({
        plotState,
        xExpression: 'cos(t)',
        yExpression: 'sin(t)',
        tInterval: { xMin: 0, xMax: Math.PI },
        isTIntervalValid: true,
        sampling: { points: 1000, adaptive: false },
      }),
      true,
    )

    // Changing only adaptive mode -> stale
    assert.equal(
      isParametricAnalysisStale({
        plotState,
        xExpression: 'cos(t)',
        yExpression: 'sin(t)',
        tInterval: { xMin: 0, xMax: Math.PI },
        isTIntervalValid: true,
        sampling: { points: 500, adaptive: true },
      }),
      true,
    )
  })
})

describe('clearStaleParametricError', () => {
  it('clears stale execution errors when x(t), y(t), or t interval becomes empty or invalid', () => {
    const failedState: ParametricPlotState = {
      status: 'error',
      data: null,
      error: 'Unable to reach the GraphMind backend.',
      retryable: true,
      plottedXExpression: null,
      plottedYExpression: null,
      plottedSampling: null,
    }

    const cleared = clearStaleParametricError(failedState, false)
    assert.deepEqual(cleared, INITIAL_PARAMETRIC_PLOT_STATE)
  })

  it('preserves active error state while inputs remain valid', () => {
    const failedState: ParametricPlotState = {
      status: 'error',
      data: null,
      error: 'Invalid equation syntax',
      retryable: false,
      plottedXExpression: null,
      plottedYExpression: null,
      plottedSampling: null,
    }

    assert.equal(clearStaleParametricError(failedState, true), failedState)
  })

  it('preserves existing valid plot data and sampling snapshot when inputs subsequently become invalid', () => {
    const successState: ParametricPlotState = {
      status: 'success',
      data: makeMockParametricData(),
      error: null,
      retryable: false,
      plottedXExpression: 'cos(t)',
      plottedYExpression: 'sin(t)',
      plottedSampling: { points: 500, adaptive: false },
    }

    assert.equal(clearStaleParametricError(successState, false), successState)

    const errorWithPreviousData: ParametricPlotState = {
      status: 'error',
      data: makeMockParametricData(),
      error: 'Temporary failure',
      retryable: true,
      plottedXExpression: 'cos(t)',
      plottedYExpression: 'sin(t)',
      plottedSampling: { points: 500, adaptive: false },
    }
    const recovered = clearStaleParametricError(errorWithPreviousData, false)
    assert.equal(recovered.status, 'success')
    assert.equal(recovered.error, null)
    assert.equal(recovered.data?.x_expression, 'cos(t)')
    assert.deepEqual(recovered.plottedSampling, {
      points: 500,
      adaptive: false,
    })
  })
})

describe('ParametricEditor accessibility contract', () => {
  it('binds aria-invalid strictly to syntax validation and keeps shared execution alert separate', () => {
    assert.match(PARAMETRIC_EDITOR_SRC, /aria-invalid=\{isSyntaxInvalid\}/)
    assert.doesNotMatch(PARAMETRIC_EDITOR_SRC, /hasPlotError/)
    assert.match(
      PARAMETRIC_EDITOR_SRC,
      /aria-describedby=\{\s*isSyntaxInvalid && validation\.message \? errorId : undefined\s*\}/s,
    )
    assert.match(
      PARAMETRIC_EDITOR_SRC,
      /\{plotError && \(\s*<p className="equation-error" role="alert">\s*\{plotError\}\s*<\/p>\s*\)\}/s,
    )
  })
})
