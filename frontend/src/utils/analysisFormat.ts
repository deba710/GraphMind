import type {
  ImplicitResponsePayload,
  InequalityDomainExclusion,
  InequalityResponsePayload,
  ParametricDiscontinuity,
  ParametricDomainResult,
  ParametricResponsePayload,
  ParametricSamplingMetadata,
  PiecewiseResponsePayload,
  PolarDiscontinuity,
  PolarResponsePayload,
} from '../services/graphTypes'
import type { ExplicitSurface3DResponse } from '../services/surface3dTypes'
import type {
  DiscontinuityAnalysisMetadata,
  DiscontinuityResult,
  DomainBoundary,
  DomainEndpointValue,
  DomainResult,
  SerializedDomainSet,
} from '../types/analysis'

export interface FormattedDomainSummary {
  summary: string
  isUnresolved: boolean
  reason: string | null
}

export interface FormattedBoundary {
  label: string
  inclusionLabel: 'included' | 'excluded' | 'unresolved'
  isUnresolved: boolean
}

export interface FormattedDiscontinuity {
  xLabel: string
  typeLabel: string
  detail: string
}

export interface FormattedAnalysisCompleteness {
  label: string
  isComplete: boolean
  reason: string | null
}

export function formatNumericValue(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 'unavailable'
  }
  const normalized = Object.is(value, -0) ? 0 : value
  const absVal = Math.abs(normalized)
  if (absVal >= 1e6 || (absVal > 0 && absVal < 1e-4)) {
    return Number(normalized.toPrecision(6)).toString()
  }
  return Number(normalized.toFixed(6)).toString()
}

export function formatDomainEndpoint(
  value: DomainEndpointValue | null | undefined,
): string {
  if (value === null || value === undefined) {
    return '?'
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? formatNumericValue(value) : String(value)
  }
  if (typeof value !== 'string') {
    return '?'
  }
  const trimmed = value.trim()
  if (!trimmed) {
    return '?'
  }
  if (trimmed === 'oo' || trimmed === '+oo') {
    return '∞'
  }
  if (trimmed === '-oo') {
    return '−∞'
  }
  return trimmed
}

export function formatSerializedDomainSet(
  domain: SerializedDomainSet | null | undefined,
): string {
  if (!domain || typeof domain !== 'object' || !('type' in domain)) {
    return 'Unresolved domain'
  }

  switch (domain.type) {
    case 'all_reals':
      return 'ℝ (−∞, ∞)'

    case 'empty':
      return '∅ (empty set)'

    case 'interval': {
      const left = domain.left_included ? '[' : '('
      const right = domain.right_included ? ']' : ')'
      return `${left}${formatDomainEndpoint(domain.start)}, ${formatDomainEndpoint(domain.end)}${right}`
    }

    case 'union': {
      if (!Array.isArray(domain.components) || domain.components.length === 0) {
        return '∅ (empty set)'
      }
      return domain.components
        .map((component) => formatSerializedDomainSet(component))
        .join(' ∪ ')
    }

    case 'finite_set': {
      if (!Array.isArray(domain.values) || domain.values.length === 0) {
        return '∅ (empty set)'
      }
      return `{${domain.values.map(formatDomainEndpoint).join(', ')}}`
    }

    case 'complement': {
      const baseText = formatSerializedDomainSet(domain.base)
      const excludedText = formatSerializedDomainSet(domain.excluded)
      const needsParens =
        domain.excluded &&
        (domain.excluded.type === 'union' || domain.excluded.type === 'complement')
      return needsParens
        ? `${baseText} \\ (${excludedText})`
        : `${baseText} \\ ${excludedText}`
    }

    case 'integer_lattice': {
      const offset =
        typeof domain.offset === 'string' && domain.offset.trim().length > 0
          ? domain.offset.trim()
          : '?'
      const step =
        typeof domain.step === 'string' && domain.step.trim().length > 0
          ? domain.step.trim()
          : '?'
      if (offset === '0') {
        return `{ ${step}·k | k ∈ ℤ }`
      }
      return `{ ${offset} + ${step}·k | k ∈ ℤ }`
    }

    default:
      return 'Unresolved domain'
  }
}

export function formatDomainResult(
  result: DomainResult | null | undefined,
): FormattedDomainSummary {
  if (!result) {
    return {
      summary: 'No domain data',
      isUnresolved: true,
      reason: null,
    }
  }

  if (result.status === 'unresolved' || !result.domain) {
    const reason =
      result.status === 'unresolved' &&
      typeof result.reason === 'string' &&
      result.reason.trim().length > 0
        ? result.reason.trim()
        : 'Domain could not be determined symbolically.'
    return {
      summary: 'Unresolved domain',
      isUnresolved: true,
      reason,
    }
  }

  return {
    summary: formatSerializedDomainSet(result.domain),
    isUnresolved: false,
    reason: null,
  }
}

