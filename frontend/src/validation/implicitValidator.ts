import type { ExpressionValidationResult } from '../types/workspace'

const MAX_IMPLICIT_EXPRESSION_LENGTH = 500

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

type ImplicitTokenType =
  | 'number'
  | 'var'
  | 'func'
  | 'const'
  | 'op'
  | 'lparen'
  | 'rparen'
  | 'eof'

interface ImplicitToken {
  type: ImplicitTokenType
  value: string
  position: number
  end: number
}

class ImplicitSyntaxError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ImplicitSyntaxError'
  }
}

function tokenizeImplicitSide(input: string): ImplicitToken[] {
  const tokens: ImplicitToken[] = []
  let index = 0

  while (index < input.length) {
    const ch = input[index]

    if (/\s/.test(ch)) {
      index += 1
      continue
    }

    if (ch === ',') {
      throw new ImplicitSyntaxError('Functions accept a single argument only.')
    }

    if (ch === '(') {
      tokens.push({
        type: 'lparen',
        value: '(',
        position: index,
        end: index + 1,
      })
      index += 1
      continue
    }

    if (ch === ')') {
      tokens.push({
        type: 'rparen',
        value: ')',
        position: index,
        end: index + 1,
      })
      index += 1
      continue
    }

    if (ch === '*') {
      if (input[index + 1] === '*') {
        if (input[index + 2] === '*') {
          throw new ImplicitSyntaxError("Unexpected operator '***'.")
        }
        tokens.push({
          type: 'op',
          value: '**',
          position: index,
          end: index + 2,
        })
        index += 2
      } else {
        tokens.push({
          type: 'op',
          value: '*',
          position: index,
          end: index + 1,
        })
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
        throw new ImplicitSyntaxError("Unexpected operator '^^'.")
      }
      tokens.push({
        type: 'op',
        value: ch,
        position: index,
        end: index + 1,
      })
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
            throw new ImplicitSyntaxError(
              'Invalid number format with multiple decimal points.',
            )
          }
        } else {
          hasDigit = true
        }
        index += 1
      }

      if (!hasDigit) {
        throw new ImplicitSyntaxError("Invalid standalone decimal point '.'.")
      }

      if (
        (input[index] === 'e' || input[index] === 'E') &&
        /[+-]?[0-9]/.test(input.slice(index + 1, index + 3))
      ) {
        index += 1
        if (input[index] === '+' || input[index] === '-') {
          index += 1
        }
        while (index < input.length && /[0-9]/.test(input[index])) {
          index += 1
        }
      }

      tokens.push({
        type: 'number',
        value: input.slice(start, index),
        position: start,
        end: index,
      })
      continue
    }

    if (/[a-zA-Z_]/.test(ch)) {
      const start = index
      while (index < input.length && /[a-zA-Z0-9_]/.test(input[index])) {
        index += 1
      }
      const ident = input.slice(start, index)

      if (SUPPORTED_FUNCTIONS.has(ident)) {
        tokens.push({
          type: 'func',
          value: ident,
          position: start,
          end: index,
        })
      } else if (SUPPORTED_CONSTANTS.has(ident)) {
        tokens.push({
          type: 'const',
          value: ident,
          position: start,
          end: index,
        })
      } else if (/^[xy]+$/.test(ident)) {
        for (let i = 0; i < ident.length; i += 1) {
          if (i > 0) {
            tokens.push({
              type: 'op',
              value: '*',
              position: start + i,
              end: start + i,
            })
          }
          tokens.push({
            type: 'var',
            value: ident[i],
            position: start + i,
            end: start + i + 1,
          })
        }
      } else {
        throw new ImplicitSyntaxError(
          `Unknown identifier '${ident}'. Use x, y, supported functions, or constants (pi, e).`,
        )
      }
      continue
    }

    throw new ImplicitSyntaxError(`Unexpected character '${ch}'.`)
  }

  tokens.push({
    type: 'eof',
    value: '',
    position: input.length,
    end: input.length,
  })
  return tokens
}

function insertImplicitMultiplication(
  tokens: ImplicitToken[],
): ImplicitToken[] {
  const result: ImplicitToken[] = []

  for (let i = 0; i < tokens.length; i += 1) {
    const current = tokens[i]
    const prev = result[result.length - 1]

    if (prev && current.type !== 'eof') {
      const prevIsValue =
        prev.type === 'number' ||
        prev.type === 'var' ||
        prev.type === 'const' ||
        prev.type === 'rparen'

      const currStartsProduct =
        current.type === 'var' ||
        current.type === 'const' ||
        current.type === 'func' ||
        current.type === 'lparen'

      const numberBeforeNumber =
        prev.type === 'number' && current.type === 'number'
      const nonAdjacentVarBeforeVar =
        prev.type === 'var' && current.type === 'var'
      const identBeforeNumber =
        (prev.type === 'var' || prev.type === 'const') &&
        current.type === 'number'
      const spacedNumberBeforeIdent =
        prev.type === 'number' &&
        (current.type === 'var' ||
          current.type === 'const' ||
          current.type === 'func') &&
        prev.end !== current.position

      if (
        prevIsValue &&
        currStartsProduct &&
        !numberBeforeNumber &&
        !nonAdjacentVarBeforeVar &&
        !identBeforeNumber &&
        !spacedNumberBeforeIdent &&
        !(prev.type === 'func' && current.type === 'lparen')
      ) {
        result.push({
          type: 'op',
          value: '*',
          position: current.position,
          end: current.position,
        })
      }
    }

    result.push(current)
  }

  return result
}

