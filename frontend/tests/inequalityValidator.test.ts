import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  DEFAULT_INEQUALITY_RESOLUTION,
  MAX_INEQUALITY_EXPRESSIONS,
  MAX_INEQUALITY_LENGTH,
  MAX_INEQUALITY_RESOLUTION,
  MIN_INEQUALITY_RESOLUTION,
  validateInequalityExpression,
  validateInequalityExpressions,
  validateInequalityResolution,
} from '../src/validation/inequalityValidator.ts'

describe('validateInequalityExpression', () => {
  it('accepts valid 1D and 2D inequalities with <, <=, >, >= and implicit multiplication', () => {
    for (const expr of [
      'y > x^2',
      'y <= 2x + 1',
      'x^2 + y^2 <= 25',
      '1/(x - y) > 1',
      '2sin(x) + 3xy >= 0',
      'x^2 < 9',
    ]) {
      const result = validateInequalityExpression(expr)
      assert.equal(result.status, 'valid', `Expected valid inequality: ${expr}`)
      assert.equal(result.message, null)
    }
  })

  it('rejects empty, chained comparisons, equalities, spaces in implicit multiplication, and unknown symbols', () => {
    assert.deepEqual(validateInequalityExpression('   '), {
      status: 'empty',
      message: null,
    })

    for (const bad of [
      'y = x^2',
      'y == x^2',
      '0 < x < 1',
      'y > x > 0',
      'y <> 1',
      'y >',
      '< 5',
      'y > 2 x',
      'y > 2 sin(x)',
      't > 0',
      'y > unknown(x)',
      `y > ${'x'.repeat(MAX_INEQUALITY_LENGTH)}`,
    ]) {
      const result = validateInequalityExpression(bad)
      assert.equal(result.status, 'invalid', `Expected invalid inequality: ${bad}`)
      assert.ok(result.message)
    }
  })
})

describe('validateInequalityExpressions & validateInequalityResolution', () => {
  it('enforces 1..10 expressions combined with AND', () => {
    const emptyRes = validateInequalityExpressions([])
    assert.equal(emptyRes.isValid, false)
    assert.ok(emptyRes.formError)

    const validCompound = validateInequalityExpressions([
      'y > x^2',
      'y <= 2x + 1',
    ])
    assert.equal(validCompound.isValid, true)
    assert.equal(validCompound.formError, null)
    assert.equal(validCompound.results.length, 2)

    const mixedCompound = validateInequalityExpressions([
      'y > x^2',
      'y = 2x + 1',
    ])
    assert.equal(mixedCompound.isValid, false)
    assert.equal(mixedCompound.results[0].status, 'valid')
    assert.equal(mixedCompound.results[1].status, 'invalid')

    const tooMany = Array.from(
      { length: MAX_INEQUALITY_EXPRESSIONS + 1 },
      () => 'y > x',
    )
    const overRes = validateInequalityExpressions(tooMany)
    assert.equal(overRes.isValid, false)
    assert.ok(overRes.formError?.includes('10'))
  })

  it('enforces resolution integer bounds 20..200', () => {
    assert.equal(validateInequalityResolution(DEFAULT_INEQUALITY_RESOLUTION).isValid, true)
    assert.equal(validateInequalityResolution(MIN_INEQUALITY_RESOLUTION).isValid, true)
    assert.equal(validateInequalityResolution(MAX_INEQUALITY_RESOLUTION).isValid, true)

    for (const bad of [19, 201, 40.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const res = validateInequalityResolution(bad)
      assert.equal(res.isValid, false)
      assert.ok(res.message)
    }
  })
})