export function formatDomainBoundary(
  boundary: DomainBoundary,
): FormattedBoundary {
  const isUnresolved =
    boundary.status === 'unresolved' || boundary.included === null
  return {
    label: formatDomainEndpoint(boundary.value),
    inclusionLabel: isUnresolved
      ? 'unresolved'
      : boundary.included
        ? 'included'
        : 'excluded',
    isUnresolved,
  }
}

export function formatDiscontinuityType(
  type: DiscontinuityResult['type'] | string,
): string {
  switch (type) {
    case 'vertical_asymptote':
      return 'Vertical asymptote'
    case 'removable':
      return 'Removable discontinuity'
    case 'jump_discontinuity':
      return 'Jump discontinuity'
    case 'unknown':
      return 'Uncertain / oscillatory'
    default:
      return 'Unknown discontinuity'
  }
}

export function formatDiscontinuityDetail(
  item: DiscontinuityResult,
): FormattedDiscontinuity {
  const xLabel = `x = ${formatNumericValue(item.x)}`
  const typeLabel = formatDiscontinuityType(item.type)

  let detail: string
  if (item.type === 'removable') {
    if (typeof item.limit_value === 'number' && Number.isFinite(item.limit_value)) {
      detail = `limit = ${formatNumericValue(item.limit_value)}`
    } else if (
      Array.isArray(item.missing_point) &&
      item.missing_point.length === 2 &&
      Number.isFinite(item.missing_point[1])
    ) {
      detail = `missing point (${formatNumericValue(item.missing_point[0])}, ${formatNumericValue(item.missing_point[1])})`
    } else {
      detail = 'finite limit'
    }
  } else if (item.type === 'vertical_asymptote') {
    detail = 'asymptotic divergence'
  } else if (item.type === 'jump_discontinuity') {
    detail = 'unequal one-sided limits'
  } else {
    detail = 'classification uncertain'
  }

  return { xLabel, typeLabel, detail }
}

export function formatDiscontinuityAnalysisStatus(
  meta: DiscontinuityAnalysisMetadata | undefined,
): FormattedAnalysisCompleteness {
  if (!meta) {
    return {
      label: 'Not reported',
      isComplete: true,
      reason: null,
    }
  }

  const reason =
    typeof meta.reason === 'string' && meta.reason.trim().length > 0
      ? meta.reason.trim()
      : null

  if (meta.status === 'failed' || meta.failed) {
    return {
      label: 'Incomplete (symbolic search failed)',
      isComplete: false,
      reason,
    }
  }

  if (meta.status === 'truncated' || meta.truncated) {
    return {
      label: `Truncated (max ${meta.max_candidates} candidates)`,
      isComplete: false,
      reason,
    }
  }

  return {
    label: meta.is_complete ? 'Complete' : 'Incomplete',
    isComplete: Boolean(meta.is_complete),
    reason,
  }
}

export interface FormattedParametricDomainBoundary extends FormattedBoundary {
  tLabel: string
}

export interface FormattedParametricDomainItem {
  summary: string
  isUnresolved: boolean
  reason: string | null
  boundaries: FormattedParametricDomainBoundary[]
}

export interface FormattedParametricDomains {
  shared: FormattedParametricDomainItem
  xComponent: FormattedParametricDomainItem
  yComponent: FormattedParametricDomainItem
}

export interface FormattedParametricDiscontinuity {
  tLabel: string
  kindLabel: string
  componentLabel: string
  source: string
  bracketLabel: string | null
}

export interface FormattedParametricSampling {
  methodLabel: string
  evaluationsLabel: string
  coordinatesLabel: string
  depthLabel: string
  isComplete: boolean
  completenessLabel: string
  budgetExhausted: boolean
  stopReasons: string[]
}

export interface FormattedParametricCoordinateSummary {
  totalPoints: number
  tIntervalLabel: string
  definedCount: number
  undefinedCount: number
  xRangeLabel: string
  yRangeLabel: string
}

function formatSingleParametricDomain(
  result: DomainResult | null | undefined,
): FormattedParametricDomainItem {
  const formatted = formatDomainResult(result)
  const rawBoundaries = Array.isArray(result?.boundaries)
    ? result.boundaries
    : []
  const boundaries: FormattedParametricDomainBoundary[] = rawBoundaries.map(
    (boundary) => {
      const item = formatDomainBoundary(boundary)
      return {
        ...item,
        tLabel: `t = ${item.label}`,
      }
    },
  )

  return {
    summary: formatted.summary,
    isUnresolved: formatted.isUnresolved,
    reason: formatted.reason,
    boundaries,
  }
}

