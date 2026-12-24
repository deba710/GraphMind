import type {
  GraphRequestPayload,
  GraphResponsePayload,
  ImplicitRequestPayload,
  ImplicitResponsePayload,
  InequalityRequestPayload,
  InequalityResponsePayload,
  ParametricRequestPayload,
  ParametricResponsePayload,
  PiecewiseRequestPayload,
  PiecewiseResponsePayload,
  PolarRequestPayload,
  PolarResponsePayload,
} from './graphTypes'
import {
  type ExplicitSurface3DRequest,
  type ExplicitSurface3DResponse,
  isExplicitSurface3DResponse,
} from './surface3dTypes.ts'

const DEFAULT_REQUEST_TIMEOUT_MS = 55_000
const DEFAULT_HEALTH_TIMEOUT_MS = 45_000
const DEFAULT_WAKE_UP_NOTICE_MS = 3_500
const DEFAULT_RETRY_DELAY_MS = 1_500
const DEFAULT_MAX_RETRIES = 1

export type GraphRequestPhase = 'connecting' | 'waking_up' | 'processing'

export class GraphApiError extends Error {
  readonly status: number
  readonly retryable: boolean

  constructor(message: string, status: number, retryable = false) {
    super(message)
    this.name = 'GraphApiError'
    this.status = status
    this.retryable = retryable
  }
}

