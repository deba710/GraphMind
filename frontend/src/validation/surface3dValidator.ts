import type { ExpressionValidationResult } from '../types/workspace'
import { compileMathExpression } from '../utils/dynamicEvaluator.ts'
import { validateImplicitSideSyntax } from './implicitValidator.ts'

export const MAX_SURFACE3D_EXPRESSION_LENGTH = 500
export const MAX_SURFACE3D_AST_DEPTH = 64
export const MAX_SURFACE3D_AST_NODES = 250

const EXPLICIT_3D_LHS_PATTERN = /^(?:[zZ]|[fF]\s*\(\s*x\s*,\s*y\s*\))$/

type ComplexityTokenKind =
  | 'number'
  | 'var'
  | 'const'
  | 'func'
  | 'op'
  | 'lparen'
  | 'rparen'

interface ComplexityToken {
  kind: ComplexityTokenKind
  value: string
  adjacentToPrev: boolean
}

const SUPPORTED_FUNCTIONS = new Set([
  'sin',
  'cos',
  'tan',
  'exp',
  'log',
  'sqrt',
  'abs',
])

const SUPPORTED_CONSTANTS = new Set(['pi', 'e'])

/**
 * Tokenizes an already-validated RHS expression and expands implicit
 * multiplication identically to `ImplicitExpressionParser.add_implicit_multiplication`
 * so AST depth, node count, and finite-constant checks match the backend.
 */
function tokenizeForBackendParity(rhs: string): {
  tokens: ComplexityToken[]
  hasNonFiniteNumber: boolean
} {
  const raw: ComplexityToken[] = []
  let hasNonFiniteNumber = false
  let i = 0
  let prevEnd = -1

  while (i < rhs.length) {
    const ch = rhs[i]
    if (/\s/.test(ch)) {
      i += 1
      continue
    }

    const start = i
    const adjacentToPrev = prevEnd === start

    if (ch === '(' || ch === ')') {
      raw.push({
        kind: ch === '(' ? 'lparen' : 'rparen',
        value: ch,
        adjacentToPrev,
      })
      i += 1
      prevEnd = i
      continue
    }

    if (ch === '*' && rhs[i + 1] === '*') {
      raw.push({ kind: 'op', value: '**', adjacentToPrev })
      i += 2
      prevEnd = i
      continue
    }

    if (
      ch === '+' ||
      ch === '-' ||
      ch === '*' ||
      ch === '/' ||
      ch === '^' ||
      ch === '%'
    ) {
      raw.push({
        kind: 'op',
        value: ch === '^' ? '**' : ch,
        adjacentToPrev,
      })
      i += 1
      prevEnd = i
      continue
    }

    if (/[0-9.]/.test(ch)) {
      while (i < rhs.length && /[0-9.]/.test(rhs[i])) i += 1
      if (
        (rhs[i] === 'e' || rhs[i] === 'E') &&
        /[+-]?[0-9]/.test(rhs.slice(i + 1, i + 3))
      ) {
        i += 1
        if (rhs[i] === '+' || rhs[i] === '-') i += 1
        while (i < rhs.length && /[0-9]/.test(rhs[i])) i += 1
      }
      const literal = rhs.slice(start, i)
      if (!Number.isFinite(Number(literal))) {
        hasNonFiniteNumber = true
      }
      raw.push({ kind: 'number', value: literal, adjacentToPrev })
      prevEnd = i
      continue
    }

    while (i < rhs.length && /[a-zA-Z0-9_]/.test(rhs[i])) i += 1
    const ident = rhs.slice(start, i)
    if (/^[xy]+$/.test(ident)) {
      for (let k = 0; k < ident.length; k += 1) {
        if (k > 0) {
          raw.push({ kind: 'op', value: '*', adjacentToPrev: true })
        }
        raw.push({
          kind: 'var',
          value: ident[k],
          adjacentToPrev: k === 0 ? adjacentToPrev : true,
        })
      }
    } else if (SUPPORTED_FUNCTIONS.has(ident)) {
      raw.push({ kind: 'func', value: ident, adjacentToPrev })
    } else if (SUPPORTED_CONSTANTS.has(ident)) {
      raw.push({ kind: 'const', value: ident, adjacentToPrev })
    }
    prevEnd = i
  }

  const expanded: ComplexityToken[] = []
  for (let idx = 0; idx < raw.length; idx += 1) {
    const cur = raw[idx]
    if (idx > 0) {
      const prev = raw[idx - 1]
      const needMul =
        (cur.adjacentToPrev &&
          prev.kind === 'number' &&
          (cur.kind === 'var' || cur.kind === 'const' || cur.kind === 'func')) ||
        ((prev.kind === 'number' ||
          prev.kind === 'var' ||
          prev.kind === 'const' ||
          prev.kind === 'rparen') &&
          cur.kind === 'lparen') ||
        (prev.kind === 'rparen' &&
          (cur.kind === 'number' ||
            cur.kind === 'var' ||
            cur.kind === 'const' ||
            cur.kind === 'func'))
      if (needMul) {
        expanded.push({ kind: 'op', value: '*', adjacentToPrev: true })
      }
    }
    expanded.push(cur)
  }

  return { tokens: expanded, hasNonFiniteNumber }
}

