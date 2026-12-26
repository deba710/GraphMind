import type { ExpressionValidationResult } from '../types/workspace'
import { compileMathExpression } from '../utils/dynamicEvaluator.ts'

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

type TokenType =
  | 'number'
  | 'ident'
  | 'op'
  | 'lparen'
  | 'rparen'
  | 'eof'

interface Token {
  type: TokenType
  value: string
  position: number
}

class ValidationSyntaxError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ValidationSyntaxError'
  }
}

export type ExpressionVariable = 'x' | 't' | 'theta'

function stripOptionalLeadingAssignment(
  raw: string,
  variable: ExpressionVariable,
): string {
  const trimmed = raw.trim()
  const pattern =
    variable === 'theta'
      ? /^[rR](?:\(\s*theta\s*\))?\s*=(.*)$/
      : variable === 't'
        ? /^[xXyY](?:\(\s*t\s*\))?\s*=(.*)$/
        : /^[yY]\s*=(.*)$/
  const match = pattern.exec(trimmed)
  if (!match) {
    return trimmed
  }
  const rhs = match[1].trim()
  if (!rhs) {
    const prefixExample =
      variable === 'theta'
        ? 'r ='
        : variable === 't'
          ? 'x(t) ='
          : 'y ='
    throw new ValidationSyntaxError(
      `Enter an expression after '${prefixExample}'.`,
    )
  }
  return rhs
}

function tokenizeExpression(
  input: string,
  variable: ExpressionVariable,
): Token[] {
  const tokens: Token[] = []
  let index = 0

  while (index < input.length) {
    const ch = input[index]

    if (/\s/.test(ch)) {
      index += 1
      continue
    }

    if (ch === '=') {
      const allowedPrefix =
        variable === 'theta'
          ? "'r(theta) =' or 'r ='"
          : variable === 't'
            ? "'x(t) =', 'y(t) =', 'x =', or 'y ='"
            : "'y ='"
      throw new ValidationSyntaxError(
        `Unexpected '='. Only an optional leading ${allowedPrefix} is supported.`,
      )
    }

    if (ch === ',') {
      throw new ValidationSyntaxError(
        'Functions accept a single argument only.',
      )
    }

    if (ch === '(') {
      tokens.push({ type: 'lparen', value: '(', position: index })
      index += 1
      continue
    }

    if (ch === ')') {
      tokens.push({ type: 'rparen', value: ')', position: index })
      index += 1
      continue
    }

    if (ch === '*') {
      if (input[index + 1] === '*') {
        if (input[index + 2] === '*') {
          throw new ValidationSyntaxError("Unexpected operator '***'.")
        }
        tokens.push({ type: 'op', value: '**', position: index })
        index += 2
      } else {
        tokens.push({ type: 'op', value: '*', position: index })
        index += 1
      }
      continue
    }

    if (
      ch === '+' ||
      ch === '-' ||
      ch === '/' ||
      ch === '^' ||
      ch === '%'
    ) {
      if (ch === '^' && input[index + 1] === '^') {
        throw new ValidationSyntaxError("Unexpected operator '^^'.")
      }
      tokens.push({ type: 'op', value: ch, position: index })
      index += 1
      continue
    }

    if (/[0-9.]/.test(ch)) {
      const start = index
      let dotCount = 0
      let hasDigit = false

      while (index < input.length && /[0-9.]/.test(input[index])) {
        if (input[index] === '.') {
          dotCount += 1
          if (dotCount > 1) {
            throw new ValidationSyntaxError(
              'Invalid number format with multiple decimal points.',
            )
          }
        } else {
          hasDigit = true
        }
        index += 1
      }

      if (!hasDigit) {
        throw new ValidationSyntaxError("Invalid standalone decimal point '.'.")
      }

      // Support scientific notation like 1e-5, 1E-5, or 2.5e3 only when followed by digits
      if (
        (input[index] === 'e' || input[index] === 'E') &&
        /[+-]?[0-9]/.test(input.slice(index + 1, index + 3))
      ) {
        index += 1
        if (input[index] === '+' || input[index] === '-') {
          index += 1
        }
        if (index >= input.length || !/[0-9]/.test(input[index])) {
          throw new ValidationSyntaxError('Incomplete exponent in number.')
        }
        while (index < input.length && /[0-9]/.test(input[index])) {
          index += 1
        }
      }

      tokens.push({
        type: 'number',
        value: input.slice(start, index),
        position: start,
      })
      continue
    }

    if (/[A-Za-z_]/.test(ch)) {
      const start = index
      while (index < input.length && /[A-Za-z0-9_]/.test(input[index])) {
        index += 1
      }
      const ident = input.slice(start, index)

      // Handle implicit multiplication written without spaces like 2x? (Number handled above)
      // Validate identifier against backend's supported vocabulary
      if (
        ident !== variable &&
        !SUPPORTED_CONSTANTS.has(ident) &&
        !SUPPORTED_FUNCTIONS.has(ident)
      ) {
        throw new ValidationSyntaxError(
          `Unknown identifier "${ident}". Use variable ${variable}, constants (pi, e), or supported functions.`,
        )
      }

      tokens.push({ type: 'ident', value: ident, position: start })
      continue
    }

    throw new ValidationSyntaxError(`Unsupported character "${ch}".`)
  }

  tokens.push({ type: 'eof', value: '', position: input.length })
  return tokens
}

