export type SurfaceRenderMode = 'solid' | 'wireframe' | 'combined'

export type CameraPreset = 'isometric' | 'top' | 'front' | 'side' | 'reset'

export interface ExplicitSurfaceSpec {
  equationLabel?: string
  xMin: number
  xMax: number
  yMin: number
  yMax: number
  resolution: number
  evaluate: (x: number, y: number) => number
}

export interface ExplicitSurfaceDataset {
  equationLabel: string
  resolution: number
  vertexCount: number
  triangleCount: number
  xMin: number
  xMax: number
  yMin: number
  yMax: number
  zMin: number
  zMax: number
  xValues: number[]
  yValues: number[]
  zGrid: number[][]
  positions: Float32Array
  normals: Float32Array
  colors: Float32Array
  indices: Uint32Array
  wireframePositions: Float32Array
}

export const PARABOLOID_DEFAULT_SPEC: Omit<ExplicitSurfaceSpec, 'evaluate'> = {
  equationLabel: 'z = x² + y²',
  xMin: -4,
  xMax: 4,
  yMin: -4,
  yMax: 4,
  resolution: 81,
}

function interpolateCyanBlueColor(t: number): [number, number, number] {
  const clamped = Math.min(1, Math.max(0, t))
  // Scientific deep-teal -> electric cyan -> ice-blue ramp (0..1 RGB)
  const stops: [number, [number, number, number]][] = [
    [0.0, [0.055, 0.345, 0.455]],
    [0.35, [0.031, 0.569, 0.698]],
    [0.72, [0.133, 0.827, 0.933]],
    [1.0, [0.729, 0.902, 0.992]],
  ]

  for (let i = 0; i < stops.length - 1; i += 1) {
    const [t0, c0] = stops[i]
    const [t1, c1] = stops[i + 1]
    if (clamped >= t0 && clamped <= t1) {
      const local = (clamped - t0) / (t1 - t0)
      return [
        c0[0] + (c1[0] - c0[0]) * local,
        c0[1] + (c1[1] - c0[1]) * local,
        c0[2] + (c1[2] - c0[2]) * local,
      ]
    }
  }
  return stops[stops.length - 1][1]
}

export function buildExplicitSurfaceDataset(
  spec: ExplicitSurfaceSpec,
): ExplicitSurfaceDataset {
  const {
    equationLabel = 'z = f(x, y)',
    xMin,
    xMax,
    yMin,
    yMax,
    resolution,
    evaluate,
  } = spec

  if (!Number.isInteger(resolution) || resolution < 2) {
    throw new Error('Resolution must be an integer >= 2.')
  }
  if (
    !Number.isFinite(xMin) ||
    !Number.isFinite(xMax) ||
    !Number.isFinite(yMin) ||
    !Number.isFinite(yMax)
  ) {
    throw new Error('Surface domain bounds must be finite.')
  }
  if (xMin >= xMax || yMin >= yMax) {
    throw new Error('Domain minimum must be strictly less than maximum.')
  }

  const xValues: number[] = []
  const yValues: number[] = []
  const dx = (xMax - xMin) / (resolution - 1)
  const dy = (yMax - yMin) / (resolution - 1)

  for (let i = 0; i < resolution; i += 1) {
    xValues.push(xMin + i * dx)
    yValues.push(yMin + i * dy)
  }

  const vertexCount = resolution * resolution
  const quadCount = (resolution - 1) * (resolution - 1)
  const triangleCount = quadCount * 2

  const zGrid: number[][] = []
  const positions = new Float32Array(vertexCount * 3)
  const normals = new Float32Array(vertexCount * 3)
  const colors = new Float32Array(vertexCount * 3)
  const indices = new Uint32Array(triangleCount * 3)

  let zMin = Number.POSITIVE_INFINITY
  let zMax = Number.NEGATIVE_INFINITY

  for (let iy = 0; iy < resolution; iy += 1) {
    const row: number[] = []
    const y = yValues[iy]
    for (let ix = 0; ix < resolution; ix += 1) {
      const x = xValues[ix]
      const z = evaluate(x, y)
      if (!Number.isFinite(z)) {
        throw new Error(
          `Non-finite surface value encountered at (${x}, ${y}).`,
        )
      }
      row.push(z)
      if (z < zMin) zMin = z
      if (z > zMax) zMax = z

      const vIdx = (iy * resolution + ix) * 3
      positions[vIdx] = x
      positions[vIdx + 1] = y
      positions[vIdx + 2] = z
    }
    zGrid.push(row)
  }

  const zSpan = zMax - zMin

  for (let iy = 0; iy < resolution; iy += 1) {
    for (let ix = 0; ix < resolution; ix += 1) {
      const ixPrev = Math.max(0, ix - 1)
      const ixNext = Math.min(resolution - 1, ix + 1)
      const iyPrev = Math.max(0, iy - 1)
      const iyNext = Math.min(resolution - 1, iy + 1)

      const dzdx =
        (zGrid[iy][ixNext] - zGrid[iy][ixPrev]) / ((ixNext - ixPrev) * dx)
      const dzdy =
        (zGrid[iyNext][ix] - zGrid[iyPrev][ix]) / ((iyNext - iyPrev) * dy)

      // Z-up surface normal: (-dz/dx, -dz/dy, 1) normalized
      const nx = -dzdx
      const ny = -dzdy
      const nz = 1
      const len = Math.hypot(nx, ny, nz) || 1

      const vIdx = (iy * resolution + ix) * 3
      normals[vIdx] = nx / len
      normals[vIdx + 1] = ny / len
      normals[vIdx + 2] = nz / len

      const normalizedZ = zSpan > 0 ? (zGrid[iy][ix] - zMin) / zSpan : 0.5
      const [r, g, b] = interpolateCyanBlueColor(normalizedZ)
      colors[vIdx] = r
      colors[vIdx + 1] = g
      colors[vIdx + 2] = b
    }
  }

  let idxCursor = 0
  for (let iy = 0; iy < resolution - 1; iy += 1) {
    for (let ix = 0; ix < resolution - 1; ix += 1) {
      const a = iy * resolution + ix
      const b = a + 1
      const c = (iy + 1) * resolution + ix
      const d = c + 1

      indices[idxCursor] = a
      indices[idxCursor + 1] = b
      indices[idxCursor + 2] = d
      indices[idxCursor + 3] = a
      indices[idxCursor + 4] = d
      indices[idxCursor + 5] = c
      idxCursor += 6
    }
  }

  // Clean quad-grid wireframe lines (horizontal along X + vertical along Y)
  const wireSegmentCount = 2 * resolution * (resolution - 1)
  const wireframePositions = new Float32Array(wireSegmentCount * 6)
  let wCursor = 0

  for (let iy = 0; iy < resolution; iy += 1) {
    for (let ix = 0; ix < resolution - 1; ix += 1) {
      const i0 = (iy * resolution + ix) * 3
      const i1 = (iy * resolution + ix + 1) * 3
      wireframePositions[wCursor++] = positions[i0]
      wireframePositions[wCursor++] = positions[i0 + 1]
      wireframePositions[wCursor++] = positions[i0 + 2]
      wireframePositions[wCursor++] = positions[i1]
      wireframePositions[wCursor++] = positions[i1 + 1]
      wireframePositions[wCursor++] = positions[i1 + 2]
    }
  }

  for (let ix = 0; ix < resolution; ix += 1) {
    for (let iy = 0; iy < resolution - 1; iy += 1) {
      const i0 = (iy * resolution + ix) * 3
      const i1 = ((iy + 1) * resolution + ix) * 3
      wireframePositions[wCursor++] = positions[i0]
      wireframePositions[wCursor++] = positions[i0 + 1]
      wireframePositions[wCursor++] = positions[i0 + 2]
      wireframePositions[wCursor++] = positions[i1]
      wireframePositions[wCursor++] = positions[i1 + 1]
      wireframePositions[wCursor++] = positions[i1 + 2]
    }
  }

  return {
    equationLabel,
    resolution,
    vertexCount,
    triangleCount,
    xMin,
    xMax,
    yMin,
    yMax,
    zMin,
    zMax,
    xValues,
    yValues,
    zGrid,
    positions,
    normals,
    colors,
    indices,
    wireframePositions,
  }
}

