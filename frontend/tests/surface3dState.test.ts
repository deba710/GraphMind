import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { GraphApiError } from '../src/services/graphApi.ts'
import {
  type ExplicitSurface3DResponse,
  isExplicitSurface3DResponse,
} from '../src/services/surface3dTypes.ts'
import type {
  BackendConnectionPhase,
  Surface3DBounds,
  Surface3DPlotState,
} from '../src/types/workspace.ts'
import {
  buildSurface3DRequestSignature,
  clearStaleSurface3DError,
  createSurface3DRunner,
  DEFAULT_SURFACE3D_NX,
  DEFAULT_SURFACE3D_NY,
  INITIAL_SURFACE3D_PLOT_STATE,
  isSurface3DAnalysisStale,
  transitionSurface3DFailure,
  transitionSurface3DLoading,
  transitionSurface3DSuccess,
  validateSurface3DGridDimensions,
} from '../src/utils/surface3dState.ts'

function makeSurface3DResponse(
  expression = 'z = x^2 + y^2',
  nx = 3,
  ny = 3,
  bounds: Surface3DBounds = DEFAULT_BOUNDS,
  evaluate: (x: number, y: number) => number = (x, y) => x * x + y * y,
): ExplicitSurface3DResponse {
  const xValues: number[] = []
  const yValues: number[] = []
  for (let i = 0; i < nx; i += 1) {
    xValues.push(bounds.xMin + ((bounds.xMax - bounds.xMin) * i) / (nx - 1))
  }
  for (let j = 0; j < ny; j += 1) {
    yValues.push(bounds.yMin + ((bounds.yMax - bounds.yMin) * j) / (ny - 1))
  }

  let zMin = Number.POSITIVE_INFINITY
  let zMax = Number.NEGATIVE_INFINITY
  const zGrid: number[][] = []
  for (let rowY = 0; rowY < ny; rowY += 1) {
    const row: number[] = []
    const y = yValues[rowY]
    for (let colX = 0; colX < nx; colX += 1) {
      const x = xValues[colX]
      const z = evaluate(x, y)
      if (z < zMin) zMin = z
      if (z > zMax) zMax = z
      row.push(z)
    }
    zGrid.push(row)
  }

  return {
    schema_version: '1.0',
    success: true,
    coordinate_system: 'z_up_right_handed',
    expression,
    normalized_expression: expression,
    bounds: {
      x_min: bounds.xMin,
      x_max: bounds.xMax,
      y_min: bounds.yMin,
      y_max: bounds.yMax,
      z_min: zMin,
      z_max: zMax,
    },
    nx,
    ny,
    x_values: xValues,
    y_values: yValues,
    z_grid: zGrid,
    metadata: {
      method: 'uniform_grid',
      evaluations_used: nx * ny,
      max_evaluations: 100_000,
      finite_points: nx * ny,
      null_points: 0,
      is_complete: true,
      budget_exhausted: false,
      stop_reasons: [],
    },
  }
}

const DEFAULT_BOUNDS: Surface3DBounds = {
  xMin: -5,
  xMax: 5,
  yMin: -5,
  yMax: 5,
}

