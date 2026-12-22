import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type {
  InequalityResponsePayload,
  PiecewiseResponsePayload,
} from '../src/services/graphTypes.ts'
import {
  buildInequalityPlotlyTraces,
  buildPiecewiseDiscontinuityShapes,
  buildPiecewisePlotlyTraces,
  computeInequalityViewportRanges,
  computePiecewiseViewportRanges,
} from '../src/utils/plotlyTransform.ts'

describe('buildPiecewisePlotlyTraces & computePiecewiseViewportRanges', () => {
  it('renders separate branch traces, preserves discontinuity gaps, and renders open/closed endpoints', () => {
    const response: PiecewiseResponsePayload = {
      success: true,
      interval: { x_min: -4, x_max: 5 },
      pieces: [
        {
          expression: '1/x',
          condition: 'x < 1',
          clipped_interval: {
            start: -4,
            end: 1,
            left_included: false,
            right_included: false,
          },
          coordinates: [
            { x: -4, y: -0.25 },
            { x: 0, y: null },
            { x: 0.5, y: 2 },
            { x: 1, y: 1 },
          ],
          endpoints: [{ x: 1, y: 1, included: false, kind: 'open' }],
          unrepresented_endpoints: [],
          discontinuities: [{ x: 0, type: 'vertical_asymptote' }],
          is_complete: true,
        },
        {
          expression: '2*x',
          condition: 'x >= 1',
          clipped_interval: {
            start: 1,
            end: 5,
            left_included: true,
            right_included: false,
          },
          coordinates: [
            { x: 1, y: 2 },
            { x: 5, y: 10 },
          ],
          endpoints: [{ x: 1, y: 2, included: true, kind: 'closed' }],
          unrepresented_endpoints: [],
          discontinuities: [],
          is_complete: true,
        },
      ],
      total_points: 6,
      metadata: {
        is_complete: true,
        piece_count: 2,
        point_budget_exhausted: false,
        max_total_points: 50000,
      },
    }

    const traces = buildPiecewisePlotlyTraces(response)
    // Branch 0 line + open marker + Branch 1 line + closed marker
    assert.equal(traces.length, 4)

    const line0 = traces[0] as {
      mode: string
      connectgaps: boolean
      x: (number | null)[]
      y: (number | null)[]
      line: { color: string }
    }
    const open0 = traces[1] as {
      mode: string
      marker: { symbol: string }
      x: number[]
      y: number[]
    }
    const line1 = traces[2] as {
      mode: string
      connectgaps: boolean
      line: { color: string }
    }
    const closed1 = traces[3] as {
      mode: string
      marker: { symbol: string }
      x: number[]
      y: number[]
    }

    assert.equal(line0.mode, 'lines')
    assert.equal(line0.connectgaps, false)
    assert.ok(line0.y.includes(null))
    assert.equal(open0.mode, 'markers')
    assert.equal(open0.marker.symbol, 'circle-open')
    assert.deepEqual(open0.x, [1])
    assert.deepEqual(open0.y, [1])

    assert.equal(line1.mode, 'lines')
    assert.equal(line1.connectgaps, false)
    assert.notEqual(line0.line.color, line1.line.color)
    assert.equal(closed1.mode, 'markers')
    assert.equal(closed1.marker.symbol, 'circle')
    assert.deepEqual(closed1.x, [1])
    assert.deepEqual(closed1.y, [2])

    const shapes = buildPiecewiseDiscontinuityShapes(response)
    assert.equal(shapes.length, 1)
    assert.equal(shapes[0].x0, 0)
  })

  it('handles isolated point intervals, viewport-clipped branches, and incomplete results safely', () => {
    const response: PiecewiseResponsePayload = {
      success: true,
      interval: { x_min: -2, x_max: 4 },
      pieces: [
        {
          expression: '5',
          condition: 'x = 2',
          clipped_interval: {
            start: 2,
            end: 2,
            left_included: true,
            right_included: true,
          },
          coordinates: [],
          endpoints: [{ x: 2, y: 5, included: true, kind: 'closed' }],
          unrepresented_endpoints: [],
          discontinuities: [],
          is_complete: true,
        },
        {
          expression: 'x^2',
          condition: 'x > 10',
          clipped_interval: null,
          coordinates: [],
          endpoints: [],
          discontinuities: [],
          is_complete: true,
        },
        {
          expression: 'x',
          condition: 'x < 0',
          clipped_interval: {
            start: -2,
            end: 0,
            left_included: false,
            right_included: false,
          },
          coordinates: [],
          endpoints: [{ x: 0, y: 0, included: false, kind: 'open' }],
          unrepresented_endpoints: [{ boundary: 'end', x: 0 }],
          discontinuities: [],
          is_complete: false,
        },
      ],
      total_points: 1,
      metadata: {
        is_complete: false,
        piece_count: 3,
        point_budget_exhausted: true,
        max_total_points: 1,
      },
    }

    const traces = buildPiecewisePlotlyTraces(response)
    // Isolated point marker + open marker for incomplete branch 2 (clipped-out branch 1 produces nothing)
    assert.equal(traces.length, 2)
    const isolatedTrace = traces[0] as {
      mode: string
      showlegend: boolean
      marker: { symbol: string }
      x: number[]
      y: number[]
    }
    assert.equal(isolatedTrace.mode, 'markers')
    assert.equal(isolatedTrace.showlegend, true)
    assert.equal(isolatedTrace.marker.symbol, 'circle')
    assert.deepEqual(isolatedTrace.x, [2])
    assert.deepEqual(isolatedTrace.y, [5])

    const ranges = computePiecewiseViewportRanges(response)
    assert.deepEqual(ranges.xRange, [-2, 4])
    assert.ok(ranges.yRange[0] <= 0 && ranges.yRange[1] >= 5)

    assert.deepEqual(buildPiecewisePlotlyTraces(null), [])
    assert.deepEqual(computePiecewiseViewportRanges(null), {
      xRange: [-10, 10],
      yRange: [-10, 10],
    })
  })
})

