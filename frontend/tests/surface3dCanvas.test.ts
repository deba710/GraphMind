import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import * as THREE from 'three'
import type { ExplicitSurface3DResponse } from '../src/services/surface3dTypes.ts'
import { buildExplicitSurfaceMesh } from '../src/utils/surface3dAdapter.ts'
import {
  buildSurface3DVertexColors,
  buildSurface3DWireframePositions,
  computeSurface3DZScale,
  getSurface3DCameraPose,
  interpolateSurface3DCameraPose,
} from '../src/utils/surface3dRender.ts'

function makeExplicitSurface(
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

function buildThreeGeometriesFromSurface(surface: ExplicitSurface3DResponse) {
  const mesh = buildExplicitSurfaceMesh(surface)
  const colors = buildSurface3DVertexColors(surface)
  const wirePositions = buildSurface3DWireframePositions(surface)
  const zScale = computeSurface3DZScale(surface.bounds, true)

  const solidGeometry = new THREE.BufferGeometry()
  solidGeometry.setAttribute(
    'position',
    new THREE.BufferAttribute(mesh.positions, 3),
  )
  solidGeometry.setAttribute(
    'normal',
    new THREE.BufferAttribute(mesh.normals, 3),
  )
  solidGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  solidGeometry.setIndex(new THREE.BufferAttribute(mesh.indices, 1))
  solidGeometry.computeBoundingBox()
  solidGeometry.computeBoundingSphere()

  const wireGeometry = new THREE.BufferGeometry()
  wireGeometry.setAttribute(
    'position',
    new THREE.BufferAttribute(wirePositions, 3),
  )
  wireGeometry.computeBoundingSphere()

  return { mesh, zScale, solidGeometry, wireGeometry }
}

describe('Three.js Surface3D BufferGeometry & lifecycle integration', () => {
  it('builds valid Three.js BufferGeometry for flat, asymmetric, and signed Z surfaces', () => {
    const flat = makeExplicitSurface(5, 4, -2, 2, -1, 3, () => 4)
    const flatBuilt = buildThreeGeometriesFromSurface(flat)
    assert.equal(flatBuilt.zScale, 1)
    assert.equal(flatBuilt.mesh.triangleCount, 4 * 3 * 2)
    assert.ok(Number.isFinite(flatBuilt.solidGeometry.boundingSphere?.radius))
    flatBuilt.solidGeometry.dispose()
    flatBuilt.wireGeometry.dispose()

    // Positive & negative Z values on asymmetric domain
    const saddle = makeExplicitSurface(7, 5, -3, 3, -2, 2, (x, y) => x * x - y * y)
    const saddleBuilt = buildThreeGeometriesFromSurface(saddle)
    assert.ok(saddleBuilt.mesh.bounds.zMin! < 0)
    assert.ok(saddleBuilt.mesh.bounds.zMax! > 0)
    assert.equal(saddleBuilt.solidGeometry.getAttribute('position').count, 35)
    assert.equal(saddleBuilt.solidGeometry.getAttribute('color').count, 35)
    assert.ok(saddleBuilt.solidGeometry.index !== null)
    assert.equal(
      saddleBuilt.solidGeometry.index.count,
      saddleBuilt.mesh.triangleCount * 3,
    )
    saddleBuilt.solidGeometry.dispose()
    saddleBuilt.wireGeometry.dispose()
  })

  it('handles null-hole and all-null surfaces cleanly in Three.js BufferGeometry', () => {
    const hole = makeExplicitSurface(4, 4, 0, 3, 0, 3, (x, y) =>
      x === 1 && y === 1 ? null : x + y,
    )
    const holeBuilt = buildThreeGeometriesFromSurface(hole)
    assert.equal(holeBuilt.mesh.triangleCount, 10)
    assert.ok(holeBuilt.wireGeometry.getAttribute('position').count > 0)
    holeBuilt.solidGeometry.dispose()
    holeBuilt.wireGeometry.dispose()

    const allNull = makeExplicitSurface(4, 4, -2, 2, -2, 2, () => null)
    const nullBuilt = buildThreeGeometriesFromSurface(allNull)
    assert.equal(nullBuilt.mesh.triangleCount, 0)
    assert.equal(nullBuilt.zScale, 1)
    assert.equal(nullBuilt.wireGeometry.getAttribute('position').count, 0)
    nullBuilt.solidGeometry.dispose()
    nullBuilt.wireGeometry.dispose()
  })

  it('handles large 100k-point grids and repeated build/dispose cycles cleanly', () => {
    const large = makeExplicitSurface(
      250,
      400,
      -4,
      4,
      -4,
      4,
      (x, y) => Math.sin(x) * Math.cos(y),
    )
    const built = buildThreeGeometriesFromSurface(large)
    assert.equal(built.mesh.gridVertexCount, 100_000)
    assert.equal(built.mesh.triangleCount, 249 * 399 * 2)
    built.solidGeometry.dispose()
    built.wireGeometry.dispose()

    // Repeated rebuild + dispose cycle
    for (let k = 2; k <= 6; k += 1) {
      const s = makeExplicitSurface(k + 2, k + 3, -1, 1, -1, 1, (x, y) => x * y)
      const g = buildThreeGeometriesFromSurface(s)
      assert.equal(g.mesh.gridVertexCount, (k + 2) * (k + 3))
      g.solidGeometry.dispose()
      g.wireGeometry.dispose()
    }
  })

  it('computes smooth camera preset transitions for Three.js camera', () => {
    const bounds = {
      x_min: -4,
      x_max: 4,
      y_min: -4,
      y_max: 4,
      z_min: 0,
      z_max: 32,
    }
    const zScale = computeSurface3DZScale(bounds, true)
    const iso = getSurface3DCameraPose('isometric', bounds, zScale)
    const top = getSurface3DCameraPose('top', bounds, zScale)
    const mid = interpolateSurface3DCameraPose(iso, top, 0.5)

    const end = interpolateSurface3DCameraPose(iso, top, 1)
    assert.ok(mid.position.every(Number.isFinite))
    for (let i = 0; i < 3; i += 1) {
      assert.ok(Math.abs(end.position[i] - top.position[i]) < 1e-12)
      assert.ok(Math.abs(end.target[i] - top.target[i]) < 1e-12)
    }
  })
})
