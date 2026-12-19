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