export interface GraphApiRequestOptions {
  baseUrl?: string
  isDev?: boolean
  timeoutMs?: number
  wakeUpNoticeMs?: number
  retryDelayMs?: number
  maxRetries?: number
  isBackendWarm?: boolean
  onPhaseChange?: (phase: GraphRequestPhase) => void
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
 * - When VITE_API_BASE_URL is unset or empty, returns '' in both development and production
 *   so requests use relative same-origin paths (Vite `/api` proxy in dev, `vercel.json` rewrites in production).
 * - If VITE_API_BASE_URL is provided, trims whitespace and trailing slashes and validates an absolute
 *   http(s) URL with a clean hostname and no path, query, or hash.
 */
export function resolveApiBaseUrl(
  rawBaseUrl?: string,
  _isDev?: boolean,
): string {
  const viteEnv =
    rawBaseUrl === undefined
      ? readViteEnvironment()
      : null

  const candidate = rawBaseUrl !== undefined ? rawBaseUrl : viteEnv?.baseUrl
  const trimmed = typeof candidate === 'string' ? candidate.trim() : ''

  if (!trimmed) {
    return ''
  }

  const normalized = trimmed.replace(/\/+$/, '')
  if (!normalized || normalized.startsWith('/')) {
    throw new GraphApiError(
      'Invalid VITE_API_BASE_URL configuration. Expected an absolute http:// or https:// URL.',
      0,
      false,
    )
  }

  let parsed: URL
  try {
    parsed = new URL(normalized)
  } catch {
    throw new GraphApiError(
      'Invalid VITE_API_BASE_URL configuration. Expected an absolute http:// or https:// URL.',
      0,
      false,
    )
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new GraphApiError(
      'Invalid VITE_API_BASE_URL configuration. Only http:// and https:// URLs are supported.',
      0,
      false,
    )
  }

  if (!parsed.hostname || !/^[A-Za-z0-9.-]+$/.test(parsed.hostname)) {
    throw new GraphApiError(
      'Invalid VITE_API_BASE_URL configuration. Hostname contains invalid characters.',
      0,
      false,
    )
  }

  if (parsed.pathname !== '/' || parsed.search !== '' || parsed.hash !== '') {
    throw new GraphApiError(
      'Invalid VITE_API_BASE_URL configuration. Base URL must not include a path, query, or hash.',
      0,
      false,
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

function isTransientStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504
}

async function extractErrorDetail(
  response: Response,
): Promise<{ message: string; retryable: boolean }> {
  const contentType = response.headers.get('content-type') ?? ''
  const isJson = contentType.toLowerCase().includes('json')

  if (isJson || contentType === '') {
    try {
      const body: unknown = await response.json()
      if (body !== null && typeof body === 'object' && 'detail' in body) {
        if (typeof body.detail === 'string' && body.detail.trim().length > 0) {
          return {
            message: body.detail.trim(),
            retryable: response.status >= 500,
          }
        }
        if (Array.isArray(body.detail)) {
          const formatted = formatValidationDetailArray(body.detail)
          if (formatted) {
            return {
              message: formatted,
              retryable: false,
            }
          }
        }
      }
    } catch {
      // Fall through to status-based messaging for non-JSON error bodies.
    }
  }

  if (response.status === 404) {
    return {
      message:
        'Graph API endpoint was not found (HTTP 404). Verify that VITE_API_BASE_URL points to the GraphMind backend.',
      retryable: false,
    }
  }

  if (isTransientStatus(response.status)) {
    return {
      message:
        'The mathematical engine is taking longer than expected. Please try again.',
      retryable: true,
    }
  }

  return {
    message: `Unexpected server response (HTTP ${response.status}).`,
    retryable: response.status >= 500,
  }
}

function createAbortError(): DOMException {
  return new DOMException('Aborted', 'AbortError')
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve()
  }
  if (signal?.aborted) {
    return Promise.reject(createAbortError())
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer)
      reject(createAbortError())
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

function hasCoordinatesPayload(data: unknown): boolean {
  return Boolean(
    data &&
      typeof data === 'object' &&
      'coordinates' in data &&
      Array.isArray(data.coordinates),
  )
}

function hasPolylinesPayload(data: unknown): boolean {
  return Boolean(
    data &&
      typeof data === 'object' &&
      'polylines' in data &&
      Array.isArray(data.polylines),
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isCoordinatePoint(value: unknown): boolean {
  return (
    isRecord(value) &&
    isFiniteNumber(value.x) &&
    (value.y === null || isFiniteNumber(value.y))
  )
}

function isPolyline(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.every(
      (pt) =>
        Array.isArray(pt) &&
        pt.length >= 2 &&
        isFiniteNumber(pt[0]) &&
        isFiniteNumber(pt[1]),
    )
  )
}

function isPolylineList(value: unknown): boolean {
  return Array.isArray(value) && value.every(isPolyline)
}

function isStringArray(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.every((item) => typeof item === 'string')
  )
}

const POLAR_DISCONTINUITY_KINDS = new Set([
  'singularity',
  'jump_discontinuity',
  'removable',
  'excluded_boundary',
  'uncertain',
])

function isPolarCoordinatePoint(value: unknown): boolean {
  return (
    isRecord(value) &&
    isFiniteNumber(value.theta) &&
    (value.r === null || isFiniteNumber(value.r)) &&
    (value.x === null || isFiniteNumber(value.x)) &&
    (value.y === null || isFiniteNumber(value.y))
  )
}

function isDomainBoundary(value: unknown): boolean {
  return (
    isRecord(value) &&
    (typeof value.value === 'string' || isFiniteNumber(value.value)) &&
    (value.included === null || typeof value.included === 'boolean') &&
    (value.status === undefined || value.status === 'unresolved')
  )
}

function isPolarDomainResult(value: unknown): boolean {
  if (!isRecord(value)) return false
  if (typeof value.equation !== 'string') return false
  if (!Array.isArray(value.boundaries) || !value.boundaries.every(isDomainBoundary)) {
    return false
  }
  if (value.status === 'success') {
    return isRecord(value.domain) && typeof value.domain.type === 'string'
  }
  if (value.status === 'unresolved') {
    return value.domain === null && typeof value.reason === 'string'
  }
  return false
}

function isPolarDiscontinuity(value: unknown): boolean {
  if (!isRecord(value)) return false
  if (!isFiniteNumber(value.theta)) return false
  if (
    typeof value.kind !== 'string' ||
    !POLAR_DISCONTINUITY_KINDS.has(value.kind)
  ) {
    return false
  }
  if (typeof value.source !== 'string') return false
  if (value.limit_value !== undefined && !isFiniteNumber(value.limit_value)) {
    return false
  }
  if (
    value.bracket !== undefined &&
    (!Array.isArray(value.bracket) ||
      value.bracket.length !== 2 ||
      !isFiniteNumber(value.bracket[0]) ||
      !isFiniteNumber(value.bracket[1]))
  ) {
    return false
  }
  return true
}

function isPolarDiscontinuityAnalysisMetadata(value: unknown): boolean {
  if (!isRecord(value)) return false
  if (
    value.status !== 'complete' &&
    value.status !== 'truncated' &&
    value.status !== 'failed'
  ) {
    return false
  }
  if (
    typeof value.is_complete !== 'boolean' ||
    typeof value.truncated !== 'boolean' ||
    typeof value.failed !== 'boolean' ||
    !isFiniteNumber(value.max_candidates)
  ) {
    return false
  }
  if (
    value.reason !== undefined &&
    value.reason !== null &&
    typeof value.reason !== 'string'
  ) {
    return false
  }
  return true
}

function isPolarSamplingMetadata(value: unknown): boolean {
  if (!isRecord(value)) return false
  if (
    value.sampling_method !== 'adaptive' &&
    value.sampling_method !== 'uniform'
  ) {
    return false
  }
  return (
    isFiniteNumber(value.evaluations_used) &&
    isFiniteNumber(value.max_evaluations) &&
    isFiniteNumber(value.max_depth_reached) &&
    isFiniteNumber(value.max_depth) &&
    isFiniteNumber(value.coordinate_count) &&
    isFiniteNumber(value.max_coordinates) &&
    typeof value.is_complete === 'boolean' &&
    typeof value.budget_exhausted === 'boolean' &&
    typeof value.evaluation_budget_exhausted === 'boolean' &&
    typeof value.coordinate_budget_exhausted === 'boolean' &&
    typeof value.depth_limit_reached === 'boolean' &&
    isStringArray(value.stop_reasons)
  )
}

export function isPolarResponsePayload(
  data: unknown,
): data is PolarResponsePayload {
  if (!isRecord(data)) return false
  if (
    typeof data.success !== 'boolean' ||
    typeof data.r_expression !== 'string' ||
    typeof data.adaptive !== 'boolean' ||
    !isFiniteNumber(data.total_points) ||
    data.total_points < 0
  ) {
    return false
  }

  if (
    !isRecord(data.interval) ||
    !isFiniteNumber(data.interval.theta_min) ||
    !isFiniteNumber(data.interval.theta_max) ||
    data.interval.theta_min >= data.interval.theta_max
  ) {
    return false
  }

  if (
    !Array.isArray(data.coordinates) ||
    !data.coordinates.every(isPolarCoordinatePoint)
  ) {
    return false
  }

  if (!isPolarDomainResult(data.domain)) return false

  if (
    !Array.isArray(data.theta_discontinuities) ||
    !data.theta_discontinuities.every(isPolarDiscontinuity)
  ) {
    return false
  }

  if (!isPolarDiscontinuityAnalysisMetadata(data.theta_discontinuity_analysis)) {
    return false
  }

  if (!isPolarSamplingMetadata(data.sampling_metadata)) return false

  return true
}

function hasPiecewisePayload(data: unknown): boolean {
  if (!isRecord(data)) return false
  if (typeof data.success !== 'boolean') return false
  if (
    !isRecord(data.interval) ||
    !isFiniteNumber(data.interval.x_min) ||
    !isFiniteNumber(data.interval.x_max)
  ) {
    return false
  }
  if (!isFiniteNumber(data.total_points)) return false

  const meta = data.metadata
  if (
    !isRecord(meta) ||
    typeof meta.is_complete !== 'boolean' ||
    !isFiniteNumber(meta.piece_count) ||
    typeof meta.point_budget_exhausted !== 'boolean' ||
    !isFiniteNumber(meta.max_total_points)
  ) {
    return false
  }

  if (!Array.isArray(data.pieces)) return false
  return data.pieces.every((piece) => {
    if (!isRecord(piece)) return false
    if (
      typeof piece.expression !== 'string' ||
      typeof piece.condition !== 'string' ||
      typeof piece.is_complete !== 'boolean'
    ) {
      return false
    }

    if (
      piece.clipped_interval !== null &&
      (!isRecord(piece.clipped_interval) ||
        !isFiniteNumber(piece.clipped_interval.start) ||
        !isFiniteNumber(piece.clipped_interval.end) ||
        typeof piece.clipped_interval.left_included !== 'boolean' ||
        typeof piece.clipped_interval.right_included !== 'boolean')
    ) {
      return false
    }

    if (!Array.isArray(piece.coordinates) || !piece.coordinates.every(isCoordinatePoint)) {
      return false
    }

    if (
      !Array.isArray(piece.endpoints) ||
      !piece.endpoints.every(
        (ep) =>
          isRecord(ep) &&
          isFiniteNumber(ep.x) &&
          isFiniteNumber(ep.y) &&
          typeof ep.included === 'boolean' &&
          (ep.kind === 'open' || ep.kind === 'closed'),
      )
    ) {
      return false
    }

    if (
      piece.unrepresented_endpoints !== undefined &&
      (!Array.isArray(piece.unrepresented_endpoints) ||
        !piece.unrepresented_endpoints.every(
          (u) =>
            isRecord(u) &&
            (u.boundary === 'start' || u.boundary === 'end' || u.boundary === 'point') &&
            isFiniteNumber(u.x),
        ))
    ) {
      return false
    }

    if (
      !Array.isArray(piece.discontinuities) ||
      !piece.discontinuities.every(
        (d) => isRecord(d) && isFiniteNumber(d.x) && typeof d.type === 'string',
      )
    ) {
      return false
    }

    return true
  })
}

function hasInequalityPayload(data: unknown): boolean {
  if (!isRecord(data)) return false
  if (typeof data.success !== 'boolean') return false
  if (!isStringArray(data.expressions)) return false
  if (
    data.kind !== 'explicit_1d' &&
    data.kind !== 'implicit_2d' &&
    data.kind !== 'compound'
  ) {
    return false
  }

  if (
    !isRecord(data.bounds) ||
    !isFiniteNumber(data.bounds.x_min) ||
    !isFiniteNumber(data.bounds.x_max) ||
    !isFiniteNumber(data.bounds.y_min) ||
    !isFiniteNumber(data.bounds.y_max)
  ) {
    return false
  }

  if (!isFiniteNumber(data.resolution)) return false
  if (data.strict !== null && typeof data.strict !== 'boolean') return false

  if (data.region_grid !== null) {
    if (
      !isRecord(data.region_grid) ||
      !Array.isArray(data.region_grid.x) ||
      !data.region_grid.x.every(isFiniteNumber) ||
      !Array.isArray(data.region_grid.y) ||
      !data.region_grid.y.every(isFiniteNumber) ||
      !Array.isArray(data.region_grid.mask) ||
      !data.region_grid.mask.every(
        (row) =>
          Array.isArray(row) &&
          row.every((cell) => cell === 0 || cell === 1),
      )
    ) {
      return false
    }
  }

  if (
    !Array.isArray(data.boundaries) ||
    !data.boundaries.every(
      (b) =>
        isRecord(b) &&
        typeof b.expression === 'string' &&
        b.boundary_kind === 'zero_level' &&
        typeof b.strict === 'boolean' &&
        typeof b.included === 'boolean' &&
        isPolylineList(b.polylines),
    )
  ) {
    return false
  }

  if (
    !Array.isArray(data.domain_exclusions) ||
    !data.domain_exclusions.every(
      (ex) =>
        isRecord(ex) &&
        typeof ex.expression === 'string' &&
        ex.boundary_kind === 'domain_exclusion' &&
        (ex.kind === 'pole' ||
          ex.kind === 'domain_boundary' ||
          ex.kind === 'removable_singularity') &&
        typeof ex.included === 'boolean' &&
        typeof ex.strict === 'boolean' &&
        isPolylineList(ex.polylines),
    )
  ) {
    return false
  }

  if (data.explicit_branches !== null) {
    if (
      !Array.isArray(data.explicit_branches) ||
      !data.explicit_branches.every(
        (br) =>
          isRecord(br) &&
          Array.isArray(br.coordinates) &&
          br.coordinates.every(isCoordinatePoint) &&
          typeof br.strict === 'boolean' &&
          (br.shade_direction === 'above' || br.shade_direction === 'below'),
      )
    ) {
      return false
    }
  }

  const meta = data.metadata
  if (
    !isRecord(meta) ||
    typeof meta.is_complete !== 'boolean' ||
    typeof meta.budget_exhausted !== 'boolean' ||
    !isFiniteNumber(meta.evaluations_used) ||
    !isFiniteNumber(meta.max_evaluations) ||
    !isFiniteNumber(meta.rejected_candidates) ||
    !isFiniteNumber(meta.uncertain_boundaries) ||
    !isFiniteNumber(meta.uncertain_domain_boundaries) ||
    !isStringArray(meta.stop_reasons)
  ) {
    return false
  }

  return true
}

async function performSingleGraphRequest<TRequest, TResponse>(
  endpoint: string,
  payload: TRequest,
  signal: AbortSignal | undefined,
  options: {
    timeoutMs: number
    wakeUpNoticeMs: number
    isBackendWarm: boolean
    onPhaseChange?: (phase: GraphRequestPhase) => void
    fetchImpl: typeof fetch
    validateResponse?: (data: unknown) => boolean
  },
): Promise<TResponse> {
  const {
    timeoutMs,
    wakeUpNoticeMs,
    isBackendWarm,
    onPhaseChange,
    fetchImpl,
    validateResponse = hasCoordinatesPayload,
  } = options

  const requestController = new AbortController()
  let abortedByCaller = false
  let timedOut = false

  const handleCallerAbort = () => {
    abortedByCaller = true
    requestController.abort()
  }

  signal?.addEventListener('abort', handleCallerAbort, { once: true })

  onPhaseChange?.(isBackendWarm ? 'processing' : 'connecting')

  const wakeUpTimerId =
    !isBackendWarm && wakeUpNoticeMs > 0
      ? setTimeout(() => {
          if (!abortedByCaller && !timedOut) {
            onPhaseChange?.('waking_up')
          }
        }, wakeUpNoticeMs)
      : null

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
        'The mathematical engine is taking longer than expected. Please try again.',
        504,
        true,
      )
    }
    if (error instanceof GraphApiError) {
      throw error
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new GraphApiError(
        'No internet connection detected. Check your network and try again.',
        0,
        true,
      )
    }
    throw new GraphApiError(
      'Unable to reach the GraphMind backend. It may be waking up, temporarily unavailable, or blocked by connection/CORS settings.',
      0,
      true,
    )
  } finally {
    if (wakeUpTimerId !== null) {
      clearTimeout(wakeUpTimerId)
    }
    if (timeoutId !== null) {
      clearTimeout(timeoutId)
    }
    signal?.removeEventListener('abort', handleCallerAbort)
  }

