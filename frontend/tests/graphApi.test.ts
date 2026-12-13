import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  fetchEquationGraph,
  GraphApiError,
  resolveApiBaseUrl,
} from '../src/services/graphApi.ts'
import type { GraphRequestPayload } from '../src/services/graphTypes.ts'

const SAMPLE_PAYLOAD: GraphRequestPayload = {
  equation: 'x^2',
  x_min: -10,
  x_max: 10,
  samples: 500,
  adaptive: false,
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
    assert.throws(
      () => resolveApiBaseUrl(undefined, false),
      (error: unknown) =>
        error instanceof GraphApiError &&
        error.message.includes('VITE_API_BASE_URL'),
    )
    assert.throws(
      () => resolveApiBaseUrl('', false),
      (error: unknown) =>
        error instanceof GraphApiError &&
        error.message.includes('VITE_API_BASE_URL'),
    )
    assert.throws(
      () => resolveApiBaseUrl('   ', false),
      (error: unknown) =>
        error instanceof GraphApiError &&
        error.message.includes('VITE_API_BASE_URL'),
    )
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
    assert.throws(
      () => resolveApiBaseUrl('not-a-valid-url', false),
      GraphApiError,
    )
    assert.throws(
      () => resolveApiBaseUrl('https://', false),
      GraphApiError,
    )
    assert.throws(
      () => resolveApiBaseUrl('ftp://graphmind.example.com', false),
      GraphApiError,
    )
    assert.throws(
      () => resolveApiBaseUrl('ws://graphmind.example.com', false),
      GraphApiError,
    )
  })
})

describe('fetchEquationGraph', () => {
  it('targets /api/v1/graph via proxy in dev and VITE_API_BASE_URL in production', async () => {
    const requestedUrls: string[] = []
    const mockFetch: typeof fetch = async (input) => {
      requestedUrls.push(String(input))
      return new Response(
        JSON.stringify({
          success: true,
          equation: 'x^2',
          adaptive: false,
          total_points: 1,
          coordinates: [{ x: 0, y: 0 }],
          interval: { x_min: -10, x_max: 10 },
          domain: { status: 'success', equation: 'x^2', domain: null, boundaries: [] },
          discontinuities: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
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

  it('extracts FastAPI 400 and Pydantic 422 JSON validation errors', async () => {
    await assert.rejects(
      () =>
        fetchEquationGraph(SAMPLE_PAYLOAD, undefined, {
          baseUrl: 'https://api.example.com',
          isDev: false,
          fetchFn: async () =>
            new Response(JSON.stringify({ detail: 'Invalid equation syntax' }), {
              status: 400,
              headers: { 'Content-Type': 'application/json' },
            }),
        }),
      (err: unknown) =>
        err instanceof GraphApiError &&
        err.status === 400 &&
        err.message === 'Invalid equation syntax',
    )

    await assert.rejects(
      () =>
        fetchEquationGraph(SAMPLE_PAYLOAD, undefined, {
          baseUrl: 'https://api.example.com',
          isDev: false,
          fetchFn: async () =>
            new Response(
              JSON.stringify({
                detail: [{ msg: 'x_min must be smaller than x_max' }],
              }),
              {
                status: 422,
                headers: { 'Content-Type': 'application/json' },
              },
            ),
        }),
      (err: unknown) =>
        err instanceof GraphApiError &&
        err.status === 422 &&
        err.message.includes('x_min must be smaller than x_max'),
    )
  })

  it('handles non-JSON HTML 404, 200 HTML, and 503 cold-start/unavailable responses', async () => {
    await assert.rejects(
      () =>
        fetchEquationGraph(SAMPLE_PAYLOAD, undefined, {
          baseUrl: 'https://api.example.com',
          isDev: false,
          fetchFn: async () =>
            new Response('<html><body>404 Not Found</body></html>', {
              status: 404,
              headers: { 'Content-Type': 'text/html' },
            }),
        }),
      (err: unknown) =>
        err instanceof GraphApiError &&
        err.status === 404 &&
        err.message.includes('VITE_API_BASE_URL'),
    )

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

    await assert.rejects(
      () =>
        fetchEquationGraph(SAMPLE_PAYLOAD, undefined, {
          baseUrl: 'https://api.example.com',
          isDev: false,
          fetchFn: async () =>
            new Response('Service Unavailable', {
              status: 503,
              headers: { 'Content-Type': 'text/plain' },
            }),
        }),
      (err: unknown) =>
        err instanceof GraphApiError &&
        err.status === 503 &&
        err.message.includes('waking up'),
    )
  })

  it('handles network failures without falsely claiming every failure is CORS', async () => {
    await assert.rejects(
      () =>
        fetchEquationGraph(SAMPLE_PAYLOAD, undefined, {
          baseUrl: 'https://api.example.com',
          isDev: false,
          fetchFn: async () => {
            throw new TypeError('Failed to fetch')
          },
        }),
      (err: unknown) =>
        err instanceof GraphApiError &&
        err.message.includes('Unable to reach') &&
        err.message.includes('waking up'),
    )
  })

  it('preserves caller AbortError and translates request timeouts cleanly', async () => {
    const controller = new AbortController()
    const abortingFetch: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'))
        })
      })

    const promise = fetchEquationGraph(SAMPLE_PAYLOAD, controller.signal, {
      baseUrl: 'https://api.example.com',
      isDev: false,
      timeoutMs: 5000,
      fetchFn: abortingFetch,
    })
    controller.abort()

    await assert.rejects(
      () => promise,
      (err: unknown) =>
        err instanceof DOMException && err.name === 'AbortError',
    )

    await assert.rejects(
      () =>
        fetchEquationGraph(SAMPLE_PAYLOAD, undefined, {
          baseUrl: 'https://api.example.com',
          isDev: false,
          timeoutMs: 15,
          fetchFn: abortingFetch,
        }),
      (err: unknown) =>
        err instanceof GraphApiError &&
        err.status === 504 &&
        err.message.includes('too long to respond'),
    )
  })
})
