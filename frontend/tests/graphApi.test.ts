import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  checkBackendHealth,
  fetchEquationGraph,
  fetchParametricGraph,
  GraphApiError,
  resolveApiBaseUrl,
  type GraphRequestPhase,
} from '../src/services/graphApi.ts'
import type {
  GraphRequestPayload,
  ParametricRequestPayload,
  ParametricResponsePayload,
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

  it('throws a configuration error in production when VITE_API_BASE_URL is missing or empty', () => {
    for (const value of [undefined, '', '   ']) {
      assert.throws(
        () => resolveApiBaseUrl(value, false),
        (error: unknown) =>
          error instanceof GraphApiError &&
          error.message.includes('VITE_API_BASE_URL'),
      )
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