  if (!response.ok) {
    const detail = await extractErrorDetail(response)
    throw new GraphApiError(detail.message, response.status, detail.retryable)
  }

  const contentType = response.headers.get('content-type') ?? ''
  if (contentType && !contentType.toLowerCase().includes('json')) {
    throw new GraphApiError(
      'Received a non-JSON response from the API endpoint. Verify that VITE_API_BASE_URL points to the GraphMind backend.',
      502,
      false,
    )
  }

  let data: unknown
  try {
    data = await response.json()
  } catch {
    throw new GraphApiError(
      'Received an invalid non-JSON response from the API endpoint.',
      502,
      false,
    )
  }

  if (!validateResponse(data)) {
    throw new GraphApiError('Malformed response from graph API.', 502, false)
  }

  return data as TResponse
}

function shouldRetryAttempt(error: unknown): boolean {
  if (!(error instanceof GraphApiError)) {
    return false
  }
  if (!error.retryable) {
    return false
  }
  // Never auto-retry after a full 55s timeout or offline state; let user trigger manual Retry.
  if (error.status === 504 && error.message.includes('taking longer')) {
    return false
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false
  }
  // Retry transient network errors (status 0) or transient gateway errors (502/503/504).
  return error.status === 0 || isTransientStatus(error.status)
}

