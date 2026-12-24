import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  MAX_SURFACE3D_EXPRESSION_LENGTH,
  validateSurface3DExpressionSyntax,
} from '../src/validation/surface3dValidator.ts'

describe('validateSurface3DExpressionSyntax', () => {
  it('returns empty status for blank or whitespace-only input', () => {
    assert.deepEqual(validateSurface3DExpressionSyntax(''), {
      status: 'empty',
      message: null,
    })
    assert.deepEqual(validateSurface3DExpressionSyntax('   \t\n '), {
      status: 'empty',
      message: null,
    })
  })

  it('accepts valid bare, z=, Z=, f(x, y)=, and F(x, y)= expressions', () => {
    for (const expr of [
      'x^2 + y^2',
      'sin(x) * cos(y)',
      'z = x^2 + y^2',
      'Z = 2x + 3xy - exp(y)',
      'f(x, y) = x^2 + y^2',
      'F(x, y) = sqrt(abs(x)) + log(pi + y^2)',
      'F ( x , y ) = 7',
      'pi',
    ]) {
      const res = validateSurface3DExpressionSyntax(expr)
      assert.equal(res.status, 'valid', `Expected valid for "${expr}": ${res.message}`)
      assert.equal(res.message, null)
    }
  })

  it('rejects malformed prefixes, multiple =, and empty RHS', () => {
    for (const badExpr of [
      'z =',
      'f(x, y) =',
      '= x + y',
      'z = x = y',
      'f(x, y) == x + y',
      'f(x, z) = x + y',
      'f(y, x) = x + y',
      'f(x, y, z) = x + y',
      'F(x,y,z) = x + y',
      'g(x, y) = x + y',
      'f(x) = x + y',
      'z(x, y) = x + y',
      '2z = x + y',
      'x = y^2',
      'y = x^2',
    ]) {
      const res = validateSurface3DExpressionSyntax(badExpr)
      assert.equal(res.status, 'invalid', `Expected invalid for "${badExpr}"`)
      assert.ok(res.message && res.message.length > 0)
    }
  })

  it('rejects unsupported variables including z on RHS and spaced implicit multiplication', () => {
    for (const badExpr of [
      'z = x + z',
      'x^2 + z',
      't + x',
      'theta + y',
      'unknown + 1',
      '2 x + y',
      '2 sin(x)',
      'sin(x, y)',
    ]) {
      const res = validateSurface3DExpressionSyntax(badExpr)
      assert.equal(res.status, 'invalid', `Expected invalid for "${badExpr}"`)
    }
  })

  it('enforces the 500-character limit on raw expression before prefix stripping', () => {
    const exact500 = `z = ${'x'.padEnd(496, '+')}`.slice(0, 500)
    assert.equal(exact500.length, MAX_SURFACE3D_EXPRESSION_LENGTH)

    const over500 = `z = x + ${'1+'.repeat(250)}1`
    assert.ok(over500.length > MAX_SURFACE3D_EXPRESSION_LENGTH)
    const res = validateSurface3DExpressionSyntax(over500)
    assert.equal(res.status, 'invalid')
    assert.match(res.message ?? '', /500/)
  })

  it('rejects non-finite numeric constants while preserving valid scientific notation', () => {
    for (const validSci of ['1e-5 * x + y', '1E+5 * y', '5.e2 + x']) {
      assert.equal(
        validateSurface3DExpressionSyntax(validSci).status,
        'valid',
        `Expected valid for "${validSci}"`,
      )
    }

    for (const overflowConst of ['1e400 + x', '1e309 * y', 'z = 1E500']) {
      const res = validateSurface3DExpressionSyntax(overflowConst)
      assert.equal(res.status, 'invalid')
      assert.match(res.message ?? '', /Non-finite/)
    }
  })

  it('enforces backend AST depth (64) and node-count (250) limits', () => {
    // Depth 64 (1 root + 63 sin wraps) -> valid
    const depth64 = `${'sin('.repeat(63)}x${')'.repeat(63)}`
    assert.equal(validateSurface3DExpressionSyntax(depth64).status, 'valid')

    // Depth 71 -> invalid
    const depth71 = `${'sin('.repeat(70)}x${')'.repeat(70)}`
    const depthRes = validateSurface3DExpressionSyntax(depth71)
    assert.equal(depthRes.status, 'invalid')
    assert.match(depthRes.message ?? '', /depth/)

    // 239 AST nodes (shallow depth) -> valid
    const nodes239 = Array(12).fill('(x+x+x+x+x+x+x+x+x+x)').join('+')
    assert.equal(validateSurface3DExpressionSyntax(nodes239).status, 'valid')

    // 319 AST nodes (shallow depth, <= 500 chars) -> invalid
    const nodes319 = Array(16).fill('(x+x+x+x+x+x+x+x+x+x)').join('+')
    assert.ok(nodes319.length <= MAX_SURFACE3D_EXPRESSION_LENGTH)
    const nodeRes = validateSurface3DExpressionSyntax(nodes319)
    assert.equal(nodeRes.status, 'invalid')
    assert.match(nodeRes.message ?? '', /complexity/)

    // Function calls: backend _validate_node counts Call + arg (not func Name),
    // so 63 balanced sin(x) calls = 63*2 + 62 = 188 nodes (accepted by both backend & frontend)
    const group10 = Array(10).fill('sin(x)').join('+')
    const calls63 = [
      ...Array(6).fill(`(${group10})`),
      'sin(x)',
      'sin(x)',
      'sin(x)',
    ].join('+')
    assert.ok(calls63.length <= MAX_SURFACE3D_EXPRESSION_LENGTH)
    assert.equal(validateSurface3DExpressionSyntax(calls63).status, 'valid')

    // Nested + multiple function calls combined with addition at <= 250 vs > 250 nodes
    // 25 calls of sin(cos(x)) (3 nodes each) + 174 '+x' (2 nodes each)?: keep <= 500 chars:
    // 10 * (sin(cos(x))) + 105 * x? Let's use 11 * "(x+x+x+x+x+x+x+x+x+x)" (219 nodes) + 10 * "sin(x)" (30 nodes) = 249 <= 250 -> valid
    const nearLimitWithCalls = [
      ...Array(11).fill('(x+x+x+x+x+x+x+x+x+x)'),
      ...Array(10).fill('sin(x)'),
    ].join('+')
    assert.ok(nearLimitWithCalls.length <= MAX_SURFACE3D_EXPRESSION_LENGTH)
    assert.equal(
      validateSurface3DExpressionSyntax(nearLimitWithCalls).status,
      'valid',
    )

    // Adding 1 more sin(x) pushes total to 252 > 250 -> invalid
    const overLimitWithCalls = `${nearLimitWithCalls}+sin(x)`
    assert.ok(overLimitWithCalls.length <= MAX_SURFACE3D_EXPRESSION_LENGTH)
    const overCallsRes = validateSurface3DExpressionSyntax(overLimitWithCalls)
    assert.equal(overCallsRes.status, 'invalid')
    assert.match(overCallsRes.message ?? '', /complexity/)
  })
})
