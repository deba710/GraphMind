import {
  type ExplicitSurface3DBounds,
  type ExplicitSurface3DResponse,
  validateExplicitSurface3DResponse,
} from '../services/surface3dTypes.ts'

export type Surface3DCameraPreset =
  | 'isometric'
  | 'top'
  | 'front'
  | 'side'
  | 'reset'

export interface Surface3DCameraPose {
  position: [number, number, number]
  target: [number, number, number]
}

export const MIN_SURFACE3D_ZSCALE = 1e-6
export const MAX_SURFACE3D_ZSCALE = 1e6

const COLOR_STOPS: [number, [number, number, number]][] = [
  [0.0, [0.055, 0.345, 0.455]],
  [0.35, [0.031, 0.569, 0.698]],
  [0.72, [0.133, 0.827, 0.933]],
  [1.0, [0.729, 0.902, 0.992]],
]

function interpolateCyanBlueColor(t: number): [number, number, number] {
  const clamped = Math.min(1, Math.max(0, t))
  for (let i = 0; i < COLOR_STOPS.length - 1; i += 1) {
    const [t0, c0] = COLOR_STOPS[i]
    const [t1, c1] = COLOR_STOPS[i + 1]
    if (clamped >= t0 && clamped <= t1) {
      const local = (clamped - t0) / (t1 - t0)
      return [
        c0[0] + (c1[0] - c0[0]) * local,
        c0[1] + (c1[1] - c0[1]) * local,
        c0[2] + (c1[2] - c0[2]) * local,
      ]
    }
  }
  return COLOR_STOPS[COLOR_STOPS.length - 1][1]
}

/**
 * Generates per-vertex RGB colors (3 floats per grid vertex) in [0, 1]
 * using the mathematical `z_grid` values and `bounds`.
 * Null vertices receive neutral `(0, 0, 0)` values.
 */
export function buildSurface3DVertexColors(
  input: ExplicitSurface3DResponse,
): Float32Array {
  const surface = validateExplicitSurface3DResponse(input)
  const { nx, ny, bounds, z_grid: zGrid } = surface
  const colors = new Float32Array(nx * ny * 3)

  if (bounds.z_min === null || bounds.z_max === null) {
    return colors
  }

  const zMin = bounds.z_min
  const zSpan = bounds.z_max - zMin

  for (let rowY = 0; rowY < ny; rowY += 1) {
    const row = zGrid[rowY]
    for (let colX = 0; colX < nx; colX += 1) {
      const z = row[colX]
      if (z === null) {
        continue
      }
      const normalizedZ = zSpan > 0 ? (z - zMin) / zSpan : 0.5
      const [r, g, b] = interpolateCyanBlueColor(normalizedZ)
      const vIdx = (rowY * nx + colX) * 3
      colors[vIdx] = r
      colors[vIdx + 1] = g
      colors[vIdx + 2] = b
    }
  }

  return colors
}

/**
 * Generates Z-up XYZ line-segment coordinates for horizontal and vertical
 * grid edges, omitting any edge with a `null` endpoint so wireframes never
 * bridge across domain holes or poles.
 */
export function buildSurface3DWireframePositions(
  input: ExplicitSurface3DResponse,
): Float32Array {
  const surface = validateExplicitSurface3DResponse(input)
  const {
    nx,
    ny,
    x_values: xValues,
    y_values: yValues,
    z_grid: zGrid,
  } = surface

  const maxSegments = ny * (nx - 1) + nx * (ny - 1)
  const raw = new Float32Array(maxSegments * 6)
  let cursor = 0

  // Horizontal grid edges (along X for each row_y)
  for (let rowY = 0; rowY < ny; rowY += 1) {
    const y = yValues[rowY]
    const row = zGrid[rowY]
    for (let colX = 0; colX < nx - 1; colX += 1) {
      const z0 = row[colX]
      const z1 = row[colX + 1]
      if (z0 === null || z1 === null) {
        continue
      }
      raw[cursor++] = xValues[colX]
      raw[cursor++] = y
      raw[cursor++] = z0
      raw[cursor++] = xValues[colX + 1]
      raw[cursor++] = y
      raw[cursor++] = z1
    }
  }

  // Vertical grid edges (along Y for each col_x)
  for (let colX = 0; colX < nx; colX += 1) {
    const x = xValues[colX]
    for (let rowY = 0; rowY < ny - 1; rowY += 1) {
      const z0 = zGrid[rowY][colX]
      const z1 = zGrid[rowY + 1][colX]
      if (z0 === null || z1 === null) {
        continue
      }
      raw[cursor++] = x
      raw[cursor++] = yValues[rowY]
      raw[cursor++] = z0
      raw[cursor++] = x
      raw[cursor++] = yValues[rowY + 1]
      raw[cursor++] = z1
    }
  }

  return raw.subarray(0, cursor)
}