async function postGraphApi<TRequest, TResponse>(
  endpointPath: string,
  payload: TRequest,
  signal?: AbortSignal,
  options?: GraphApiRequestOptions,
  validateResponse?: (data: unknown) => boolean,
): Promise<TResponse> {
  if (signal?.aborted) {
    throw createAbortError()
  }

  const baseUrl = resolveApiBaseUrl(options?.baseUrl, options?.isDev)
  const endpoint = `${baseUrl}${endpointPath}`
  const timeoutMs = options?.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS
  const wakeUpNoticeMs = options?.wakeUpNoticeMs ?? DEFAULT_WAKE_UP_NOTICE_MS
  const retryDelayMs = options?.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS
  const maxRetries = Math.min(1, Math.max(0, options?.maxRetries ?? DEFAULT_MAX_RETRIES))
  const fetchImpl = options?.fetchFn ?? fetch

  let attempt = 0
  while (true) {
    try {
      return await performSingleGraphRequest<TRequest, TResponse>(
        endpoint,
        payload,
        signal,
        {
          timeoutMs,
          wakeUpNoticeMs,
          isBackendWarm: Boolean(options?.isBackendWarm),
          onPhaseChange: options?.onPhaseChange,
          fetchImpl,
          validateResponse,
        },
      )
    } catch (error) {
      if (
        (error instanceof DOMException && error.name === 'AbortError') ||
        signal?.aborted
      ) {
        throw createAbortError()
      }

      if (attempt < maxRetries && shouldRetryAttempt(error)) {
        attempt += 1
        options?.onPhaseChange?.('waking_up')
        await sleepWithAbort(retryDelayMs, signal)
        continue
      }

      if (
        error instanceof GraphApiError &&
        error.status === 0 &&
        error.retryable &&
        attempt > 0
      ) {
        throw new GraphApiError(
          'The mathematical engine is taking longer than expected. Please try again.',
          0,
          true,
        )
      }

      throw error
    }
  }
}

