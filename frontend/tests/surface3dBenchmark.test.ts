import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  buildExplicitSurfaceDataset,
  buildParaboloidDataset,
  easeOutCubic,
  getCameraPresetPose,
  interpolateCameraPose,
} from '../src/utils/surface3dBenchmark.ts'

describe('surface3dBenchmark geometry generator', () => {
  it('generates the exact 81x81 paraboloid dataset (6,561 vertices, 12,800 triangles)', () => {
    const dataset = buildParaboloidDataset()

    assert.equal(dataset.equationLabel, 'z = x² + y²')
    assert.equal(dataset.resolution, 81)
    assert.equal(dataset.vertexCount, 6561)
    assert.equal(dataset.triangleCount, 12800)
    assert.equal(dataset.xMin, -4)
    assert.equal(dataset.xMax, 4)
    assert.equal(dataset.yMin, -4)
    assert.equal(dataset.yMax, 4)
    assert.equal(dataset.zMin, 0)
    assert.equal(dataset.zMax, 32)

    assert.equal(dataset.xValues.length, 81)
    assert.equal(dataset.yValues.length, 81)
    assert.equal(dataset.zGrid.length, 81)
    assert.equal(dataset.zGrid[0].length, 81)
    assert.equal(dataset.positions.length, 6561 * 3)
    assert.equal(dataset.normals.length, 6561 * 3)
    assert.equal(dataset.colors.length, 6561 * 3)
    assert.equal(dataset.indices.length, 12800 * 3)
    assert.equal(dataset.wireframePositions.length, 2 * 81 * 80 * 6)

    // Center vertex (40, 40) is (0, 0, 0) with upward Z normal (0, 0, 1)
    assert.equal(dataset.xValues[40], 0)
    assert.equal(dataset.yValues[40], 0)
    assert.equal(dataset.zGrid[40][40], 0)
    const centerIdx = (40 * 81 + 40) * 3
    assert.ok(Math.abs(dataset.normals[centerIdx]) < 1e-12)
    assert.ok(Math.abs(dataset.normals[centerIdx + 1]) < 1e-12)
    assert.equal(dataset.normals[centerIdx + 2], 1)

    // All triangle indices are valid vertex references
    for (let i = 0; i < dataset.indices.length; i += 1) {
      assert.ok(dataset.indices[i] < dataset.vertexCount)
    }
  })

  it('rejects invalid resolution, bounds, and non-finite surface evaluations', () => {
    assert.throws(
      () =>
        buildExplicitSurfaceDataset({
          xMin: -4,
          xMax: 4,
          yMin: -4,
          yMax: 4,
          resolution: 1,
          evaluate: (x, y) => x * x + y * y,
        }),
      /Resolution/,
    )

    assert.throws(
      () =>
        buildExplicitSurfaceDataset({
          xMin: 4,
          xMax: -4,
          yMin: -4,
          yMax: 4,
          resolution: 11,
          evaluate: (x, y) => x * x + y * y,
        }),
      /strictly less/,
    )

    assert.throws(
      () =>
        buildExplicitSurfaceDataset({
          xMin: -4,
          xMax: Number.POSITIVE_INFINITY,
          yMin: -4,
          yMax: 4,
          resolution: 11,
          evaluate: (x, y) => x * x + y * y,
        }),
      /finite/,
    )

    assert.throws(
      () =>
        buildExplicitSurfaceDataset({
          xMin: -1,
          xMax: 1,
          yMin: -1,
          yMax: 1,
          resolution: 3,
          evaluate: (x, y) => 1 / (x * x + y * y),
        }),
      /Non-finite/,
    )
  })

  it('computes Z-up camera preset poses around dataset center', () => {
    const dataset = buildParaboloidDataset(11)
    const iso = getCameraPresetPose('isometric', dataset)
    const top = getCameraPresetPose('top', dataset)
    const front = getCameraPresetPose('front', dataset)
    const side = getCameraPresetPose('side', dataset)

    assert.deepEqual(iso.target, [0, 0, 16])
    assert.ok(top.position[2] > iso.target[2])
    assert.ok(front.position[1] < iso.target[1])
    assert.ok(side.position[0] > iso.target[0])
  })

  it('interpolates camera poses smoothly with clamped easeOutCubic', () => {
    assert.equal(easeOutCubic(-0.5), 0)
    assert.equal(easeOutCubic(0), 0)
    assert.equal(easeOutCubic(0.5), 0.875)
    assert.equal(easeOutCubic(1), 1)
    assert.equal(easeOutCubic(1.5), 1)

    const from = {
      position: [0, 0, 10] as [number, number, number],
      target: [0, 0, 0] as [number, number, number],
    }
    const to = {
      position: [8, -8, 18] as [number, number, number],
      target: [0, 0, 4] as [number, number, number],
    }

    assert.deepEqual(interpolateCameraPose(from, to, 0), from)
    assert.deepEqual(interpolateCameraPose(from, to, 1), to)
    assert.deepEqual(interpolateCameraPose(from, to, 0.5), {
      position: [7, -7, 17],
      target: [0, 0, 3.5],
    })
  })

  it('exposes tuned OrbitControls, smooth preset transitions, legend, tooltips, and dismissible hint', () => {
    const threeSrc = readFileSync(
      resolve(process.cwd(), 'src/components/benchmark/ThreeSurface3DCard.tsx'),
      'utf8',
    )
    assert.match(threeSrc, /controls\.dampingFactor = 0\.14/)
    assert.match(threeSrc, /controls\.rotateSpeed = 0\.85/)
    assert.match(threeSrc, /controls\.zoomSpeed = 0\.95/)
    assert.match(threeSrc, /controls\.panSpeed = 0\.85/)
    assert.match(threeSrc, /interpolateCameraPose\(/)
    assert.match(threeSrc, /controls\.addEventListener\('start'/)

    const pageSrc = readFileSync(
      resolve(process.cwd(), 'src/components/benchmark/Benchmark3DPage.tsx'),
      'utf8',
    )
    assert.match(pageSrc, /Rotate:/)
    assert.match(pageSrc, /Pan:/)
    assert.match(pageSrc, /Zoom:/)
    assert.match(pageSrc, /Solid \+ Wireframe/)
    assert.match(pageSrc, /title=\{tooltip\}/)
    assert.match(pageSrc, /View: \{activePreset \?/)
    assert.match(pageSrc, /Dismiss interaction hint/)
  })
})