function insertImplicitMultiplication(
  tokens: Token[],
  variable: ExpressionVariable,
): Token[] {
  const expanded: Token[] = []

  for (let i = 0; i < tokens.length; i += 1) {
    const current = tokens[i]
    expanded.push(current)

    const next = tokens[i + 1]
    if (!next || next.type === 'eof') {
      continue
    }

    // Matches backend's add_implicit_multiplication:
    // 1) (\d)(?=<var>\b) -> digit-ending number followed by variable
    // 2) (\d|\b<var>|\))(?=\() -> digit-ending number, variable, or ) followed by (
    // 3) \)(?=<var>\b) -> ) followed by variable
    const endsWithDigit =
      current.type === 'number' && /\d$/.test(current.value)
    const isNumberToVar =
      endsWithDigit &&
      next.type === 'ident' &&
      next.value === variable
    const isOperandToLParen =
      (endsWithDigit ||
        (current.type === 'ident' && current.value === variable) ||
        current.type === 'rparen') &&
      next.type === 'lparen'
    const isRParenToVar =
      current.type === 'rparen' &&
      next.type === 'ident' &&
      next.value === variable

    const isAdjacent = current.position + current.value.length === next.position
    const allowImplicitHere = variable !== 'theta' || isAdjacent

    if (allowImplicitHere && (isNumberToVar || isOperandToLParen || isRParenToVar)) {
      expanded.push({
        type: 'op',
        value: '*',
        position: next.position,
      })
      continue
    }

    if (
      current.type === 'number' &&
      !endsWithDigit &&
      ((next.type === 'ident' && next.value === variable) ||
        next.type === 'lparen')
    ) {
      const target = next.type === 'lparen' ? '(' : next.value
      throw new ValidationSyntaxError(
        `Use a trailing digit or explicit '*' after "${current.value}" before "${target}".`,
      )
    }

    // Catch unsupported implicit multiplication patterns cleanly before parsing
    if (
      current.type === 'number' &&
      next.type === 'ident' &&
      next.value !== variable
    ) {
      throw new ValidationSyntaxError(
        `Use explicit '*' between "${current.value}" and "${next.value}" (e.g. ${current.value}*${next.value}).`,
      )
    }

    if (
      current.type === 'rparen' &&
      (next.type === 'number' ||
        (next.type === 'ident' && next.value !== variable))
    ) {
      throw new ValidationSyntaxError(
        `Use explicit '*' after ')' before "${next.value}".`,
      )
    }

    if (
      current.type === 'ident' &&
      SUPPORTED_CONSTANTS.has(current.value) &&
      next.type === 'lparen'
    ) {
      throw new ValidationSyntaxError(
        `Use explicit '*' between constant "${current.value}" and '('.`,
      )
    }
  }

  return expanded
}

class ExpressionParser {
  private readonly tokens: Token[]
  private readonly variable: ExpressionVariable
  private cursor = 0

  constructor(tokens: Token[], variable: ExpressionVariable) {
    this.tokens = tokens
    this.variable = variable
  }

  private peek(): Token {
    return this.tokens[this.cursor]
  }

  private consume(): Token {
    const token = this.tokens[this.cursor]
    this.cursor += 1
    return token
  }

  parse(): void {
    this.parseAdditive()
    const remaining = this.peek()
    if (remaining.type !== 'eof') {
      if (remaining.type === 'rparen') {
        throw new ValidationSyntaxError("Unmatched closing parenthesis ')'.")
      }
      throw new ValidationSyntaxError(
        `Unexpected token "${remaining.value}".`,
      )
    }
  }

  private parseAdditive(): void {
    this.parseMultiplicative()
    while (
      this.peek().type === 'op' &&
      (this.peek().value === '+' || this.peek().value === '-')
    ) {
      this.consume()
      this.parseMultiplicative()
    }
  }

  private parseMultiplicative(): void {
    this.parseUnary()
    while (
      this.peek().type === 'op' &&
      (this.peek().value === '*' ||
        this.peek().value === '/' ||
        this.peek().value === '%')
    ) {
      this.consume()
      this.parseUnary()
    }
  }