export function formatParametricDomains(
  domain: ParametricDomainResult | null | undefined,
): FormattedParametricDomains {
  return {
    shared: formatSingleParametricDomain(domain?.shared_parameter_domain),
    xComponent: formatSingleParametricDomain(domain?.x_component_domain),
    yComponent: formatSingleParametricDomain(domain?.y_component_domain),
  }
}

export function formatParametricDiscontinuityKind(
  kind: ParametricDiscontinuity['kind'] | string,
): string {
  switch (kind) {
    case 'singularity':
      return 'Singularity'
    case 'excluded_boundary':
      return 'Excluded boundary'
    case 'uncertain':
      return 'Uncertain'
    default:
      return 'Unknown discontinuity'
  }
}

export function formatParametricDiscontinuityComponent(
  component: ParametricDiscontinuity['component'] | string,
): string {
  switch (component) {
    case 'x':
      return 'x(t)'
    case 'y':
      return 'y(t)'
    case 'both':
      return 'x(t) & y(t)'
    default:
      return 'Unknown component'
  }
}

export function formatParametricDiscontinuity(
  item: ParametricDiscontinuity,
): FormattedParametricDiscontinuity {
  const tLabel = `t = ${formatNumericValue(item.t)}`
  const kindLabel = formatParametricDiscontinuityKind(item.kind)
  const componentLabel = formatParametricDiscontinuityComponent(item.component)
  const source =
    typeof item.source === 'string' && item.source.trim().length > 0
      ? item.source.trim()
      : 'unknown'

  let bracketLabel: string | null = null
  if (
    Array.isArray(item.bracket) &&
    item.bracket.length === 2 &&
    typeof item.bracket[0] === 'number' &&
    typeof item.bracket[1] === 'number' &&
    Number.isFinite(item.bracket[0]) &&
    Number.isFinite(item.bracket[1]) &&
    item.bracket[0] <= item.bracket[1]
  ) {
    bracketLabel = `[${formatNumericValue(item.bracket[0])}, ${formatNumericValue(item.bracket[1])}]`
  }

  return {
    tLabel,
    kindLabel,
    componentLabel,
    source,
    bracketLabel,
  }
}

function formatBudgetCount(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 'unavailable'
  }
  return String(Math.trunc(value))
}

function formatStopReason(reason: string): string | null {
  const trimmed = reason.trim()
  if (!trimmed) {
    return null
  }
  switch (trimmed) {
    case 'evaluation_budget_exhausted':
      return 'Evaluation budget exhausted'
    case 'coordinate_budget_exhausted':
      return 'Coordinate budget exhausted'
    case 'depth_limit_reached':
      return 'Maximum recursion depth reached'
    default: {
      const normalized = trimmed.replace(/_/g, ' ')
      return normalized.charAt(0).toUpperCase() + normalized.slice(1)
    }
  }
}

export function formatParametricSamplingMetadata(
  meta: ParametricSamplingMetadata | null | undefined,
): FormattedParametricSampling {
  if (!meta) {
    return {
      methodLabel: 'Unavailable',
      evaluationsLabel: 'unavailable',
      coordinatesLabel: 'unavailable',
      depthLabel: 'unavailable',
      isComplete: false,
      completenessLabel: 'Not reported',
      budgetExhausted: false,
      stopReasons: [],
    }
  }

  const stopReasons: string[] = []
  const seen = new Set<string>()
  if (Array.isArray(meta.stop_reasons)) {
    for (const raw of meta.stop_reasons) {
      if (typeof raw !== 'string') continue
      const formatted = formatStopReason(raw)
      if (formatted && !seen.has(formatted)) {
        seen.add(formatted)
        stopReasons.push(formatted)
      }
    }
  }

  const isComplete = Boolean(meta.is_complete)
  const budgetExhausted = Boolean(
    meta.budget_exhausted ||
      meta.evaluation_budget_exhausted ||
      meta.coordinate_budget_exhausted,
  )

  return {
    methodLabel: meta.sampling_method === 'adaptive' ? 'Adaptive' : 'Uniform',
    evaluationsLabel: `${formatBudgetCount(meta.evaluations_used)} / ${formatBudgetCount(meta.max_evaluations)}`,
    coordinatesLabel: `${formatBudgetCount(meta.coordinate_count)} / ${formatBudgetCount(meta.max_coordinates)}`,
    depthLabel: `${formatBudgetCount(meta.max_depth_reached)} / ${formatBudgetCount(meta.max_depth)}`,
    isComplete,
    completenessLabel: isComplete ? 'Complete' : 'Incomplete',
    budgetExhausted,
    stopReasons,
  }
}

