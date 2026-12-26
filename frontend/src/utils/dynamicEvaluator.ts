export type SupportedMathFunction =
  | 'sin'
  | 'cos'
  | 'tan'
  | 'exp'
  | 'log'
  | 'sqrt'
  | 'abs'

export type DynamicMathMode = 'cartesian' | 'surface3d'

export const MAX_DYNAMIC_EXPRESSION_LENGTH = 500
export const MAX_DYNAMIC_AST_DEPTH = 64
export const MAX_DYNAMIC_AST_NODES = 250

const SUPPORTED_FUNCTIONS = new Set<SupportedMathFunction>([
  'sin',
  'cos',
  'tan',
  'exp',
  'log',
  'sqrt',
  'abs',
])

const SUPPORTED_CONSTANTS = new Map<string, number>([
  ['pi', Math.PI],
  ['e', Math.E],
])

const CARTESIAN_LHS_PATTERN = /^[yY]\s*=(.*)$/
const SURFACE3D_LHS_PATTERN =
  /^(?:[zZ]|[fF]\s*\(\s*x\s*,\s*y(?:\s*,\s*t)?\s*\))$/

type EvalTokenKind =
  | 'number'
  | 'var'
  | 'const'
  | 'func'
  | 'op'
  | 'lparen'
  | 'rparen'
  | 'eof'

interface EvalToken {
  kind: EvalTokenKind
  value: string
  position: number
  end: number
}

export type ExprNode =
  | { kind: 'number'; value: number }
  | { kind: 'variable'; name: 'x' | 'y' | 't' }
  | { kind: 'unary'; op: '+' | '-'; arg: ExprNode }
  | {
      kind: 'binary'
      op: '+' | '-' | '*' | '/' | '%' | '**'
      left: ExprNode
      right: ExprNode
    }
  | { kind: 'call'; fn: SupportedMathFunction; arg: ExprNode }

export class DynamicExpressionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DynamicExpressionError'
  }
}

export interface VariableBindings {
  x?: number
  y?: number
  t?: number
}

export interface CompiledMathExpression {
  mode: DynamicMathMode
  rawExpression: string
  normalizedExpression: string
  allowedVariables: ReadonlySet<'x' | 'y' | 't'>
  usedVariables: ReadonlySet<'x' | 'y' | 't'>
  hasTimeParameter: boolean
  astDepth: number
  astNodeCount: number
  evaluateScalar: (vars: VariableBindings) => number | null
  evaluateCartesianVector: (
    xValues: Float64Array | readonly number[],
    t: number,
    out?: Float64Array,
  ) => Float64Array
  evaluateSurface3DGrid: (
    xValues: Float64Array | readonly number[],
    yValues: Float64Array | readonly number[],
    t: number,
    out?: Float64Array,
  ) => Float64Array
}

export type CompileMathResult =
  | { ok: true; compiled: CompiledMathExpression }
  | { ok: false; message: string }

function normalizeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value
}

function stripLeadingAssignment(
  rawExpression: string,
  mode: DynamicMathMode,
): string {
  const trimmed = rawExpression.trim()
  if (mode === 'cartesian') {
    const match = CARTESIAN_LHS_PATTERN.exec(trimmed)
    if (!match) {
      return trimmed
    }
    const rhs = match[1].trim()
    if (!rhs) {
      throw new DynamicExpressionError("Enter an expression after 'y ='.")
    }
    return rhs
  }

  if (trimmed.includes('=')) {
    const parts = trimmed.split('=')
    if (parts.length !== 2) {
      throw new DynamicExpressionError(
        "Explicit 3D equation cannot contain multiple '=' operators.",
      )
    }
    const lhs = parts[0].trim()
    const rhs = parts[1].trim()
    if (!SURFACE3D_LHS_PATTERN.test(lhs)) {
      throw new DynamicExpressionError(
        "Explicit 3D equation must have 'z' or 'f(x, y)' on the left-hand side.",
      )
    }
    if (!rhs) {
      throw new DynamicExpressionError(
        'Expression right-hand side cannot be empty.',
      )
    }
    return rhs
  }

  return trimmed
}

