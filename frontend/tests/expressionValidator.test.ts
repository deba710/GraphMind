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
  })
})