export function formatParametricCoordinateSummary(
  data: ParametricResponsePayload | null | undefined,
): FormattedParametricCoordinateSummary {
  const coords = Array.isArray(data?.coordinates) ? data.coordinates : []

  let definedCount = 0
  let undefinedCount = 0
  let minX: number | null = null
  let maxX: number | null = null
  let minY: number | null = null
  let maxY: number | null = null

  for (const point of coords) {
    const hasFiniteX =
      typeof point.x === 'number' && Number.isFinite(point.x)
    const hasFiniteY =
      typeof point.y === 'number' && Number.isFinite(point.y)

    if (hasFiniteX && point.x !== null) {
      if (minX === null || point.x < minX) minX = point.x
      if (maxX === null || point.x > maxX) maxX = point.x
    }
    if (hasFiniteY && point.y !== null) {
      if (minY === null || point.y < minY) minY = point.y
      if (maxY === null || point.y > maxY) maxY = point.y
    }

    if (hasFiniteX && hasFiniteY) {
      definedCount += 1
    } else {
      undefinedCount += 1
    }
  }

  const tMin = data?.interval?.t_min
  const tMax = data?.interval?.t_max
  const hasValidInterval =
    typeof tMin === 'number' &&
    typeof tMax === 'number' &&
    Number.isFinite(tMin) &&
    Number.isFinite(tMax) &&
    tMin < tMax

  return {
    totalPoints:
      typeof data?.total_points === 'number' &&
      Number.isFinite(data.total_points)
        ? data.total_points
        : coords.length,
    tIntervalLabel: hasValidInterval
      ? `[${formatNumericValue(tMin)}, ${formatNumericValue(tMax)}]`
      : 'Unavailable',
    definedCount,
    undefinedCount,
    xRangeLabel:
      minX !== null && maxX !== null
        ? `${formatNumericValue(minX)} to ${formatNumericValue(maxX)}`
        : 'No finite samples',
    yRangeLabel:
      minY !== null && maxY !== null
        ? `${formatNumericValue(minY)} to ${formatNumericValue(maxY)}`
        : 'No finite samples',
  }
}

export interface FormattedImplicitSummary {
  normalizedEquation: string
  boundsLabel: string
  resolutionLabel: string
  branchCount: number
  totalSegments: number
  totalPoints: number
  evaluationsLabel: string
  statusLabel: string
  statusDetail: string
  rejectedCandidates: number
}

export function formatImplicitSummary(
  data: ImplicitResponsePayload,
): FormattedImplicitSummary {
  const bounds = data.bounds
  const hasValidBounds =
    Number.isFinite(bounds?.x_min) &&
    Number.isFinite(bounds?.x_max) &&
    Number.isFinite(bounds?.y_min) &&
    Number.isFinite(bounds?.y_max)

  const boundsLabel = hasValidBounds
    ? `x ∈ [${formatNumericValue(bounds.x_min)}, ${formatNumericValue(bounds.x_max)}], y ∈ [${formatNumericValue(bounds.y_min)}, ${formatNumericValue(bounds.y_max)}]`
    : 'Unavailable'

  const meta = data.metadata
  const isComplete = Boolean(meta?.is_complete)
  const budgetExhausted = Boolean(meta?.budget_exhausted)

  let statusLabel = 'Complete'
  let statusDetail = 'Contour extraction completed within configured budgets.'
  if (budgetExhausted) {
    statusLabel = 'Budget limit reached'
    statusDetail =
      meta?.stop_reasons?.length > 0
        ? `Stopped early: ${meta.stop_reasons.join(', ')}.`
        : 'Contour extraction reached a computational budget limit.'
  } else if (!isComplete) {
    statusLabel = 'Incomplete'
    statusDetail = 'Contour extraction could not be verified as complete.'
  }

  const evals =
    typeof meta?.evaluations_used === 'number'
      ? meta.evaluations_used.toLocaleString()
      : '0'
  const maxEvals =
    typeof meta?.max_evaluations === 'number'
      ? meta.max_evaluations.toLocaleString()
      : '—'

  return {
    normalizedEquation: data.normalized_equation || data.expression,
    boundsLabel,
    resolutionLabel: `${data.resolution} × ${data.resolution}`,
    branchCount: Array.isArray(data.polylines) ? data.polylines.length : 0,
    totalSegments: data.total_segments ?? 0,
    totalPoints: data.total_points ?? 0,
    evaluationsLabel: `${evals} / ${maxEvals}`,
    statusLabel,
    statusDetail,
    rejectedCandidates: meta?.rejected_candidates ?? 0,
  }
}

export interface FormattedPiecewiseEndpoint {
  label: string
  kindLabel: 'Closed' | 'Open'
  included: boolean
}

export interface FormattedPiecewiseUnrepresented {
  boundary: 'start' | 'end' | 'point'
  xLabel: string
}