export async function fetchEquationGraph(
  payload: GraphRequestPayload,
  signal?: AbortSignal,
  options?: GraphApiRequestOptions,
): Promise<GraphResponsePayload> {
  return postGraphApi<GraphRequestPayload, GraphResponsePayload>(
    '/api/v1/graph',
    payload,
    signal,
    options,
  )
}

export async function fetchParametricGraph(
  payload: ParametricRequestPayload,
  signal?: AbortSignal,
  options?: GraphApiRequestOptions,
): Promise<ParametricResponsePayload> {
  return postGraphApi<ParametricRequestPayload, ParametricResponsePayload>(
    '/api/v1/parametric',
    payload,
    signal,
    options,
  )
}

export async function fetchImplicitGraph(
  payload: ImplicitRequestPayload,
  signal?: AbortSignal,
  options?: GraphApiRequestOptions,
): Promise<ImplicitResponsePayload> {
  return postGraphApi<ImplicitRequestPayload, ImplicitResponsePayload>(
    '/api/v1/implicit',
    payload,
    signal,
    options,
    hasPolylinesPayload,
  )
}

export async function fetchPiecewiseGraph(
  payload: PiecewiseRequestPayload,
  signal?: AbortSignal,
  options?: GraphApiRequestOptions,
): Promise<PiecewiseResponsePayload> {
  return postGraphApi<PiecewiseRequestPayload, PiecewiseResponsePayload>(
    '/api/v1/piecewise',
    payload,
    signal,
    options,
    hasPiecewisePayload,
  )
}