describe('buildInequalityPlotlyTraces & computeInequalityViewportRanges', () => {
  it('renders asymmetric region_grid heatmap, solid/dashed zero-level boundaries, and dotted domain exclusions', () => {
    const response: InequalityResponsePayload = {
      success: true,
      expressions: ['y > x^2', 'y <= 2*x + 1'],
      kind: 'compound',
      bounds: { x_min: -3, x_max: 4, y_min: -1, y_max: 9 },
      resolution: 3,
      strict: null,
      region_grid: {
        x: [-1, 1, 3],
        y: [0, 4],
        mask: [
          [0, 1, 0],
          [1, 1, 0],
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
              [-2, 4],
              [0, 0],
            ],
            [
              [1, 1],
              [2, 4],
            ],
          ],
        },
        {
          expression: 'y <= 2*x + 1',
          boundary_kind: 'zero_level',
          strict: false,
          included: true,
          polylines: [
            [
              [-1, -1],
              [3, 7],
            ],
          ],
        },
      ],
      domain_exclusions: [
        {
          expression: 'x - 1 = 0',
          boundary_kind: 'domain_exclusion',
          kind: 'pole',
          included: false,
          strict: true,
          polylines: [
            [
              [1, -1],
              [1, 9],
            ],
          ],
        },
      ],
      explicit_branches: null,
      metadata: {
        is_complete: true,
        budget_exhausted: false,
        evaluations_used: 500,
        max_evaluations: 250000,
        rejected_candidates: 0,
        uncertain_boundaries: 0,
        uncertain_domain_boundaries: 0,
        stop_reasons: [],
      },
    }

    const traces = buildInequalityPlotlyTraces(response)
    assert.equal(traces.length, 4)

    const heatmap = traces[0] as {
      type: string
      x: number[]
      y: number[]
      z: number[][]
      colorscale: [number, string][]
      showscale: boolean
      zsmooth: boolean
    }
    assert.equal(heatmap.type, 'heatmap')
    assert.deepEqual(heatmap.x, [-1, 1, 3])
    assert.deepEqual(heatmap.y, [0, 4])
    assert.deepEqual(heatmap.z, [
      [0, 1, 0],
      [1, 1, 0],
    ])
    assert.equal(heatmap.colorscale[0][1], 'rgba(0, 0, 0, 0)')
    assert.equal(heatmap.showscale, false)
    assert.equal(heatmap.zsmooth, false)

    const strictBoundary = traces[1] as {
      connectgaps: boolean
      x: (number | null)[]
      line: { dash: string; color: string }
    }
    assert.equal(strictBoundary.connectgaps, false)
    assert.deepEqual(strictBoundary.x, [-2, 0, null, 1, 2])
    assert.equal(strictBoundary.line.dash, 'dash')

    const inclusiveBoundary = traces[2] as {
      line: { dash: string; color: string }
    }
    assert.equal(inclusiveBoundary.line.dash, 'solid')

    const exclusionTrace = traces[3] as {
      name: string
      connectgaps: boolean
      line: { dash: string; color: string }
    }
    assert.equal(exclusionTrace.connectgaps, false)
    assert.equal(exclusionTrace.line.dash, 'dot')
    assert.notEqual(exclusionTrace.line.color, strictBoundary.line.color)
    assert.ok(exclusionTrace.name.includes('pole'))

    assert.deepEqual(computeInequalityViewportRanges(response), {
      xRange: [-3, 4],
      yRange: [-1, 9],
    })
  })

  it('handles region_grid: null, empty boundaries, and null response gracefully', () => {
    const response: InequalityResponsePayload = {
      success: true,
      expressions: ['y > x^2'],
      kind: 'explicit_1d',
      bounds: { x_min: -5, x_max: 5, y_min: -2, y_max: 10 },
      resolution: 40,
      strict: true,
      region_grid: null,
      boundaries: [
        {
          expression: 'y > x^2',
          boundary_kind: 'zero_level',
          strict: true,
          included: false,
          polylines: [
            [
              [-2, 4],
              [0, 0],
              [2, 4],
            ],
          ],
        },
      ],
      domain_exclusions: [],
      explicit_branches: [
        {
          coordinates: [
            { x: -2, y: 4 },
            { x: 0, y: 0 },
            { x: 2, y: 4 },
          ],
          strict: true,
          shade_direction: 'above',
        },
      ],
      metadata: {
        is_complete: false,
        budget_exhausted: true,
        evaluations_used: 250000,
        max_evaluations: 250000,
        rejected_candidates: 0,
        uncertain_boundaries: 0,
        uncertain_domain_boundaries: 0,
        stop_reasons: ['evaluation_budget_exhausted'],
      },
    }

    const traces = buildInequalityPlotlyTraces(response)
    assert.equal(traces.length, 1)
    assert.equal((traces[0] as { type: string }).type, 'scatter')

    assert.deepEqual(buildInequalityPlotlyTraces(null), [])
    assert.deepEqual(computeInequalityViewportRanges(null), {
      xRange: [-10, 10],
      yRange: [-10, 10],
    })
  })
})
