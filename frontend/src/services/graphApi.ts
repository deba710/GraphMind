import type {
  GraphRequestPayload,
  GraphResponsePayload,
} from './graphTypes'

export class GraphApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'GraphApiError'
    this.status = status
  }
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(
  /\/+$/,
  '',
)

async function extractErrorDetail(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json()
    if (
      body !== null &&
      typeof body === 'object' &&
      'detail' in body &&
      typeof body.detail === 'string' &&
      body.detail.trim().length > 0
    ) {
      return body.detail
    }
  } catch {
    // Non-JSON error body; fall through to HTTP status message.
  }

  return `Request failed with status ${response.status}`
}

export async function fetchEquationGraph(
  payload: GraphRequestPayload,
  signal?: AbortSignal,
): Promise<GraphResponsePayload> {
  const response = await fetch(`${API_BASE_URL}/api/v1/graph`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    signal,
  })

  if (!response.ok) {
    const detail = await extractErrorDetail(response)
    throw new GraphApiError(detail, response.status)
  }

  const data = (await response.json()) as GraphResponsePayload
  if (!data || !Array.isArray(data.coordinates)) {
    throw new GraphApiError('Malformed response from graph API', 502)
  }

  return data
}