function tokenizeExpression(
  input: string,
  allowedVariables: ReadonlySet<'x' | 'y' | 't'>,
  splitVariableRuns: boolean,
): EvalToken[] {
  const tokens: EvalToken[] = []
  let index = 0

  while (index < input.length) {
    const ch = input[index]

    if (/\s/.test(ch)) {
      index += 1
      continue
    }

    if (ch === '=') {
      throw new DynamicExpressionError(
        "Unexpected '='. Only an optional leading assignment is supported.",
      )
    }

    if (ch === ',') {
      throw new DynamicExpressionError('Functions accept a single argument only.')
    }

    if (ch === '(') {
      tokens.push({ kind: 'lparen', value: '(', position: index, end: index + 1 })
      index += 1
      continue
    }

    if (ch === ')') {
      tokens.push({ kind: 'rparen', value: ')', position: index, end: index + 1 })
      index += 1
      continue
    }

    if (ch === '*') {
      if (input[index + 1] === '*') {
        if (input[index + 2] === '*') {
          throw new DynamicExpressionError("Unexpected operator '***'.")
        }
        tokens.push({ kind: 'op', value: '**', position: index, end: index + 2 })
        index += 2
      } else {
        tokens.push({ kind: 'op', value: '*', position: index, end: index + 1 })
        index += 1
      }
      continue
    }

    if (ch === '+' || ch === '-' || ch === '/' || ch === '^' || ch === '%') {
      if (ch === '^' && input[index + 1] === '^') {
        throw new DynamicExpressionError("Unexpected operator '^^'.")
      }
      tokens.push({
        kind: 'op',
        value: ch === '^' ? '**' : ch,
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
            throw new DynamicExpressionError(
              'Invalid number format with multiple decimal points.',
            )
          }
        } else {
          hasDigit = true
        }
        index += 1
      }

      if (!hasDigit) {
        throw new DynamicExpressionError("Invalid standalone decimal point '.'.")
      }

      if (
        (input[index] === 'e' || input[index] === 'E') &&
        /[+-]?[0-9]/.test(input.slice(index + 1, index + 3))
      ) {
        index += 1
        if (input[index] === '+' || input[index] === '-') {
          index += 1
        }
        if (index >= input.length || !/[0-9]/.test(input[index])) {
          throw new DynamicExpressionError('Incomplete exponent in number.')
        }
        while (index < input.length && /[0-9]/.test(input[index])) {
          index += 1
        }
      }

      const literal = input.slice(start, index)
      if (!Number.isFinite(Number(literal))) {
        throw new DynamicExpressionError('Non-finite constants are not allowed.')
      }

      tokens.push({
        kind: 'number',
        value: literal,
        position: start,
        end: index,
      })
      continue
    }

    if (/[A-Za-z_]/.test(ch)) {
      const start = index
      while (index < input.length && /[A-Za-z0-9_]/.test(input[index])) {
        index += 1
      }
      const ident = input.slice(start, index)

      if (allowedVariables.has(ident as 'x' | 'y' | 't')) {
        tokens.push({
          kind: 'var',
          value: ident,
          position: start,
          end: index,
        })
        continue
      }

      if (SUPPORTED_FUNCTIONS.has(ident as SupportedMathFunction)) {
        tokens.push({
          kind: 'func',
          value: ident,
          position: start,
          end: index,
        })
        continue
      }

      if (SUPPORTED_CONSTANTS.has(ident)) {
        tokens.push({
          kind: 'const',
          value: ident,
          position: start,
          end: index,
        })
        continue
      }

      if (
        splitVariableRuns &&
        ident.length > 1 &&
        [...ident].every((c) => allowedVariables.has(c as 'x' | 'y' | 't'))
      ) {
        for (let k = 0; k < ident.length; k += 1) {
          if (k > 0) {
            tokens.push({
              kind: 'op',
              value: '*',
              position: start + k,
              end: start + k,
            })
          }
          tokens.push({
            kind: 'var',
            value: ident[k],
            position: start + k,
            end: start + k + 1,
          })
        }
        continue
      }

      const allowedList = [...allowedVariables].join(', ')
      throw new DynamicExpressionError(
        `Unknown identifier "${ident}". Use variables (${allowedList}), constants (pi, e), or supported functions.`,
      )
    }

    throw new DynamicExpressionError(`Unsupported character "${ch}".`)
  }

  tokens.push({ kind: 'eof', value: '', position: input.length, end: input.length })
  return tokens
}

