import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type {
  ExplicitSurface3DBounds,
  ExplicitSurface3DResponse,
} from '../src/services/surface3dTypes.ts'
import {
  buildSurface3DVertexColors,
  buildSurface3DWireframePositions,
  computeSurface3DZScale,
  getSurface3DCameraPose,
  interpolateSurface3DCameraPose,
  MAX_SURFACE3D_ZSCALE,
  MIN_SURFACE3D_ZSCALE,
} from '../src/utils/surface3dRender.ts'

function makeSurface(
  nx: number,
  ny: number,
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  fn: (x: number, y: number) => number | null,
): ExplicitSurface3DResponse {
  const xValues: number[] = []
  const yValues: number[] = []
  for (let i = 0; i < nx; i += 1) {
    xValues.push(xMin + ((xMax - xMin) * i) / (nx - 1))
  }
  for (let j = 0; j < ny; j += 1) {
    yValues.push(yMin + ((yMax - yMin) * j) / (ny - 1))
  }

  let finitePoints = 0
  let nullPoints = 0
  let zMin = Number.POSITIVE_INFINITY
  let zMax = Number.NEGATIVE_INFINITY
  const zGrid: (number | null)[][] = []

  for (let rowY = 0; rowY < ny; rowY += 1) {
    const row: (number | null)[] = []
    for (let colX = 0; colX < nx; colX += 1) {
      const z = fn(xValues[colX], yValues[rowY])
      if (z === null) {
        nullPoints += 1
      } else {
        finitePoints += 1
        if (z < zMin) zMin = z
        if (z > zMax) zMax = z
      }
      row.push(z)
    }
    zGrid.push(row)
  }

  return {
    schema_version: '1.0',
    success: true,
    coordinate_system: 'z_up_right_handed',
    expression: 'z = f(x, y)',
    normalized_expression: 'f(x, y)',
    bounds: {
      x_min: xMin,
      x_max: xMax,
      y_min: yMin,
      y_max: yMax,
      z_min: finitePoints > 0 ? zMin : null,
      z_max: finitePoints > 0 ? zMax : null,
    },
    nx,
    ny,
    x_values: xValues,
    y_values: yValues,
    z_grid: zGrid,
    metadata: {
      method: 'uniform_grid',
      evaluations_used: nx * ny,
      max_evaluations: 100_000,
      finite_points: finitePoints,
      null_points: nullPoints,
      is_complete: true,
      budget_exhausted: false,
      stop_reasons: [],
    },
  }
}