class ImplicitParser {
  private readonly tokens: ImplicitToken[]
  private cursor = 0

  constructor(tokens: ImplicitToken[]) {
    this.tokens = tokens
  }

  private peek(): ImplicitToken {
    return this.tokens[this.cursor] ?? this.tokens[this.tokens.length - 1]
  }

  private consume(): ImplicitToken {
    const token = this.peek()
    this.cursor += 1
    return token
  }

  parse(): void {
    this.parseAdditive()
    const trailing = this.peek()
    if (trailing.type !== 'eof') {
      if (trailing.type === 'rparen') {
        throw new ImplicitSyntaxError("Unmatched closing parenthesis ')'.")
      }
      throw new ImplicitSyntaxError(
        `Unexpected '${trailing.value || trailing.type}' in expression.`,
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
    this.parsePower()
    while (
      this.peek().type === 'op' &&
      (this.peek().value === '*' ||
        this.peek().value === '/' ||
        this.peek().value === '%')
    ) {
      this.consume()
      this.parsePower()
    }
  }

  private parsePower(): void {
    this.parseUnary()
    if (
      this.peek().type === 'op' &&
      (this.peek().value === '^' || this.peek().value === '**')
    ) {
      this.consume()
      this.parsePower()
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
    this.parsePrimary()
  }

  private parsePrimary(): void {
    const token = this.peek()

    if (
      token.type === 'number' ||
      token.type === 'var' ||
      token.type === 'const'
    ) {
      this.consume()
      return
    }

    if (token.type === 'func') {
      const fn = this.consume()
      if (this.peek().type !== 'lparen') {
        throw new ImplicitSyntaxError(
          `Function '${fn.value}' must be followed by parentheses, e.g. ${fn.value}(x).`,
        )
      }
      this.consume()
      if (this.peek().type === 'rparen') {
        throw new ImplicitSyntaxError(
          `Function '${fn.value}()' requires an argument.`,
        )
      }
      this.parseAdditive()
      if (this.peek().type !== 'rparen') {
        throw new ImplicitSyntaxError(
          `Missing closing parenthesis ')' for '${fn.value}(...)'.`,
        )
      }
      this.consume()
      return
    }

    if (token.type === 'lparen') {
      this.consume()
      if (this.peek().type === 'rparen') {
        throw new ImplicitSyntaxError('Empty parentheses () are not allowed.')
      }
      this.parseAdditive()
      if (this.peek().type !== 'rparen') {
        throw new ImplicitSyntaxError("Missing closing parenthesis ')'.")
      }
      this.consume()
      return
    }

    if (token.type === 'eof') {
      throw new ImplicitSyntaxError('Incomplete expression.')
    }

    throw new ImplicitSyntaxError(
      `Unexpected '${token.value}' in expression.`,
    )
  }
}

function validateSide(side: string): void {
  const rawTokens = tokenizeImplicitSide(side)
  const tokens = insertImplicitMultiplication(rawTokens)
  const parser = new ImplicitParser(tokens)
  parser.parse()
}

export function validateImplicitSideSyntax(
  rawSide: string,
): ExpressionValidationResult {
  const trimmed = rawSide.trim()
  if (!trimmed) {
    return { status: 'empty', message: null }
  }

  if (rawSide.length > MAX_IMPLICIT_EXPRESSION_LENGTH) {
    return {
      status: 'invalid',
      message: `Expression exceeds maximum length of ${MAX_IMPLICIT_EXPRESSION_LENGTH} characters.`,
    }
  }

  try {
    validateSide(trimmed)
    return { status: 'valid', message: null }
  } catch (error) {
    if (error instanceof ImplicitSyntaxError) {
      return { status: 'invalid', message: error.message }
    }
    return { status: 'invalid', message: 'Invalid equation syntax.' }
  }
}

export function validateImplicitExpressionSyntax(
  rawExpression: string,
): ExpressionValidationResult {
  const trimmed = rawExpression.trim()
  if (!trimmed) {
    return { status: 'empty', message: null }
  }

  if (rawExpression.length > MAX_IMPLICIT_EXPRESSION_LENGTH) {
    return {
      status: 'invalid',
      message: `Expression exceeds maximum length of ${MAX_IMPLICIT_EXPRESSION_LENGTH} characters.`,
    }
  }

  try {
    if (trimmed.includes('=')) {
      const sides = trimmed.split('=')
      if (sides.length !== 2) {
        return {
          status: 'invalid',
          message: "Equation cannot contain multiple '=' operators.",
        }
      }
      const lhs = sides[0].trim()
      const rhs = sides[1].trim()
      if (!lhs || !rhs) {
        return {
          status: 'invalid',
          message: "Both sides of '=' must be non-empty.",
        }
      }
      validateSide(lhs)
      validateSide(rhs)
    } else {
      validateSide(trimmed)
    }

    return { status: 'valid', message: null }
  } catch (error) {
    if (error instanceof ImplicitSyntaxError) {
      return { status: 'invalid', message: error.message }
    }
    return { status: 'invalid', message: 'Invalid equation syntax.' }
  }
}