function insertImplicitMultiplication(
  tokens: EvalToken[],
  splitVariableRuns: boolean,
): EvalToken[] {
  const expanded: EvalToken[] = []

  for (let i = 0; i < tokens.length; i += 1) {
    const current = tokens[i]
    expanded.push(current)

    const next = tokens[i + 1]
    if (!next || next.kind === 'eof') {
      continue
    }

    const endsWithDigit =
      current.kind === 'number' && /\d$/.test(current.value)
    const isAdjacent = current.end === next.position

    if (splitVariableRuns) {
      // Matches ImplicitExpressionParser.add_implicit_multiplication
      const needMul =
        (isAdjacent &&
          endsWithDigit &&
          (next.kind === 'var' ||
            next.kind === 'const' ||
            next.kind === 'func')) ||
        ((endsWithDigit ||
          current.kind === 'var' ||
          current.kind === 'const' ||
          current.kind === 'rparen') &&
          next.kind === 'lparen') ||
        (current.kind === 'rparen' &&
          (next.kind === 'number' ||
            next.kind === 'var' ||
            next.kind === 'const' ||
            next.kind === 'func'))

      if (needMul) {
        expanded.push({
          kind: 'op',
          value: '*',
          position: next.position,
          end: next.position,
        })
        continue
      }
    } else {
      const isNumberToVar = endsWithDigit && next.kind === 'var'
      const isOperandToLParen =
        (endsWithDigit ||
          current.kind === 'var' ||
          current.kind === 'rparen') &&
        next.kind === 'lparen'
      const isRParenToVar =
        current.kind === 'rparen' && next.kind === 'var'

      if (isNumberToVar || isOperandToLParen || isRParenToVar) {
        expanded.push({
          kind: 'op',
          value: '*',
          position: next.position,
          end: next.position,
        })
        continue
      }
    }

    if (
      current.kind === 'number' &&
      !endsWithDigit &&
      (next.kind === 'var' || next.kind === 'lparen')
    ) {
      const target = next.kind === 'lparen' ? '(' : next.value
      throw new DynamicExpressionError(
        `Use a trailing digit or explicit '*' after "${current.value}" before "${target}".`,
      )
    }

    if (
      current.kind === 'number' &&
      (next.kind === 'const' || next.kind === 'func') &&
      !splitVariableRuns
    ) {
      throw new DynamicExpressionError(
        `Use explicit '*' between "${current.value}" and "${next.value}" (e.g. ${current.value}*${next.value}).`,
      )
    }

    if (
      !splitVariableRuns &&
      current.kind === 'rparen' &&
      (next.kind === 'number' || next.kind === 'const' || next.kind === 'func')
    ) {
      throw new DynamicExpressionError(
        `Use explicit '*' after ')' before "${next.value}".`,
      )
    }

    if (!splitVariableRuns && current.kind === 'const' && next.kind === 'lparen') {
      throw new DynamicExpressionError(
        `Use explicit '*' between constant "${current.value}" and '('.`,
      )
    }
  }

  return expanded
}

interface ParsedAstResult {
  root: ExprNode
  depth: number
  nodes: number
  usedVariables: Set<'x' | 'y' | 't'>
}

