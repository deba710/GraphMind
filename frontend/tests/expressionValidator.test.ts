import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { validateExpressionSyntax } from '../src/validation/expressionValidator.ts'
import { validateIntervalInputs } from '../src/validation/intervalValidator.ts'

describe('expressionValidator backend compatibility', () => {
  const acceptedExpressions = [
    '2x',
    '3(x+1)',
    '(x+1)x',
    'x(x+1)',
    '1e-5',
    '1E-5',
    '1e+5',
    '1E-5x',
    '.5x',
    '5.e2',
    '2**3',
    '-x^2',
    'x^-2',
    '2^3^2',
    'sin(x)(x+1)',
    'sin(x)x',
    'y = 2x',
    'x^2 - 4x + 3',
    '(x+1)/(x-2)',
    'x**2 % 3 + abs(-x) + exp(pi) - log(e)',
  ]

  for (const expr of acceptedExpressions) {
    it(`accepts "${expr}"`, () => {
      const result = validateExpressionSyntax(expr)
      assert.equal(result.status, 'valid', result.message ?? undefined)
      assert.equal(result.message, null)
    })
  }

  const rejectedExpressions = [
    '2sin(x)',
    '2pi',
    '5.x',
    '5.(x+1)',
    'x^',
    'sin()',
    'sqrt(x',
    'x + unknown',
    'xsin(x)',
    'y =',
    'x = 2',
    'sin(x, 1)',
    'pi(x+1)',
    '1e2.5',
    'x***2',
    '1/x$',
  ]

  for (const expr of rejectedExpressions) {
    it(`rejects "${expr}"`, () => {
      const result = validateExpressionSyntax(expr)
      assert.equal(result.status, 'invalid')
      assert.ok(result.message && result.message.length > 0)
    })
  }

  it('distinguishes empty inputs from invalid syntax', () => {
    assert.deepEqual(validateExpressionSyntax(''), {
      status: 'empty',
      message: null,
    })
    assert.deepEqual(validateExpressionSyntax('   '), {
      status: 'empty',
      message: null,
    })
  })
})

describe('intervalValidator', () => {
  it('accepts finite decimal and negative bounds when xMin < xMax', () => {
    const result = validateIntervalInputs('-10.5', '-2.25')
    assert.equal(result.isValid, true)
    assert.equal(result.xMin, -10.5)
    assert.equal(result.xMax, -2.25)
  })

  it('keeps temporarily empty fields invalid without converting to zero', () => {
    const result = validateIntervalInputs('', '10')
    assert.equal(result.isValid, false)
    assert.equal(result.xMin, null)
    assert.ok(result.xMinError)
  })

  it('rejects xMin >= xMax', () => {
    const result = validateIntervalInputs('5', '5')
    assert.equal(result.isValid, false)
    assert.ok(result.rangeError)
    assert.equal(result.rangeError, 'x min must be strictly less than x max.')
  })

  it('supports custom t min and t max labels without breaking x defaults', () => {
    const emptyBounds = validateIntervalInputs('', '', {
      minLabel: 't min',
      maxLabel: 't max',
    })
    assert.equal(emptyBounds.isValid, false)
    assert.equal(emptyBounds.xMinError, 'Enter a value for t min.')
    assert.equal(emptyBounds.xMaxError, 'Enter a value for t max.')

    const badRange = validateIntervalInputs('4', '1', {
      minLabel: 't min',
      maxLabel: 't max',
    })
    assert.equal(badRange.isValid, false)
    assert.equal(badRange.rangeError, 't min must be strictly less than t max.')
  })
})

describe('parametric expressionValidator (variable: t)', () => {
  const validParametricExpressions = [
    't',
    '3t',
    't^2',
    'cos(3t)',
    'sqrt(t)',
    'log(t)',
    '2(t+1)',
    't(t-1)',
    '(t+1)t',
    'x(t) = cos(t)',
    'X(t) = cos(t)',
    'y(t) = sin(t)',
    'Y(t) = sin(t)',
    'x = 2t',
    'y = t^2 - 1',
  ]

  for (const expr of validParametricExpressions) {
    it(`accepts parametric "${expr}"`, () => {
      const result = validateExpressionSyntax(expr, { variable: 't' })
      assert.equal(result.status, 'valid', result.message ?? '')
    })
  }

  const invalidParametricExpressions = [
    'x',
    'x + 1',
    '2x',
    '2sin(t)',
    'z^2',
    'x(t) =',
    'y(t) =',
    'x(T) = cos(t)',
    'y(T) = sin(t)',
    'sqrt(x)',
  ]

  for (const expr of invalidParametricExpressions) {
    it(`rejects parametric "${expr}"`, () => {
      const result = validateExpressionSyntax(expr, { variable: 't' })
      assert.equal(result.status, 'invalid')
      assert.ok(result.message)
    })
  }

  it('keeps Cartesian x default accepting y= prefixes and rejecting t or x(t)=', () => {
    assert.equal(validateExpressionSyntax('y = 2x + 1').status, 'valid')
    assert.equal(validateExpressionSyntax('Y = x^2').status, 'valid')
    assert.equal(validateExpressionSyntax('t + 1').status, 'invalid')
    assert.equal(validateExpressionSyntax('x(t) = t').status, 'invalid')
    assert.equal(validateExpressionSyntax('theta + 1').status, 'invalid')
    assert.equal(
      validateExpressionSyntax('theta + 1', { variable: 't' }).status,
      'invalid',
    )
  })
})

describe('polar expressionValidator (variable: theta)', () => {
  const validPolarExpressions = [
    '2',
    'theta',
    '2theta',
    '2*cos(3*theta)',
    '1/cos(theta)',
    'sqrt(theta)',
    'r = 2',
    'R = -2',
    'r(theta) = 2 + 2*cos(theta)',
    'R(theta) = 3*cos(2*theta)',
    '(theta+1)theta',
    'theta(theta+1)',
    '2(theta+1)',
  ]

  for (const expr of validPolarExpressions) {
    it(`accepts polar "${expr}"`, () => {
      const result = validateExpressionSyntax(expr, { variable: 'theta' })
      assert.equal(result.status, 'valid', result.message ?? '')
    })
  }

  const invalidPolarExpressions = [
    'x',
    'y',
    't',
    'r + 1',
    'r =',
    'r(theta) =',
    'r(T) = cos(theta)',
    '2 theta',
    '2sin(theta)',
    '2pi',
    'unknown(theta)',
    'a'.repeat(501),
  ]

  for (const expr of invalidPolarExpressions) {
    it(`rejects polar "${expr}"`, () => {
      const result = validateExpressionSyntax(expr, { variable: 'theta' })
      assert.equal(result.status, 'invalid')
      assert.ok(result.message)
    })
  }

  it('distinguishes empty polar input from invalid syntax', () => {
    const emptyResult = validateExpressionSyntax('   ', { variable: 'theta' })
    assert.equal(emptyResult.status, 'empty')
    assert.equal(emptyResult.message, null)
  })
})