  private parseUnary(): void {
    if (
      this.peek().type === 'op' &&
      (this.peek().value === '+' || this.peek().value === '-')
    ) {
      this.consume()
      this.parseUnary()
      return
    }
    this.parsePower()
  }

  private parsePower(): void {
    this.parsePrimary()
    if (
      this.peek().type === 'op' &&
      (this.peek().value === '^' || this.peek().value === '**')
    ) {
      this.consume()
      this.parseUnary()
    }
  }

  private parsePrimary(): void {
    const token = this.peek()

    if (token.type === 'number') {
      this.consume()
      return
    }

    if (token.type === 'ident') {
      this.consume()
      if (SUPPORTED_FUNCTIONS.has(token.value)) {
        if (this.peek().type !== 'lparen') {
          throw new ValidationSyntaxError(
            `Function "${token.value}" must be followed by parentheses, e.g. ${token.value}(${this.variable}).`,
          )
        }
        this.consume()
        if (this.peek().type === 'rparen') {
          throw new ValidationSyntaxError(
            `Function "${token.value}()" requires an argument.`,
          )
        }
        this.parseAdditive()
        if (this.peek().type !== 'rparen') {
          throw new ValidationSyntaxError(
            `Missing closing parenthesis ')' for ${token.value}(...).`,
          )
        }
        this.consume()
        return
      }

      if (
        token.value === this.variable ||
        SUPPORTED_CONSTANTS.has(token.value)
      ) {
        return
      }
    }

    if (token.type === 'lparen') {
      this.consume()
      if (this.peek().type === 'rparen') {
        throw new ValidationSyntaxError('Parentheses cannot be empty.')
      }
      this.parseAdditive()
      if (this.peek().type !== 'rparen') {
        throw new ValidationSyntaxError("Missing closing parenthesis ')'.")
      }
      this.consume()
      return
    }

    if (token.type === 'eof') {
      throw new ValidationSyntaxError('Expression ended unexpectedly.')
    }

    if (token.type === 'rparen') {
      throw new ValidationSyntaxError("Unexpected closing parenthesis ')'.")
    }

    throw new ValidationSyntaxError(
      `Expected a number, variable, or '(' before "${token.value}".`,
    )
  }
}

export function validateExpressionSyntax(
  rawExpression: string,
  options?: {
    variable?: ExpressionVariable
    allowAssignmentPrefix?: boolean
    maxLength?: number
    allowTimeParameter?: boolean
  },
): ExpressionValidationResult {
  const variable: ExpressionVariable = options?.variable ?? 'x'
  const allowAssignmentPrefix = options?.allowAssignmentPrefix ?? true
  const maxLength =
    options?.maxLength ?? (variable === 'theta' ? 500 : undefined)

  if (!rawExpression.trim()) {
    return {
      status: 'empty',
      message: null,
    }
  }

  if (maxLength !== undefined && rawExpression.length > maxLength) {
    return {
      status: 'invalid',
      message: `Equation exceeds maximum length of ${maxLength} characters.`,
    }
  }

  if (
    options?.allowTimeParameter &&
    variable === 'x' &&
    allowAssignmentPrefix
  ) {
    const compiled = compileMathExpression(rawExpression, {
      mode: 'cartesian',
      allowTimeParameter: true,
      maxLength: maxLength ?? Number.POSITIVE_INFINITY,
    })
    return compiled.ok
      ? { status: 'valid', message: null }
      : { status: 'invalid', message: compiled.message }
  }

  try {
    const normalized = allowAssignmentPrefix
      ? stripOptionalLeadingAssignment(rawExpression, variable)
      : rawExpression.trim()
    const rawTokens = tokenizeExpression(normalized, variable)
    const tokens = insertImplicitMultiplication(rawTokens, variable)
    const parser = new ExpressionParser(tokens, variable)
    parser.parse()

    return {
      status: 'valid',
      message: null,
    }
  } catch (error) {
    if (error instanceof ValidationSyntaxError) {
      return {
        status: 'invalid',
        message: error.message,
      }
    }
    return {
      status: 'invalid',
      message: 'Invalid equation syntax.',
    }
  }
}

function applyConstantFunction(name: string, arg: number): number {
  switch (name) {
    case 'sin':
      return Math.sin(arg)
    case 'cos':
      return Math.cos(arg)
    case 'tan':
      return Math.tan(arg)
    case 'exp':
      return Math.exp(arg)
    case 'log':
      return arg > 0 ? Math.log(arg) : Number.NaN
    case 'sqrt':
      return arg >= 0 ? Math.sqrt(arg) : Number.NaN
    case 'abs':
      return Math.abs(arg)
    default:
      throw new ValidationSyntaxError(`Unsupported function "${name}".`)
  }
}