function parseExpressionAst(tokens: EvalToken[]): ParsedAstResult {
  let cursor = 0
  const usedVariables = new Set<'x' | 'y' | 't'>()

  const peek = (): EvalToken => tokens[cursor]
  const consume = (): EvalToken => {
    const token = tokens[cursor]
    cursor += 1
    return token
  }

  interface Subtree {
    node: ExprNode
    depth: number
    nodes: number
  }

  const combineBinary = (
    op: '+' | '-' | '*' | '/' | '%' | '**',
    left: Subtree,
    right: Subtree,
  ): Subtree => ({
    node: { kind: 'binary', op, left: left.node, right: right.node },
    depth: 1 + Math.max(left.depth, right.depth),
    nodes: 1 + left.nodes + right.nodes,
  })

  const parseAdditive = (): Subtree => {
    let left = parseMultiplicative()
    while (
      peek().kind === 'op' &&
      (peek().value === '+' || peek().value === '-')
    ) {
      const op = consume().value as '+' | '-'
      left = combineBinary(op, left, parseMultiplicative())
    }
    return left
  }

  const parseMultiplicative = (): Subtree => {
    let left = parseUnary()
    while (
      peek().kind === 'op' &&
      (peek().value === '*' || peek().value === '/' || peek().value === '%')
    ) {
      const op = consume().value as '*' | '/' | '%'
      left = combineBinary(op, left, parseUnary())
    }
    return left
  }

  const parseUnary = (): Subtree => {
    if (
      peek().kind === 'op' &&
      (peek().value === '+' || peek().value === '-')
    ) {
      const op = consume().value as '+' | '-'
      const child = parseUnary()
      return {
        node: { kind: 'unary', op, arg: child.node },
        depth: 1 + child.depth,
        nodes: 1 + child.nodes,
      }
    }
    return parsePower()
  }

  const parsePower = (): Subtree => {
    const base = parsePrimary()
    if (peek().kind === 'op' && peek().value === '**') {
      consume()
      const exponent = parseUnary()
      return combineBinary('**', base, exponent)
    }
    return base
  }

  const parsePrimary = (): Subtree => {
    const token = peek()

    if (token.kind === 'number') {
      consume()
      return {
        node: { kind: 'number', value: Number(token.value) },
        depth: 1,
        nodes: 1,
      }
    }

    if (token.kind === 'const') {
      consume()
      return {
        node: {
          kind: 'number',
          value: SUPPORTED_CONSTANTS.get(token.value) ?? Number.NaN,
        },
        depth: 1,
        nodes: 1,
      }
    }

    if (token.kind === 'var') {
      consume()
      const name = token.value as 'x' | 'y' | 't'
      usedVariables.add(name)
      return {
        node: { kind: 'variable', name },
        depth: 1,
        nodes: 1,
      }
    }

    if (token.kind === 'func') {
      consume()
      const fn = token.value as SupportedMathFunction
      if (peek().kind !== 'lparen') {
        throw new DynamicExpressionError(
          `Function "${fn}" must be followed by parentheses.`,
        )
      }
      consume()
      if (peek().kind === 'rparen') {
        throw new DynamicExpressionError(
          `Function "${fn}()" requires an argument.`,
        )
      }
      const arg = parseAdditive()
      if (peek().kind !== 'rparen') {
        throw new DynamicExpressionError(
          `Missing closing parenthesis ')' for ${fn}(...).`,
        )
      }
      consume()
      return {
        node: { kind: 'call', fn, arg: arg.node },
        depth: 1 + arg.depth,
        // Matches Python AST: ast.Call + ast.Name(func) + arg nodes
        nodes: 2 + arg.nodes,
      }
    }

    if (token.kind === 'lparen') {
      consume()
      if (peek().kind === 'rparen') {
        throw new DynamicExpressionError('Parentheses cannot be empty.')
      }
      const inner = parseAdditive()
      if (peek().kind !== 'rparen') {
        throw new DynamicExpressionError("Missing closing parenthesis ')'.")
      }
      consume()
      return inner
    }

    if (token.kind === 'eof') {
      throw new DynamicExpressionError('Expression ended unexpectedly.')
    }

    if (token.kind === 'rparen') {
      throw new DynamicExpressionError("Unexpected closing parenthesis ')'.")
    }

    throw new DynamicExpressionError(
      `Expected a number, variable, or '(' before "${token.value}".`,
    )
  }

  const root = parseAdditive()
  if (peek().kind !== 'eof') {
    if (peek().kind === 'rparen') {
      throw new DynamicExpressionError("Unmatched closing parenthesis ')'.")
    }
    throw new DynamicExpressionError(`Unexpected token "${peek().value}".`)
  }

  return {
    root: root.node,
    depth: root.depth,
    nodes: root.nodes,
    usedVariables,
  }
}

function evaluateAstNode(
  node: ExprNode,
  x: number,
  y: number,
  t: number,
): number {
  switch (node.kind) {
    case 'number':
      return node.value
    case 'variable':
      if (node.name === 'x') return x
      if (node.name === 'y') return y
      return t
    case 'unary': {
      const value = evaluateAstNode(node.arg, x, y, t)
      return node.op === '-' ? -value : value
    }
    case 'binary': {
      const left = evaluateAstNode(node.left, x, y, t)
      if (!Number.isFinite(left)) return Number.NaN
      const right = evaluateAstNode(node.right, x, y, t)
      if (!Number.isFinite(right)) return Number.NaN

      switch (node.op) {
        case '+':
          return left + right
        case '-':
          return left - right
        case '*':
          return left * right
        case '/':
          return right === 0 ? Number.NaN : left / right
        case '%':
          return right === 0 ? Number.NaN : left % right
        case '**':
          return left ** right
      }
    }
    case 'call': {
      const arg = evaluateAstNode(node.arg, x, y, t)
      if (!Number.isFinite(arg)) return Number.NaN
      switch (node.fn) {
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
      }
    }
  }
}

