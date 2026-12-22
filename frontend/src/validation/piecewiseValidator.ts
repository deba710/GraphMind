import type { ExpressionValidationResult } from '../types/workspace'
import {
  evaluateConstantExpression,
  validateExpressionSyntax,
} from './expressionValidator.ts'

export const MAX_PIECEWISE_BRANCHES = 20
export const MAX_PIECEWISE_FIELD_LENGTH = 500

const PIECEWISE_PREFIX_PATTERN = /^(?:[fFgGhH]\(\s*x\s*\)|[yY])\s*=(.*)$/
const RELATIONAL_SPLIT_PATTERN = /(<=|>=|==|<|>|=)/

export interface PiecewiseBranchValidationResult {
  expression: ExpressionValidationResult
  condition: ExpressionValidationResult
}

export interface PiecewiseBranchesValidationResult {
  isValid: boolean
  branchErrors: PiecewiseBranchValidationResult[]
  formError: string | null
}

export function validatePiecewiseExpression(
  rawExpression: string,
): ExpressionValidationResult {
  const trimmed = rawExpression.trim()
  if (!trimmed) {
    return { status: 'empty', message: null }
  }

  if (rawExpression.length > MAX_PIECEWISE_FIELD_LENGTH) {
    return {
      status: 'invalid',
      message: `Expression exceeds maximum length of ${MAX_PIECEWISE_FIELD_LENGTH} characters.`,
    }
  }

  let body = trimmed
  const prefixMatch = PIECEWISE_PREFIX_PATTERN.exec(trimmed)
  if (prefixMatch) {
    body = prefixMatch[1].trim()
    if (!body) {
      return {
        status: 'invalid',
        message: 'Enter an expression after the assignment prefix.',
      }
    }
  }

  return validateExpressionSyntax(body, {
    variable: 'x',
    allowAssignmentPrefix: false,
  })
}

export function validatePiecewiseCondition(
  rawCondition: string,
): ExpressionValidationResult {
  const trimmed = rawCondition.trim()
  if (!trimmed) {
    return { status: 'empty', message: null }
  }

  if (rawCondition.length > MAX_PIECEWISE_FIELD_LENGTH) {
    return {
      status: 'invalid',
      message: `Condition exceeds maximum length of ${MAX_PIECEWISE_FIELD_LENGTH} characters.`,
    }
  }

  const parts = trimmed.split(RELATIONAL_SPLIT_PATTERN).map((p) => p.trim())

  if (parts.length === 3) {
    const [lhs, op, rhs] = parts
    if (!['<', '<=', '>', '>=', '=', '=='].includes(op)) {
      return {
        status: 'invalid',
        message: `Unsupported operator '${op}' in condition.`,
      }
    }

    const lhsIsX = lhs === 'x'
    const rhsIsX = rhs === 'x'
    if (lhsIsX && !rhsIsX) {
      const bound = evaluateConstantExpression(rhs)
      return bound.ok
        ? { status: 'valid', message: null }
        : { status: 'invalid', message: bound.message }
    }
    if (rhsIsX && !lhsIsX) {
      const bound = evaluateConstantExpression(lhs)
      return bound.ok
        ? { status: 'valid', message: null }
        : { status: 'invalid', message: bound.message }
    }
    return {
      status: 'invalid',
      message: 'Condition must compare variable x to a constant bound.',
    }
  }

  if (parts.length === 5) {
    const [left, op1, mid, op2, right] = parts
    if (mid !== 'x') {
      return {
        status: 'invalid',
        message: 'Chained condition must have x as the middle term.',
      }
    }
    if (op1 === '=' || op1 === '==' || op2 === '=' || op2 === '==') {
      return {
        status: 'invalid',
        message: 'Equality is not allowed in chained interval conditions.',
      }
    }

    const b1 = evaluateConstantExpression(left)
    if (!b1.ok) {
      return { status: 'invalid', message: b1.message }
    }
    const b2 = evaluateConstantExpression(right)
    if (!b2.ok) {
      return { status: 'invalid', message: b2.message }
    }

    let lower: number
    let lowerInclusive: boolean
    let upper: number
    let upperInclusive: boolean

    if ((op1 === '<' || op1 === '<=') && (op2 === '<' || op2 === '<=')) {
      lower = b1.value
      lowerInclusive = op1 === '<='
      upper = b2.value
      upperInclusive = op2 === '<='
    } else if ((op1 === '>' || op1 === '>=') && (op2 === '>' || op2 === '>=')) {
      lower = b2.value
      lowerInclusive = op2 === '>='
      upper = b1.value
      upperInclusive = op1 === '>='
    } else {
      return {
        status: 'invalid',
        message: 'Chained condition must use consistent inequality directions.',
      }
    }

    if (lower > upper) {
      return {
        status: 'invalid',
        message: 'Lower bound cannot exceed upper bound.',
      }
    }
    if (lower === upper && !(lowerInclusive && upperInclusive)) {
      return {
        status: 'invalid',
        message: 'Interval is empty when bounds are equal without <= on both sides.',
      }
    }

    return { status: 'valid', message: null }
  }

  return {
    status: 'invalid',
    message: 'Unsupported condition syntax. Use forms like x < 0 or 0 <= x < 3.',
  }
}

export function validatePiecewiseBranches(
  branches: { expression: string; condition: string }[],
): PiecewiseBranchesValidationResult {
  if (branches.length === 0) {
    return {
      isValid: false,
      branchErrors: [],
      formError: 'Add at least one piecewise branch.',
    }
  }
  if (branches.length > MAX_PIECEWISE_BRANCHES) {
    return {
      isValid: false,
      branchErrors: branches.map((branch) => ({
        expression: validatePiecewiseExpression(branch.expression),
        condition: validatePiecewiseCondition(branch.condition),
      })),
      formError: `At most ${MAX_PIECEWISE_BRANCHES} piecewise branches are supported.`,
    }
  }

  const branchErrors = branches.map((branch) => ({
    expression: validatePiecewiseExpression(branch.expression),
    condition: validatePiecewiseCondition(branch.condition),
  }))

  const isValid = branchErrors.every(
    (item) =>
      item.expression.status === 'valid' &&
      item.condition.status === 'valid',
  )

  return {
    isValid,
    branchErrors,
    formError: null,
  }
}
