import {
  type ExplicitSurface3DResponse,
  MAX_EXPLICIT_SURFACE_3D_POINTS,
  validateExplicitSurface3DResponse,
} from '../services/surface3dTypes.ts'

export interface ExplicitSurfaceMeshBuffers {
  nx: number
  ny: number
  gridVertexCount: number
  finiteVertexCount: number
  triangleCount: number
  /** Flat [x, y, z, ...] in actual mathematical Z-up coordinates */
  positions: Float32Array
  /** Flat Z-up unit normals [nx, ny, nz, ...] */
  normals: Float32Array
  /** Triangle indices (CCW when viewed from +Z), referencing rowY * nx + colX */
  indices: Uint32Array
  /** Actual mathematical bounding box over finite vertices */
  bounds: {
    xMin: number
    xMax: number
    yMin: number
    yMax: number
    zMin: number | null
    zMax: number | null
  }
}

export interface PartialDerivative {
  slope: number
  diff: number
  delta: number
}

function computePartialX(
  xValues: number[],
  zGrid: (number | null)[][],
  rowY: number,
  colX: number,
  nx: number,
): PartialDerivative {
  const zCenter = zGrid[rowY][colX]
  if (zCenter === null) return { slope: 0, diff: 0, delta: 1 }

  const zLeft = colX > 0 ? zGrid[rowY][colX - 1] : null
  const zRight = colX < nx - 1 ? zGrid[rowY][colX + 1] : null

  if (zLeft !== null && zRight !== null) {
    const dx = xValues[colX + 1] - xValues[colX - 1]
    const diff = zRight - zLeft
    return dx > 0 ? { slope: diff / dx, diff, delta: dx } : { slope: 0, diff: 0, delta: 1 }
  }
  if (zRight !== null) {
    const dx = xValues[colX + 1] - xValues[colX]
    const diff = zRight - zCenter
    return dx > 0 ? { slope: diff / dx, diff, delta: dx } : { slope: 0, diff: 0, delta: 1 }
  }
  if (zLeft !== null) {
    const dx = xValues[colX] - xValues[colX - 1]
    const diff = zCenter - zLeft
    return dx > 0 ? { slope: diff / dx, diff, delta: dx } : { slope: 0, diff: 0, delta: 1 }
  }
  return { slope: 0, diff: 0, delta: 1 }
}

function computePartialY(
  yValues: number[],
  zGrid: (number | null)[][],
  rowY: number,
  colX: number,
  ny: number,
): PartialDerivative {
  const zCenter = zGrid[rowY][colX]
  if (zCenter === null) return { slope: 0, diff: 0, delta: 1 }

  const zPrev = rowY > 0 ? zGrid[rowY - 1][colX] : null
  const zNext = rowY < ny - 1 ? zGrid[rowY + 1][colX] : null

  if (zPrev !== null && zNext !== null) {
    const dy = yValues[rowY + 1] - yValues[rowY - 1]
    const diff = zNext - zPrev
    return dy > 0 ? { slope: diff / dy, diff, delta: dy } : { slope: 0, diff: 0, delta: 1 }
  }
  if (zNext !== null) {
    const dy = yValues[rowY + 1] - yValues[rowY]
    const diff = zNext - zCenter
    return dy > 0 ? { slope: diff / dy, diff, delta: dy } : { slope: 0, diff: 0, delta: 1 }
  }
  if (zPrev !== null) {
    const dy = yValues[rowY] - yValues[rowY - 1]
    const diff = zCenter - zPrev
    return dy > 0 ? { slope: diff / dy, diff, delta: dy } : { slope: 0, diff: 0, delta: 1 }
  }
  return { slope: 0, diff: 0, delta: 1 }
}

export function computeUnitZUpNormal(
  partialX: PartialDerivative,
  partialY: PartialDerivative,
): [number, number, number] {
  const dzdx = partialX.slope
  const dzdy = partialY.slope

  if (Number.isFinite(dzdx) && Number.isFinite(dzdy)) {
    const nxVec = -dzdx
    const nyVec = -dzdy
    const nzVec = 1
    const length = Math.hypot(nxVec, nyVec, nzVec) || 1
    return [nxVec / length, nyVec / length, nzVec / length]
  }

  // Scale in log2 space when either derivative overflows float64 so relative
  // gradient magnitudes are preserved without intermediate overflow/underflow.
  const hasX = partialX.diff !== 0
  const hasY = partialY.diff !== 0
  const logX = hasX
    ? Math.log2(Math.abs(partialX.diff)) - Math.log2(partialX.delta)
    : Number.NEGATIVE_INFINITY
  const logY = hasY
    ? Math.log2(Math.abs(partialY.diff)) - Math.log2(partialY.delta)
    : Number.NEGATIVE_INFINITY
  const maxLog = Math.max(logX, logY, 0)

  const nxScaled = hasX ? -Math.sign(partialX.diff) * 2 ** (logX - maxLog) : 0
  const nyScaled = hasY ? -Math.sign(partialY.diff) * 2 ** (logY - maxLog) : 0
  const nzScaled = 2 ** (0 - maxLog)
  const length = Math.hypot(nxScaled, nyScaled, nzScaled) || 1
  return [
    nxScaled / length || 0,
    nyScaled / length || 0,
    nzScaled / length || 0,
  ]
}