export async function fetchInequalityGraph(
  payload: InequalityRequestPayload,
  signal?: AbortSignal,
  options?: GraphApiRequestOptions,
): Promise<InequalityResponsePayload> {
  return postGraphApi<InequalityRequestPayload, InequalityResponsePayload>(
    '/api/v1/inequality',
    payload,
    signal,
    options,
    hasInequalityPayload,
  )
}

export async function fetchPolarGraph(
  payload: PolarRequestPayload,
  signal?: AbortSignal,
  options?: GraphApiRequestOptions,
): Promise<PolarResponsePayload> {
  return postGraphApi<PolarRequestPayload, PolarResponsePayload>(
    '/api/v1/polar',
    payload,
    signal,
    options,
    isPolarResponsePayload,
  )
}

export async function fetchExplicitSurface3D(
  payload: ExplicitSurface3DRequest,
  signal?: AbortSignal,
  options?: GraphApiRequestOptions,
): Promise<ExplicitSurface3DResponse> {
  return postGraphApi<ExplicitSurface3DRequest, ExplicitSurface3DResponse>(
    '/api/v1/3d/explicit',
    payload,
    signal,
    options,
    isExplicitSurface3DResponse,
  )
}

/**
 * Lightweight, non-blocking backend warm-up check against `GET /health`.
 * Never throws or triggers UI errors if unavailable.
 */
export async function checkBackendHealth(
  signal?: AbortSignal,
  options?: Pick<
    GraphApiRequestOptions,
    'baseUrl' | 'isDev' | 'timeoutMs' | 'fetchFn'
  >,
): Promise<boolean> {
  if (signal?.aborted) {
    return false
  }

  let baseUrl: string
  try {
    baseUrl = resolveApiBaseUrl(options?.baseUrl, options?.isDev)
  } catch {
    return false
  }

  const timeoutMs = options?.timeoutMs ?? DEFAULT_HEALTH_TIMEOUT_MS
  const fetchImpl = options?.fetchFn ?? fetch
  const controller = new AbortController()

  const onAbort = () => controller.abort()
  signal?.addEventListener('abort', onAbort, { once: true })

  const timer =
    timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : null

  try {
    const response = await fetchImpl(`${baseUrl}/health`, {
      method: 'GET',
      signal: controller.signal,
    })
    if (!response.ok) {
      return false
    }
    const body: unknown = await response.json()
    return (
      body !== null &&
      typeof body === 'object' &&
      'status' in body &&
      body.status === 'ok'
    )
  } catch {
    return false
  } finally {
    if (timer !== null) {
      clearTimeout(timer)
    }
    signal?.removeEventListener('abort', onAbort)
  }
}