interface AstMetrics {
  depth: number
  nodes: number
}

function measurePythonAstMetrics(tokens: ComplexityToken[]): AstMetrics {
  let pos = 0

  const peek = () => tokens[pos]
  const consume = () => tokens[pos++]

  const combineBinary = (left: AstMetrics, right: AstMetrics): AstMetrics => ({
    depth: 1 + Math.max(left.depth, right.depth),
    nodes: 1 + left.nodes + right.nodes,
  })

  const parseAdditive = (): AstMetrics => {
    let left = parseMultiplicative()
    while (peek()?.kind === 'op' && (peek().value === '+' || peek().value === '-')) {
      consume()
      left = combineBinary(left, parseMultiplicative())
    }
    return left
  }

  const parseMultiplicative = (): AstMetrics => {
    let left = parseUnary()
    while (
      peek()?.kind === 'op' &&
      (peek().value === '*' || peek().value === '/' || peek().value === '%')
    ) {
      consume()
      left = combineBinary(left, parseUnary())
    }
    return left
  }

  const parseUnary = (): AstMetrics => {
    if (peek()?.kind === 'op' && (peek().value === '+' || peek().value === '-')) {
      consume()
      const child = parseUnary()
      return { depth: 1 + child.depth, nodes: 1 + child.nodes }
    }
    return parsePower()
  }

  const parsePower = (): AstMetrics => {
    const base = parsePrimary()
    if (peek()?.kind === 'op' && peek().value === '**') {
      consume()
      // Right-associative; unary on exponent binds tighter than ** in Python
      const exp =
        peek()?.kind === 'op' && (peek().value === '+' || peek().value === '-')
          ? parseUnary()
          : parsePower()
      return combineBinary(base, exp)
    }
    return base
  }

  const parsePrimary = (): AstMetrics => {
    const tok = consume()
    if (tok.kind === 'lparen') {
      const inner = parseAdditive()
      consume() // ')'
      return inner
    }
    if (tok.kind === 'func') {
      consume() // '('
      const arg = parseAdditive()
      consume() // ')'
      return { depth: 1 + arg.depth, nodes: 1 + arg.nodes }
    }
    return { depth: 1, nodes: 1 }
  }

  return parseAdditive()
}

function validateExplicitRhs(rhs: string): ExpressionValidationResult {
  const syntaxResult = validateImplicitSideSyntax(rhs)
  if (syntaxResult.status !== 'valid') {
    return syntaxResult
  }

  const { tokens, hasNonFiniteNumber } = tokenizeForBackendParity(rhs)
  if (hasNonFiniteNumber) {
    return {
      status: 'invalid',
      message: 'Non-finite constants are not allowed.',
    }
  }

  const { depth, nodes } = measurePythonAstMetrics(tokens)
  if (depth > MAX_SURFACE3D_AST_DEPTH) {
    return {
      status: 'invalid',
      message: 'Equation exceeds maximum nesting depth.',
    }
  }
  if (nodes > MAX_SURFACE3D_AST_NODES) {
    return {
      status: 'invalid',
      message: 'Equation exceeds maximum expression complexity.',
    }
  }

  return syntaxResult
}

/**
 * Validates an explicit 3D surface expression (`f(x, y)`, `z = f(x, y)`,
 * `Z = f(x, y)`, `f(x, y) = ...`, or `F(x, y) = ...`), matching the backend
 * `Surface3DEngine.parse_expression()` rules and reusing `validateImplicitSideSyntax`.
 */
export function validateSurface3DExpressionSyntax(
  rawExpression: string,
  options?: { allowTimeParameter?: boolean },
): ExpressionValidationResult {
  const trimmed = rawExpression.trim()
  if (!trimmed) {
    return { status: 'empty', message: null }
  }

  if (rawExpression.length > MAX_SURFACE3D_EXPRESSION_LENGTH) {
    return {
      status: 'invalid',
      message: `Expression exceeds maximum length of ${MAX_SURFACE3D_EXPRESSION_LENGTH} characters.`,
    }
  }

  if (options?.allowTimeParameter) {
    const compiled = compileMathExpression(rawExpression, {
      mode: 'surface3d',
      allowTimeParameter: true,
    })
    return compiled.ok
      ? { status: 'valid', message: null }
      : { status: 'invalid', message: compiled.message }
  }

  if (trimmed.includes('=')) {
    const parts = trimmed.split('=')
    if (parts.length !== 2) {
      return {
        status: 'invalid',
        message: "Explicit 3D equation cannot contain multiple '=' operators.",
      }
    }

    const lhs = parts[0].trim()
    const rhs = parts[1].trim()

    if (!EXPLICIT_3D_LHS_PATTERN.test(lhs)) {
      return {
        status: 'invalid',
        message:
          "Explicit 3D equation must have 'z' or 'f(x, y)' on the left-hand side.",
      }
    }

    if (!rhs) {
      return {
        status: 'invalid',
        message: 'Expression right-hand side cannot be empty.',
      }
    }

    return validateExplicitRhs(rhs)
  }

  return validateExplicitRhs(trimmed)
}