/**
 * Computes a visual Z-axis display scale relative to the XY domain without
 * mutating mathematical coordinates.
 *
 * Formula when `normalizeZScale` is true and both `xySpan > 0` and `zSpan > 0`:
 *   `scale = clamp((0.75 * max(xSpan, ySpan)) / zSpan, 1e-6, 1e6)`
 * Returns `1` when disabled, flat (`zSpan === 0`), or all-null.
 */
export function computeSurface3DZScale(
  bounds: ExplicitSurface3DBounds,
  normalizeZScale: boolean,
): number {
  if (!normalizeZScale) {
    return 1
  }
  if (bounds.z_min === null || bounds.z_max === null) {
    return 1
  }
  const xSpan = bounds.x_max - bounds.x_min
  const ySpan = bounds.y_max - bounds.y_min
  const xySpan = Math.max(xSpan, ySpan)
  const zSpan = bounds.z_max - bounds.z_min

  if (
    !Number.isFinite(xySpan) ||
    xySpan <= 0 ||
    !Number.isFinite(zSpan) ||
    zSpan <= 0
  ) {
    return 1
  }

  const rawScale = (0.75 * xySpan) / zSpan
  if (!Number.isFinite(rawScale) || rawScale <= 0) {
    return 1
  }
  return Math.min(MAX_SURFACE3D_ZSCALE, Math.max(MIN_SURFACE3D_ZSCALE, rawScale))
}

/**
 * Computes a deterministic Z-up camera pose centered on the scaled surface
 * bounds, accounting for X, Y, and scaled Z extents.
 */
export function getSurface3DCameraPose(
  preset: Surface3DCameraPreset,
  bounds: ExplicitSurface3DBounds,
  zScale = 1,
): Surface3DCameraPose {
  const effectiveZScale = Number.isFinite(zScale) && zScale > 0 ? zScale : 1
  const cx = (bounds.x_min + bounds.x_max) / 2
  const cy = (bounds.y_min + bounds.y_max) / 2
  const hasFiniteZ = bounds.z_min !== null && bounds.z_max !== null
  const cz = hasFiniteZ
    ? ((bounds.z_min! + bounds.z_max!) / 2) * effectiveZScale
    : 0

  const xSpan = Math.max(bounds.x_max - bounds.x_min, 0)
  const ySpan = Math.max(bounds.y_max - bounds.y_min, 0)
  const zSpan = hasFiniteZ
    ? Math.max((bounds.z_max! - bounds.z_min!) * effectiveZScale, 0)
    : 0
  const span = Math.max(xSpan, ySpan, zSpan, 1)
  const dist = span * 1.15

  switch (preset) {
    case 'top':
      return {
        position: [cx, cy - Math.max(span * 0.001, 0.01), cz + dist * 1.15],
        target: [cx, cy, cz],
      }
    case 'front':
      return {
        position: [cx, cy - dist * 1.1, cz],
        target: [cx, cy, cz],
      }
    case 'side':
      return {
        position: [cx + dist * 1.1, cy, cz],
        target: [cx, cy, cz],
      }
    case 'isometric':
    case 'reset':
    default:
      return {
        position: [cx + dist * 0.72, cy - dist * 0.82, cz + dist * 0.56],
        target: [cx, cy, cz],
      }
  }
}

export function easeOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t))
  return 1 - (1 - clamped) ** 3
}

export function interpolateSurface3DCameraPose(
  from: Surface3DCameraPose,
  to: Surface3DCameraPose,
  progress: number,
): Surface3DCameraPose {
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