export interface FormattedPiecewiseBranchSummary {
  expression: string
  condition: string
  clippedLabel: string
  pointCount: number
  endpoints: FormattedPiecewiseEndpoint[]
  unrepresentedEndpoints: FormattedPiecewiseUnrepresented[]
  discontinuityCount: number
  isComplete: boolean
}

export interface FormattedPiecewiseSummary {
  intervalLabel: string
  pieceCount: number
  totalPoints: number
  maxTotalPointsLabel: string
  pointBudgetExhausted: boolean
  isComplete: boolean
  statusLabel: string
  statusDetail: string
  totalUnrepresentedEndpoints: number
  branches: FormattedPiecewiseBranchSummary[]
}

export function formatPiecewiseSummary(
  data: PiecewiseResponsePayload | null | undefined,
): FormattedPiecewiseSummary {
  const xMin = data?.interval?.x_min
  const xMax = data?.interval?.x_max
  const hasValidInterval =
    typeof xMin === 'number' &&
    typeof xMax === 'number' &&
    Number.isFinite(xMin) &&
    Number.isFinite(xMax) &&
    xMin < xMax

  const intervalLabel = hasValidInterval
    ? `[${formatNumericValue(xMin)}, ${formatNumericValue(xMax)}]`
    : 'Unavailable'

  const rawPieces = Array.isArray(data?.pieces) ? data.pieces : []
  let totalUnrepresentedEndpoints = 0
  let hasIncompleteBranch = false

  const branches: FormattedPiecewiseBranchSummary[] = rawPieces.map((piece) => {
    const clipped = piece.clipped_interval
    let clippedLabel = 'Outside viewport'
    if (
      clipped &&
      Number.isFinite(clipped.start) &&
      Number.isFinite(clipped.end)
    ) {
      const leftBracket = clipped.left_included ? '[' : '('
      const rightBracket = clipped.right_included ? ']' : ')'
      clippedLabel = `${leftBracket}${formatNumericValue(clipped.start)}, ${formatNumericValue(clipped.end)}${rightBracket}`
    }

    const endpoints: FormattedPiecewiseEndpoint[] = (
      Array.isArray(piece.endpoints) ? piece.endpoints : []
    ).map((ep) => ({
      label: `(${formatNumericValue(ep.x)}, ${formatNumericValue(ep.y)})`,
      kindLabel: ep.kind === 'closed' || ep.included ? 'Closed' : 'Open',
      included: Boolean(ep.included),
    }))

    const unrepresentedEndpoints: FormattedPiecewiseUnrepresented[] = (
      Array.isArray(piece.unrepresented_endpoints)
        ? piece.unrepresented_endpoints
        : []
    ).map((item) => ({
      boundary: item.boundary,
      xLabel: `x = ${formatNumericValue(item.x)}`,
    }))

    totalUnrepresentedEndpoints += unrepresentedEndpoints.length
    const branchComplete = Boolean(piece.is_complete)
    if (!branchComplete) {
      hasIncompleteBranch = true
    }

    return {
      expression: piece.expression,
      condition: piece.condition,
      clippedLabel,
      pointCount: Array.isArray(piece.coordinates) ? piece.coordinates.length : 0,
      endpoints,
      unrepresentedEndpoints,
      discontinuityCount: Array.isArray(piece.discontinuities)
        ? piece.discontinuities.length
        : 0,
      isComplete: branchComplete,
    }
  })

  const meta = data?.metadata
  const pointBudgetExhausted = Boolean(meta?.point_budget_exhausted)
  const isComplete =
    Boolean(meta?.is_complete) &&
    !pointBudgetExhausted &&
    !hasIncompleteBranch &&
    totalUnrepresentedEndpoints === 0

  let statusLabel = 'Complete'
  let statusDetail = 'All piecewise branches and endpoint limits were verified.'
  if (!meta) {
    statusLabel = 'Not reported'
    statusDetail = 'Completeness metadata was not reported.'
  } else if (pointBudgetExhausted || totalUnrepresentedEndpoints > 0) {
    statusLabel = 'Point budget exhausted'
    statusDetail =
      totalUnrepresentedEndpoints > 0
        ? `Global point cap reached; ${totalUnrepresentedEndpoints} endpoint coordinate${totalUnrepresentedEndpoints > 1 ? 's' : ''} omitted from curve samples.`
        : 'Coordinate generation stopped early at the global point cap.'
  } else if (!isComplete) {
    statusLabel = 'Incomplete'
    statusDetail =
      'One or more piecewise branches or endpoint limits could not be verified as complete.'
  }

  return {
    intervalLabel,
    pieceCount:
      typeof meta?.piece_count === 'number' && Number.isFinite(meta.piece_count)
        ? meta.piece_count
        : branches.length,
    totalPoints:
      typeof data?.total_points === 'number' && Number.isFinite(data.total_points)
        ? data.total_points
        : 0,
    maxTotalPointsLabel:
      typeof meta?.max_total_points === 'number' &&
      Number.isFinite(meta.max_total_points)
        ? meta.max_total_points.toLocaleString()
        : '—',
    pointBudgetExhausted,
    isComplete,
    statusLabel,
    statusDetail,
    totalUnrepresentedEndpoints,
    branches,
  }
}

