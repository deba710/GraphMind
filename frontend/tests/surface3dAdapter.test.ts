import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  type ExplicitSurface3DResponse,
  isExplicitSurface3DResponse,
  MAX_EXPLICIT_SURFACE_3D_POINTS,
  validateExplicitSurface3DResponse,
} from '../src/services/surface3dTypes.ts'
import {
  buildExplicitSurfaceMesh,
  computeUnitZUpNormal,
} from '../src/utils/surface3dAdapter.ts'

function makeExplicitSurface(
  nx: number,
  ny: number,
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  fn: (x: number, y: number) => number | null,
  expression = 'z = x^2 + y^2',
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
    expression,
    normalized_expression: expression,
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
      max_evaluations: 22500,
      finite_points: finitePoints,
      null_points: nullPoints,
      is_complete: true,
      budget_exhausted: false,
      stop_reasons: [],
    },
  }
}

describe('ExplicitSurface3D contract and buildExplicitSurfaceMesh', () => {
  it('converts regular paraboloid z = x^2 + y^2 with independent nx and ny', () => {
    const surface = makeExplicitSurface(
      9,
      7,
      -4,
      4,
      -3,
      3,
      (x, y) => x * x + y * y,
    )
    assert.equal(isExplicitSurface3DResponse(surface), true)

    const mesh = buildExplicitSurfaceMesh(surface)
    assert.equal(mesh.nx, 9)
    assert.equal(mesh.ny, 7)
    assert.equal(mesh.gridVertexCount, 63)
    assert.equal(mesh.finiteVertexCount, 63)
    assert.equal(mesh.triangleCount, 8 * 6 * 2)
    assert.equal(mesh.indices.length, 96 * 3)
    assert.equal(mesh.bounds.xMin, -4)
    assert.equal(mesh.bounds.xMax, 4)
    assert.equal(mesh.bounds.yMin, -3)
    assert.equal(mesh.bounds.yMax, 3)
    assert.equal(mesh.bounds.zMin, 0)
    assert.equal(mesh.bounds.zMax, 25)

    // Center vertex at (rowY=3, colX=4) is (0, 0, 0) with Z-up normal (0, 0, 1)
    const centerIdx = (3 * 9 + 4) * 3
    assert.equal(mesh.positions[centerIdx], 0)
    assert.equal(mesh.positions[centerIdx + 1], 0)
    assert.equal(mesh.positions[centerIdx + 2], 0)
    assert.ok(Math.abs(mesh.normals[centerIdx]) < 1e-6)
    assert.ok(Math.abs(mesh.normals[centerIdx + 1]) < 1e-6)
    assert.ok(Math.abs(mesh.normals[centerIdx + 2] - 1) < 1e-6)
  })

  it('preserves row-major [row_y][column_x] indexing for asymmetric grid', () => {
    const surface = makeExplicitSurface(
      3,
      2,
      0,
      2,
      10,
      20,
      (x, y) => x + y,
      'z = x + y',
    )
    const mesh = buildExplicitSurfaceMesh(surface)

    // Row 1 (y=20), Col 2 (x=2) => index = 1*3 + 2 = 5 => (2, 20, 22)
    const idx = (1 * 3 + 2) * 3
    assert.equal(mesh.positions[idx], 2)
    assert.equal(mesh.positions[idx + 1], 20)
    assert.equal(mesh.positions[idx + 2], 22)
  })

  it('emits CCW triangles with positive +Z winding', () => {
    const surface = makeExplicitSurface(
      3,
      3,
      -1,
      1,
      -1,
      1,
      (x, y) => x * x + y * y,
    )
    const mesh = buildExplicitSurfaceMesh(surface)
    assert.equal(mesh.triangleCount, 8)

    for (let t = 0; t < mesh.triangleCount; t += 1) {
      const i0 = mesh.indices[t * 3] * 3
      const i1 = mesh.indices[t * 3 + 1] * 3
      const i2 = mesh.indices[t * 3 + 2] * 3

      const ux = mesh.positions[i1] - mesh.positions[i0]
      const uy = mesh.positions[i1 + 1] - mesh.positions[i0 + 1]
      const vx = mesh.positions[i2] - mesh.positions[i0]
      const vy = mesh.positions[i2 + 1] - mesh.positions[i0 + 1]

      const crossZ = ux * vy - uy * vx
      assert.ok(crossZ > 0, `Triangle ${t} must have CCW +Z winding`)
    }
  })

  it('omits quads with null corners and computes one-sided normals at hole boundaries', () => {
    // 3x3 grid with center (1, 1) set to null -> all 4 quads touch center -> 0 triangles
    const centerHole = makeExplicitSurface(3, 3, -1, 1, -1, 1, (x, y) =>
      x === 0 && y === 0 ? null : 2 * x - 3 * y + 1,
    )
    const centerHoleMesh = buildExplicitSurfaceMesh(centerHole)
    assert.equal(centerHoleMesh.finiteVertexCount, 8)
    assert.equal(centerHoleMesh.triangleCount, 0)

    // 4x4 grid with (1, 1) null -> 4 of 9 quads touch (1, 1), leaving 5 valid quads (10 triangles)
    const cornerHole = makeExplicitSurface(4, 4, 0, 3, 0, 3, (x, y) =>
      x === 1 && y === 1 ? null : 2 * x - 3 * y + 1,
    )
    const mesh = buildExplicitSurfaceMesh(cornerHole)
    assert.equal(mesh.finiteVertexCount, 15)
    assert.equal(mesh.triangleCount, 10)

    // Neighbor (rowY=1, colX=2) has null on left -> uses forward diff in X & central in Y
    // Exact plane normal for z = 2x - 3y + 1 is normalize(-2, 3, 1)
    const len = Math.hypot(-2, 3, 1)
    const idx = (1 * 4 + 2) * 3
    assert.ok(Math.abs(mesh.normals[idx] - -2 / len) < 1e-5)
    assert.ok(Math.abs(mesh.normals[idx + 1] - 3 / len) < 1e-5)
    assert.ok(Math.abs(mesh.normals[idx + 2] - 1 / len) < 1e-5)
  })

  it('handles all-null surfaces cleanly', () => {
    const allNull = makeExplicitSurface(4, 4, -2, 2, -2, 2, () => null)
    const mesh = buildExplicitSurfaceMesh(allNull)

    assert.equal(mesh.finiteVertexCount, 0)
    assert.equal(mesh.triangleCount, 0)
    assert.equal(mesh.indices.length, 0)
    assert.equal(mesh.bounds.zMin, null)
    assert.equal(mesh.bounds.zMax, null)
  })

  it('computes exact Z-up normals on sloped planes including grid boundaries', () => {
    const plane = makeExplicitSurface(
      4,
      5,
      -2,
      4,
      -1,
      3,
      (x, y) => 2 * x - 3 * y + 1,
      'z = 2x - 3y + 1',
    )
    const mesh = buildExplicitSurfaceMesh(plane)
    const len = Math.hypot(-2, 3, 1)
    const expected = [-2 / len, 3 / len, 1 / len]

    for (let v = 0; v < mesh.gridVertexCount; v += 1) {
      const idx = v * 3
      assert.ok(Math.abs(mesh.normals[idx] - expected[0]) < 1e-5)
      assert.ok(Math.abs(mesh.normals[idx + 1] - expected[1]) < 1e-5)
      assert.ok(Math.abs(mesh.normals[idx + 2] - expected[2]) < 1e-5)
    }
  })

  it('rejects single-row (ny=1) and single-column (nx=1) invalid geometry', () => {
    const singleRow = makeExplicitSurface(3, 2, 0, 2, 0, 1, (x, y) => x + y)
    singleRow.ny = 1
    singleRow.y_values = [0]
    singleRow.z_grid = [[0, 1, 2]]
    singleRow.metadata.finite_points = 3
    singleRow.metadata.null_points = 0

    assert.equal(isExplicitSurface3DResponse(singleRow), false)
    assert.throws(() => buildExplicitSurfaceMesh(singleRow), /nx and ny/)

    const singleCol = makeExplicitSurface(2, 3, 0, 1, 0, 2, (x, y) => x + y)
    singleCol.nx = 1
    singleCol.x_values = [0]
    singleCol.z_grid = [[0], [1], [2]]
    singleCol.metadata.finite_points = 3
    singleCol.metadata.null_points = 0

    assert.equal(isExplicitSurface3DResponse(singleCol), false)
    assert.throws(() => buildExplicitSurfaceMesh(singleCol), /nx and ny/)
  })

  it('rejects invalid or malformed responses', () => {
    const base = makeExplicitSurface(3, 3, -1, 1, -1, 1, (x, y) => x + y)

    const badSchema = { ...base, schema_version: '2.0' }
    assert.equal(isExplicitSurface3DResponse(badSchema), false)

    const badCoordSys = { ...base, coordinate_system: 'y_up' }
    assert.equal(isExplicitSurface3DResponse(badCoordSys), false)

    const badBoundsOrder = {
      ...base,
      bounds: { ...base.bounds, x_min: 2, x_max: -2 },
    }
    assert.equal(isExplicitSurface3DResponse(badBoundsOrder), false)

    const unsortedX = { ...base, x_values: [0, -1, 1] }
    assert.equal(isExplicitSurface3DResponse(unsortedX), false)

    const raggedGrid = {
      ...base,
      z_grid: [
        [0, 1, 2],
        [0, 1],
        [0, 1, 2],
      ],
    }
    assert.equal(isExplicitSurface3DResponse(raggedGrid), false)

    const badCounts = {
      ...base,
      metadata: { ...base.metadata, finite_points: 99 },
    }
    assert.equal(isExplicitSurface3DResponse(badCounts), false)

    assert.throws(
      () => validateExplicitSurface3DResponse(null),
      /Invalid ExplicitSurface3DResponse/,
    )
  })

  it('rejects non-finite coordinates (NaN, Infinity, -Infinity)', () => {
    const base = makeExplicitSurface(3, 3, -1, 1, -1, 1, (x, y) => x + y)

    const nanInZ = {
      ...base,
      z_grid: [
        [0, 1, 2],
        [0, Number.NaN, 2],
        [0, 1, 2],
      ],
    }
    assert.equal(isExplicitSurface3DResponse(nanInZ), false)
    assert.throws(() => buildExplicitSurfaceMesh(nanInZ), /finite/)

    const infInX = { ...base, x_values: [-1, 0, Number.POSITIVE_INFINITY] }
    assert.equal(isExplicitSurface3DResponse(infInX), false)

    const negInfInY = { ...base, y_values: [Number.NEGATIVE_INFINITY, 0, 1] }
    assert.equal(isExplicitSurface3DResponse(negInfInY), false)

    const nanInBounds = {
      ...base,
      bounds: { ...base.bounds, z_max: Number.POSITIVE_INFINITY },
    }
    assert.equal(isExplicitSurface3DResponse(nanInBounds), false)
  })

  it('rejects X and Y bounds inconsistent with coordinate endpoints', () => {
    const base = makeExplicitSurface(3, 3, -1, 1, -2, 2, (x, y) => x + y)

    const badXMin = { ...base, bounds: { ...base.bounds, x_min: -5 } }
    assert.equal(isExplicitSurface3DResponse(badXMin), false)

    const badXMax = { ...base, bounds: { ...base.bounds, x_max: 5 } }
    assert.equal(isExplicitSurface3DResponse(badXMax), false)

    const badYMin = { ...base, bounds: { ...base.bounds, y_min: -5 } }
    assert.equal(isExplicitSurface3DResponse(badYMin), false)

    const badYMax = { ...base, bounds: { ...base.bounds, y_max: 5 } }
    assert.equal(isExplicitSurface3DResponse(badYMax), false)
  })

  it('rejects Z bounds inconsistent with z_grid (all-null, finite-null, wrong extrema)', () => {
    const allNull = makeExplicitSurface(3, 3, -1, 1, -1, 1, () => null)
    const allNullWithZBounds = {
      ...allNull,
      bounds: { ...allNull.bounds, z_min: 0, z_max: 1 },
    }
    assert.equal(isExplicitSurface3DResponse(allNullWithZBounds), false)

    const finite = makeExplicitSurface(3, 3, -1, 1, -1, 1, (x, y) => x + y)
    const finiteWithNullZ = {
      ...finite,
      bounds: { ...finite.bounds, z_min: null, z_max: null },
    }
    assert.equal(isExplicitSurface3DResponse(finiteWithNullZ), false)

    const wrongZMin = {
      ...finite,
      bounds: { ...finite.bounds, z_min: -99 },
    }
    assert.equal(isExplicitSurface3DResponse(wrongZMin), false)

    const wrongZMax = {
      ...finite,
      bounds: { ...finite.bounds, z_max: 99 },
    }
    assert.equal(isExplicitSurface3DResponse(wrongZMax), false)
  })

  it('rejects incorrect finite/null metadata counts and contradictory flags', () => {
    const base = makeExplicitSurface(3, 3, -1, 1, -1, 1, (x, y) =>
      x === 0 && y === 0 ? null : x + y,
    )

    // Sum still equals 9, but finite_points/null_points swap contradicts z_grid (8 finite, 1 null)
    const swappedCounts = {
      ...base,
      metadata: { ...base.metadata, finite_points: 7, null_points: 2 },
    }
    assert.equal(isExplicitSurface3DResponse(swappedCounts), false)

    const exhaustedComplete = {
      ...base,
      metadata: {
        ...base.metadata,
        budget_exhausted: true,
        is_complete: true,
      },
    }
    assert.equal(isExplicitSurface3DResponse(exhaustedComplete), false)

    const failedComplete = {
      ...base,
      success: false,
      metadata: { ...base.metadata, is_complete: true },
    }
    assert.equal(isExplicitSurface3DResponse(failedComplete), false)
  })

  it('accepts valid incomplete/budget-exhausted responses', () => {
    const partial = makeExplicitSurface(3, 3, -1, 1, -1, 1, (x, y) =>
      x > 0 ? null : x + y,
    )
    partial.metadata = {
      ...partial.metadata,
      is_complete: false,
      budget_exhausted: true,
      stop_reasons: ['evaluation_budget_exhausted'],
    }
    assert.equal(isExplicitSurface3DResponse(partial), true)
    const mesh = buildExplicitSurfaceMesh(partial)
    assert.equal(mesh.finiteVertexCount, 6)
    assert.equal(mesh.triangleCount, 4)
  })

  it('rejects grids exceeding MAX_EXPLICIT_SURFACE_3D_POINTS in both validator and adapter', () => {
    const base = makeExplicitSurface(3, 3, -1, 1, -1, 1, (x, y) => x + y)
    const oversized = {
      ...base,
      nx: 500,
      ny: 500,
      metadata: {
        ...base.metadata,
        finite_points: 250_000,
        null_points: 0,
      },
    }
    assert.ok(500 * 500 > MAX_EXPLICIT_SURFACE_3D_POINTS)
    assert.equal(isExplicitSurface3DResponse(oversized), false)
    assert.throws(
      () => buildExplicitSurfaceMesh(oversized),
      /nx \* ny must be <= 100000/,
    )
  })

  it('computes exact Z-up normals for non-uniform X/Y coordinate spacing', () => {
    const xValues = [-2, -1.5, 0.5, 3]
    const yValues = [-3, -0.5, 0.25, 4]
    // Plane z = 2x - 3y + 1 has constant analytical gradient everywhere
    const zGrid = yValues.map((y) => xValues.map((x) => 2 * x - 3 * y + 1))

    const nonUniform: ExplicitSurface3DResponse = {
      schema_version: '1.0',
      success: true,
      coordinate_system: 'z_up_right_handed',
      expression: 'z = 2x - 3y + 1',
      normalized_expression: '2*x - 3*y + 1',
      bounds: {
        x_min: xValues[0],
        x_max: xValues[xValues.length - 1],
        y_min: yValues[0],
        y_max: yValues[yValues.length - 1],
        z_min: 2 * -2 - 3 * 4 + 1,
        z_max: 2 * 3 - 3 * -3 + 1,
      },
      nx: xValues.length,
      ny: yValues.length,
      x_values: xValues,
      y_values: yValues,
      z_grid: zGrid,
      metadata: {
        method: 'uniform_grid',
        evaluations_used: 16,
        max_evaluations: 100_000,
        finite_points: 16,
        null_points: 0,
        is_complete: true,
        budget_exhausted: false,
        stop_reasons: [],
      },
    }

    const mesh = buildExplicitSurfaceMesh(nonUniform)
    const len = Math.hypot(-2, 3, 1)
    const expected = [-2 / len, 3 / len, 1 / len]

    for (let v = 0; v < mesh.gridVertexCount; v += 1) {
      const idx = v * 3
      assert.ok(Math.abs(mesh.normals[idx] - expected[0]) < 1e-5)
      assert.ok(Math.abs(mesh.normals[idx + 1] - expected[1]) < 1e-5)
      assert.ok(Math.abs(mesh.normals[idx + 2] - expected[2]) < 1e-5)
    }
  })

  it('rejects finite float64 values that overflow Float32 range', () => {
    const base = makeExplicitSurface(2, 2, -1, 1, -1, 1, (x, y) => x + y)

    const overflowZ = {
      ...base,
      bounds: { ...base.bounds, z_max: 1e39 },
      z_grid: [
        [-2, 0],
        [0, 1e39],
      ],
    }
    assert.equal(isExplicitSurface3DResponse(overflowZ), false)
    assert.throws(() => buildExplicitSurfaceMesh(overflowZ), /Float32/)

    const overflowX = {
      ...base,
      bounds: { ...base.bounds, x_max: 1e39 },
      x_values: [-1, 1e39],
    }
    assert.equal(isExplicitSurface3DResponse(overflowX), false)
  })

  it('rejects Float32 underflow-to-zero, subnormal values, and adjacent precision collapse', () => {
    const base = makeExplicitSurface(2, 2, -1, 1, -1, 1, (x, y) => x + y)

    // Non-zero value that underflows to 0 in Float32
    const underflowZ = {
      ...base,
      bounds: { ...base.bounds, z_min: 1e-50, z_max: 2 },
      z_grid: [
        [1e-50, 1],
        [1, 2],
      ],
    }
    assert.equal(isExplicitSurface3DResponse(underflowZ), false)

    // Subnormal Float32 value (< 2^-126)
    const subnormalZ = {
      ...base,
      bounds: { ...base.bounds, z_min: 1e-44, z_max: 2 },
      z_grid: [
        [1e-44, 1],
        [1, 2],
      ],
    }
    assert.equal(isExplicitSurface3DResponse(subnormalZ), false)

    // Distinct in float64 (1.0 < 1.0 + 1e-10), identical in Float32
    const collapsedX = {
      ...base,
      bounds: { ...base.bounds, x_min: 1.0, x_max: 1.0 + 1e-10 },
      x_values: [1.0, 1.0 + 1e-10],
    }
    assert.equal(isExplicitSurface3DResponse(collapsedX), false)

    const collapsedY = {
      ...base,
      bounds: { ...base.bounds, y_min: 1.0, y_max: 1.0 + 1e-10 },
      y_values: [1.0, 1.0 + 1e-10],
    }
    assert.equal(isExplicitSurface3DResponse(collapsedY), false)
  })

  it('handles large Float32-valid coordinates and all gradient-overflow combinations', () => {
    const largeSurface = makeExplicitSurface(2, 2, -1, 1, -1, 1, (x) =>
      x > 0 ? 1e38 : -1e38,
    )
    assert.equal(isExplicitSurface3DResponse(largeSurface), true)
    const largeMesh = buildExplicitSurfaceMesh(largeSurface)
    for (let i = 0; i < largeMesh.positions.length; i += 1) {
      assert.ok(Number.isFinite(largeMesh.positions[i]))
      assert.ok(Number.isFinite(largeMesh.normals[i]))
    }

    // 1) Only X derivative overflows
    const onlyX = computeUnitZUpNormal(
      { slope: Number.POSITIVE_INFINITY, diff: 2e38, delta: 1e-300 },
      { slope: 2, diff: 2, delta: 1 },
    )
    assert.deepEqual(onlyX, [-1, 0, 0])

    // 2) Only Y derivative overflows
    const onlyY = computeUnitZUpNormal(
      { slope: 2, diff: 2, delta: 1 },
      { slope: Number.NEGATIVE_INFINITY, diff: -2e38, delta: 1e-300 },
    )
    assert.deepEqual(onlyY, [0, 1, 0])

    // 3) Both derivatives overflow with unequal magnitudes (1:3 ratio)
    const unequalBoth = computeUnitZUpNormal(
      { slope: Number.POSITIVE_INFINITY, diff: 2e38, delta: 1e-300 },
      { slope: Number.POSITIVE_INFINITY, diff: 6e38, delta: 1e-300 },
    )
    const unequalLen = Math.hypot(1, 3)
    assert.ok(Math.abs(unequalBoth[0] - -1 / unequalLen) < 1e-12)
    assert.ok(Math.abs(unequalBoth[1] - -3 / unequalLen) < 1e-12)
    assert.equal(unequalBoth[2], 0)
    assert.ok(Math.abs(Math.hypot(...unequalBoth) - 1) < 1e-12)

    // 4) Both derivatives overflow with equal magnitudes
    const equalBoth = computeUnitZUpNormal(
      { slope: Number.POSITIVE_INFINITY, diff: 2e38, delta: 1e-300 },
      { slope: Number.NEGATIVE_INFINITY, diff: -2e38, delta: 1e-300 },
    )
    const invSqrt2 = 1 / Math.SQRT2
    assert.ok(Math.abs(equalBoth[0] - -invSqrt2) < 1e-12)
    assert.ok(Math.abs(equalBoth[1] - invSqrt2) < 1e-12)
    assert.equal(equalBoth[2], 0)
    assert.ok(Math.abs(Math.hypot(...equalBoth) - 1) < 1e-12)

    // 5) Ordinary finite derivatives remain unchanged
    const ordinary = computeUnitZUpNormal(
      { slope: 2, diff: 4, delta: 2 },
      { slope: -3, diff: -6, delta: 2 },
    )
    const ordLen = Math.hypot(-2, 3, 1)
    assert.ok(Math.abs(ordinary[0] - -2 / ordLen) < 1e-12)
    assert.ok(Math.abs(ordinary[1] - 3 / ordLen) < 1e-12)
    assert.ok(Math.abs(ordinary[2] - 1 / ordLen) < 1e-12)
  })
})