describe('surface3dState pure transitions & validation', () => {
  it('validates grid dimensions (>= 2, integer, product <= 100,000)', () => {
    assert.equal(DEFAULT_SURFACE3D_NX, 61)
    assert.equal(DEFAULT_SURFACE3D_NY, 61)

    assert.equal(validateSurface3DGridDimensions(61, 61).isValid, true)
    assert.equal(validateSurface3DGridDimensions(2, 2).isValid, true)
    assert.equal(validateSurface3DGridDimensions(250, 400).isValid, true)

    assert.equal(validateSurface3DGridDimensions(1, 61).isValid, false)
    assert.equal(validateSurface3DGridDimensions(61, 1).isValid, false)
    assert.equal(validateSurface3DGridDimensions(2.5, 61).isValid, false)
    assert.equal(validateSurface3DGridDimensions(61, Number.NaN).isValid, false)

    const overCap = validateSurface3DGridDimensions(500, 500)
    assert.equal(overCap.isValid, false)
    assert.match(overCap.productError ?? '', /100000/)
  })

  it('preserves previous successful data and snapshots across loading and failure', () => {
    const data = makeSurface3DResponse()
    const success = transitionSurface3DSuccess(
      data,
      'x^2 + y^2',
      DEFAULT_BOUNDS,
      61,
      61,
    )
    assert.equal(success.status, 'success')
    assert.equal(success.data, data)

    const loading = transitionSurface3DLoading(success)
    assert.equal(loading.status, 'loading')
    assert.equal(loading.data, data)
    assert.equal(loading.plottedExpression, 'x^2 + y^2')
    assert.equal(loading.plottedNx, 61)
    assert.equal(loading.plottedNy, 61)

    const failure = transitionSurface3DFailure(loading, 'Timeout', true)
    assert.equal(failure.status, 'error')
    assert.equal(failure.data, data)
    assert.equal(failure.error, 'Timeout')
    assert.equal(failure.retryable, true)
    assert.equal(failure.plottedExpression, 'x^2 + y^2')

    const cleared = clearStaleSurface3DError(failure, false)
    assert.equal(cleared.status, 'success')
    assert.equal(cleared.data, data)
    assert.equal(cleared.error, null)
  })

  it('detects staleness on expression, bounds, nx, or ny changes only', () => {
    const data = makeSurface3DResponse()
    const success = transitionSurface3DSuccess(
      data,
      'x^2 + y^2',
      DEFAULT_BOUNDS,
      61,
      61,
    )

    assert.equal(
      isSurface3DAnalysisStale({
        plotState: success,
        expression: ' x^2 + y^2 ',
        bounds: DEFAULT_BOUNDS,
        isXIntervalValid: true,
        isYIntervalValid: true,
        nx: 61,
        ny: 61,
        isGridValid: true,
      }),
      false,
    )

    assert.equal(
      isSurface3DAnalysisStale({
        plotState: success,
        expression: 'sin(x) + cos(y)',
        bounds: DEFAULT_BOUNDS,
        isXIntervalValid: true,
        isYIntervalValid: true,
        nx: 61,
        ny: 61,
        isGridValid: true,
      }),
      true,
    )

    assert.equal(
      isSurface3DAnalysisStale({
        plotState: success,
        expression: 'x^2 + y^2',
        bounds: { ...DEFAULT_BOUNDS, xMax: 10 },
        isXIntervalValid: true,
        isYIntervalValid: true,
        nx: 61,
        ny: 61,
        isGridValid: true,
      }),
      true,
    )

    assert.equal(
      isSurface3DAnalysisStale({
        plotState: success,
        expression: 'x^2 + y^2',
        bounds: DEFAULT_BOUNDS,
        isXIntervalValid: true,
        isYIntervalValid: true,
        nx: 81,
        ny: 61,
        isGridValid: true,
      }),
      true,
    )

    // Signature excludes renderMode and normalizeZScale (not parameters)
    assert.equal(
      buildSurface3DRequestSignature('x^2 + y^2', DEFAULT_BOUNDS, 61, 61),
      buildSurface3DRequestSignature(' x^2 + y^2 ', DEFAULT_BOUNDS, 61, 61),
    )

    // Failed request preserving old data: unchanged inputs -> not stale
    const failedPreserved = transitionSurface3DFailure(
      success,
      'Network error',
      true,
    )
    assert.equal(
      isSurface3DAnalysisStale({
        plotState: failedPreserved,
        expression: 'x^2 + y^2',
        bounds: DEFAULT_BOUNDS,
        isXIntervalValid: true,
        isYIntervalValid: true,
        nx: 61,
        ny: 61,
        isGridValid: true,
      }),
      false,
    )

    // Failed request preserving old data: changed expression -> stale
    assert.equal(
      isSurface3DAnalysisStale({
        plotState: failedPreserved,
        expression: 'cos(x) * sin(y)',
        bounds: DEFAULT_BOUNDS,
        isXIntervalValid: true,
        isYIntervalValid: true,
        nx: 61,
        ny: 61,
        isGridValid: true,
      }),
      true,
    )

    // Failed request preserving old data: changed bounds or grid -> stale
    assert.equal(
      isSurface3DAnalysisStale({
        plotState: failedPreserved,
        expression: 'x^2 + y^2',
        bounds: { ...DEFAULT_BOUNDS, yMin: -2 },
        isXIntervalValid: true,
        isYIntervalValid: true,
        nx: 61,
        ny: 61,
        isGridValid: true,
      }),
      true,
    )
    assert.equal(
      isSurface3DAnalysisStale({
        plotState: failedPreserved,
        expression: 'x^2 + y^2',
        bounds: DEFAULT_BOUNDS,
        isXIntervalValid: true,
        isYIntervalValid: true,
        nx: 61,
        ny: 81,
        isGridValid: true,
      }),
      true,
    )

    // Loading state preserving old data while inputs change -> stale
    const loadingPreserved = transitionSurface3DLoading(success)
    assert.equal(
      isSurface3DAnalysisStale({
        plotState: loadingPreserved,
        expression: 'x + y',
        bounds: DEFAULT_BOUNDS,
        isXIntervalValid: true,
        isYIntervalValid: true,
        nx: 61,
        ny: 61,
        isGridValid: true,
      }),
      true,
    )
  })
})