export interface FormattedInequalityExclusion {
  expression: string
  kindLabel: string
  included: boolean
}

export interface FormattedInequalitySummary {
  kindLabel: string
  expressionsLabel: string
  boundsLabel: string
  resolutionLabel: string
  strictnessLabel: string
  hasRegionGrid: boolean
  boundaryCount: number
  exclusionCount: number
  exclusions: FormattedInequalityExclusion[]
  evaluationsLabel: string
  rejectedCandidates: number
  uncertainBoundaries: number
  uncertainDomainBoundaries: number
  budgetExhausted: boolean
  isComplete: boolean
  statusLabel: string
  statusDetail: string
  stopReasons: string[]
}

function formatInequalityExclusionKind(
  kind: InequalityDomainExclusion['kind'],
): string {
  switch (kind) {
    case 'pole':
      return 'Pole'
    case 'domain_boundary':
      return 'Domain boundary'
    case 'removable_singularity':
      return 'Removable singularity'
    default:
      return 'Exclusion'
  }
}

export function formatInequalitySummary(
  data: InequalityResponsePayload | null | undefined,
): FormattedInequalitySummary {
  let kindLabel = 'Unavailable'
  if (data?.kind === 'explicit_1d') kindLabel = 'Explicit 1D'
  else if (data?.kind === 'implicit_2d') kindLabel = 'Implicit 2D'
  else if (data?.kind === 'compound') kindLabel = 'Compound (AND)'

  const expressions = Array.isArray(data?.expressions) ? data.expressions : []
  const expressionsLabel =
    expressions.length > 0 ? expressions.join(' AND ') : 'Unavailable'

  const b = data?.bounds
  const hasValidBounds =
    typeof b?.x_min === 'number' &&
    typeof b?.x_max === 'number' &&
    typeof b?.y_min === 'number' &&
    typeof b?.y_max === 'number' &&
    Number.isFinite(b.x_min) &&
    Number.isFinite(b.x_max) &&
    Number.isFinite(b.y_min) &&
    Number.isFinite(b.y_max) &&
    b.x_min < b.x_max &&
    b.y_min < b.y_max

  const boundsLabel = hasValidBounds
    ? `x ∈ [${formatNumericValue(b.x_min)}, ${formatNumericValue(b.x_max)}], y ∈ [${formatNumericValue(b.y_min)}, ${formatNumericValue(b.y_max)}]`
    : 'Unavailable'

  const resolutionLabel =
    typeof data?.resolution === 'number' && Number.isFinite(data.resolution)
      ? `${data.resolution} × ${data.resolution}`
      : 'Unavailable'

  const boundaries = Array.isArray(data?.boundaries) ? data.boundaries : []
  let strictnessLabel = 'Unavailable'
  if (data?.strict === true) {
    strictnessLabel = 'Strict (< or >)'
  } else if (data?.strict === false) {
    strictnessLabel = 'Inclusive (<= or >=)'
  } else if (data?.strict === null) {
    const hasStrict = boundaries.some((item) => item.strict)
    const hasInclusive = boundaries.some((item) => !item.strict)
    if (hasStrict && hasInclusive) {
      strictnessLabel = 'Mixed (strict & inclusive)'
    } else if (hasStrict) {
      strictnessLabel = 'Strict (< or >)'
    } else if (hasInclusive) {
      strictnessLabel = 'Inclusive (<= or >=)'
    } else {
      strictnessLabel = 'Compound'
    }
  }

  const rawExclusions = Array.isArray(data?.domain_exclusions)
    ? data.domain_exclusions
    : []
  const exclusions: FormattedInequalityExclusion[] = rawExclusions.map(
    (ex) => ({
      expression: ex.expression,
      kindLabel: formatInequalityExclusionKind(ex.kind),
      included: Boolean(ex.included),
    }),
  )

  const hasRegionGrid = Boolean(data?.region_grid)
  const meta = data?.metadata
  const budgetExhausted = Boolean(meta?.budget_exhausted)
  const uncertainBoundaries = meta?.uncertain_boundaries ?? 0
  const uncertainDomainBoundaries = meta?.uncertain_domain_boundaries ?? 0
  const rejectedCandidates = meta?.rejected_candidates ?? 0

  const stopReasons: string[] = []
  const seenReasons = new Set<string>()
  if (Array.isArray(meta?.stop_reasons)) {
    for (const raw of meta.stop_reasons) {
      if (typeof raw !== 'string') continue
      const formatted = formatStopReason(raw)
      if (formatted && !seenReasons.has(formatted)) {
        seenReasons.add(formatted)
        stopReasons.push(formatted)
      }
    }
  }

  const isComplete =
    Boolean(meta?.is_complete) &&
    !budgetExhausted &&
    uncertainBoundaries === 0 &&
    uncertainDomainBoundaries === 0 &&
    hasRegionGrid

  let statusLabel = 'Complete'
  let statusDetail =
    'Region grid, boundaries, and domain exclusions completed within budget.'
  if (!meta) {
    statusLabel = 'Not reported'
    statusDetail = 'Completeness metadata was not reported.'
  } else if (budgetExhausted) {
    statusLabel = 'Budget limit reached'
    statusDetail =
      stopReasons.length > 0
        ? `Stopped early: ${stopReasons.join(', ')}.`
        : 'Evaluation or contour budget limit reached; results may be partial.'
  } else if (uncertainBoundaries > 0 || uncertainDomainBoundaries > 0) {
    statusLabel = 'Uncertain boundaries'
    statusDetail =
      'One or more boundary or domain-exclusion segments could not be classified with certainty.'
  } else if (!hasRegionGrid) {
    statusLabel = 'Incomplete (no region grid)'
    statusDetail = 'Solution region grid is unavailable.'
  } else if (!isComplete) {
    statusLabel = 'Incomplete'
    statusDetail = 'Inequality analysis could not be verified as complete.'
  }

  const evals =
    typeof meta?.evaluations_used === 'number' &&
    Number.isFinite(meta.evaluations_used)
      ? meta.evaluations_used.toLocaleString()
      : '—'
  const maxEvals =
    typeof meta?.max_evaluations === 'number' &&
    Number.isFinite(meta.max_evaluations)
      ? meta.max_evaluations.toLocaleString()
      : '—'

  return {
    kindLabel,
    expressionsLabel,
    boundsLabel,
    resolutionLabel,
    strictnessLabel,
    hasRegionGrid,
    boundaryCount: boundaries.length,
    exclusionCount: exclusions.length,
    exclusions,
    evaluationsLabel: `${evals} / ${maxEvals}`,
    rejectedCandidates,
    uncertainBoundaries,
    uncertainDomainBoundaries,
    budgetExhausted,
    isComplete,
    statusLabel,
    statusDetail,
    stopReasons,
  }
}