export function compileMathExpression(
  rawExpression: string,
  options: {
    mode: DynamicMathMode
    allowTimeParameter?: boolean
    maxLength?: number
  },
): CompileMathResult {
  const trimmed = rawExpression.trim()
  if (!trimmed) {
    return { ok: false, message: 'Expression cannot be empty.' }
  }

  const maxLength = options.maxLength ?? MAX_DYNAMIC_EXPRESSION_LENGTH
  if (rawExpression.length > maxLength) {
    return {
      ok: false,
      message: `Expression exceeds maximum length of ${maxLength} characters.`,
    }
  }

  const allowTime = options.allowTimeParameter ?? false
  const allowedVariables = new Set<'x' | 'y' | 't'>(
    options.mode === 'cartesian'
      ? allowTime
        ? ['x', 't']
        : ['x']
      : allowTime
        ? ['x', 'y', 't']
        : ['x', 'y'],
  )
  const splitVariableRuns = options.mode === 'surface3d'

  try {
    const normalized = stripLeadingAssignment(rawExpression, options.mode)
    const rawTokens = tokenizeExpression(
      normalized,
      allowedVariables,
      splitVariableRuns,
    )
    const tokens = insertImplicitMultiplication(rawTokens, splitVariableRuns)
    const parsed = parseExpressionAst(tokens)

    if (parsed.depth > MAX_DYNAMIC_AST_DEPTH) {
      return {
        ok: false,
        message: 'Equation exceeds maximum nesting depth.',
      }
    }
    if (parsed.nodes > MAX_DYNAMIC_AST_NODES) {
      return {
        ok: false,
        message: 'Equation exceeds maximum expression complexity.',
      }
    }

    const root = parsed.root

    const evaluateScalar = (vars: VariableBindings): number | null => {
      const x = vars.x ?? 0
      const y = vars.y ?? 0
      const t = vars.t ?? 0
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(t)) {
        return null
      }
      const value = evaluateAstNode(root, x, y, t)
      return Number.isFinite(value) ? normalizeZero(value) : null
    }

    const evaluateCartesianVector = (
      xValues: Float64Array | readonly number[],
      t: number,
      out?: Float64Array,
    ): Float64Array => {
      const length = xValues.length
      const target =
        out && out.length >= length ? out : new Float64Array(length)
      if (!Number.isFinite(t)) {
        target.fill(Number.NaN, 0, length)
        return target
      }
      for (let i = 0; i < length; i += 1) {
        const x = xValues[i]
        if (!Number.isFinite(x)) {
          target[i] = Number.NaN
          continue
        }
        const value = evaluateAstNode(root, x, 0, t)
        target[i] = Number.isFinite(value) ? normalizeZero(value) : Number.NaN
      }
      return target
    }

    const evaluateSurface3DGrid = (
      xValues: Float64Array | readonly number[],
      yValues: Float64Array | readonly number[],
      t: number,
      out?: Float64Array,
    ): Float64Array => {
      const nx = xValues.length
      const ny = yValues.length
      const total = nx * ny
      const target =
        out && out.length >= total ? out : new Float64Array(total)
      if (!Number.isFinite(t)) {
        target.fill(Number.NaN, 0, total)
        return target
      }
      for (let row = 0; row < ny; row += 1) {
        const y = yValues[row]
        const rowOffset = row * nx
        if (!Number.isFinite(y)) {
          target.fill(Number.NaN, rowOffset, rowOffset + nx)
          continue
        }
        for (let col = 0; col < nx; col += 1) {
          const x = xValues[col]
          if (!Number.isFinite(x)) {
            target[rowOffset + col] = Number.NaN
            continue
          }
          const value = evaluateAstNode(root, x, y, t)
          target[rowOffset + col] = Number.isFinite(value)
            ? normalizeZero(value)
            : Number.NaN
        }
      }
      return target
    }

    return {
      ok: true,
      compiled: {
        mode: options.mode,
        rawExpression,
        normalizedExpression: normalized,
        allowedVariables,
        usedVariables: parsed.usedVariables,
        hasTimeParameter: parsed.usedVariables.has('t'),
        astDepth: parsed.depth,
        astNodeCount: parsed.nodes,
        evaluateScalar,
        evaluateCartesianVector,
        evaluateSurface3DGrid,
      },
    }
  } catch (error) {
    if (error instanceof DynamicExpressionError) {
      return { ok: false, message: error.message }
    }
    return { ok: false, message: 'Invalid mathematical expression.' }
  }
}
