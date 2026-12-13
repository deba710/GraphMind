import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { GraphResponsePayload } from '../src/services/graphTypes.ts'
import type {
  EquationPlotState,
  ValidatedEquation,
} from '../src/types/workspace.ts'
import {
  buildPlotlyTraces,
  buildSeriesWithDiscontinuities,
  computeInitialYRange,
} from '../src/utils/plotlyTransform.ts'

function makeResponse(
  overrides: Partial<GraphResponsePayload> = {},
): GraphResponsePayload {
  return {
    success: true,
    equation: 'x^2',
    adaptive: false,
    total_points: 3,
    coordinates: [
      { x: -1, y: 1 },
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ],
    interval: { x_min: -10, x_max: 10 },
    domain: {
      status: 'success',
      equation: 'x^2',
      domain: { type: 'all_reals' },
      boundaries: [],
    },
    discontinuities: [],
    ...overrides,
  }
}

describe('buildSeriesWithDiscontinuities', () => {
  it('preserves null coordinate gaps without connecting across undefined points (1/x)', () => {
    const series = buildSeriesWithDiscontinuities(
      [
        { x: -1, y: -1 },
        { x: 0, y: null },
        { x: 1, y: 1 },
      ],
      [{ x: 0, type: 'vertical_asymptote' }],
    )

    assert.deepEqual(series, {
      x: [-1, null, 1],
      y: [-1, null, 1],
    })
  })

  it('inserts a null break when finite samples straddle a vertical asymptote (tan(x))', () => {
    const series = buildSeriesWithDiscontinuities(
      [
        { x: 1.5, y: 14.1014 },
        { x: 1.6, y: -34.2325 },
      ],
      [{ x: 1.57079633, type: 'vertical_asymptote' }],
    )

    assert.deepEqual(series, {
      x: [1.5, null, 1.6],
      y: [14.1014, null, -34.2325],
    })
  })

  it('inserts a null break across a jump discontinuity even without null coordinates', () => {
    const series = buildSeriesWithDiscontinuities(
      [
        { x: -0.2, y: -1 },
        { x: 0.2, y: 1 },
      ],
      [{ x: 0, type: 'jump_discontinuity' }],
    )

    assert.deepEqual(series, {
      x: [-0.2, null, 0.2],
      y: [-1, null, 1],
    })
  })

  it('collapses leading, consecutive, and trailing undefined points (sqrt(x))', () => {
    const series = buildSeriesWithDiscontinuities(
      [
        { x: -2, y: null },
        { x: -1, y: null },
        { x: 0, y: 0 },
        { x: 1, y: 1 },
        { x: 2, y: null },
      ],
      [],
    )

    assert.deepEqual(series, {
      x: [0, 1],
      y: [0, 1],
    })
  })
})

describe('computeInitialYRange', () => {
  it('keeps ordinary polynomial ranges unclipped', () => {
    const response = makeResponse({
      coordinates: [
        { x: -10, y: 100 },
        { x: 0, y: 0 },
        { x: 10, y: 100 },
      ],
    })

    const [yMin, yMax] = computeInitialYRange([response])
    assert.ok(yMin < 0 && yMax > 100)
  })

  it('bounds extreme asymptote spikes so ordinary regions remain legible', () => {
    const coords = Array.from({ length: 100 }, (_, i) => {
      const x = -2 + (i * 4) / 99
      if (i === 49) return { x, y: -600000 }
      if (i === 50) return { x, y: 600000 }
      return { x, y: Math.sin(x) * 2 }
    })

    const response = makeResponse({
      equation: 'tan(x)',
      coordinates: coords,
      discontinuities: [{ x: 0, type: 'vertical_asymptote' }],
    })

    const [yMin, yMax] = computeInitialYRange([response])
    assert.ok(yMin >= -25 && yMax <= 25)
    assert.ok(yMin < -1 && yMax > 1)
  })
})

describe('buildPlotlyTraces', () => {
  it('preserves colors, connectgaps=false, and skips hidden equations', () => {
    const equations: ValidatedEquation[] = [
      {
        id: 'eq-1',
        expression: 'x^2',
        color: '#087f83',
        visible: true,
        validation: { status: 'valid', message: null },
      },
      {
        id: 'eq-2',
        expression: '1/x',
        color: '#2563eb',
        visible: false,
        validation: { status: 'valid', message: null },
      },
    ]

    const plotStates: Record<string, EquationPlotState> = {
      'eq-1': {
        status: 'success',
        data: makeResponse(),
        error: null,
        plottedExpression: 'x^2',
      },
      'eq-2': {
        status: 'success',
        data: makeResponse({ equation: '1/x' }),
        error: null,
        plottedExpression: '1/x',
      },
    }

    const traces = buildPlotlyTraces(equations, plotStates)
    assert.equal(traces.length, 1)
    assert.equal(traces[0].name, 'y = x^2')
    assert.equal((traces[0] as { connectgaps?: boolean }).connectgaps, false)
    assert.equal((traces[0] as { line?: { color?: string } }).line?.color, '#087f83')
  })
})
