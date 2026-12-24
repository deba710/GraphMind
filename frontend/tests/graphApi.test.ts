import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  checkBackendHealth,
  fetchEquationGraph,
  fetchExplicitSurface3D,
  fetchInequalityGraph,
  fetchParametricGraph,
  fetchPiecewiseGraph,
  fetchPolarGraph,
  GraphApiError,
  isPolarResponsePayload,
  resolveApiBaseUrl,
  type GraphRequestPhase,
} from '../src/services/graphApi.ts'
import type {
  ExplicitSurface3DRequest,
  ExplicitSurface3DResponse,
} from '../src/services/surface3dTypes.ts'
import type {
  GraphRequestPayload,
  InequalityRequestPayload,
  InequalityResponsePayload,
  ParametricRequestPayload,
  ParametricResponsePayload,
  PiecewiseRequestPayload,
  PiecewiseResponsePayload,
  PolarRequestPayload,
  PolarResponsePayload,
} from '../src/services/graphTypes.ts'

const SAMPLE_PAYLOAD: GraphRequestPayload = {
  equation: 'x^2',
  x_min: -10,
  x_max: 10,
  samples: 500,
  adaptive: false,
}

function makeOkGraphResponse(equation = 'x^2'): Response {
  return new Response(
    JSON.stringify({
      success: true,
      equation,
      adaptive: false,
      total_points: 1,
      coordinates: [{ x: 0, y: 0 }],
      interval: { x_min: -10, x_max: 10 },
      domain: { status: 'success', equation, domain: null, boundaries: [] },
      discontinuities: [],
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  )
}

describe('resolveApiBaseUrl', () => {
  it('returns an empty base URL in development when VITE_API_BASE_URL is unset or blank', () => {
    assert.equal(resolveApiBaseUrl(undefined, true), '')
    assert.equal(resolveApiBaseUrl('   ', true), '')
  })

  it('accepts valid HTTPS and HTTP production URLs and normalizes trailing slashes', () => {
    assert.equal(
      resolveApiBaseUrl('https://graphmind-api.onrender.com///', false),
      'https://graphmind-api.onrender.com',
    )
    assert.equal(
      resolveApiBaseUrl('  http://127.0.0.1:8000/  ', false),
      'http://127.0.0.1:8000',
    )
  })

  it('returns an empty base URL in production when VITE_API_BASE_URL is missing or empty', () => {
    for (const value of [undefined, '', '   ']) {
      assert.equal(resolveApiBaseUrl(value, false), '')
    }
  })

  it('rejects root-relative URLs in production', () => {
    for (const rootRelative of ['/', '/api', '/backend', '/api/']) {
      assert.throws(
        () => resolveApiBaseUrl(rootRelative, false),
        (error: unknown) =>
          error instanceof GraphApiError &&
          error.message.includes('absolute http:// or https://'),
      )
    }
  })

  it('rejects malformed URLs and unsupported protocols', () => {
    for (const invalid of [
      'not-a-valid-url',
      'https://',
      'ftp://graphmind.example.com',
      'ws://graphmind.example.com',
      'https://graphmind-u5h7.onrender.com,',
      'https://graphmind-u5h7.onrender.com/api',
      'https://graphmind-u5h7.onrender.com?x=1',
    ]) {
      assert.throws(() => resolveApiBaseUrl(invalid, false), GraphApiError)
    }
  })
})

describe('fetchEquationGraph', () => {
  it('targets /api/v1/graph via proxy in dev and VITE_API_BASE_URL in production', async () => {
    const requestedUrls: string[] = []
    const mockFetch: typeof fetch = async (input) => {
      requestedUrls.push(String(input))
      return makeOkGraphResponse()
    }

    await fetchEquationGraph(SAMPLE_PAYLOAD, undefined, {
      baseUrl: '',
      isDev: true,
      fetchFn: mockFetch,
    })
    await fetchEquationGraph(SAMPLE_PAYLOAD, undefined, {
      baseUrl: 'https://graphmind-api.onrender.com/',
      isDev: false,
      fetchFn: mockFetch,
    })

    assert.deepEqual(requestedUrls, [
      '/api/v1/graph',
      'https://graphmind-api.onrender.com/api/v1/graph',
    ])
  })

  it('transitions from connecting to waking_up on a slow initial response', async () => {
    const phases: GraphRequestPhase[] = []
    const result = await fetchEquationGraph(SAMPLE_PAYLOAD, undefined, {
      baseUrl: 'https://api.example.com',
      isDev: false,
      isBackendWarm: false,
      wakeUpNoticeMs: 10,
      timeoutMs: 1000,
      onPhaseChange: (phase) => phases.push(phase),
      fetchFn: async () => {
        await new Promise((resolve) => setTimeout(resolve, 35))
        return makeOkGraphResponse()
      },
    })

    assert.equal(result.success, true)
    assert.deepEqual(phases, ['connecting', 'waking_up'])
  })

  it('retries once on transient network failure or 503 and succeeds on recovery', async () => {
    let calls = 0
    const phases: GraphRequestPhase[] = []

    const data = await fetchEquationGraph(SAMPLE_PAYLOAD, undefined, {
      baseUrl: 'https://api.example.com',
      isDev: false,
      retryDelayMs: 5,
      maxRetries: 1,
      onPhaseChange: (phase) => phases.push(phase),
      fetchFn: async () => {
        calls += 1
        if (calls === 1) {
          throw new TypeError('Failed to fetch')
        }
        return makeOkGraphResponse()
      },
    })

    assert.equal(calls, 2)
    assert.equal(data.success, true)
    assert.ok(phases.includes('waking_up'))
  })

  it('caps retries at 1 and surfaces a temporary failure message when retries fail', async () => {
    let calls = 0
    await assert.rejects(
      () =>
        fetchEquationGraph(SAMPLE_PAYLOAD, undefined, {
          baseUrl: 'https://api.example.com',
          isDev: false,
          retryDelayMs: 5,
          maxRetries: 1,
          fetchFn: async () => {
            calls += 1
            return new Response('Service Unavailable', {
              status: 503,
              headers: { 'Content-Type': 'text/plain' },
            })
          },
        }),
      (err: unknown) =>
        err instanceof GraphApiError &&
        err.status === 503 &&
        err.retryable === true &&
        err.message.includes('taking longer than expected'),
    )
    assert.equal(calls, 2)
  })

  it('does not retry 400, 422, or 500 server responses', async () => {
    let calls400 = 0
    await assert.rejects(
      () =>
        fetchEquationGraph(SAMPLE_PAYLOAD, undefined, {
          baseUrl: 'https://api.example.com',
          isDev: false,
          retryDelayMs: 5,
          fetchFn: async () => {
            calls400 += 1
            return new Response(
              JSON.stringify({ detail: 'Invalid equation syntax' }),
              {
                status: 400,
                headers: { 'Content-Type': 'application/json' },
              },
            )
          },
        }),
      (err: unknown) =>
        err instanceof GraphApiError &&
        err.status === 400 &&
        err.retryable === false &&
        err.message === 'Invalid equation syntax',
    )
    assert.equal(calls400, 1)

    let calls422 = 0
    await assert.rejects(
      () =>
        fetchEquationGraph(SAMPLE_PAYLOAD, undefined, {
          baseUrl: 'https://api.example.com',
          isDev: false,
          retryDelayMs: 5,
          fetchFn: async () => {
            calls422 += 1
            return new Response(
              JSON.stringify({
                detail: [{ msg: 'x_min must be smaller than x_max' }],
              }),
              {
                status: 422,
                headers: { 'Content-Type': 'application/json' },
              },
            )
          },
        }),
      (err: unknown) =>
        err instanceof GraphApiError &&
        err.status === 422 &&
        err.retryable === false &&
        err.message.includes('x_min must be smaller than x_max'),
    )
    assert.equal(calls422, 1)

    let calls500 = 0
    await assert.rejects(
      () =>
        fetchEquationGraph(SAMPLE_PAYLOAD, undefined, {
          baseUrl: 'https://api.example.com',
          isDev: false,
          retryDelayMs: 5,
          fetchFn: async () => {
            calls500 += 1
            return new Response(
              JSON.stringify({
                detail: 'Internal server error while processing graph request',
              }),
              {
                status: 500,
                headers: { 'Content-Type': 'application/json' },
              },
            )
          },
        }),
      (err: unknown) =>
        err instanceof GraphApiError &&
        err.status === 500 &&
        err.retryable === true,
    )
    assert.equal(calls500, 1)
  })

  it('handles non-JSON HTML 404 and 200 HTML responses without retrying', async () => {
    let calls404 = 0
    await assert.rejects(
      () =>
        fetchEquationGraph(SAMPLE_PAYLOAD, undefined, {
          baseUrl: 'https://api.example.com',
          isDev: false,
          fetchFn: async () => {
            calls404 += 1
            return new Response('<html><body>404 Not Found</body></html>', {
              status: 404,
              headers: { 'Content-Type': 'text/html' },
            })
          },
        }),
      (err: unknown) =>
        err instanceof GraphApiError &&
        err.status === 404 &&
        err.retryable === false &&
        err.message.includes('VITE_API_BASE_URL'),
    )
    assert.equal(calls404, 1)

    await assert.rejects(
      () =>
        fetchEquationGraph(SAMPLE_PAYLOAD, undefined, {
          baseUrl: 'https://api.example.com',
          isDev: false,
          fetchFn: async () =>
            new Response('<!doctype html><html></html>', {
              status: 200,
              headers: { 'Content-Type': 'text/html' },
            }),
        }),
      (err: unknown) =>
        err instanceof GraphApiError &&
        err.status === 502 &&
        err.message.includes('non-JSON'),
    )
  })

  it('preserves caller AbortError without retrying and translates timeouts cleanly', async () => {
    const controller = new AbortController()
    let abortCalls = 0
    const abortingFetch: typeof fetch = (_input, init) => {
      abortCalls += 1
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'))
        })
      })
    }

    const promise = fetchEquationGraph(SAMPLE_PAYLOAD, controller.signal, {
      baseUrl: 'https://api.example.com',
      isDev: false,
      timeoutMs: 5000,
      retryDelayMs: 10,
      fetchFn: abortingFetch,
    })
    controller.abort()

    await assert.rejects(
      () => promise,
      (err: unknown) =>
        err instanceof DOMException && err.name === 'AbortError',
    )
    assert.equal(abortCalls, 1)

    let timeoutCalls = 0
    await assert.rejects(
      () =>
        fetchEquationGraph(SAMPLE_PAYLOAD, undefined, {
          baseUrl: 'https://api.example.com',
          isDev: false,
          timeoutMs: 15,
          retryDelayMs: 5,
          fetchFn: (_input, init) => {
            timeoutCalls += 1
            return abortingFetch(_input, init)
          },
        }),
      (err: unknown) =>
        err instanceof GraphApiError &&
        err.status === 504 &&
        err.retryable === true &&
        err.message.includes('taking longer than expected'),
    )
    assert.equal(timeoutCalls, 1)
  })

  it('supports stale-request cancellation via AbortController across sequential calls', async () => {
    const firstController = new AbortController()
    const secondController = new AbortController()

    const firstPromise = fetchEquationGraph(
      { ...SAMPLE_PAYLOAD, equation: 'x' },
      firstController.signal,
      {
        baseUrl: 'https://api.example.com',
        isDev: false,
        fetchFn: (_input, init) =>
          new Promise((resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              reject(new DOMException('Aborted', 'AbortError'))
            })
            setTimeout(() => resolve(makeOkGraphResponse('x')), 60)
          }),
      },
    )

    firstController.abort()

    const secondData = await fetchEquationGraph(
      { ...SAMPLE_PAYLOAD, equation: 'sin(x)+x^2' },
      secondController.signal,
      {
        baseUrl: 'https://api.example.com',
        isDev: false,
        fetchFn: async () => makeOkGraphResponse('sin(x)+x^2'),
      },
    )

    await assert.rejects(
      () => firstPromise,
      (err: unknown) =>
        err instanceof DOMException && err.name === 'AbortError',
    )
    assert.equal(secondData.equation, 'sin(x)+x^2')
  })
})