export function buildParaboloidDataset(
  resolution = PARABOLOID_DEFAULT_SPEC.resolution,
): ExplicitSurfaceDataset {
  return buildExplicitSurfaceDataset({
    ...PARABOLOID_DEFAULT_SPEC,
    resolution,
    evaluate: (x, y) => x * x + y * y,
  })
}

export function getCameraPresetPose(
  preset: CameraPreset,
  dataset: Pick<ExplicitSurfaceDataset, 'xMin' | 'xMax' | 'yMin' | 'yMax' | 'zMin' | 'zMax'>,
): {
  position: [number, number, number]
  target: [number, number, number]
} {
  const cx = (dataset.xMin + dataset.xMax) / 2
  const cy = (dataset.yMin + dataset.yMax) / 2
  const cz = (dataset.zMin + dataset.zMax) / 2
  const span = Math.max(
    dataset.xMax - dataset.xMin,
    dataset.yMax - dataset.yMin,
    dataset.zMax - dataset.zMin,
    1,
  )
  const dist = span * 0.9

  switch (preset) {
    case 'top':
      return { position: [cx, cy - 0.01, cz + dist * 1.15], target: [cx, cy, cz] }
    case 'front':
      return { position: [cx, cy - dist * 1.1, cz], target: [cx, cy, cz] }
    case 'side':
      return { position: [cx + dist * 1.1, cy, cz], target: [cx, cy, cz] }
    case 'isometric':
    case 'reset':
    default:
      return {
        position: [cx + dist * 0.72, cy - dist * 0.82, cz + dist * 0.56],
        target: [cx, cy, cz],
      }
  }
}

export interface CameraPose {
  position: [number, number, number]
  target: [number, number, number]
}

export function easeOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t))
  return 1 - (1 - clamped) ** 3
}

export function interpolateCameraPose(
  from: CameraPose,
  to: CameraPose,
  progress: number,
): CameraPose {
  const eased = easeOutCubic(progress)
  const lerp = (a: number, b: number) => a + (b - a) * eased
  return {
    position: [
      lerp(from.position[0], to.position[0]),
      lerp(from.position[1], to.position[1]),
      lerp(from.position[2], to.position[2]),
    ],
    target: [
      lerp(from.target[0], to.target[0]),
      lerp(from.target[1], to.target[1]),
      lerp(from.target[2], to.target[2]),
    ],
  }
}
