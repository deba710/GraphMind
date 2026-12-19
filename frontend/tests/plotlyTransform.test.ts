import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ScatterData } from 'plotly.js-dist-min'
import type { GraphResponsePayload } from '../src/services/graphTypes.ts'
import type {
  EquationPlotState,
  ValidatedEquation,
} from '../src/types/workspace.ts'
import {
  buildDiscontinuityShapes,
  buildPlotlyConfig,
  buildPlotlyLayout,
  buildPlotlyTraces,
  buildSeriesWithDiscontinuities,
  computeInitialYRange,
  computePinchedViewportRange,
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
        expression: 'sin(x) + x^2',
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
        data: makeResponse({ equation: 'sin(x) + x^2' }),
        error: null,
        plottedExpression: 'sin(x) + x^2',
      },
    }

    const traces = buildPlotlyTraces(equations, plotStates)
    assert.equal(traces.length, 1)
    assert.equal(traces[0].name, 'y = x^2')
    assert.equal((traces[0] as { connectgaps?: boolean }).connectgaps, false)
    assert.equal((traces[0] as { line?: { color?: string } }).line?.color, '#087f83')

    // Multiple visible curves preserve independent colors
    const visibleAll = equations.map((eq) => ({ ...eq, visible: true }))
    const multiTraces = buildPlotlyTraces(visibleAll, plotStates)
    assert.equal(multiTraces.length, 2)
    assert.equal((multiTraces[1] as { line?: { color?: string } }).line?.color, '#2563eb')
  })
})

describe('computePinchedViewportRange', () => {
  const plotRect = { left: 0, top: 0, width: 400, height: 300 }

  it('zooms in when fingers spread apart (pinch-out) around the focal point', () => {
    const result = computePinchedViewportRange({
      xRange: [-10, 10],
      yRange: [-10, 10],
      plotRect,
      prevDistance: 100,
      nextDistance: 200,
      prevMidX: 200,
      prevMidY: 150,
      nextMidX: 200,
      nextMidY: 150,
    })

    assert.deepEqual(result.xRange, [-5, 5])
    assert.deepEqual(result.yRange, [-5, 5])
  })

  it('zooms out when fingers pinch together (pinch-in) around an off-center point', () => {
    const result = computePinchedViewportRange({
      xRange: [-10, 10],
      yRange: [-10, 10],
      plotRect,
      prevDistance: 200,
      nextDistance: 100,
      prevMidX: 300, // x = +5
      prevMidY: 150, // y = 0
      nextMidX: 300,
      nextMidY: 150,
    })

    // Span doubles from 20 to 40 while keeping x = +5 at 75% across width
    assert.deepEqual(result.xRange, [-25, 15])
    assert.deepEqual(result.yRange, [-20, 20])
  })

  it('handles invalid zero distances safely without producing NaN', () => {
    const result = computePinchedViewportRange({
      xRange: [-10, 10],
      yRange: [-10, 10],
      plotRect,
      prevDistance: 0,
      nextDistance: 100,
      prevMidX: 200,
      prevMidY: 150,
      nextMidX: 200,
      nextMidY: 150,
    })

    assert.deepEqual(result.xRange, [-10, 10])
    assert.deepEqual(result.yRange, [-10, 10])
  })
})