describe('createSurface3DRunner async lifecycle', () => {
  it('aborts in-flight request when a newer request starts and protects active controller', async () => {
    let state: Surface3DPlotState = INITIAL_SURFACE3D_PLOT_STATE
    let phase: BackendConnectionPhase = 'idle'

    let firstSignal: AbortSignal | undefined
    let resolveSecond!: (value: ExplicitSurface3DResponse) => void
    let fetchCount = 0

    const runner = createSurface3DRunner(
      (_payload, signal) => {
        fetchCount += 1
        if (fetchCount === 1) {
          firstSignal = signal
          return new Promise((_resolve, reject) => {
            signal?.addEventListener(
              'abort',
              () =>
                reject(
                  new DOMException('The operation was aborted.', 'AbortError'),
                ),
              { once: true },
            )
          })
        }
        return new Promise((resolve) => {
          resolveSecond = resolve
        })
      },
      {
        onPlotStateChange: (updater) => {
          state = updater(state)
        },
        onPhaseChange: (nextPhase) => {
          phase = nextPhase
        },
      },
    )

    const p1 = runner.execute('x^2 + y^2', DEFAULT_BOUNDS, 61, 61)
    assert.equal(runner.hasActiveController(), true)
    const firstController = runner.getActiveController()

    const p2 = runner.execute('sin(x) * cos(y)', DEFAULT_BOUNDS, 61, 61)
    assert.equal(firstSignal?.aborted, true)
    assert.notEqual(runner.getActiveController(), firstController)
    assert.equal(runner.hasActiveController(), true)

    await p1
    // First request's finally must NOT have cleared second request's controller
    assert.equal(runner.hasActiveController(), true)
    assert.equal(state.status, 'loading')

    const secondData = makeSurface3DResponse(
      'sin(x) * cos(y)',
      3,
      3,
      DEFAULT_BOUNDS,
      (x, y) => Math.sin(x) * Math.cos(y),
    )
    assert.equal(isExplicitSurface3DResponse(secondData), true)
    resolveSecond(secondData)
    await p2

    assert.equal(runner.hasActiveController(), false)
    assert.equal(phase, 'success')
    assert.equal(state.status, 'success')
    assert.equal(state.data, secondData)
    assert.equal(state.plottedExpression, 'sin(x) * cos(y)')
  })

  it('ignores stale older responses that resolve out of order after a newer success', async () => {
    let state: Surface3DPlotState = INITIAL_SURFACE3D_PLOT_STATE

    let resolveFirst!: (value: ExplicitSurface3DResponse) => void
    let resolveSecond!: (value: ExplicitSurface3DResponse) => void
    let fetchCount = 0

    const runner = createSurface3DRunner(
      () => {
        fetchCount += 1
        if (fetchCount === 1) {
          return new Promise((resolve) => {
            resolveFirst = resolve
          })
        }
        return new Promise((resolve) => {
          resolveSecond = resolve
        })
      },
      {
        onPlotStateChange: (updater) => {
          state = updater(state)
        },
        onPhaseChange: () => {},
      },
    )

    const p1 = runner.execute('x^2 + y^2', DEFAULT_BOUNDS, 61, 61)
    const p2 = runner.execute('x - y', DEFAULT_BOUNDS, 61, 61)

    const newerData = makeSurface3DResponse(
      'x - y',
      3,
      3,
      DEFAULT_BOUNDS,
      (x, y) => x - y,
    )
    assert.equal(isExplicitSurface3DResponse(newerData), true)
    resolveSecond(newerData)
    await p2
    assert.equal(state.plottedExpression, 'x - y')

    // Even if an un-aborted older transport resolves late, generation guard rejects it
    resolveFirst(makeSurface3DResponse('x^2 + y^2'))
    await p1

    assert.equal(state.data, newerData)
    assert.equal(state.plottedExpression, 'x - y')
  })

  it('preserves last successful data on subsequent failure and skips invalid grids', async () => {
    let state: Surface3DPlotState = INITIAL_SURFACE3D_PLOT_STATE
    let phase: BackendConnectionPhase = 'idle'
    let shouldFail = false
    let fetchCount = 0

    const goodData = makeSurface3DResponse('x^2 + y^2')

    const runner = createSurface3DRunner(
      async () => {
        fetchCount += 1
        if (shouldFail) {
          throw new GraphApiError('Temporary failure', 503, true)
        }
        return goodData
      },
      {
        onPlotStateChange: (updater) => {
          state = updater(state)
        },
        onPhaseChange: (nextPhase) => {
          phase = nextPhase
        },
      },
    )

    // Invalid grid dimensions never invoke fetcher
    await runner.execute('x^2 + y^2', DEFAULT_BOUNDS, 500, 500)
    assert.equal(fetchCount, 0)

    await runner.execute('x^2 + y^2', DEFAULT_BOUNDS, 61, 61)
    assert.equal(state.status, 'success')
    assert.equal(state.data, goodData)

    shouldFail = true
    await runner.execute('sin(x)', DEFAULT_BOUNDS, 61, 61)
    assert.equal(state.status, 'error')
    assert.equal(state.retryable, true)
    assert.equal(phase, 'temporary_failure')
    assert.equal(state.data, goodData)
    assert.equal(state.plottedExpression, 'x^2 + y^2')

    runner.reset()
    assert.deepEqual(state, INITIAL_SURFACE3D_PLOT_STATE)
    assert.equal(runner.getLastSignature(), null)
  })

  it('cancels active request, clears signature, rejects late response, and preserves prior data via cancelInFlight', async () => {
    let state: Surface3DPlotState = INITIAL_SURFACE3D_PLOT_STATE
    let phase: BackendConnectionPhase = 'idle'

    let resolveSecond!: (value: ExplicitSurface3DResponse) => void
    let secondSignal: AbortSignal | undefined
    let callCount = 0

    const firstData = makeSurface3DResponse('x^2 + y^2')
    const secondData = makeSurface3DResponse(
      'sin(x) * cos(y)',
      3,
      3,
      DEFAULT_BOUNDS,
      (x, y) => Math.sin(x) * Math.cos(y),
    )

    const runner = createSurface3DRunner(
      (_payload, signal) => {
        callCount += 1
        if (callCount === 1) {
          return Promise.resolve(firstData)
        }
        if (callCount === 2) {
          secondSignal = signal
          return new Promise((resolve) => {
            resolveSecond = resolve
          })
        }
        return Promise.resolve(secondData)
      },
      {
        onPlotStateChange: (updater) => {
          state = updater(state)
        },
        onPhaseChange: (nextPhase) => {
          phase = nextPhase
        },
      },
    )

    // 1) Initial plot succeeds
    await runner.execute('x^2 + y^2', DEFAULT_BOUNDS, 61, 61)
    assert.equal(state.status, 'success')
    assert.equal(state.data, firstData)

    // 2) Start second request, then inputs become invalid -> cancelInFlight()
    const pendingSecond = runner.execute('sin(x) * cos(y)', DEFAULT_BOUNDS, 61, 61)
    assert.equal(state.status, 'loading')
    assert.equal(runner.hasActiveController(), true)

    runner.cancelInFlight()
    assert.equal(secondSignal?.aborted, true)
    assert.equal(runner.hasActiveController(), false)
    assert.equal(runner.getLastSignature(), null)
    assert.equal(phase, 'idle')
    assert.equal(state.status, 'success')
    assert.equal(state.data, firstData)
    assert.equal(state.plottedExpression, 'x^2 + y^2')

    // 3) Late response from cancelled second request is ignored by generation guard
    resolveSecond(
      makeSurface3DResponse(
        'late-stale-should-be-ignored',
        3,
        3,
        DEFAULT_BOUNDS,
        (x, y) => x + y,
      ),
    )
    await pendingSecond
    assert.equal(state.status, 'success')
    assert.equal(state.data, firstData)
    assert.equal(state.plottedExpression, 'x^2 + y^2')

    // 4) Re-entering valid expression can plot again (not blocked by signature)
    await runner.execute('sin(x) * cos(y)', DEFAULT_BOUNDS, 61, 61)
    assert.equal(callCount, 3)
    assert.equal(state.status, 'success')
    assert.equal(state.data, secondData)
    assert.equal(state.plottedExpression, 'sin(x) * cos(y)')
  })

  it('produces contract-valid asymmetric fixtures and supports manual retry with identical inputs', async () => {
    const asym = makeSurface3DResponse('z = x^2 + y^2', 5, 7)
    assert.equal(isExplicitSurface3DResponse(asym), true)
    assert.equal(asym.x_values.length, 5)
    assert.equal(asym.y_values.length, 7)
    assert.equal(asym.z_grid.length, 7)
    assert.equal(asym.z_grid[0].length, 5)
    assert.equal(asym.metadata.evaluations_used, 35)
    assert.equal(asym.metadata.finite_points, 35)

    let state: Surface3DPlotState = INITIAL_SURFACE3D_PLOT_STATE
    let attempt = 0
    const runner = createSurface3DRunner(
      async () => {
        attempt += 1
        if (attempt === 1) {
          throw new GraphApiError('Temporary outage', 503, true)
        }
        return asym
      },
      {
        onPlotStateChange: (updater) => {
          state = updater(state)
        },
        onPhaseChange: () => {},
      },
    )

    await runner.execute('z = x^2 + y^2', DEFAULT_BOUNDS, 5, 7)
    assert.equal(state.status, 'error')
    assert.equal(state.retryable, true)

    // Retry with identical inputs must execute and succeed
    await runner.execute('z = x^2 + y^2', DEFAULT_BOUNDS, 5, 7)
    assert.equal(attempt, 2)
    assert.equal(state.status, 'success')
    assert.equal(state.data, asym)
  })
})

