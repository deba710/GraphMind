import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { fetchImplicitGraph, GraphApiError } from '../src/services/graphApi.ts'
import type { ImplicitResponsePayload } from '../src/services/graphTypes.ts'
import { formatImplicitSummary } from '../src/utils/analysisFormat.ts'
import {
  buildImplicitPlotlyTraces,
  computeImplicitViewportRanges,
} from '../src/utils/plotlyTransform.ts'

const HYPERBOLA_RESPONSE: ImplicitResponsePayload = {
  success: true,
  expression: 'x^2 - y^2 = 4',
  normalized_equation: '(x^2 - y^2) - (4) = 0',
  bounds: { x_min: -6, x_max: 6, y_min: -6, y_max: 6 },
  resolution: 60,
  polylines: [
    [
      [-2.5, 1.5],
      [-2, 0],
      [-2.5, -1.5],
    ],
    [
      [2.5, -1.5],
      [2, 0],
      [2.5, 1.5],
    ],
  ],
  total_segments: 4,
  total_points: 6,
  metadata: {
    method: 'marching_squares',
    grid_evaluations: 3600,
    refinement_evaluations: 48,
    evaluations_used: 3648,
    max_evaluations: 250000,
    max_refinement_evaluations: 50000,
    max_segments: 50000,
    max_points: 100000,
    max_resolution: 400,
    is_complete: true,
    budget_exhausted: false,
    rejected_candidates: 0,
    stop_reasons: [],
  },
}

describe('implicit Plotly transform and analysis formatting', () => {
  it('preserves point order and separates disconnected branches with null and connectgaps: false', () => {
    const traces = buildImplicitPlotlyTraces(HYPERBOLA_RESPONSE)
    assert.equal(traces.length, 1)
    const trace = traces[0] as {
      connectgaps?: boolean
      mode?: string
      x?: unknown
      y?: unknown
    }
    assert.equal(trace.connectgaps, false)
    assert.equal(trace.mode, 'lines')
    assert.deepEqual(trace.x, [-2.5, -2, -2.5, null, 2.5, 2, 2.5])
    assert.deepEqual(trace.y, [1.5, 0, -1.5, null, -1.5, 0, 1.5])
  })

  it('returns empty traces for empty zero sets and computes viewport ranges from bounds', () => {
    const emptyRes: ImplicitResponsePayload = {
      ...HYPERBOLA_RESPONSE,
      polylines: [],
      total_segments: 0,
      total_points: 0,
    }
    assert.deepEqual(buildImplicitPlotlyTraces(emptyRes), [])
    assert.deepEqual(computeImplicitViewportRanges(emptyRes), {
      xRange: [-6, 6],
      yRange: [-6, 6],
    })
  })

  it('formats implicit analysis metadata including budget exhaustion', () => {
    const summary = formatImplicitSummary(HYPERBOLA_RESPONSE)
    assert.equal(summary.normalizedEquation, '(x^2 - y^2) - (4) = 0')
    assert.equal(summary.branchCount, 2)
    assert.equal(summary.totalSegments, 4)
    assert.equal(summary.totalPoints, 6)
    assert.equal(summary.resolutionLabel, '60 × 60')
    assert.equal(summary.statusLabel, 'Complete')

    const limitedSummary = formatImplicitSummary({
      ...HYPERBOLA_RESPONSE,
      metadata: {
        ...HYPERBOLA_RESPONSE.metadata,
        is_complete: false,
        budget_exhausted: true,
        stop_reasons: ['segment_budget_exhausted'],
      },
    })
    assert.equal(limitedSummary.statusLabel, 'Budget limit reached')
    assert.ok(limitedSummary.statusDetail.includes('segment_budget_exhausted'))
  })
})

describe('fetchImplicitGraph API client', () => {
  it('posts to /api/v1/implicit and propagates backend errors as GraphApiError', async () => {
    let capturedUrl = ''
    let capturedBody = ''
    const okFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      capturedUrl = String(input)
      capturedBody = String(init?.body ?? '')
      return new Response(JSON.stringify(HYPERBOLA_RESPONSE), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }) as typeof fetch

    const result = await fetchImplicitGraph(
      {
        expression: 'x^2 - y^2 = 4',
        x_min: -6,
        x_max: 6,
        y_min: -6,
        y_max: 6,
        resolution: 60,
      },
      undefined,
      { baseUrl: 'http://localhost:8000', fetchFn: okFetch },
    )
    assert.equal(capturedUrl, 'http://localhost:8000/api/v1/implicit')
    assert.equal(JSON.parse(capturedBody).resolution, 60)
    assert.equal(result.polylines.length, 2)

    const errFetch = (async () =>
      new Response(JSON.stringify({ detail: 'Unknown variable: t' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch

    await assert.rejects(
      () =>
        fetchImplicitGraph(
          {
            expression: 't = 1',
            x_min: -10,
            x_max: 10,
            y_min: -10,
            y_max: 10,
            resolution: 150,
          },
          undefined,
          { baseUrl: 'http://localhost:8000', fetchFn: errFetch },
        ),
      (err: unknown) =>
        err instanceof GraphApiError &&
        err.status === 400 &&
        err.message === 'Unknown variable: t',
    )
  })
})