describe('buildPlotlyLayout & buildPlotlyConfig', () => {
  it('supports compact mobile layout, uirevision persistence, and Plotly interaction config', () => {
    const compactLayout = buildPlotlyLayout({
      theme: 'dark',
      interval: { xMin: -5, xMax: 5 },
      yRange: [-10, 10],
      viewOptions: { showGrid: true, showAxes: true, showTicks: true },
      compact: true,
    })

    assert.equal(compactLayout.dragmode, 'pan')
    assert.equal(compactLayout.uirevision, '-5:5')
    assert.deepEqual(compactLayout.margin, { l: 38, r: 12, t: 14, b: 36 })
    assert.equal(compactLayout.xaxis?.nticks, 5)
    assert.equal(compactLayout.yaxis?.nticks, 6)

    const config = buildPlotlyConfig()
    assert.equal(config.responsive, true)
    assert.equal(config.scrollZoom, true)
    assert.equal(config.displayModeBar, false)
    assert.equal(config.displaylogo, false)
    assert.equal(config.doubleClick, 'reset')
  })

  it('renders open-circle markers for removable holes without connecting lines and deduplicates', () => {
    const equations: ValidatedEquation[] = [
      {
        id: 'eq-1',
        expression: '(x^2 - 1)/(x - 1)',
        color: '#0f766e',
        visible: true,
        validation: { status: 'valid', message: null },
      },
      {
        id: 'eq-2',
        expression: 'sin(x)/x',
        color: '#be123c',
        visible: false,
        validation: { status: 'valid', message: null },
      },
    ]

    const plotStates: Record<string, EquationPlotState> = {
      'eq-1': {
        status: 'success',
        data: makeResponse({
          equation: '(x^2 - 1)/(x - 1)',
          coordinates: [
            { x: 0, y: 1 },
            { x: 1, y: null },
            { x: 2, y: 3 },
          ],
          discontinuities: [
            {
              x: 1,
              type: 'removable',
              limit_value: 2,
              missing_point: [1, 2],
            },
            {
              x: 1,
              type: 'removable',
              limit_value: 2,
              missing_point: [1, 2],
            },
            {
              x: 1.5,
              type: 'removable',
            },
            {
              x: 0.5,
              type: 'jump_discontinuity',
            },
            {
              x: 0.25,
              type: 'unknown',
            },
          ],
        }),
        error: null,
        plottedExpression: '(x^2 - 1)/(x - 1)',
      },
      'eq-2': {
        status: 'success',
        data: makeResponse({
          equation: 'sin(x)/x',
          discontinuities: [
            {
              x: 0,
              type: 'removable',
              limit_value: 1,
              missing_point: [0, 1],
            },
          ],
        }),
        error: null,
        plottedExpression: 'sin(x)/x',
      },
    }

    const traces = buildPlotlyTraces(equations, plotStates)
    assert.equal(traces.length, 2)
    const lineTrace = traces[0] as Partial<ScatterData>
    const holeTrace = traces[1] as Partial<ScatterData>
    assert.equal(lineTrace.mode, 'lines')
    assert.equal(holeTrace.mode, 'markers')
    assert.equal(holeTrace.showlegend, false)
    assert.deepEqual(holeTrace.x, [1])
    assert.deepEqual(holeTrace.y, [2])
    const marker = holeTrace.marker as { symbol?: string; color?: string }
    assert.equal(marker.symbol, 'circle-open')
    assert.equal(marker.color, '#0f766e')
  })

  it('builds paper-relative dashed shapes for vertical asymptotes respecting visibility and deduplication', () => {
    const equations: ValidatedEquation[] = [
      {
        id: 'eq-1',
        expression: '1/x',
        color: '#0f766e',
        visible: true,
        validation: { status: 'valid', message: null },
      },
      {
        id: 'eq-2',
        expression: '1/(x - 2)',
        color: '#be123c',
        visible: false,
        validation: { status: 'valid', message: null },
      },
    ]

    const plotStates: Record<string, EquationPlotState> = {
      'eq-1': {
        status: 'success',
        data: makeResponse({
          equation: '1/x',
          discontinuities: [
            { x: 0, type: 'vertical_asymptote' },
            { x: 0, type: 'vertical_asymptote' },
            { x: 1, type: 'jump_discontinuity' },
            { x: 2, type: 'unknown' },
          ],
        }),
        error: null,
        plottedExpression: '1/x',
      },
      'eq-2': {
        status: 'success',
        data: makeResponse({
          equation: '1/(x - 2)',
          discontinuities: [{ x: 2, type: 'vertical_asymptote' }],
        }),
        error: null,
        plottedExpression: '1/(x - 2)',
      },
    }

    const shapes = buildDiscontinuityShapes(equations, plotStates)
    assert.equal(shapes.length, 1)
    assert.equal(shapes[0].type, 'line')
    assert.equal(shapes[0].xref, 'x')
    assert.equal(shapes[0].yref, 'paper')
    assert.equal(shapes[0].x0, 0)
    assert.equal(shapes[0].x1, 0)
    assert.equal(shapes[0].y0, 0)
    assert.equal(shapes[0].y1, 1)
    assert.equal(shapes[0].line?.dash, 'dash')
    assert.equal(shapes[0].line?.color, '#0f766e')

    const layout = buildPlotlyLayout({
      theme: 'light',
      interval: { xMin: -5, xMax: 5 },
      yRange: [-10, 10],
      viewOptions: { showGrid: true, showAxes: true, showTicks: true },
      shapes,
    })
    assert.equal(layout.shapes?.length, 1)
  })
})