class ConstantEvaluator {
  private readonly tokens: Token[]
  private cursor = 0

  constructor(tokens: Token[]) {
    this.tokens = tokens
  }

  private peek(): Token {
    return this.tokens[this.cursor] ?? { type: 'eof', value: '', position: -1 }
  }

  private consume(): Token {
    const token = this.peek()
    this.cursor += 1
    return token
  }

  evaluate(): number {
    const value = this.parseAdditive()
    if (this.peek().type !== 'eof') {
      throw new ValidationSyntaxError(
        `Unexpected token "${this.peek().value}".`,
      )
    }
    if (!Number.isFinite(value)) {
      throw new ValidationSyntaxError('Condition bound must evaluate to a finite number.')
    }
    return value
  }

  private parseAdditive(): number {
    let left = this.parseMultiplicative()
    while (
      this.peek().type === 'op' &&
      (this.peek().value === '+' || this.peek().value === '-')
    ) {
      const op = this.consume().value
      const right = this.parseMultiplicative()
      left = op === '+' ? left + right : left - right
    }
    return left
  }

  private parseMultiplicative(): number {
    let left = this.parseUnary()
    while (
      this.peek().type === 'op' &&
      (this.peek().value === '*' ||
        this.peek().value === '/' ||
        this.peek().value === '%')
    ) {
      const op = this.consume().value
      const right = this.parseUnary()
      if (op === '*') {
        left *= right
      } else if (op === '/') {
        if (right === 0) {
          throw new ValidationSyntaxError('Condition bound cannot divide by zero.')
        }
        left /= right
      } else {
        if (right === 0) {
          throw new ValidationSyntaxError('Condition bound cannot divide by zero.')
        }
        left %= right
      }
    }
    return left
  }

  private parseUnary(): number {
    if (
      this.peek().type === 'op' &&
      (this.peek().value === '+' || this.peek().value === '-')
    ) {
      const op = this.consume().value
      const operand = this.parseUnary()
      return op === '-' ? -operand : operand
    }
    return this.parsePower()
  }

  private parsePower(): number {
    const base = this.parsePrimary()
    if (
      this.peek().type === 'op' &&
      (this.peek().value === '^' || this.peek().value === '**')
    ) {
      this.consume()
      const exponent = this.parseUnary()
      return base ** exponent
    }
    return base
  }

  private parsePrimary(): number {
    const token = this.peek()

    if (token.type === 'number') {
      this.consume()
      return Number(token.value)
    }

    if (token.type === 'ident') {
      this.consume()
      if (token.value === 'x') {
        throw new ValidationSyntaxError(
          'Condition bounds must be constant and cannot depend on x.',
        )
      }
      if (SUPPORTED_FUNCTIONS.has(token.value)) {
        if (this.peek().type !== 'lparen') {
          throw new ValidationSyntaxError(
            `Function "${token.value}" must be followed by parentheses.`,
          )
        }
        this.consume()
        if (this.peek().type === 'rparen') {
          throw new ValidationSyntaxError(
            `Function "${token.value}()" requires an argument.`,
          )
        }
        const arg = this.parseAdditive()
        if (this.peek().type !== 'rparen') {
          throw new ValidationSyntaxError(
            `Missing closing parenthesis ')' for ${token.value}(...).`,
          )
        }
        this.consume()
        return applyConstantFunction(token.value, arg)
      }
      if (token.value === 'pi') return Math.PI
      if (token.value === 'e') return Math.E
    }

    if (token.type === 'lparen') {
      this.consume()
      if (this.peek().type === 'rparen') {
        throw new ValidationSyntaxError('Parentheses cannot be empty.')
      }
      const inner = this.parseAdditive()
      if (this.peek().type !== 'rparen') {
        throw new ValidationSyntaxError("Missing closing parenthesis ')'.")
      }
      this.consume()
      return inner
    }

    if (token.type === 'eof') {
      throw new ValidationSyntaxError('Condition bound ended unexpectedly.')
    }

    throw new ValidationSyntaxError(
      `Invalid token "${token.value}" in condition bound.`,
    )
  }
}

export function evaluateConstantExpression(
  rawBound: string,
): { ok: true; value: number } | { ok: false; message: string } {
  const trimmed = rawBound.trim()
  if (!trimmed) {
    return { ok: false, message: 'Condition bound cannot be empty.' }
  }
  try {
    const rawTokens = tokenizeExpression(trimmed, 'x')
    const tokens = insertImplicitMultiplication(rawTokens, 'x')
    const evaluator = new ConstantEvaluator(tokens)
    return { ok: true, value: evaluator.evaluate() }
  } catch (error) {
    if (error instanceof ValidationSyntaxError) {
      return { ok: false, message: error.message }
    }
    return { ok: false, message: 'Invalid condition bound.' }
  }
}
