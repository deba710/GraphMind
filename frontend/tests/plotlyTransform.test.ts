import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ScatterData } from 'plotly.js-dist-min'
import type {
  GraphResponsePayload,
  ParametricResponsePayload,
} from '../src/services/graphTypes.ts'
import type {
  EquationPlotState,
  ValidatedEquation,
} from '../src/types/workspace.ts'
import {
  buildDiscontinuityShapes,
  buildParametricPlotlyTraces,
  buildParametricSeriesWithDiscontinuities,
  buildPlotlyConfig,
  buildPlotlyLayout,
  buildPlotlyTraces,
  buildSeriesWithDiscontinuities,
  computeInitialYRange,
  computeParametricViewportRanges,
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
    assert.deepEqual(layout.xaxis?.range, [-5, 5])
    assert.equal(layout.yaxis?.scaleanchor, undefined)
  })
})

function makeParametricResponse(
  overrides: Partial<ParametricResponsePayload> = {},
): ParametricResponsePayload {
  return {
    success: true,
    x_expression: 'cos(t)',
    y_expression: 'sin(t)',
    adaptive: false,
    total_points: 5,
    coordinates: [
      { t: 0, x: 1, y: 0 },
      { t: Math.PI / 2, x: 0, y: 1 },
      { t: Math.PI, x: -1, y: 0 },
      { t: (3 * Math.PI) / 2, x: 0, y: -1 },
      { t: 2 * Math.PI, x: 1, y: 0 },
    ],
    interval: { t_min: 0, t_max: 2 * Math.PI },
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
      evaluations_used: 10,
      max_evaluations: 150000,
      max_depth_reached: 0,
      max_depth: 10,
      coordinate_count: 5,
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

describe('buildParametricSeriesWithDiscontinuities & buildParametricPlotlyTraces', () => {
  it('preserves strict t-order, self-intersections, and hover t/x/y for unit circle and Lissajous curves', () => {
    const circle = makeParametricResponse()
    const circleTraces = buildParametricPlotlyTraces(circle, {
      color: '#2563eb',
    })
    assert.equal(circleTraces.length, 1)
    const circleTrace = circleTraces[0] as ScatterData & {
      customdata?: (number | null)[]
    }
    assert.equal(circleTrace.connectgaps, false)
    assert.equal(circleTrace.line?.color, '#2563eb')
    assert.deepEqual(circleTrace.x, [1, 0, -1, 0, 1])
    assert.deepEqual(circleTrace.y, [0, 1, 0, -1, 0])
    assert.deepEqual(circleTrace.customdata, [
      0,
      Math.PI / 2,
      Math.PI,
      (3 * Math.PI) / 2,
      2 * Math.PI,
    ])
    assert.match(String(circleTrace.hovertemplate), /customdata/)

    // Lissajous x(t)=cos(3t), y(t)=sin(2t) passes through (0, 0) twice at distinct t
    const lissajous = makeParametricResponse({
      x_expression: 'cos(3t)',
      y_expression: 'sin(2t)',
      coordinates: [
        { t: 0, x: 1, y: 0 },
        { t: Math.PI / 2, x: 0, y: 0 },
        { t: Math.PI, x: -1, y: 0 },
        { t: (3 * Math.PI) / 2, x: 0, y: 0 },
        { t: 2 * Math.PI, x: 1, y: 0 },
      ],
    })
    const lissajousTrace = buildParametricPlotlyTraces(lissajous)[0] as ScatterData
    assert.deepEqual(lissajousTrace.x, [1, 0, -1, 0, 1])
    assert.deepEqual(lissajousTrace.y, [0, 0, 0, 0, 0])
  })

  it('plots parabola x(t)=t, y(t)=t^2 without altering coordinate values', () => {
    const parabola = makeParametricResponse({
      x_expression: 't',
      y_expression: 't^2',
      coordinates: [
        { t: -2, x: -2, y: 4 },
        { t: 0, x: 0, y: 0 },
        { t: 2, x: 2, y: 4 },
      ],
    })
    const trace = buildParametricPlotlyTraces(parabola)[0] as ScatterData
    assert.deepEqual(trace.x, [-2, 0, 2])
    assert.deepEqual(trace.y, [4, 0, 4])
  })

  it('inserts null gaps on null and nonfinite coordinates without connecting across them', () => {
    const series = buildParametricSeriesWithDiscontinuities(
      [
        { t: -2, x: null, y: -2 },
        { t: -1, x: -1, y: -1 },
        { t: 0, x: Number.NaN, y: 0 },
        { t: 0.5, x: 2, y: Number.POSITIVE_INFINITY },
        { t: 1, x: 1, y: 1 },
        { t: 2, x: 2, y: null },
      ],
      [],
    )

    assert.deepEqual(series, {
      t: [-1, null, 1],
      x: [-1, null, 1],
      y: [-1, null, 1],
    })
  })

  it('breaks segments across confirmed singularities, excluded boundaries, and uncertain brackets', () => {
    // Confirmed singularity between finite samples
    const singularitySeries = buildParametricSeriesWithDiscontinuities(
      [
        { t: -0.2, x: -5, y: -0.2 },
        { t: 0.2, x: 5, y: 0.2 },
      ],
      [
        {
          t: 0,
          component: 'x',
          kind: 'singularity',
          source: 'denominator_root',
        },
      ],
    )
    assert.deepEqual(singularitySeries, {
      t: [-0.2, null, 0.2],
      x: [-5, null, 5],
      y: [-0.2, null, 0.2],
    })

    // Excluded boundary between finite samples
    const boundarySeries = buildParametricSeriesWithDiscontinuities(
      [
        { t: -0.1, x: 0.1, y: -0.1 },
        { t: 0.1, x: 0.1, y: 0.1 },
      ],
      [
        {
          t: 0,
          component: 'x',
          kind: 'excluded_boundary',
          source: 'domain_boundary',
        },
      ],
    )
    assert.deepEqual(boundarySeries, {
      t: [-0.1, null, 0.1],
      x: [0.1, null, 0.1],
      y: [-0.1, null, 0.1],
    })

    // Uncertain singularity bracket overlapping finite samples
    const uncertainSeries = buildParametricSeriesWithDiscontinuities(
      [
        { t: -0.5, x: -2, y: -0.5 },
        { t: -0.02, x: -50, y: -0.02 },
        { t: 0.03, x: 33.3, y: 0.03 },
        { t: 0.5, x: 2, y: 0.5 },
      ],
      [
        {
          t: 0,
          component: 'x',
          kind: 'uncertain',
          source: 'numerical_bracket',
          bracket: [-0.05, 0.05],
        },
      ],
    )
    assert.deepEqual(uncertainSeries, {
      t: [-0.5, null, -0.02, null, 0.03, null, 0.5],
      x: [-2, null, -50, null, 33.3, null, 2],
      y: [-0.5, null, -0.02, null, 0.03, null, 0.5],
    })
  })

  it('does not connect across exact singularity, excluded-boundary, or uncertain-bracket endpoint samples', () => {
    const exactSingularity = buildParametricSeriesWithDiscontinuities(
      [
        { t: -0.2, x: -5, y: -0.2 },
        { t: 0, x: 999, y: 0 },
        { t: 0.2, x: 5, y: 0.2 },
      ],
      [
        {
          t: 0,
          component: 'x',
          kind: 'singularity',
          source: 'denominator_root',
        },
      ],
    )
    assert.deepEqual(exactSingularity, {
      t: [-0.2, null, 0, null, 0.2],
      x: [-5, null, 999, null, 5],
      y: [-0.2, null, 0, null, 0.2],
    })

    const exactBoundary = buildParametricSeriesWithDiscontinuities(
      [
        { t: -0.1, x: -1, y: -0.1 },
        { t: 0, x: 0, y: 0 },
        { t: 0.1, x: 1, y: 0.1 },
      ],
      [
        {
          t: 0,
          component: 'x',
          kind: 'excluded_boundary',
          source: 'domain_boundary',
        },
      ],
    )
    assert.deepEqual(exactBoundary, {
      t: [-0.1, null, 0, null, 0.1],
      x: [-1, null, 0, null, 1],
      y: [-0.1, null, 0, null, 0.1],
    })

    const bracketEndpoints = buildParametricSeriesWithDiscontinuities(
      [
        { t: -0.2, x: -5, y: -0.2 },
        { t: -0.05, x: -20, y: -0.05 },
        { t: 0.05, x: 20, y: 0.05 },
        { t: 0.2, x: 5, y: 0.2 },
      ],
      [
        {
          t: 0,
          component: 'x',
          kind: 'uncertain',
          source: 'numerical_bracket',
          bracket: [-0.05, 0.05],
        },
      ],
    )
    assert.deepEqual(bracketEndpoints, {
      t: [-0.2, null, -0.05, null, 0.05, null, 0.2],
      x: [-5, null, -20, null, 20, null, 5],
      y: [-0.2, null, -0.05, null, 0.05, null, 0.2],
    })
  })

  it('returns empty traces for empty or all-null coordinate collections', () => {
    const empty = makeParametricResponse({ coordinates: [], total_points: 0 })
    assert.deepEqual(buildParametricPlotlyTraces(empty), [])

    const allNull = makeParametricResponse({
      coordinates: [
        { t: -1, x: null, y: -1 },
        { t: 0, x: null, y: null },
      ],
    })
    assert.deepEqual(buildParametricPlotlyTraces(allNull), [])
  })
})

describe('computeParametricViewportRanges & parametric layout', () => {
  it('returns default [-10, 10] ranges for null, empty, or all-null responses', () => {
    assert.deepEqual(computeParametricViewportRanges(null), {
      xRange: [-10, 10],
      yRange: [-10, 10],
    })
    assert.deepEqual(
      computeParametricViewportRanges(
        makeParametricResponse({ coordinates: [] }),
      ),
      { xRange: [-10, 10], yRange: [-10, 10] },
    )
    assert.deepEqual(
      computeParametricViewportRanges(
        makeParametricResponse({
          coordinates: [{ t: 0, x: null, y: 1 }],
        }),
      ),
      { xRange: [-10, 10], yRange: [-10, 10] },
    )
  })

  it('preserves legitimate extreme coordinates when no singularity is present', () => {
    const largeCircle = makeParametricResponse({
      x_expression: '5000*cos(t)',
      y_expression: '5000*sin(t)',
      coordinates: [
        { t: 0, x: 5000, y: 0 },
        { t: Math.PI / 2, x: 0, y: 5000 },
        { t: Math.PI, x: -5000, y: 0 },
        { t: (3 * Math.PI) / 2, x: 0, y: -5000 },
      ],
    })

    const { xRange, yRange } = computeParametricViewportRanges(largeCircle)
    assert.ok(xRange[0] < -5000 && xRange[1] > 5000)
    assert.ok(yRange[0] < -5000 && yRange[1] > 5000)
  })

  it('clamps asymptotic x spikes when singularity metadata is present without modifying coordinates', () => {
    const coords = Array.from({ length: 100 }, (_, i) => {
      const t = -2 + (i * 4) / 99
      if (i === 49) return { t, x: -500000, y: t }
      if (i === 50) return { t, x: 500000, y: t }
      return { t, x: Math.sin(t) * 2, y: t }
    })

    const response = makeParametricResponse({
      x_expression: '1/t',
      y_expression: 't',
      coordinates: coords,
      t_discontinuities: [
        {
          t: 0,
          component: 'x',
          kind: 'singularity',
          source: 'denominator_root',
        },
      ],
    })

    const { xRange, yRange } = computeParametricViewportRanges(response)
    assert.ok(xRange[0] >= -25 && xRange[1] <= 25)
    assert.ok(yRange[0] < -2 && yRange[1] > 2)
    assert.equal(response.coordinates[49].x, -500000)
    assert.equal(response.coordinates[50].x, 500000)
  })

  it('preserves legitimate large-scale ranges even when a separate singularity exists in the same component', () => {
    const coords = Array.from({ length: 100 }, (_, i) => {
      const t = (i * 2 * Math.PI) / 99
      return { t, x: 1000 * Math.cos(t), y: 1000 * Math.sin(t) }
    })

    const largeWithSingularity = makeParametricResponse({
      x_expression: '1000*cos(t)',
      y_expression: '1000*sin(t)',
      coordinates: coords,
      t_discontinuities: [
        {
          t: -5,
          component: 'x',
          kind: 'singularity',
          source: 'denominator_root',
        },
      ],
    })

    const { xRange, yRange } =
      computeParametricViewportRanges(largeWithSingularity)
    assert.ok(xRange[0] <= -1000 && xRange[1] >= 1000)
    assert.ok(yRange[0] <= -1000 && yRange[1] >= 1000)

    // Even with an extreme spike on x, the [-1000, 1000] core range is preserved (not clipped to [-25, 25])
    const coordsWithSpike = coords.map((pt, idx) =>
      idx === 50 ? { ...pt, x: 5000000 } : pt,
    )
    const largeWithSpike = makeParametricResponse({
      coordinates: coordsWithSpike,
      t_discontinuities: [
        {
          t: Math.PI,
          component: 'x',
          kind: 'singularity',
          source: 'denominator_root',
        },
      ],
    })
    const spikeRanges = computeParametricViewportRanges(largeWithSpike)
    assert.ok(spikeRanges.xRange[0] <= -1000 && spikeRanges.xRange[1] >= 1000)
    assert.ok(spikeRanges.xRange[1] < 5000000)
    assert.equal(coordsWithSpike[50].x, 5000000)
  })

  it('configures optional xRange and equalAspectRatio without using t interval as x-axis range', () => {
    const layout = buildPlotlyLayout({
      theme: 'light',
      interval: { xMin: -10, xMax: 10 },
      xRange: [-1.2, 1.2],
      yRange: [-1.2, 1.2],
      viewOptions: { showGrid: true, showAxes: true, showTicks: true },
      equalAspectRatio: true,
    })

    assert.deepEqual(layout.xaxis?.range, [-1.2, 1.2])
    assert.deepEqual(layout.yaxis?.range, [-1.2, 1.2])
    assert.equal(layout.yaxis?.scaleanchor, 'x')
    assert.equal(layout.yaxis?.scaleratio, 1)
  })
})