describe('createSurface3DRunner invalid grid while request pending', () => {
  it('cancels pending request and returns to a consistent state, preserving prior success', async () => {
    let state: Surface3DPlotState = INITIAL_SURFACE3D_PLOT_STATE
    let phase: BackendConnectionPhase = 'idle'
    let callCount = 0
    let pendingSignal: AbortSignal | undefined
    let resolvePending!: (value: ExplicitSurface3DResponse) => void

    const firstData = makeSurface3DResponse('x^2 + y^2')
    const lateData = makeSurface3DResponse(
      'late-should-be-ignored',
      3,
      3,
      DEFAULT_BOUNDS,
      (x, y) => x + y,
    )
    const thirdData = makeSurface3DResponse(
      'sin(x) * cos(y)',
      3,
      3,
      DEFAULT_BOUNDS,
      (x, y) => Math.sin(x) * Math.cos(y),
    )

    const runner = createSurface3DRunner(
      (_payload, signal) => {
        callCount += 1
        if (callCount === 1) {
          return Promise.resolve(firstData)
        }
        if (callCount === 2) {
          pendingSignal = signal
          return new Promise((resolve) => {
            resolvePending = resolve
          })
        }
        return Promise.resolve(thirdData)
      },
      {
        onPlotStateChange: (updater) => {
          state = updater(state)
        },
        onPhaseChange: (nextPhase) => {
          phase = nextPhase
        },
      },
    )

    // 1) Previous successful surface exists
    await runner.execute('x^2 + y^2', DEFAULT_BOUNDS, 61, 61)
    assert.equal(state.status, 'success')

    // 2) Second request stays pending
    const pendingSecond = runner.execute('sin(x) * cos(y)', DEFAULT_BOUNDS, 61, 61)
    assert.equal(state.status, 'loading')
    assert.equal(runner.hasActiveController(), true)

    // 3) Invalid grid (500 * 500 exceeds the point cap) while pending
    await runner.execute('sin(x) * cos(y)', DEFAULT_BOUNDS, 500, 500)

    // 4) Pending request aborted and controller fully cleared
    assert.equal(pendingSignal?.aborted, true)
    assert.equal(runner.hasActiveController(), false)
    assert.equal(runner.getActiveController(), null)

    // 5) Phase reset, status not stuck in loading, prior data preserved
    assert.equal(phase, 'idle')
    assert.notEqual(state.status, 'loading')
    assert.equal(state.status, 'success')
    assert.equal(state.data, firstData)
    assert.equal(state.plottedExpression, 'x^2 + y^2')
    assert.deepEqual(state.plottedBounds, DEFAULT_BOUNDS)
    assert.equal(state.plottedNx, 61)
    assert.equal(state.plottedNy, 61)
    assert.equal(runner.getLastSignature(), null)

    // 6) Late response from the cancelled request cannot alter state
    resolvePending(lateData)
    await pendingSecond
    assert.equal(state.status, 'success')
    assert.equal(state.data, firstData)
    assert.equal(state.plottedExpression, 'x^2 + y^2')
    assert.equal(phase, 'idle')

    // 7) A later valid request with the cancelled inputs executes normally
    await runner.execute('sin(x) * cos(y)', DEFAULT_BOUNDS, 61, 61)
    assert.equal(callCount, 3)
    assert.equal(state.status, 'success')
    assert.equal(state.data, thirdData)
    assert.equal(state.plottedExpression, 'sin(x) * cos(y)')
  })

  it('returns to idle without stale loading when no prior success exists', async () => {
    let state: Surface3DPlotState = INITIAL_SURFACE3D_PLOT_STATE
    let phase: BackendConnectionPhase = 'idle'
    let pendingSignal: AbortSignal | undefined

    const runner = createSurface3DRunner(
      (_payload, signal) => {
        pendingSignal = signal
        return new Promise(() => {})
      },
      {
        onPlotStateChange: (updater) => {
          state = updater(state)
        },
        onPhaseChange: (nextPhase) => {
          phase = nextPhase
        },
      },
    )

    void runner.execute('x^2 + y^2', DEFAULT_BOUNDS, 61, 61)
    assert.equal(state.status, 'loading')
    assert.notEqual(phase, 'idle')

    await runner.execute('x^2 + y^2', DEFAULT_BOUNDS, 500, 500)

    assert.equal(pendingSignal?.aborted, true)
    assert.equal(runner.hasActiveController(), false)
    assert.equal(phase, 'idle')
    assert.equal(state.status, 'idle')
    assert.equal(state.data, null)
    assert.equal(runner.getLastSignature(), null)
  })
})
