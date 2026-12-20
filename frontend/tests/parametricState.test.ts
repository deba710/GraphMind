import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { clearStaleParametricError } from '../src/utils/parametricState.ts'
import type { ParametricResponsePayload } from '../src/services/graphTypes.ts'
import type { ParametricPlotState } from '../src/types/workspace.ts'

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

function makeMockParametricData(): ParametricResponsePayload {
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
  }
}

describe('clearStaleParametricError', () => {
  it('clears stale execution errors when x(t), y(t), or t interval becomes empty or invalid', () => {
    const failedState: ParametricPlotState = {
      status: 'error',
      data: null,
      error: 'Unable to reach the GraphMind backend.',
      retryable: true,
      plottedXExpression: null,
      plottedYExpression: null,
    }

    // Clearing x(t), making y(t) invalid, or making t interval invalid sets hasValidInputs = false
    const cleared = clearStaleParametricError(failedState, false)
    assert.deepEqual(cleared, {
      status: 'idle',
      data: null,
      error: null,
      retryable: false,
      plottedXExpression: null,
      plottedYExpression: null,
    })
  })

  it('preserves active error state while inputs remain valid', () => {
    const failedState: ParametricPlotState = {
      status: 'error',
      data: null,
      error: 'Invalid equation syntax',
      retryable: false,
      plottedXExpression: null,
      plottedYExpression: null,
    }

    assert.equal(clearStaleParametricError(failedState, true), failedState)
  })

  it('preserves existing valid plot data when inputs subsequently become invalid', () => {
    const successState: ParametricPlotState = {
      status: 'success',
      data: makeMockParametricData(),
      error: null,
      retryable: false,
      plottedXExpression: 'cos(t)',
      plottedYExpression: 'sin(t)',
    }

    assert.equal(clearStaleParametricError(successState, false), successState)

    const errorWithPreviousData: ParametricPlotState = {
      status: 'error',
      data: makeMockParametricData(),
      error: 'Temporary failure',
      retryable: true,
      plottedXExpression: 'cos(t)',
      plottedYExpression: 'sin(t)',
    }
    const recovered = clearStaleParametricError(errorWithPreviousData, false)
    assert.equal(recovered.status, 'success')
    assert.equal(recovered.error, null)
    assert.equal(recovered.data?.x_expression, 'cos(t)')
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
