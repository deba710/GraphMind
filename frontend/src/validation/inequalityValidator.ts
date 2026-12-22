import type { ExpressionValidationResult } from '../types/workspace'
import { validateImplicitSideSyntax } from './implicitValidator.ts'

export const MAX_INEQUALITY_EXPRESSIONS = 10
export const MAX_INEQUALITY_LENGTH = 500
export const MIN_INEQUALITY_RESOLUTION = 20
export const MAX_INEQUALITY_RESOLUTION = 200
export const DEFAULT_INEQUALITY_RESOLUTION = 120

const RELATIONAL_SPLIT_PATTERN = /(<=|>=|==|<|>|=)/

export interface InequalityListValidationResult {
  isValid: boolean
  results: ExpressionValidationResult[]
  formError: string | null
}

export function validateInequalityExpression(
  rawExpression: string,
): ExpressionValidationResult {
  const trimmed = rawExpression.trim()
  if (!trimmed) {
    return { status: 'empty', message: null }
  }

  if (rawExpression.length > MAX_INEQUALITY_LENGTH) {
    return {
      status: 'invalid',
      message: `Inequality exceeds maximum length of ${MAX_INEQUALITY_LENGTH} characters.`,
    }
  }

  const parts = trimmed.split(RELATIONAL_SPLIT_PATTERN).map((p) => p.trim())
  if (parts.length !== 3) {
    return {
      status: 'invalid',
      message: 'Inequality must contain exactly one relational operator (<, <=, >, >=).',
    }
  }

  const [lhs, op, rhs] = parts
  if (op !== '<' && op !== '<=' && op !== '>' && op !== '>=') {
    return {
      status: 'invalid',
      message: `Unsupported operator '${op}'. Expected <, <=, >, or >=.`,
    }
  }

  if (!lhs || !rhs) {
    return {
      status: 'invalid',
      message: 'Both sides of the inequality must be non-empty.',
    }
  }

  const lhsResult = validateImplicitSideSyntax(lhs)
  if (lhsResult.status !== 'valid') {
    return {
      status: 'invalid',
      message: lhsResult.message ?? 'Invalid left-hand side of inequality.',
    }
  }

  const rhsResult = validateImplicitSideSyntax(rhs)
  if (rhsResult.status !== 'valid') {
    return {
      status: 'invalid',
      message: rhsResult.message ?? 'Invalid right-hand side of inequality.',
    }
  }

  return { status: 'valid', message: null }
}

export function validateInequalityExpressions(
  expressions: string[],
): InequalityListValidationResult {
  if (expressions.length === 0) {
    return {
      isValid: false,
      results: [],
      formError: 'Add at least one inequality condition.',
    }
  }

  if (expressions.length > MAX_INEQUALITY_EXPRESSIONS) {
    return {
      isValid: false,
      results: expressions.map((expr) => validateInequalityExpression(expr)),
      formError: `At most ${MAX_INEQUALITY_EXPRESSIONS} inequality conditions can be combined.`,
    }
  }

  const results = expressions.map((expr) => validateInequalityExpression(expr))
  const isValid = results.every((res) => res.status === 'valid')

  return {
    isValid,
    results,
    formError: null,
  }
}

export function validateInequalityResolution(resolution: number): {
  isValid: boolean
  message: string | null
} {
  if (
    typeof resolution !== 'number' ||
    !Number.isInteger(resolution) ||
    resolution < MIN_INEQUALITY_RESOLUTION ||
    resolution > MAX_INEQUALITY_RESOLUTION
  ) {
    return {
      isValid: false,
      message: `Resolution must be an integer between ${MIN_INEQUALITY_RESOLUTION} and ${MAX_INEQUALITY_RESOLUTION}.`,
    }
  }

  return { isValid: true, message: null }
}
