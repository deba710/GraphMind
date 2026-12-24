import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ScatterData } from 'plotly.js-dist-min'
import type {
  PolarCoordinatePoint,
  PolarDiscontinuity,
  PolarResponsePayload,
} from '../src/services/graphTypes.ts'
import {
  buildPolarPlotlyTraces,
  buildPolarSeriesWithDiscontinuities,
  computePolarViewportRanges,
} from '../src/utils/plotlyTransform.ts'

function makePolarPoint(theta: number, r: number): PolarCoordinatePoint {
  return {
    theta,
    r,
    x: r * Math.cos(theta),
    y: r * Math.sin(theta),
  }
}

function makePolarPayload(
  overrides?: Partial<PolarResponsePayload>,
): PolarResponsePayload {
  return {
    success: true,
    r_expression: 'r = 2',
    adaptive: false,
    total_points: 0,
    coordinates: [],
    interval: { theta_min: 0, theta_max: 2 * Math.PI },
    domain: {
      status: 'success',
      equation: '2',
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
      evaluations_used: 0,
      max_evaluations: 150000,
      max_depth_reached: 0,
      max_depth: 10,
      coordinate_count: 0,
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

describe('buildPolarPlotlyTraces & buildPolarSeriesWithDiscontinuities', () => {
  it('plots circle r = 2 in strict theta-order with aligned [theta, r] customdata and connectgaps=false', () => {
    const thetas = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2, 2 * Math.PI]
    const coords = thetas.map((t) => makePolarPoint(t, 2))
    const payload = makePolarPayload({
      r_expression: 'r = 2',
      total_points: coords.length,
      coordinates: coords,
    })

    const traces = buildPolarPlotlyTraces(payload)
    assert.equal(traces.length, 1)
    const trace = traces[0] as Partial<ScatterData>
    assert.equal(trace.type, 'scatter')
    assert.equal(trace.mode, 'lines')
    assert.equal(trace.connectgaps, false)
    assert.equal(trace.name, 'r = 2')

    const x = trace.x as number[]
    const y = trace.y as number[]
    const customdata = trace.customdata as [number, number][]
    assert.equal(x.length, 5)
    assert.equal(y.length, 5)
    assert.equal(customdata.length, 5)
    // Strict theta-order (x goes 2 -> 0 -> -2 -> 0 -> 2, never sorted by x)
    assert.ok(x[0] > 1.9 && Math.abs(x[1]) < 1e-9 && x[2] < -1.9)
    assert.deepEqual(customdata[2], [Math.PI, 2])
    assert.match(String(trace.hovertemplate), /θ:.*r:.*x:.*y:/)
  })

  it('plots cardioid r = 2 + 2*cos(theta) preserving origin crossing (r = 0)', () => {
    const thetas = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2, 2 * Math.PI]
    const coords = thetas.map((t) => makePolarPoint(t, 2 + 2 * Math.cos(t)))
    const traces = buildPolarPlotlyTraces(
      makePolarPayload({
        r_expression: 'r = 2 + 2*cos(theta)',
        coordinates: coords,
      }),
    )

    assert.equal(traces.length, 1)
    const trace = traces[0] as Partial<ScatterData>
    const x = trace.x as number[]
    const y = trace.y as number[]
    const customdata = trace.customdata as [number, number][]
    assert.ok(Math.abs(x[2]) < 1e-12)
    assert.ok(Math.abs(y[2]) < 1e-12)
    assert.equal(customdata[2][1], 0)
  })

  it('plots four-petal rose r = 3*cos(2*theta) preserving negative radius and backend x/y', () => {
    const thetas = [0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4, Math.PI]
    const coords = thetas.map((t) => makePolarPoint(t, 3 * Math.cos(2 * t)))
    const traces = buildPolarPlotlyTraces(
      makePolarPayload({
        r_expression: 'r = 3*cos(2*theta)',
        coordinates: coords,
      }),
    )

    assert.equal(traces.length, 1)
    const trace = traces[0] as Partial<ScatterData>
    const customdata = trace.customdata as [number, number][]
    const y = trace.y as number[]
    // At theta = pi/2, r = -3 -> x = 0, y = -3
    assert.equal(customdata[2][1], -3)
    assert.ok(Math.abs(y[2] - -3) < 1e-12)
  })

  it('plots spiral r = theta across multiple turns without x-sorting', () => {
    const thetas = [0, Math.PI, 2 * Math.PI, 3 * Math.PI, 4 * Math.PI]
    const coords = thetas.map((t) => makePolarPoint(t, t))
    const traces = buildPolarPlotlyTraces(
      makePolarPayload({
        r_expression: 'r = theta',
        interval: { theta_min: 0, theta_max: 4 * Math.PI },
        coordinates: coords,
      }),
    )

    const trace = traces[0] as Partial<ScatterData>
    const customdata = trace.customdata as [number, number][]
    assert.deepEqual(
      customdata.map((pair) => pair[0]),
      thetas,
    )
  })

  it('handles vertical line with poles r = 1/cos(theta) and restricted domain r = sqrt(cos(theta))', () => {
    const poleCoords: PolarCoordinatePoint[] = [
      makePolarPoint(0, 1),
      makePolarPoint(1.2, 1 / Math.cos(1.2)),
      { theta: Math.PI / 2, r: null, x: null, y: null },
      makePolarPoint(2.0, 1 / Math.cos(2.0)),
    ]
    const poleTraces = buildPolarPlotlyTraces(
      makePolarPayload({
        r_expression: 'r = 1/cos(theta)',
        coordinates: poleCoords,
        theta_discontinuities: [
          { theta: Math.PI / 2, kind: 'singularity', source: 'symbolic' },
        ],
      }),
    )
    const poleTrace = poleTraces[0] as Partial<ScatterData>
    assert.deepEqual(poleTrace.x, [1, poleCoords[1].x, null, poleCoords[3].x])
    assert.deepEqual(
      (poleTrace.customdata as ([number, number] | [null, null])[])[2],
      [null, null],
    )

    const domainCoords: PolarCoordinatePoint[] = [
      makePolarPoint(0, 1),
      { theta: Math.PI / 2, r: 0, x: 0, y: 0 },
      { theta: Math.PI, r: null, x: null, y: null },
      { theta: (3 * Math.PI) / 2, r: 0, x: 0, y: 0 },
      makePolarPoint(2 * Math.PI, 1),
    ]
    const domainTraces = buildPolarPlotlyTraces(
      makePolarPayload({
        r_expression: 'r = sqrt(cos(theta))',
        coordinates: domainCoords,
        theta_discontinuities: [
          { theta: Math.PI / 2, kind: 'excluded_boundary', source: 'domain' },
        ],
      }),
    )
    const domainTrace = domainTraces[0] as Partial<ScatterData>
    assert.equal((domainTrace.x as (number | null)[]).includes(null), true)
  })

  it('collapses leading, consecutive, and trailing null or non-finite coordinates cleanly', () => {
    const coords: PolarCoordinatePoint[] = [
      { theta: 0, r: null, x: null, y: null },
      { theta: 0.1, r: Number.NaN, x: 0, y: 0 },
      makePolarPoint(0.5, 2),
      { theta: 0.7, r: 1, x: Number.POSITIVE_INFINITY, y: 0 },
      { theta: 0.8, r: null, x: null, y: null },
      makePolarPoint(1.0, 2),
      { theta: 1.5, r: null, x: null, y: null },
    ]

    const series = buildPolarSeriesWithDiscontinuities(coords, [])
    assert.equal(series.x.length, 3)
    assert.equal(series.x[1], null)
    assert.equal(series.y[1], null)
    assert.deepEqual(series.customdata[1], [null, null])
    assert.deepEqual(series.customdata[0], [0.5, 2])
    assert.deepEqual(series.customdata[2], [1.0, 2])
  })

  it('breaks on singularity, jump_discontinuity, excluded_boundary, and uncertain, but not removable', () => {
    const coords = [
      makePolarPoint(0, 1),
      makePolarPoint(1, 1),
      makePolarPoint(2, 1),
      makePolarPoint(3, 1),
      makePolarPoint(4, 1),
      makePolarPoint(5, 1),
    ]
    const discontinuities: PolarDiscontinuity[] = [
      { theta: 0.5, kind: 'singularity', source: 'sym' },
      { theta: 1.5, kind: 'jump_discontinuity', source: 'limit' },
      { theta: 2.5, kind: 'excluded_boundary', source: 'dom' },
      { theta: 3.5, kind: 'uncertain', source: 'num' },
      { theta: 4.5, kind: 'removable', source: 'limit', limit_value: 1 },
    ]

    const series = buildPolarSeriesWithDiscontinuities(coords, discontinuities)
    // Expect null gaps after indices 0, 1, 2, 3, and NO gap between 4 and 5
    assert.deepEqual(
      series.customdata.map((entry) => entry[0]),
      [0, null, 1, null, 2, null, 3, null, 4, 5],
    )
  })

  it('breaks on bracket entirely inside, partially overlapping, and spanning a segment', () => {
    const coords = [makePolarPoint(1, 2), makePolarPoint(2, 2)]

    // Entirely inside [1, 2]
    const inside = buildPolarSeriesWithDiscontinuities(coords, [
      { theta: 1.5, kind: 'uncertain', source: 'num', bracket: [1.2, 1.8] },
    ])
    assert.equal(inside.x[1], null)

    // Partially overlapping left edge (theta outside [1, 2], bracket overlaps)
    const partialLeft = buildPolarSeriesWithDiscontinuities(coords, [
      { theta: 0.8, kind: 'uncertain', source: 'num', bracket: [0.5, 1.1] },
    ])
    assert.equal(partialLeft.x[1], null)

    // Partially overlapping right edge
    const partialRight = buildPolarSeriesWithDiscontinuities(coords, [
      { theta: 2.4, kind: 'uncertain', source: 'num', bracket: [1.9, 2.5] },
    ])
    assert.equal(partialRight.x[1], null)

    // Spanning entire segment [1, 2]
    const spanning = buildPolarSeriesWithDiscontinuities(coords, [
      { theta: 0.2, kind: 'uncertain', source: 'num', bracket: [0.1, 3.0] },
    ])
    assert.equal(spanning.x[1], null)
  })

  it('renders deduplicated open-circle markers for removable discontinuities without legend entries', () => {
    const coords = [makePolarPoint(0, 1), makePolarPoint(Math.PI, 1)]
    const traces = buildPolarPlotlyTraces(
      makePolarPayload({
        r_expression: 'r = sin(theta)/theta',
        coordinates: coords,
        theta_discontinuities: [
          {
            theta: 0,
            kind: 'removable',
            source: 'limit',
            limit_value: 1,
          },
          {
            theta: 0,
            kind: 'removable',
            source: 'limit_dup',
            limit_value: 1,
          },
          {
            theta: Math.PI / 2,
            kind: 'removable',
            source: 'no_limit',
          },
        ],
      }),
    )

    assert.equal(traces.length, 2)
    const markerTrace = traces[1] as Partial<ScatterData>
    assert.equal(markerTrace.mode, 'markers')
    assert.equal(markerTrace.showlegend, false)
    assert.deepEqual(markerTrace.x, [1])
    assert.deepEqual(markerTrace.y, [0])
    assert.deepEqual(markerTrace.customdata, [[0, 1]])
    assert.equal(
      (markerTrace.marker as { symbol?: string } | undefined)?.symbol,
      'circle-open',
    )
    assert.match(String(markerTrace.hovertemplate), /Removable hole/)
  })

  it('returns empty traces for null, empty, or malformed payloads', () => {
    assert.deepEqual(buildPolarPlotlyTraces(null), [])
    assert.deepEqual(buildPolarPlotlyTraces(makePolarPayload()), [])
    assert.deepEqual(
      buildPolarPlotlyTraces(
        makePolarPayload({
          coordinates: [{ theta: 0, r: null, x: null, y: null }],
        }),
      ),
      [],
    )
  })
})

describe('computePolarViewportRanges', () => {
  it('returns [-10, 10] for null, empty, or all-invalid coordinates', () => {
    assert.deepEqual(computePolarViewportRanges(null), {
      xRange: [-10, 10],
      yRange: [-10, 10],
    })
    assert.deepEqual(computePolarViewportRanges(makePolarPayload()), {
      xRange: [-10, 10],
      yRange: [-10, 10],
    })
    assert.deepEqual(
      computePolarViewportRanges(
        makePolarPayload({
          coordinates: [{ theta: 0, r: null, x: null, y: null }],
        }),
      ),
      { xRange: [-10, 10], yRange: [-10, 10] },
    )
  })

  it('guarantees symmetric ranges around zero with equal x/y extents', () => {
    // Asymmetric x/y data: x in [0, 4], y in [-1, 1] -> shared symmetric extent around 0
    const ranges = computePolarViewportRanges(
      makePolarPayload({
        coordinates: [
          { theta: 0, r: 4, x: 4, y: 0 },
          { theta: 0.2, r: 1, x: 0, y: 1 },
          { theta: 0.4, r: 1, x: 0, y: -1 },
        ],
      }),
    )
    assert.deepEqual(ranges.xRange, ranges.yRange)
    assert.equal(ranges.xRange[0], -ranges.xRange[1])
    assert.ok(ranges.xRange[1] >= 4)
  })

  it('handles constant coordinate ranges safely with positive extent', () => {
    const ranges = computePolarViewportRanges(
      makePolarPayload({
        coordinates: [
          { theta: 0, r: 1, x: 1, y: 0 },
          { theta: 0.1, r: 1.01, x: 1, y: 0.1 },
          { theta: -0.1, r: 1.01, x: 1, y: -0.1 },
        ],
      }),
    )
    assert.deepEqual(ranges.xRange, ranges.yRange)
    assert.ok(ranges.xRange[1] >= 3)
  })

  it('clamps extreme asymptote outliers when singularity or uncertain discontinuity is present', () => {
    const coords: PolarCoordinatePoint[] = []
    for (let i = 0; i < 40; i += 1) {
      const theta = (i / 40) * 1.4
      const r = 1 / Math.cos(theta)
      coords.push(makePolarPoint(theta, r))
    }
    coords.push(makePolarPoint(1.57079, 5000))

    const ranges = computePolarViewportRanges(
      makePolarPayload({
        r_expression: 'r = 1/cos(theta)',
        coordinates: coords,
        theta_discontinuities: [
          { theta: Math.PI / 2, kind: 'singularity', source: 'symbolic' },
        ],
      }),
    )

    assert.deepEqual(ranges.xRange, ranges.yRange)
    assert.ok(ranges.xRange[1] < 100)
    assert.ok(ranges.xRange[1] > 1)
  })
})
