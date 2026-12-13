import type {
  GraphRequestPayload,
  GraphResponsePayload,
} from './graphTypes'

const DEFAULT_REQUEST_TIMEOUT_MS = 30_000

export class GraphApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'GraphApiError'
    this.status = status
  }
}

export interface GraphApiRequestOptions {
  baseUrl?: string
  isDev?: boolean
  timeoutMs?: number
  fetchFn?: typeof fetch
}

function readViteEnvironment(): { baseUrl?: string; isDev: boolean } {
  const env = import.meta.env
  if (!env) {
    return { baseUrl: undefined, isDev: false }
  }
  return {
    baseUrl: env.VITE_API_BASE_URL,
    isDev: Boolean(env.DEV),
  }
}

/**
 * Resolves the backend base URL safely:
 * - If VITE_API_BASE_URL is provided, trims whitespace and trailing slashes and validates format.
 * - In local Vite development (`isDev === true`), falls back to '' so requests use the `/api` dev proxy.
 * - In production (`isDev === false`), throws a configuration error rather than silently targeting the frontend origin.
 */
export function resolveApiBaseUrl(
  rawBaseUrl?: string,
  isDev?: boolean,
): string {
  const viteEnv =
    rawBaseUrl === undefined || isDev === undefined
      ? readViteEnvironment()
      : null

  const candidate = rawBaseUrl !== undefined ? rawBaseUrl : viteEnv?.baseUrl
  const devMode = isDev !== undefined ? isDev : Boolean(viteEnv?.isDev)

  const trimmed = typeof candidate === 'string' ? candidate.trim() : ''

  if (!trimmed) {
    if (devMode) {
      return ''
    }
    throw new GraphApiError(
      'Backend API URL is not configured for production. Set VITE_API_BASE_URL to your deployed backend URL.',
      0,
    )
  }

  const normalized = trimmed.replace(/\/+$/, '')
  if (!normalized || normalized.startsWith('/')) {
    throw new GraphApiError(
      'Invalid VITE_API_BASE_URL configuration. Expected an absolute http:// or https:// URL.',
      0,
    )
  }

  let parsed: URL
  try {
    parsed = new URL(normalized)
  } catch {
    throw new GraphApiError(
      'Invalid VITE_API_BASE_URL configuration. Expected an absolute http:// or https:// URL.',
      0,
    )
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new GraphApiError(
      'Invalid VITE_API_BASE_URL configuration. Only http:// and https:// URLs are supported.',
      0,
    )
  }

  return normalized
}

function formatValidationDetailArray(detail: unknown[]): string | null {
  const messages = detail
    .map((item) => {
      if (
        item !== null &&
        typeof item === 'object' &&
        'msg' in item &&
        typeof item.msg === 'string' &&
        item.msg.trim().length > 0
      ) {
        return item.msg.trim()
      }
      return null
    })
    .filter((msg): msg is string => Boolean(msg))

  return messages.length > 0 ? messages.join('; ') : null
}

async function extractErrorDetail(response: Response): Promise<string> {
  const contentType = response.headers.get('content-type') ?? ''
  const isJson = contentType.toLowerCase().includes('json')

  if (isJson || contentType === '') {
    try {
      const body: unknown = await response.json()
      if (body !== null && typeof body === 'object' && 'detail' in body) {
        if (typeof body.detail === 'string' && body.detail.trim().length > 0) {
          return body.detail.trim()
        }
        if (Array.isArray(body.detail)) {
          const formatted = formatValidationDetailArray(body.detail)
          if (formatted) {
            return formatted
          }
        }
      }
    } catch {
      // Fall through to status-based messaging for non-JSON error bodies.
    }
  }

  if (response.status === 404) {
    return 'Graph API endpoint was not found (HTTP 404). Verify that VITE_API_BASE_URL points to the GraphMind backend.'
  }

  if (
    response.status === 502 ||
    response.status === 503 ||
    response.status === 504
  ) {
    return `The GraphMind backend is temporarily unavailable or waking up (HTTP ${response.status}). Please try again shortly.`
  }

  return `Unexpected server response (HTTP ${response.status}).`
}

function createAbortError(): DOMException {
  return new DOMException('Aborted', 'AbortError')
}

export async function fetchEquationGraph(
  payload: GraphRequestPayload,
  signal?: AbortSignal,
  options?: GraphApiRequestOptions,
): Promise<GraphResponsePayload> {
  if (signal?.aborted) {
    throw createAbortError()
  }

  const baseUrl = resolveApiBaseUrl(options?.baseUrl, options?.isDev)
  const endpoint = `${baseUrl}/api/v1/graph`
  const timeoutMs = options?.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS
  const fetchImpl = options?.fetchFn ?? fetch

  const requestController = new AbortController()
  let abortedByCaller = false
  let timedOut = false

  const handleCallerAbort = () => {
    abortedByCaller = true
    requestController.abort()
  }

  signal?.addEventListener('abort', handleCallerAbort, { once: true })

  const timeoutId =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true
          requestController.abort()
        }, timeoutMs)
      : null

  let response: Response
  try {
    response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: requestController.signal,
    })
  } catch (error) {
    if (abortedByCaller || signal?.aborted) {
      throw createAbortError()
    }
    if (timedOut) {
      throw new GraphApiError(
        'The GraphMind backend took too long to respond. If the server is waking up, please try again shortly.',
        504,
      )
    }
    if (error instanceof GraphApiError) {
      throw error
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new GraphApiError(
        'No internet connection detected. Check your network and try again.',
        0,
      )
    }
    throw new GraphApiError(
      'Unable to reach the GraphMind backend. It may be waking up, temporarily unavailable, or blocked by connection/CORS settings.',
      0,
    )
  } finally {
    if (timeoutId !== null) {
      clearTimeout(timeoutId)
    }
    signal?.removeEventListener('abort', handleCallerAbort)
  }

  if (!response.ok) {
    const detail = await extractErrorDetail(response)
    throw new GraphApiError(detail, response.status)
  }

  const contentType = response.headers.get('content-type') ?? ''
  if (contentType && !contentType.toLowerCase().includes('json')) {
    throw new GraphApiError(
      'Received a non-JSON response from the API endpoint. Verify that VITE_API_BASE_URL points to the GraphMind backend.',
      502,
    )
  }

  let data: unknown
  try {
    data = await response.json()
  } catch {
    throw new GraphApiError(
      'Received an invalid non-JSON response from the API endpoint.',
      502,
    )
  }

  if (
    !data ||
    typeof data !== 'object' ||
    !('coordinates' in data) ||
    !Array.isArray(data.coordinates)
  ) {
    throw new GraphApiError('Malformed response from graph API.', 502)
  }

  return data as GraphResponsePayload
}