export interface FormattedPolarDiscontinuity {
  thetaLabel: string
  kind: PolarDiscontinuity['kind'] | string
  kindLabel: string
  source: string
  limitLabel: string | null
  bracketLabel: string | null
}

export interface FormattedPolarSummary {
  rExpression: string
  thetaIntervalLabel: string
  domain: FormattedDomainSummary
  discontinuityCount: number
  discontinuities: FormattedPolarDiscontinuity[]
  completeness: FormattedAnalysisCompleteness
  sampling: FormattedParametricSampling
  totalPoints: number
  definedCount: number
  undefinedCount: number
  rRangeLabel: string
  isComplete: boolean
}

export function formatPolarDiscontinuityKind(
  kind: PolarDiscontinuity['kind'] | string,
): string {
  switch (kind) {
    case 'singularity':
      return 'Singularity'
    case 'jump_discontinuity':
      return 'Jump discontinuity'
    case 'removable':
      return 'Removable'
    case 'excluded_boundary':
      return 'Excluded boundary'
    case 'uncertain':
      return 'Uncertain'
    default:
      return 'Unknown discontinuity'
  }
}

export function formatPolarDiscontinuity(
  item: PolarDiscontinuity,
): FormattedPolarDiscontinuity {
  const thetaLabel = `θ = ${formatNumericValue(item.theta)}`
  const kindLabel = formatPolarDiscontinuityKind(item.kind)
  const source =
    typeof item.source === 'string' && item.source.trim().length > 0
      ? item.source.trim()
      : 'unknown'
  const limitLabel =
    typeof item.limit_value === 'number' && Number.isFinite(item.limit_value)
      ? `r → ${formatNumericValue(item.limit_value)}`
      : null

  let bracketLabel: string | null = null
  if (
    Array.isArray(item.bracket) &&
    item.bracket.length === 2 &&
    typeof item.bracket[0] === 'number' &&
    typeof item.bracket[1] === 'number' &&
    Number.isFinite(item.bracket[0]) &&
    Number.isFinite(item.bracket[1]) &&
    item.bracket[0] <= item.bracket[1]
  ) {
    bracketLabel = `[${formatNumericValue(item.bracket[0])}, ${formatNumericValue(item.bracket[1])}]`
  }

  return {
    thetaLabel,
    kind: item.kind,
    kindLabel,
    source,
    limitLabel,
    bracketLabel,
  }
}

