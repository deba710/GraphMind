import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { validateExpressionSyntax } from '../src/validation/expressionValidator.ts'
import { validateImplicitExpressionSyntax } from '../src/validation/implicitValidator.ts'

describe('validateImplicitExpressionSyntax', () => {
  it('accepts empty and whitespace-only strings as empty', () => {
    assert.deepEqual(validateImplicitExpressionSyntax(''), {
      status: 'empty',
      message: null,
    })
    assert.deepEqual(validateImplicitExpressionSyntax('   '), {
      status: 'empty',
      message: null,
    })
  })

  it('accepts valid LHS=RHS and bare F(x,y) equations with implicit multiplication', () => {
    for (const expr of [
      'x^2+y^2=25',
      'x^2+y^2-25',
      'xy = 1',
      '3xy + x^2 = y^2',
      'x^3 + y^3 = 3xy',
      'sin(x*y) = cos(x+y)',
      '2x + 3(x+y) + x(y+1) + (x+1)(y+1)',
      '2sin(x) + 3xy + 2x',
      'exp(x) + sqrt(abs(y)) = pi + e',
    ]) {
      const res = validateImplicitExpressionSyntax(expr)
      assert.equal(res.status, 'valid', `Expected valid for: ${expr} (${res.message})`)
    }
  })

  it('rejects multiple equals, empty sides, unknown variables, and invalid syntax', () => {
    for (const bad of [
      'x = y = 1',
      'x^2 + y^2 =',
      '= x^2',
      't + x = 1',
      'theta + y = 0',
      'X + Y = 1',
      'unknown + x',
      '2 3',
      '2 x',
      '2 sin(x)',
      '2 pi',
      'sin(x, y)',
      'foo(x) = y',
      'x + ' + '1+'.repeat(260) + '1',
    ]) {
      const res = validateImplicitExpressionSyntax(bad)
      assert.equal(res.status, 'invalid', `Expected invalid for: ${bad}`)
      assert.ok(res.message && res.message.length > 0)
    }
  })

  it('keeps Cartesian and parametric validation isolated and unchanged', () => {
    assert.equal(validateExpressionSyntax('y = x^2').status, 'valid')
    assert.equal(validateExpressionSyntax('x^2 + y^2 = 25').status, 'invalid')
    assert.equal(
      validateExpressionSyntax('cos(t)', { variable: 't' }).status,
      'valid',
    )
    assert.equal(
      validateExpressionSyntax('cos(x)', { variable: 't' }).status,
      'invalid',
    )
  })
})
