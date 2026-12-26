import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it } from 'node:test'
import { compileMathExpression } from '../src/utils/dynamicEvaluator.ts'
import { validateExpressionSyntax } from '../src/validation/expressionValidator.ts'
import { validateSurface3DExpressionSyntax } from '../src/validation/surface3dValidator.ts'

function assertClose(actual: number | null, expected: number, tol = 1e-12): void {
  assert.notEqual(actual, null)
  assert.ok(
    Math.abs((actual as number) - expected) <= tol,
    `Expected ${actual} to be within ${tol} of ${expected}`,
  )
}

describe('dynamicEvaluator', () => {
  it('matches backend EquationEngine numerical values for time-dependent Cartesian expressions', () => {
    const xSamples = [-2.0, -0.5, 0.0, 0.75, 2.5]
    const t = 1.25

    const cases: Array<{ expr: string; expected: number[] }> = [
      {
        expr: 'y = sin(x - t)',
        expected: [
          0.10819513453010837,
          -0.9839859468739369,
          -0.9489846193555862,
          -0.479425538604203,
          0.9489846193555862,
        ],
      },
      {
        expr: 'y = x^2 + t',
        expected: [5.25, 1.5, 1.25, 1.8125, 7.5],
      },
      {
        expr: 'y = cos(x * t)',
        expected: [
          -0.8011436155469337,
          0.8109631195052179,
          1.0,
          0.5918050750924775,
          -0.9998623450816866,
        ],
      },
    ]

    for (const { expr, expected } of cases) {
      const compiled = compileMathExpression(expr, {
        mode: 'cartesian',
        allowTimeParameter: true,
      })
      assert.equal(compiled.ok, true)
      if (!compiled.ok) continue

      assert.equal(compiled.compiled.hasTimeParameter, true)
      const vec = compiled.compiled.evaluateCartesianVector(xSamples, t)
      assert.equal(vec.length, xSamples.length)
      for (let i = 0; i < xSamples.length; i += 1) {
        assertClose(vec[i], expected[i])
      }
    }
  })

  it('matches backend Surface3DEngine numerical values for time-dependent 3D expressions', () => {
    const xValues = [-1.0, 0.0, 1.0]
    const yValues = [-1.0, 0.0, 1.0]
    const t = 0.5

    const cases: Array<{ expr: string; expectedGrid: number[][] }> = [
      {
        expr: 'z = sin(x - t) * cos(y)',
        expectedGrid: [
          [-0.5389488413540798, -0.2590347239999257, 0.2590347239999257],
          [-0.9974949866040544, -0.479425538604203, 0.479425538604203],
          [-0.5389488413540798, -0.2590347239999257, 0.2590347239999257],
        ],
      },
      {
        expr: 'z = t * (x^2 + y^2)',
        expectedGrid: [
          [1.0, 0.5, 1.0],
          [0.5, 0.0, 0.5],
          [1.0, 0.5, 1.0],
        ],
      },
      {
        expr: 'z = exp(-((x - t)^2 + y^2))',
        expectedGrid: [
          [0.03877420783172201, 0.2865047968601901, 0.2865047968601901],
          [0.10539922456186433, 0.7788007830714049, 0.7788007830714049],
          [0.03877420783172201, 0.2865047968601901, 0.2865047968601901],
        ],
      },
    ]

    for (const { expr, expectedGrid } of cases) {
      const compiled = compileMathExpression(expr, {
        mode: 'surface3d',
        allowTimeParameter: true,
      })
      assert.equal(compiled.ok, true)
      if (!compiled.ok) continue

      assert.equal(compiled.compiled.hasTimeParameter, true)
      const flat = compiled.compiled.evaluateSurface3DGrid(xValues, yValues, t)
      assert.equal(flat.length, 9)

      for (let row = 0; row < 3; row += 1) {
        for (let col = 0; col < 3; col += 1) {
          assertClose(flat[row * 3 + col], expectedGrid[row][col])
        }
      }
    }
  })

  it('validates variable availability per mode and preserves static compatibility', () => {
    // Static expressions without t
    const staticCart = compileMathExpression('y = 2x + 1', { mode: 'cartesian' })
    assert.equal(staticCart.ok, true)
    if (staticCart.ok) {
      assert.equal(staticCart.compiled.hasTimeParameter, false)
      assert.equal(staticCart.compiled.evaluateScalar({ x: 3, t: 99 }), 7)
    }

    const static3D = compileMathExpression('f(x, y) = x^2 + y^2', { mode: 'surface3d' })
    assert.equal(static3D.ok, true)
    if (static3D.ok) {
      assert.equal(static3D.compiled.hasTimeParameter, false)
      assert.equal(static3D.compiled.evaluateScalar({ x: 2, y: 3 }), 13)
    }

    // Disallow y in Cartesian, disallow u in both, disallow t by default
    assert.equal(
      compileMathExpression('x + y', { mode: 'cartesian' }).ok,
      false,
    )
    assert.equal(
      compileMathExpression('x + t', { mode: 'cartesian' }).ok,
      false,
    )
    assert.equal(
      compileMathExpression('x + y + t', { mode: 'surface3d' }).ok,
      false,
    )
    assert.equal(
      compileMathExpression('x + t', {
        mode: 'cartesian',
        allowTimeParameter: false,
      }).ok,
      false,
    )
    assert.equal(
      compileMathExpression('x + t', {
        mode: 'cartesian',
        allowTimeParameter: true,
      }).ok,
      true,
    )
    assert.equal(
      compileMathExpression('x + y + t', {
        mode: 'surface3d',
        allowTimeParameter: true,
      }).ok,
      true,
    )
    assert.equal(
      compileMathExpression('x + y + u', {
        mode: 'surface3d',
        allowTimeParameter: true,
      }).ok,
      false,
    )

    // Validators preserve default behavior and accept t when opted in
    assert.equal(validateExpressionSyntax('sin(x - t)').status, 'invalid')
    assert.equal(
      validateExpressionSyntax('sin(x - t)', { allowTimeParameter: true })
        .status,
      'valid',
    )
    assert.equal(
      validateSurface3DExpressionSyntax('z = sin(x - t) * cos(y)').status,
      'invalid',
    )
    assert.equal(
      validateSurface3DExpressionSyntax('z = sin(x - t) * cos(y)', {
        allowTimeParameter: true,
      }).status,
      'valid',
    )
  })

  it('handles operator precedence, implicit multiplication, parentheses, and negative values', () => {
    const negPow = compileMathExpression('-x^2', { mode: 'cartesian' })
    assert.equal(negPow.ok, true)
    if (negPow.ok) {
      assert.equal(negPow.compiled.evaluateScalar({ x: 3 }), -9)
    }

    const parenNegPow = compileMathExpression('(-x)^2', { mode: 'cartesian' })
    assert.equal(parenNegPow.ok, true)
    if (parenNegPow.ok) {
      assert.equal(parenNegPow.compiled.evaluateScalar({ x: 3 }), 9)
    }

    const rightAssoc = compileMathExpression('2^3^2', { mode: 'cartesian' })
    assert.equal(rightAssoc.ok, true)
    if (rightAssoc.ok) {
      assert.equal(rightAssoc.compiled.evaluateScalar({}), 512)
    }

    const constNegExp = compileMathExpression('2^-2', { mode: 'cartesian' })
    assert.equal(constNegExp.ok, true)
    if (constNegExp.ok) {
      assert.equal(constNegExp.compiled.evaluateScalar({}), 0.25)
    }

    const negExp = compileMathExpression('x^-2', { mode: 'cartesian' })
    assert.equal(negExp.ok, true)
    if (negExp.ok) {
      assert.equal(negExp.compiled.evaluateScalar({ x: 2 }), 0.25)
    }

    const implicitCart = compileMathExpression('2t(x+1) + (x-1)t', {
      mode: 'cartesian',
      allowTimeParameter: true,
    })
    assert.equal(implicitCart.ok, true)
    if (implicitCart.ok) {
      // 2*3*(2+1) + (2-1)*3 = 18 + 3 = 21
      assert.equal(implicitCart.compiled.evaluateScalar({ x: 2, t: 3 }), 21)
    }

    const implicit3D = compileMathExpression('2xy + 3t(x + y)', {
      mode: 'surface3d',
      allowTimeParameter: true,
    })
    assert.equal(implicit3D.ok, true)
    if (implicit3D.ok) {
      // 2*2*3 + 3*4*(2+3) = 12 + 60 = 72
      assert.equal(implicit3D.compiled.evaluateScalar({ x: 2, y: 3, t: 4 }), 72)
    }
  })

  it('evaluates trig, exp, log, sqrt, abs, constants, and domain/zero edge cases safely', () => {
    const funcs = compileMathExpression(
      'sin(pi/2) + cos(0) + tan(0) + exp(0) + log(e) + sqrt(9) + abs(-4)',
      { mode: 'cartesian' },
    )
    assert.equal(funcs.ok, true)
    if (funcs.ok) {
      assertClose(funcs.compiled.evaluateScalar({}), 1 + 1 + 0 + 1 + 1 + 3 + 4)
    }

    const divZero = compileMathExpression('1 / x', { mode: 'cartesian' })
    assert.equal(divZero.ok, true)
    if (divZero.ok) {
      assert.equal(divZero.compiled.evaluateScalar({ x: 0 }), null)
      const vec = divZero.compiled.evaluateCartesianVector([-1, 0, 2], 0)
      assert.equal(vec[0], -1)
      assert.ok(Number.isNaN(vec[1]))
      assert.equal(vec[2], 0.5)
    }

    const domainExpr = compileMathExpression('sqrt(x) + log(t)', {
      mode: 'cartesian',
      allowTimeParameter: true,
    })
    assert.equal(domainExpr.ok, true)
    if (domainExpr.ok) {
      assert.equal(domainExpr.compiled.evaluateScalar({ x: -1, t: 1 }), null)
      assert.equal(domainExpr.compiled.evaluateScalar({ x: 4, t: 0 }), null)
      assert.equal(domainExpr.compiled.evaluateScalar({ x: 4, t: -2 }), null)
      assertClose(domainExpr.compiled.evaluateScalar({ x: 4, t: Math.E }), 3)
    }

    // Overflow & very small values
    const overflow = compileMathExpression('exp(x)', { mode: 'cartesian' })
    assert.equal(overflow.ok, true)
    if (overflow.ok) {
      assert.equal(overflow.compiled.evaluateScalar({ x: 1000 }), null)
      assertClose(overflow.compiled.evaluateScalar({ x: -20 }), Math.exp(-20), 1e-18)
    }

    // Non-finite inputs return null / NaN
    assert.equal(
      divZero.ok && divZero.compiled.evaluateScalar({ x: Number.NaN }),
      null,
    )
    assert.equal(
      divZero.ok && divZero.compiled.evaluateScalar({ x: Number.POSITIVE_INFINITY }),
      null,
    )
  })

  it('reuses typed arrays without reallocation and overwrites valid and invalid values', () => {
    const cart = compileMathExpression('sqrt(x - t)', {
      mode: 'cartesian',
      allowTimeParameter: true,
    })
    assert.equal(cart.ok, true)
    if (cart.ok) {
      const cartBuf = new Float64Array([999, 999, 999])
      // At t = 1: x = 0 -> NaN, x = 1 -> 0, x = 5 -> 2
      cart.compiled.evaluateCartesianVector([0, 1, 5], 1, cartBuf)
      assert.ok(Number.isNaN(cartBuf[0]))
      assert.equal(cartBuf[1], 0)
      assert.equal(cartBuf[2], 2)

      // At t = -3: x = 0 -> sqrt(3), x = 1 -> 2, x = 5 -> sqrt(8) (overwrites previous NaN)
      cart.compiled.evaluateCartesianVector([0, 1, 5], -3, cartBuf)
      assertClose(cartBuf[0], Math.sqrt(3))
      assert.equal(cartBuf[1], 2)
      assertClose(cartBuf[2], Math.sqrt(8))
    }

    const surface = compileMathExpression('sqrt(x + y - t)', {
      mode: 'surface3d',
      allowTimeParameter: true,
    })
    assert.equal(surface.ok, true)
    if (surface.ok) {
      const gridBuf = new Float64Array([10, 20, 30, 40])
      // x=[0, 2], y=[0, 2], t=1 => sums: [-1, 1, 1, 3]
      surface.compiled.evaluateSurface3DGrid([0, 2], [0, 2], 1, gridBuf)
      assert.ok(Number.isNaN(gridBuf[0]))
      assert.equal(gridBuf[1], 1)
      assert.equal(gridBuf[2], 1)
      assertClose(gridBuf[3], Math.sqrt(3))

      // t=-4 => sums: [4, 6, 6, 8] (overwrites previous NaN at index 0)
      surface.compiled.evaluateSurface3DGrid([0, 2], [0, 2], -4, gridBuf)
      assert.equal(gridBuf[0], 2)
      assertClose(gridBuf[1], Math.sqrt(6))
      assertClose(gridBuf[2], Math.sqrt(6))
      assertClose(gridBuf[3], Math.sqrt(8))
    }

    const compiled = compileMathExpression('z = exp(-((x - t)^2 + y^2))', {
      mode: 'surface3d',
      allowTimeParameter: true,
    })
    assert.equal(compiled.ok, true)
    if (!compiled.ok) return

    const nx = 61
    const ny = 61
    const xValues = new Float64Array(nx)
    const yValues = new Float64Array(ny)
    for (let i = 0; i < nx; i += 1) xValues[i] = -5 + (10 * i) / (nx - 1)
    for (let j = 0; j < ny; j += 1) yValues[j] = -5 + (10 * j) / (ny - 1)

    const reusableBuffer = new Float64Array(nx * ny)
    const startMs = performance.now()
    for (let frame = 0; frame < 60; frame += 1) {
      const out: Float64Array = compiled.compiled.evaluateSurface3DGrid(
        xValues,
        yValues,
        -2 + (4 * frame) / 59,
        reusableBuffer,
      )
      assert.equal(out, reusableBuffer)
    }
    const elapsedMs = performance.now() - startMs
    // 60 frames of 61x61 (223,260 evaluations) should complete well under 500ms
    assert.ok(
      elapsedMs < 500,
      `Expected 60 frames of 61x61 evaluation under 500ms, took ${elapsedMs.toFixed(2)}ms`,
    )
  })

  it('contains no eval() or Function() and enforces AST complexity limits', () => {
    const source = readFileSync(
      resolve(process.cwd(), 'src/utils/dynamicEvaluator.ts'),
      'utf8',
    )
    assert.equal(/\beval\s*\(/.test(source), false)
    assert.equal(/\bnew\s+Function\b/.test(source), false)

    // Non-finite constant literal rejected
    assert.equal(
      compileMathExpression('1e500 + x', { mode: 'cartesian' }).ok,
      false,
    )

    // Excessive AST depth rejected (> 64)
    const deep = `${'('.repeat(70)}x${')'.repeat(70)}`
    // Parentheses alone don't add AST depth in our parser, so use unary minus chain
    const deepUnary = `${'-'.repeat(70)}x`
    assert.equal(
      compileMathExpression(deepUnary, { mode: 'cartesian' }).ok,
      false,
    )
    assert.equal(compileMathExpression(deep, { mode: 'cartesian' }).ok, true)
  })
})
