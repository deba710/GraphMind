import type { IntervalValidationResult } from '../types/workspace'

const STRICT_NUMBER_PATTERN = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/

function parseIntervalBound(
  rawValue: string,
  label: string,
): { value: number | null; error: string | null } {
  const trimmed = rawValue.trim()

  if (!trimmed) {
    return { value: null, error: `Enter a value for ${label}.` }
  }

  if (!STRICT_NUMBER_PATTERN.test(trimmed)) {
    return { value: null, error: `${label} must be a valid finite number.` }
  }

  const parsed = Number(trimmed)
  if (!Number.isFinite(parsed)) {
    return { value: null, error: `${label} must be finite.` }
  }

  return { value: parsed, error: null }
}

export function validateIntervalInputs(
  xMinInput: string,
  xMaxInput: string,
  options?: { minLabel?: string; maxLabel?: string },
): IntervalValidationResult {
  const minLabel = options?.minLabel ?? 'x min'
  const maxLabel = options?.maxLabel ?? 'x max'
  const minParsed = parseIntervalBound(xMinInput, minLabel)
  const maxParsed = parseIntervalBound(xMaxInput, maxLabel)

  let rangeError: string | null = null
  if (
    minParsed.value !== null &&
    maxParsed.value !== null &&
    minParsed.value >= maxParsed.value
  ) {
    rangeError = `${minLabel} must be strictly less than ${maxLabel}.`
  }

  const isValid =
    minParsed.value !== null &&
    maxParsed.value !== null &&
    minParsed.error === null &&
    maxParsed.error === null &&
    rangeError === null

  return {
    isValid,
    xMin: minParsed.value,
    xMax: maxParsed.value,
    xMinError: minParsed.error,
    xMaxError: maxParsed.error,
    rangeError,
  }
}