describe('checkBackendHealth', () => {
  it('returns true for {status: ok} and false cleanly on failures without throwing', async () => {
    const ok = await checkBackendHealth(undefined, {
      baseUrl: 'https://api.example.com',
      isDev: false,
      fetchFn: async () =>
        new Response(JSON.stringify({ status: 'ok' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    })
    assert.equal(ok, true)

    const down = await checkBackendHealth(undefined, {
      baseUrl: 'https://api.example.com',
      isDev: false,
      fetchFn: async () => {
        throw new TypeError('Failed to fetch')
      },
    })
    assert.equal(down, false)
  })
})

describe('discontinuity_analysis metadata contract', () => {
  it('preserves optional discontinuity_analysis metadata from the backend response', async () => {
    const data = await fetchEquationGraph(SAMPLE_PAYLOAD, undefined, {
      baseUrl: 'https://api.example.com',
      isDev: false,
      fetchFn: async () =>
        new Response(
          JSON.stringify({
            success: true,
            equation: 'tan(10000*x)',
            adaptive: false,
            total_points: 1,
            coordinates: [{ x: 0, y: 0 }],
            interval: { x_min: -100, x_max: 100 },
            domain: { status: 'success', equation: 'tan(10000*x)', domain: null, boundaries: [] },
            discontinuities: [{ x: 0.00015708, type: 'vertical_asymptote' }],
            discontinuity_analysis: {
              status: 'truncated',
              is_complete: false,
              truncated: true,
              failed: false,
              max_candidates: 2000,
              reason: 'Periodic enumeration truncated at safety limit (2000)',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    })

    assert.equal(data.discontinuities.length, 1)
    assert.equal(data.discontinuity_analysis?.status, 'truncated')
    assert.equal(data.discontinuity_analysis?.is_complete, false)
    assert.equal(data.discontinuity_analysis?.truncated, true)
    assert.equal(data.discontinuity_analysis?.failed, false)
  })

  it('preserves resolved and unresolved DomainBoundary entries from backend responses', async () => {
    const resolvedBoundary: import('../src/types/analysis.ts').DomainBoundary = {
      value: 0,
      included: false,
    }
    const unresolvedBoundary: import('../src/types/analysis.ts').DomainBoundary = {
      value: 'pi/2',
      included: null,
      status: 'unresolved',
    }

    const data = await fetchEquationGraph(SAMPLE_PAYLOAD, undefined, {
      baseUrl: 'https://api.example.com',
      isDev: false,
      fetchFn: async () =>
        new Response(
          JSON.stringify({
            success: true,
            equation: 'sqrt(x - 1)*tan(x)',
            adaptive: false,
            total_points: 1,
            coordinates: [{ x: 1, y: 0 }],
            interval: { x_min: 0, x_max: 5 },
            domain: {
              status: 'success',
              equation: 'sqrt(x - 1)*tan(x)',
              domain: null,
              boundaries: [resolvedBoundary, unresolvedBoundary],
            },
            discontinuities: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    })

    assert.deepEqual(data.domain.boundaries, [
      { value: 0, included: false },
      { value: 'pi/2', included: null, status: 'unresolved' },
    ])
  })
})

describe('fetchParametricGraph', () => {
  const PARAMETRIC_PAYLOAD: ParametricRequestPayload = {
    x_expression: '1/t',
    y_expression: 't',
    t_min: -1,
    t_max: 1,
    samples: 21,
    adaptive: true,
  }

  const PARAMETRIC_RESPONSE: ParametricResponsePayload = {
    success: true,
    x_expression: '1/t',
    y_expression: 't',
    adaptive: true,
    total_points: 3,
    coordinates: [
      { t: -1, x: -1, y: -1 },
      { t: 0, x: null, y: 0 },
      { t: 1, x: 1, y: 1 },
    ],
    interval: { t_min: -1, t_max: 1 },
    domain: {
      x_component_domain: {
        status: 'success',
        equation: '1/t',
        domain: {
          type: 'union',
          components: [
            { type: 'interval', start: '-oo', end: 0, left_included: false, right_included: false },
            { type: 'interval', start: 0, end: 'oo', left_included: false, right_included: false },
          ],
        },
        boundaries: [{ value: 0, included: false }],
      },
      y_component_domain: {
        status: 'success',
        equation: 't',
        domain: { type: 'all_reals' },
        boundaries: [],
      },
      shared_parameter_domain: {
        status: 'success',
        equation: '(1/t, t)',
        domain: {
          type: 'union',
          components: [
            { type: 'interval', start: '-oo', end: 0, left_included: false, right_included: false },
            { type: 'interval', start: 0, end: 'oo', left_included: false, right_included: false },
          ],
        },
        boundaries: [{ value: 0, included: false }],
      },
    },
    t_discontinuities: [
      { t: 0, component: 'x', kind: 'singularity', source: 'symbolic' },
    ],
    t_discontinuity_analysis: {
      status: 'complete',
      is_complete: true,
      truncated: false,
      failed: false,
      max_candidates: 2000,
      reason: null,
    },
    sampling_metadata: {
      sampling_method: 'adaptive',
      evaluations_used: 42,
      max_evaluations: 150000,
      max_depth_reached: 2,
      max_depth: 8,
      coordinate_count: 3,
      max_coordinates: 50000,
      is_complete: true,
      budget_exhausted: false,
      evaluation_budget_exhausted: false,
      coordinate_budget_exhausted: false,
      depth_limit_reached: false,
      stop_reasons: [],
    },
  }

  it('posts to /api/v1/parametric with exact payload and parses null coordinates', async () => {
    let seenUrl = ''
    let seenBody = ''

    const data = await fetchParametricGraph(PARAMETRIC_PAYLOAD, undefined, {
      baseUrl: 'https://api.example.com/',
      isDev: false,
      fetchFn: async (input, init) => {
        seenUrl = String(input)
        seenBody = String(init?.body ?? '')
        return new Response(JSON.stringify(PARAMETRIC_RESPONSE), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      },
    })

    assert.equal(seenUrl, 'https://api.example.com/api/v1/parametric')
    assert.deepEqual(JSON.parse(seenBody), PARAMETRIC_PAYLOAD)
    assert.equal(data.total_points, 3)
    assert.equal(data.coordinates[1].x, null)
    assert.equal(data.coordinates[1].y, 0)
    assert.equal(data.t_discontinuities[0].component, 'x')
    assert.equal(data.sampling_metadata.is_complete, true)
  })

  it('surfaces backend 400 and 422 validation errors without retrying', async () => {
    let calls = 0
    await assert.rejects(
      () =>
        fetchParametricGraph(PARAMETRIC_PAYLOAD, undefined, {
          isDev: true,
          fetchFn: async () => {
            calls += 1
            return new Response(
              JSON.stringify({ detail: 'Unknown variable: x' }),
              { status: 400, headers: { 'Content-Type': 'application/json' } },
            )
          },
        }),
      (err: unknown) =>
        err instanceof GraphApiError &&
        err.status === 400 &&
        err.retryable === false &&
        err.message === 'Unknown variable: x',
    )
    assert.equal(calls, 1)

    calls = 0
    await assert.rejects(
      () =>
        fetchParametricGraph(PARAMETRIC_PAYLOAD, undefined, {
          isDev: true,
          fetchFn: async () => {
            calls += 1
            return new Response(
              JSON.stringify({
                detail: [{ msg: 'Value error, t_min must be smaller than t_max' }],
              }),
              { status: 422, headers: { 'Content-Type': 'application/json' } },
            )
          },
        }),
      (err: unknown) =>
        err instanceof GraphApiError &&
        err.status === 422 &&
        err.retryable === false &&
        err.message.includes('t_min must be smaller than t_max'),
    )
    assert.equal(calls, 1)
  })

  it('handles network errors and respects AbortSignal', async () => {
    await assert.rejects(
      () =>
        fetchParametricGraph(PARAMETRIC_PAYLOAD, undefined, {
          baseUrl: 'https://api.example.com',
          isDev: false,
          maxRetries: 0,
          fetchFn: async () => {
            throw new TypeError('Failed to fetch')
          },
        }),
      (err: unknown) =>
        err instanceof GraphApiError &&
        err.status === 0 &&
        err.retryable === true,
    )

    const controller = new AbortController()
    controller.abort()
    await assert.rejects(
      () =>
        fetchParametricGraph(PARAMETRIC_PAYLOAD, controller.signal, {
          isDev: true,
          fetchFn: async () => {
            throw new Error('should not be called')
          },
        }),
      (err: unknown) => err instanceof DOMException && err.name === 'AbortError',
    )
  })
})

const PIECEWISE_PAYLOAD: PiecewiseRequestPayload = {
  pieces: [
    { expression: 'x^2', condition: 'x < 0' },
    { expression: '2x + 1', condition: '0 <= x < 3' },
  ],
  x_min: -5,
  x_max: 5,
  samples: 200,
  adaptive: false,
}

function makePiecewiseResponse(): PiecewiseResponsePayload {
  return {
    success: true,
    interval: { x_min: -5, x_max: 5 },
    pieces: [
      {
        expression: 'x^2',
        condition: 'x < 0',
        clipped_interval: {
          start: -5,
          end: 0,
          left_included: false,
          right_included: false,
        },
        coordinates: [
          { x: -5, y: 25 },
          { x: 0, y: 0 },
        ],
        endpoints: [{ x: 0, y: 0, included: false, kind: 'open' }],
        unrepresented_endpoints: [],
        discontinuities: [],
        is_complete: true,
      },
      {
        expression: '2x + 1',
        condition: 'x > 10',
        clipped_interval: null,
        coordinates: [],
        endpoints: [],
        discontinuities: [],
        is_complete: true,
      },
    ],
    total_points: 2,
    metadata: {
      is_complete: true,
      piece_count: 2,
      point_budget_exhausted: false,
      max_total_points: 50000,
    },
  }
}

describe('fetchPiecewiseGraph', () => {
  it('posts to /api/v1/piecewise and accepts clipped_interval: null with omitted unrepresented_endpoints', async () => {
    const requestedUrls: string[] = []
    const expected = makePiecewiseResponse()
    const result = await fetchPiecewiseGraph(PIECEWISE_PAYLOAD, undefined, {
      baseUrl: 'https://api.example.com',
      isDev: false,
      fetchFn: async (input) => {
        requestedUrls.push(String(input))
        return new Response(JSON.stringify(expected), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      },
    })

    assert.deepEqual(requestedUrls, ['https://api.example.com/api/v1/piecewise'])
    assert.deepEqual(result, expected)
  })

  it('preserves incomplete/budget-exhausted responses and unrepresented_endpoints', async () => {
    const expected = makePiecewiseResponse()
    expected.pieces[0].unrepresented_endpoints = [{ boundary: 'end', x: 0 }]
    expected.pieces[0].is_complete = false
    expected.metadata.is_complete = false
    expected.metadata.point_budget_exhausted = true

    const result = await fetchPiecewiseGraph(PIECEWISE_PAYLOAD, undefined, {
      isDev: true,
      fetchFn: async () =>
        new Response(JSON.stringify(expected), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    })

    assert.equal(result.metadata.point_budget_exhausted, true)
    assert.equal(result.metadata.is_complete, false)
    assert.deepEqual(result.pieces[0].unrepresented_endpoints, [
      { boundary: 'end', x: 0 },
    ])
  })

  it('rejects malformed piecewise responses including non-finite numbers and invalid endpoints', async () => {
    const badNullClip = makePiecewiseResponse()
    ;(badNullClip.pieces[0].coordinates[0] as { x: number; y: number | null }).x = Number.NaN

    const badEndpoint = makePiecewiseResponse()
    ;(badEndpoint.pieces[0].endpoints[0] as unknown as Record<string, unknown>).kind = 'dashed'

    const badUnrepresented = makePiecewiseResponse()
    ;(badUnrepresented.pieces[0] as unknown as Record<string, unknown>).unrepresented_endpoints = [
      { boundary: 'middle', x: 1 },
    ]

    for (const badBody of [
      JSON.stringify({ success: true }),
      '{"success":true,"interval":{"x_min":null,"x_max":5},"pieces":[],"total_points":0,"metadata":{"is_complete":true,"piece_count":0,"point_budget_exhausted":false,"max_total_points":50000}}',
      JSON.stringify(badNullClip),
      JSON.stringify(badEndpoint),
      JSON.stringify(badUnrepresented),
    ]) {
      await assert.rejects(
        () =>
          fetchPiecewiseGraph(PIECEWISE_PAYLOAD, undefined, {
            isDev: true,
            maxRetries: 0,
            fetchFn: async () =>
              new Response(badBody, {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
              }),
          }),
        (err: unknown) =>
          err instanceof GraphApiError &&
          err.status === 502 &&
          err.retryable === false,
      )
    }
  })
})

const INEQUALITY_PAYLOAD: InequalityRequestPayload = {
  expressions: ['y > x^2'],
  x_min: -5,
  x_max: 5,
  y_min: -2,
  y_max: 10,
  resolution: 40,
}

function makeInequalityResponse(): InequalityResponsePayload {
  return {
    success: true,
    expressions: ['y > x^2'],
    kind: 'explicit_1d',
    bounds: { x_min: -5, x_max: 5, y_min: -2, y_max: 10 },
    resolution: 40,
    strict: true,
    region_grid: {
      x: [-2.5, 2.5],
      y: [1, 7],
      mask: [
        [0, 1],
        [1, 0],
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
            [-1, 1],
            [0, 0],
            [1, 1],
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
            [1, -2],
            [1, 10],
          ],
        ],
      },
    ],
    explicit_branches: [
      {
        coordinates: [
          { x: -1, y: 1 },
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
        strict: true,
        shade_direction: 'above',
      },
    ],
    metadata: {
      is_complete: true,
      budget_exhausted: false,
      evaluations_used: 1600,
      max_evaluations: 250000,
      rejected_candidates: 0,
      uncertain_boundaries: 0,
      uncertain_domain_boundaries: 0,
      stop_reasons: [],
    },
  }
}

describe('fetchInequalityGraph', () => {
  it('posts to /api/v1/inequality and returns explicit_1d responses', async () => {
    const requestedUrls: string[] = []
    const expected = makeInequalityResponse()
    const result = await fetchInequalityGraph(INEQUALITY_PAYLOAD, undefined, {
      baseUrl: 'https://api.example.com',
      isDev: false,
      fetchFn: async (input) => {
        requestedUrls.push(String(input))
        return new Response(JSON.stringify(expected), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      },
    })

    assert.deepEqual(requestedUrls, ['https://api.example.com/api/v1/inequality'])
    assert.deepEqual(result, expected)
  })

  it('accepts nullable region_grid: null, explicit_branches: null, strict: null, and incomplete metadata', async () => {
    const compoundBudgetExhausted = makeInequalityResponse()
    compoundBudgetExhausted.kind = 'compound'
    compoundBudgetExhausted.strict = null
    compoundBudgetExhausted.region_grid = null
    compoundBudgetExhausted.explicit_branches = null
    compoundBudgetExhausted.metadata.is_complete = false
    compoundBudgetExhausted.metadata.budget_exhausted = true
    compoundBudgetExhausted.metadata.stop_reasons = ['evaluation_budget_exhausted']

    const result = await fetchInequalityGraph(INEQUALITY_PAYLOAD, undefined, {
      isDev: true,
      fetchFn: async () =>
        new Response(JSON.stringify(compoundBudgetExhausted), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    })

    assert.equal(result.region_grid, null)
    assert.equal(result.explicit_branches, null)
    assert.equal(result.strict, null)
    assert.equal(result.metadata.budget_exhausted, true)
    assert.equal(result.metadata.is_complete, false)
  })

  it('rejects malformed inequality responses including invalid mask values, domain_exclusion kinds, and non-finite numbers', async () => {
    const badMaskTwo = makeInequalityResponse()
    badMaskTwo.region_grid = { x: [0, 1], y: [0, 1], mask: [[0, 2], [1, 0]] }

    const badMaskNeg = makeInequalityResponse()
    badMaskNeg.region_grid = { x: [0, 1], y: [0, 1], mask: [[-1, 1], [1, 0]] }

    const badExclusionKind = makeInequalityResponse()
    ;(badExclusionKind.domain_exclusions[0] as unknown as Record<string, unknown>).kind =
      'unknown_kind'

    const badNonFinite = makeInequalityResponse()
    badNonFinite.bounds.x_min = Number.POSITIVE_INFINITY

    const badMetadata = makeInequalityResponse()
    ;(badMetadata.metadata as unknown as Record<string, unknown>).evaluations_used = '1600'

    for (const badBody of [
      JSON.stringify({ success: true }),
      JSON.stringify(badMaskTwo),
      JSON.stringify(badMaskNeg),
      JSON.stringify(badExclusionKind),
      JSON.stringify(badNonFinite),
      JSON.stringify(badMetadata),
    ]) {
      await assert.rejects(
        () =>
          fetchInequalityGraph(INEQUALITY_PAYLOAD, undefined, {
            isDev: true,
            maxRetries: 0,
            fetchFn: async () =>
              new Response(badBody, {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
              }),
          }),
        (err: unknown) =>
          err instanceof GraphApiError &&
          err.status === 502 &&
          err.retryable === false,
      )
    }
  })
})

const POLAR_PAYLOAD: PolarRequestPayload = {
  r_expression: 'r = 1/cos(theta)',
  theta_min: 0,
  theta_max: 2 * Math.PI,
  samples: 500,
  adaptive: false,
}

function makePolarResponse(): PolarResponsePayload {
  return {
    success: true,
    r_expression: 'r = 1/cos(theta)',
    adaptive: false,
    total_points: 3,
    coordinates: [
      { theta: 0, r: 1, x: 1, y: 0 },
      { theta: Math.PI / 2, r: null, x: null, y: null },
      { theta: Math.PI, r: -1, x: -1, y: 0 },
    ],
    interval: { theta_min: 0, theta_max: 2 * Math.PI },
    domain: {
      status: 'success',
      equation: '1/cos(theta)',
      domain: {
        type: 'complement',
        base: { type: 'all_reals' },
        excluded: { type: 'integer_lattice', offset: 'pi/2', step: 'pi' },
      },
      boundaries: [{ value: 'pi/2', included: false }],
    },
    theta_discontinuities: [
      {
        theta: Math.PI / 2,
        kind: 'singularity',
        source: 'symbolic',
        bracket: [1.56, 1.58],
      },
      {
        theta: (3 * Math.PI) / 2,
        kind: 'removable',
        source: 'limit_check',
        limit_value: 0,
      },
      {
        theta: 0.5,
        kind: 'jump_discontinuity',
        source: 'limit_check',
      },
      {
        theta: 0,
        kind: 'excluded_boundary',
        source: 'domain',
      },
      {
        theta: 4.5,
        kind: 'uncertain',
        source: 'numerical',
        bracket: [4.49, 4.51],
      },
    ],
    theta_discontinuity_analysis: {
      status: 'complete',
      is_complete: true,
      truncated: false,
      failed: false,
      max_candidates: 200,
      reason: null,
    },
    sampling_metadata: {
      sampling_method: 'uniform',
      evaluations_used: 3,
      max_evaluations: 150000,
      max_depth_reached: 0,
      max_depth: 10,
      coordinate_count: 3,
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

describe('fetchPolarGraph', () => {
  it('posts to /api/v1/polar with payload and accepts valid discontinuity and nullable coordinates', async () => {
    let capturedUrl = ''
    let capturedBody = ''
    const expected = makePolarResponse()

    const result = await fetchPolarGraph(POLAR_PAYLOAD, undefined, {
      isDev: true,
      fetchFn: async (input, init) => {
        capturedUrl = String(input)
        capturedBody = String(init?.body ?? '')
        return new Response(JSON.stringify(expected), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      },
    })

    assert.equal(capturedUrl, '/api/v1/polar')
    assert.deepEqual(JSON.parse(capturedBody), POLAR_PAYLOAD)
    assert.deepEqual(result, expected)
    assert.equal(isPolarResponsePayload(expected), true)
  })

  it('rejects malformed top-level, coordinate, discontinuity, interval, sampling, and domain payloads', async () => {
    const badCoordTheta = makePolarResponse()
    ;(badCoordTheta.coordinates[0] as unknown as Record<string, unknown>).theta =
      '0'

    const badDiscontinuityKind = makePolarResponse()
    ;(
      badDiscontinuityKind.theta_discontinuities[0] as unknown as Record<
        string,
        unknown
      >
    ).kind = 'pole'

    const badInterval = makePolarResponse()
    badInterval.interval = { theta_min: 2, theta_max: 2 }

    const missingSampling = makePolarResponse() as unknown as Record<
      string,
      unknown
    >
    delete missingSampling.sampling_metadata

    const badDomain = makePolarResponse() as unknown as Record<string, unknown>
    badDomain.domain = {
      status: 'unresolved',
      equation: '1/cos(theta)',
      domain: null,
      boundaries: [],
    }

    const badDiscontinuityMeta = makePolarResponse() as unknown as Record<
      string,
      unknown
    >
    badDiscontinuityMeta.theta_discontinuity_analysis = {
      status: 'invalid',
      is_complete: true,
      truncated: false,
      failed: false,
      max_candidates: 200,
    }

    for (const badPayload of [
      null,
      { success: true },
      badCoordTheta,
      badDiscontinuityKind,
      badInterval,
      missingSampling,
      badDomain,
      badDiscontinuityMeta,
    ]) {
      assert.equal(isPolarResponsePayload(badPayload), false)
      await assert.rejects(
        () =>
          fetchPolarGraph(POLAR_PAYLOAD, undefined, {
            isDev: true,
            maxRetries: 0,
            fetchFn: async () =>
              new Response(JSON.stringify(badPayload), {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
              }),
          }),
        (err: unknown) =>
          err instanceof GraphApiError &&
          err.status === 502 &&
          err.retryable === false,
      )
    }
  })

  it('supports AbortController cancellation', async () => {
    const controller = new AbortController()
    controller.abort()

    await assert.rejects(
      () =>
        fetchPolarGraph(POLAR_PAYLOAD, controller.signal, {
          isDev: true,
          fetchFn: async () => makePolarResponse() as unknown as Response,
        }),
      (err: unknown) => err instanceof Error && err.name === 'AbortError',
    )
  })
})

const SURFACE3D_PAYLOAD: ExplicitSurface3DRequest = {
  expression: 'z = x^2 + y^2',
  x_min: -1,
  x_max: 1,
  y_min: -1,
  y_max: 1,
  nx: 3,
  ny: 3,
}

function makeSurface3DResponse(): ExplicitSurface3DResponse {
  return {
    schema_version: '1.0',
    success: true,
    coordinate_system: 'z_up_right_handed',
    expression: 'z = x^2 + y^2',
    normalized_expression: 'x**2 + y**2',
    bounds: {
      x_min: -1,
      x_max: 1,
      y_min: -1,
      y_max: 1,
      z_min: 0,
      z_max: 2,
    },
    nx: 3,
    ny: 3,
    x_values: [-1, 0, 1],
    y_values: [-1, 0, 1],
    z_grid: [
      [2, 1, 2],
      [1, 0, 1],
      [2, 1, 2],
    ],
    metadata: {
      method: 'uniform_grid',
      evaluations_used: 9,
      max_evaluations: 100_000,
      finite_points: 9,
      null_points: 0,
      is_complete: true,
      budget_exhausted: false,
      stop_reasons: [],
    },
  }
}

describe('fetchExplicitSurface3D', () => {
  it('posts to /api/v1/3d/explicit and returns validated response', async () => {
    let calledUrl = ''
    let calledMethod = ''
    let calledBody = ''

    const response = await fetchExplicitSurface3D(SURFACE3D_PAYLOAD, undefined, {
      isDev: true,
      fetchFn: async (input, init) => {
        calledUrl = String(input)
        calledMethod = init?.method ?? ''
        calledBody = String(init?.body ?? '')
        return new Response(JSON.stringify(makeSurface3DResponse()), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      },
    })

    assert.equal(calledUrl, '/api/v1/3d/explicit')
    assert.equal(calledMethod, 'POST')
    assert.deepEqual(JSON.parse(calledBody), SURFACE3D_PAYLOAD)
    assert.equal(response.coordinate_system, 'z_up_right_handed')
    assert.equal(response.z_grid[1][1], 0)
  })

  it('rejects malformed 3D payloads with non-retryable 502 GraphApiError', async () => {
    const badGrid = makeSurface3DResponse() as unknown as Record<string, unknown>
    badGrid.z_grid = [[1, 2]]

    await assert.rejects(
      () =>
        fetchExplicitSurface3D(SURFACE3D_PAYLOAD, undefined, {
          isDev: true,
          maxRetries: 0,
          fetchFn: async () =>
            new Response(JSON.stringify(badGrid), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
        }),
      (err: unknown) =>
        err instanceof GraphApiError &&
        err.status === 502 &&
        err.retryable === false,
    )
  })

  it('propagates HTTP 400 errors and supports AbortController cancellation', async () => {
    await assert.rejects(
      () =>
        fetchExplicitSurface3D(SURFACE3D_PAYLOAD, undefined, {
          isDev: true,
          maxRetries: 0,
          fetchFn: async () =>
            new Response(JSON.stringify({ detail: 'Unknown variable: z' }), {
              status: 400,
              headers: { 'Content-Type': 'application/json' },
            }),
        }),
      (err: unknown) =>
        err instanceof GraphApiError &&
        err.status === 400 &&
        err.message.includes('Unknown variable: z'),
    )

    const controller = new AbortController()
    controller.abort()

    await assert.rejects(
      () =>
        fetchExplicitSurface3D(SURFACE3D_PAYLOAD, controller.signal, {
          isDev: true,
          fetchFn: async () =>
            new Response(JSON.stringify(makeSurface3DResponse()), { status: 200 }),
        }),
      (err: unknown) => err instanceof Error && err.name === 'AbortError',
    )
  })

  it('cancels an in-flight request when AbortController aborts without retrying', async () => {
    const controller = new AbortController()
    let receivedSignal: AbortSignal | null | undefined
    let callCount = 0

    const pending = fetchExplicitSurface3D(SURFACE3D_PAYLOAD, controller.signal, {
      isDev: true,
      maxRetries: 1,
      fetchFn: (_input, init) => {
        callCount += 1
        receivedSignal = init?.signal
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () =>
              reject(
                new DOMException('The operation was aborted.', 'AbortError'),
              ),
            { once: true },
          )
        })
      },
    })

    controller.abort()

    await assert.rejects(
      () => pending,
      (err: unknown) => err instanceof Error && err.name === 'AbortError',
    )
    assert.equal(callCount, 1)
    assert.equal(receivedSignal?.aborted, true)
  })
})