export function formatPolarSummary(
  data: PolarResponsePayload | null | undefined,
): FormattedPolarSummary {
  const coords = Array.isArray(data?.coordinates) ? data.coordinates : []

  let definedCount = 0
  let undefinedCount = 0
  let minR: number | null = null
  let maxR: number | null = null

  for (const point of coords) {
    const hasFiniteR = typeof point.r === 'number' && Number.isFinite(point.r)
    const hasFiniteX = typeof point.x === 'number' && Number.isFinite(point.x)
    const hasFiniteY = typeof point.y === 'number' && Number.isFinite(point.y)

    if (hasFiniteR && point.r !== null) {
      if (minR === null || point.r < minR) minR = point.r
      if (maxR === null || point.r > maxR) maxR = point.r
    }

    if (hasFiniteR && hasFiniteX && hasFiniteY) {
      definedCount += 1
    } else {
      undefinedCount += 1
    }
  }

  const thetaMin = data?.interval?.theta_min
  const thetaMax = data?.interval?.theta_max
  const hasValidInterval =
    typeof thetaMin === 'number' &&
    typeof thetaMax === 'number' &&
    Number.isFinite(thetaMin) &&
    Number.isFinite(thetaMax) &&
    thetaMin < thetaMax

  const domain = formatDomainResult(data?.domain)
  const rawDiscontinuities = Array.isArray(data?.theta_discontinuities)
    ? data.theta_discontinuities
    : []
  const discontinuities = rawDiscontinuities.map(formatPolarDiscontinuity)
  const completeness = data?.theta_discontinuity_analysis
    ? formatDiscontinuityAnalysisStatus(data.theta_discontinuity_analysis)
    : {
        label: 'Not reported',
        reason: 'Discontinuity analysis metadata was not provided.',
        isComplete: false,
      }
  const sampling = formatParametricSamplingMetadata(data?.sampling_metadata)

  const totalPoints =
    typeof data?.total_points === 'number' && Number.isFinite(data.total_points)
      ? data.total_points
      : coords.length

  const isComplete = Boolean(
    completeness.isComplete && sampling.isComplete && !domain.isUnresolved,
  )

  return {
    rExpression:
      typeof data?.r_expression === 'string' && data.r_expression.trim()
        ? data.r_expression.trim()
        : 'Unavailable',
    thetaIntervalLabel: hasValidInterval
      ? `[${formatNumericValue(thetaMin)}, ${formatNumericValue(thetaMax)}]`
      : 'Unavailable',
    domain,
    discontinuityCount: discontinuities.length,
    discontinuities,
    completeness,
    sampling,
    totalPoints,
    definedCount,
    undefinedCount,
    rRangeLabel:
      minR !== null && maxR !== null
        ? `${formatNumericValue(minR)} to ${formatNumericValue(maxR)}`
        : 'No finite samples',
    isComplete,
  }
}

export interface FormattedSurface3DSummary {
  expression: string
  normalizedExpression: string
  xRangeLabel: string
  yRangeLabel: string
  zRangeLabel: string
  gridLabel: string
  finitePoints: number
  nullPoints: number
  totalPoints: number
  isComplete: boolean
  statusLabel: string
  stopReasons: string[]
}

export function formatSurface3DSummary(
  data: ExplicitSurface3DResponse,
): FormattedSurface3DSummary {
  const { bounds, nx, ny, metadata } = data
  const xRangeLabel = `[${formatNumericValue(bounds.x_min)}, ${formatNumericValue(bounds.x_max)}]`
  const yRangeLabel = `[${formatNumericValue(bounds.y_min)}, ${formatNumericValue(bounds.y_max)}]`
  const zRangeLabel =
    bounds.z_min !== null && bounds.z_max !== null
      ? `[${formatNumericValue(bounds.z_min)}, ${formatNumericValue(bounds.z_max)}]`
      : 'All undefined'

  const totalPoints = nx * ny
  const isComplete = Boolean(metadata.is_complete) && !metadata.budget_exhausted
  const statusLabel = isComplete
    ? 'Complete'
    : metadata.stop_reasons.includes('float32_out_of_range_masked_to_null')
      ? 'Masked for Float32 range'
      : 'Incomplete'

  return {
    expression: data.expression,
    normalizedExpression: data.normalized_expression,
    xRangeLabel,
    yRangeLabel,
    zRangeLabel,
    gridLabel: `${nx} × ${ny}`,
    finitePoints: metadata.finite_points,
    nullPoints: metadata.null_points,
    totalPoints,
    isComplete,
    statusLabel,
    stopReasons: metadata.stop_reasons,
  }
}