describe('surface3dRender pure utilities', () => {
  it('generates valid RGB vertex colors for min, max, constant Z, and null cells', () => {
    const paraboloid = makeSurface(3, 3, -1, 1, -1, 1, (x, y) => x * x + y * y)
    const snapshot = structuredClone(paraboloid)
    const colors = buildSurface3DVertexColors(paraboloid)

    assert.equal(colors.length, 3 * 3 * 3)
    for (let i = 0; i < colors.length; i += 1) {
      assert.ok(Number.isFinite(colors[i]))
      assert.ok(colors[i] >= 0 && colors[i] <= 1)
    }
    // Center (0,0,0) is z_min=0 -> lowest stop (darker teal)
    const minIdx = (1 * 3 + 1) * 3
    // Corner (1,1,2) is z_max=2 -> highest stop (bright ice-blue)
    const maxIdx = (2 * 3 + 2) * 3
    assert.ok(colors[maxIdx + 2] > colors[minIdx + 2])
    assert.ok(colors[maxIdx] > colors[minIdx])
    assert.deepEqual(paraboloid, snapshot)

    // Constant Z surface uses mid-ramp without division by zero
    const flat = makeSurface(2, 2, -1, 1, -1, 1, () => 5)
    const flatColors = buildSurface3DVertexColors(flat)
    for (let i = 0; i < flatColors.length; i += 1) {
      assert.ok(Number.isFinite(flatColors[i]))
      assert.ok(flatColors[i] > 0)
    }

    // Null vertices receive neutral (0, 0, 0)
    const withHole = makeSurface(3, 3, -1, 1, -1, 1, (x, y) =>
      x === 0 && y === 0 ? null : x + y,
    )
    const holeColors = buildSurface3DVertexColors(withHole)
    const holeIdx = (1 * 3 + 1) * 3
    assert.equal(holeColors[holeIdx], 0)
    assert.equal(holeColors[holeIdx + 1], 0)
    assert.equal(holeColors[holeIdx + 2], 0)
  })

  it('builds null-aware Z-up wireframe positions and handles all-null surfaces', () => {
    // Complete 3x4 grid: 4*(3-1) + 3*(4-1) = 8 + 9 = 17 edges -> 17 * 6 = 102 floats
    const full = makeSurface(3, 4, 0, 2, 0, 3, (x, y) => x + y)
    const fullWire = buildSurface3DWireframePositions(full)
    assert.equal(fullWire.length, 17 * 6)

    // 3x3 grid with center (1,1) null:
    // Complete 3x3 has 12 edges; 4 edges touch (1,1) -> 8 valid edges -> 48 floats
    const hole = makeSurface(3, 3, -1, 1, -1, 1, (x, y) =>
      x === 0 && y === 0 ? null : x * x + y * y,
    )
    const holeWire = buildSurface3DWireframePositions(hole)
    assert.equal(holeWire.length, 8 * 6)
    for (let i = 0; i < holeWire.length; i += 3) {
      // No vertex in any wireframe segment should be at (0, 0)
      assert.ok(!(holeWire[i] === 0 && holeWire[i + 1] === 0))
    }

    // All-null surface -> 0 segments, all-zero vertex colors
    const allNull = makeSurface(3, 3, -1, 1, -1, 1, () => null)
    assert.equal(buildSurface3DWireframePositions(allNull).length, 0)
    const allNullColors = buildSurface3DVertexColors(allNull)
    assert.equal(allNullColors.length, 3 * 3 * 3)
    assert.ok(allNullColors.every((v) => v === 0))
  })

  it('computes Z-scale safely for disabled, flat, all-null, normal, and extreme ranges', () => {
    const bounds: ExplicitSurface3DBounds = {
      x_min: -4,
      x_max: 4,
      y_min: -4,
      y_max: 4,
      z_min: 0,
      z_max: 32,
    }
    assert.equal(computeSurface3DZScale(bounds, false), 1)
    assert.equal(computeSurface3DZScale(bounds, true), 0.1875)

    // Flat surface
    assert.equal(
      computeSurface3DZScale({ ...bounds, z_min: 3, z_max: 3 }, true),
      1,
    )
    // All-null surface
    assert.equal(
      computeSurface3DZScale({ ...bounds, z_min: null, z_max: null }, true),
      1,
    )
    // Extreme tiny and huge Z spans clamp within safe positive bounds
    assert.equal(
      computeSurface3DZScale({ ...bounds, z_min: 0, z_max: 1e-20 }, true),
      MAX_SURFACE3D_ZSCALE,
    )
    assert.equal(
      computeSurface3DZScale({ ...bounds, z_min: 0, z_max: 1e20 }, true),
      MIN_SURFACE3D_ZSCALE,
    )
  })

  it('computes deterministic Z-up camera poses for all 5 presets, asymmetric bounds, and all-null bounds', () => {
    const asymBounds: ExplicitSurface3DBounds = {
      x_min: 2,
      x_max: 10,
      y_min: -6,
      y_max: -2,
      z_min: 0,
      z_max: 16,
    }
    const zScale = 0.5 // scaled z in [0, 8], center = (6, -4, 4)

    const iso = getSurface3DCameraPose('isometric', asymBounds, zScale)
    const reset = getSurface3DCameraPose('reset', asymBounds, zScale)
    const top = getSurface3DCameraPose('top', asymBounds, zScale)
    const front = getSurface3DCameraPose('front', asymBounds, zScale)
    const side = getSurface3DCameraPose('side', asymBounds, zScale)

    assert.deepEqual(iso, reset)
    assert.deepEqual(iso.target, [6, -4, 4])
    assert.ok(top.position[2] > iso.target[2])
    assert.ok(front.position[1] < iso.target[1])
    assert.ok(side.position[0] > iso.target[0])

    const allNullBounds: ExplicitSurface3DBounds = {
      x_min: -5,
      x_max: 5,
      y_min: -5,
      y_max: 5,
      z_min: null,
      z_max: null,
    }
    const nullPose = getSurface3DCameraPose('isometric', allNullBounds, 1)
    assert.deepEqual(nullPose.target, [0, 0, 0])
    assert.ok(nullPose.position.every(Number.isFinite))

    const mid = interpolateSurface3DCameraPose(front, top, 0.5)
    assert.ok(mid.position.every(Number.isFinite))
    assert.deepEqual(interpolateSurface3DCameraPose(front, top, 1), top)
  })
})
