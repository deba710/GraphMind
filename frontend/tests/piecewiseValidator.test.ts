import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  MAX_PIECEWISE_BRANCHES,
  MAX_PIECEWISE_FIELD_LENGTH,
  validatePiecewiseBranches,
  validatePiecewiseCondition,
  validatePiecewiseExpression,
} from '../src/validation/piecewiseValidator.ts'

describe('validatePiecewiseExpression', () => {
  it('accepts bare expressions and optional y=, Y=, f(x)=, g(x)=, h(x)= prefixes', () => {
    for (const expr of [
      'x^2',
      '2x + 1',
      'sin(x) + cos(x)',
      'y = 2x + 1',
      'Y = -x^2',
      'f(x) = x^2',
      'F(x) = 3(x + 1)',
      'g(x) = sqrt(x)',
      'h(x) = 5',
    ]) {
      const result = validatePiecewiseExpression(expr)
      assert.equal(result.status, 'valid', `Expected valid for: ${expr}`)
      assert.equal(result.message, null)
    }
  })

  it('distinguishes empty inputs from empty RHS after prefix and oversized expressions', () => {
    assert.deepEqual(validatePiecewiseExpression('   '), {
      status: 'empty',
      message: null,
    })

    for (const bad of ['f(x) =', 'y =   ', 'g(x) = ', 'h(x)=']) {
      const result = validatePiecewiseExpression(bad)
      assert.equal(result.status, 'invalid', `Expected invalid for: ${bad}`)
      assert.ok(result.message)
    }

    // Length is checked BEFORE removing the prefix
    const justOverLimit = `f(x) = ${'x'.repeat(MAX_PIECEWISE_FIELD_LENGTH - 6)}`
    assert.ok(justOverLimit.length > MAX_PIECEWISE_FIELD_LENGTH)
    const lengthRes = validatePiecewiseExpression(justOverLimit)
    assert.equal(lengthRes.status, 'invalid')
    assert.ok(lengthRes.message?.includes('500'))
  })

  it('rejects malformed expressions, unsupported implicit multiplication, and unknown identifiers', () => {
    for (const bad of [
      '2sin(x)',
      'unknown(x)',
      't + 1',
      'x^',
      'y = x = 1',
      'sin(x, 1)',
    ]) {
      const result = validatePiecewiseExpression(bad)
      assert.equal(result.status, 'invalid', `Expected invalid for: ${bad}`)
    }
  })
})

describe('validatePiecewiseCondition', () => {
  it('accepts single, reversed, point, and ascending/descending chained conditions with constant expressions', () => {
    for (const cond of [
      'x < 0',
      'x <= 3',
      'x > -2',
      'x >= 1/3',
      'x = 2',
      'x == 2',
      '0 < x',
      '2*pi >= x',
      '-2 < x <= 3',
      '3 >= x > -2',
      '-pi/2 <= x <= pi/2',
      '1/3 <= x < 2/3',
      '2 <= x <= 2',
    ]) {
      const result = validatePiecewiseCondition(cond)
      assert.equal(result.status, 'valid', `Expected valid condition: ${cond}`)
      assert.equal(result.message, null)
    }
  })

  it('rejects variable-dependent bounds, mixed directions, empty/inverted intervals, and malformed syntax', () => {
    assert.deepEqual(validatePiecewiseCondition('  '), {
      status: 'empty',
      message: null,
    })

    for (const bad of [
      'x < x + 1',
      '0 < x < x',
      't < 0',
      '0 < x > 1',
      '3 <= x < 0',
      '2 < x < 2',
      '2 <= x < 2',
      '0 <= x = 1',
      'x <> 1',
      'x < 1/0',
      'x < log(-1)',
      'x < ',
      `x < ${'1'.repeat(MAX_PIECEWISE_FIELD_LENGTH)}`,
    ]) {
      const result = validatePiecewiseCondition(bad)
      assert.equal(result.status, 'invalid', `Expected invalid condition: ${bad}`)
      assert.ok(result.message)
    }
  })
})

describe('validatePiecewiseBranches', () => {
  it('validates branch count limits (1..20) and per-branch syntax', () => {
    const emptyRes = validatePiecewiseBranches([])
    assert.equal(emptyRes.isValid, false)
    assert.ok(emptyRes.formError)

    const validRes = validatePiecewiseBranches([
      { expression: 'f(x) = x^2', condition: 'x < 0' },
      { expression: '2x + 1', condition: '0 <= x < 3' },
      { expression: '5', condition: 'x >= 3' },
    ])
    assert.equal(validRes.isValid, true)
    assert.equal(validRes.formError, null)

    const tooMany = Array.from({ length: MAX_PIECEWISE_BRANCHES + 1 }, (_, i) => ({
      expression: 'x',
      condition: `x == ${i}`,
    }))
    const overRes = validatePiecewiseBranches(tooMany)
    assert.equal(overRes.isValid, false)
    assert.ok(overRes.formError?.includes('20'))
  })
})