/**
 * Converts a validated renderer-independent ExplicitSurface3DResponse into
 * flat mesh buffers (positions, Z-up normals, and CCW triangle indices).
 *
 * Quads with any `null` (undefined/non-finite) corner are omitted without
 * altering mathematical coordinates.
 */
export function buildExplicitSurfaceMesh(
  input: ExplicitSurface3DResponse,
): ExplicitSurfaceMeshBuffers {
  const surface = validateExplicitSurface3DResponse(input)
  const { nx, ny, x_values: xValues, y_values: yValues, z_grid: zGrid } = surface

  const gridVertexCount = nx * ny
  if (
    !Number.isSafeInteger(gridVertexCount) ||
    gridVertexCount > MAX_EXPLICIT_SURFACE_3D_POINTS ||
    !Number.isSafeInteger(gridVertexCount * 3)
  ) {
    throw new Error(
      `ExplicitSurface3D grid size (${nx}x${ny}) exceeds safe allocation limit of ${MAX_EXPLICIT_SURFACE_3D_POINTS} points.`,
    )
  }

  const positions = new Float32Array(gridVertexCount * 3)
  const normals = new Float32Array(gridVertexCount * 3)

  let finiteVertexCount = 0
  let zMin = Number.POSITIVE_INFINITY
  let zMax = Number.NEGATIVE_INFINITY

  for (let rowY = 0; rowY < ny; rowY += 1) {
    const y = yValues[rowY]
    const row = zGrid[rowY]

    for (let colX = 0; colX < nx; colX += 1) {
      const vIdx = (rowY * nx + colX) * 3
      const z = row[colX]

      positions[vIdx] = xValues[colX]
      positions[vIdx + 1] = y

      if (z === null) {
        positions[vIdx + 2] = 0
        normals[vIdx] = 0
        normals[vIdx + 1] = 0
        normals[vIdx + 2] = 0
        continue
      }

      positions[vIdx + 2] = z
      finiteVertexCount += 1
      if (z < zMin) zMin = z
      if (z > zMax) zMax = z

      const partialX = computePartialX(xValues, zGrid, rowY, colX, nx)
      const partialY = computePartialY(yValues, zGrid, rowY, colX, ny)
      const [normX, normY, normZ] = computeUnitZUpNormal(partialX, partialY)

      normals[vIdx] = normX
      normals[vIdx + 1] = normY
      normals[vIdx + 2] = normZ
    }
  }

  const maxIndices = (nx - 1) * (ny - 1) * 6
  const rawIndices = new Uint32Array(maxIndices)
  let indexCursor = 0

  for (let rowY = 0; rowY < ny - 1; rowY += 1) {
    const row0 = zGrid[rowY]
    const row1 = zGrid[rowY + 1]

    for (let colX = 0; colX < nx - 1; colX += 1) {
      if (
        row0[colX] === null ||
        row0[colX + 1] === null ||
        row1[colX] === null ||
        row1[colX + 1] === null
      ) {
        continue
      }

      const a = rowY * nx + colX
      const b = a + 1
      const c = (rowY + 1) * nx + colX
      const d = c + 1

      // CCW winding when viewed from +Z:
      // (a, b, d) and (a, d, c) both yield positive Z cross product
      rawIndices[indexCursor++] = a
      rawIndices[indexCursor++] = b
      rawIndices[indexCursor++] = d
      rawIndices[indexCursor++] = a
      rawIndices[indexCursor++] = d
      rawIndices[indexCursor++] = c
    }
  }

  const indices = rawIndices.subarray(0, indexCursor)

  return {
    nx,
    ny,
    gridVertexCount,
    finiteVertexCount,
    triangleCount: indexCursor / 3,
    positions,
    normals,
    indices,
    bounds: {
      xMin: xValues[0],
      xMax: xValues[nx - 1],
      yMin: yValues[0],
      yMax: yValues[ny - 1],
      zMin: finiteVertexCount > 0 ? zMin : null,
      zMax: finiteVertexCount > 0 ? zMax : null,
    },
  }
}
