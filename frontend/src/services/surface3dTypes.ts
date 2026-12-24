export type Math3DCoordinateSystem = 'z_up_right_handed'

/**
 * Maximum total grid points (nx * ny) accepted by the explicit 3D surface
 * contract and geometry adapter to prevent oversized buffer allocations.
 */
export const MAX_EXPLICIT_SURFACE_3D_POINTS = 100_000

/**
 * Relative + absolute tolerance for comparing serialized JSON endpoint/extrema
 * floats against computed grid values (e.g., IEEE-754 rounding in JSON round-trips).
 */
const BOUNDS_FLOAT_TOLERANCE = 1e-9
/** Smallest positive normal IEEE-754 float32 (2^-126). */
const FLOAT32_MIN_NORMAL = 1.17549435e-38

function isFloat32Finite(value: unknown): value is number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return false
  }
  const f32 = Math.fround(value)
  if (!Number.isFinite(f32)) {
    return false
  }
  if (value !== 0 && Math.abs(f32) < FLOAT32_MIN_NORMAL) {
    return false
  }
  return true
}

export interface ExplicitSurface3DRequest {
  expression: string
  x_min: number
  x_max: number
  y_min: number
  y_max: number
  nx: number
  ny: number
}

export interface ExplicitSurface3DBounds {
  x_min: number
  x_max: number
  y_min: number
  y_max: number
  z_min: number | null
  z_max: number | null
}

export interface ExplicitSurface3DSamplingMetadata {
  method: 'uniform_grid' | 'adaptive'
  evaluations_used: number
  max_evaluations: number
  finite_points: number
  null_points: number
  is_complete: boolean
  budget_exhausted: boolean
  stop_reasons: string[]
}

export interface ExplicitSurface3DResponse {
  schema_version: '1.0'
  success: boolean
  coordinate_system: Math3DCoordinateSystem
  expression: string
  normalized_expression: string
  bounds: ExplicitSurface3DBounds
  nx: number
  ny: number
  x_values: number[]
  y_values: number[]
  /** Row-major [row_y][column_x]; null indicates undefined or non-finite evaluation */
  z_grid: (number | null)[][]
  metadata: ExplicitSurface3DSamplingMetadata
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function nearlyEqual(a: number, b: number): boolean {
  const scale = Math.max(1, Math.abs(a), Math.abs(b))
  return Math.abs(a - b) <= BOUNDS_FLOAT_TOLERANCE * scale
}

function isStrictlyIncreasingFiniteArray(
  value: unknown,
  expectedLength: number,
): value is number[] {
  if (!Array.isArray(value) || value.length !== expectedLength) {
    return false
  }
  for (let i = 0; i < value.length; i += 1) {
    if (!isFloat32Finite(value[i])) {
      return false
    }
    if (
      i > 0 &&
      (value[i] <= value[i - 1] ||
        Math.fround(value[i]) <= Math.fround(value[i - 1]))
    ) {
      return false
    }
  }
  return true
}

function validateBounds(bounds: unknown): string | null {
  if (!isRecord(bounds)) {
    return 'bounds must be an object'
  }
  if (
    !isFloat32Finite(bounds.x_min) ||
    !isFloat32Finite(bounds.x_max) ||
    !isFloat32Finite(bounds.y_min) ||
    !isFloat32Finite(bounds.y_max)
  ) {
    return 'bounds x_min, x_max, y_min, y_max must be finite normal Float32 values (or zero)'
  }
  if (bounds.x_min >= bounds.x_max || bounds.y_min >= bounds.y_max) {
    return 'bounds min must be strictly less than max'
  }
  if (bounds.z_min !== null && !isFloat32Finite(bounds.z_min)) {
    return 'bounds.z_min must be a finite normal Float32 value (or zero) or null'
  }
  if (bounds.z_max !== null && !isFloat32Finite(bounds.z_max)) {
    return 'bounds.z_max must be a finite normal Float32 value (or zero) or null'
  }
  if (
    bounds.z_min !== null &&
    bounds.z_max !== null &&
    bounds.z_min > bounds.z_max
  ) {
    return 'bounds.z_min must be <= bounds.z_max'
  }
  return null
}

function validateMetadata(
  metadata: unknown,
  actualFinitePoints: number,
  actualNullPoints: number,
  success: boolean,
): string | null {
  if (!isRecord(metadata)) {
    return 'metadata must be an object'
  }
  if (metadata.method !== 'uniform_grid' && metadata.method !== 'adaptive') {
    return 'metadata.method must be "uniform_grid" or "adaptive"'
  }
  if (
    !isNonNegativeInt(metadata.evaluations_used) ||
    !isNonNegativeInt(metadata.max_evaluations) ||
    !isNonNegativeInt(metadata.finite_points) ||
    !isNonNegativeInt(metadata.null_points)
  ) {
    return 'metadata point and evaluation counts must be non-negative integers'
  }
  if (
    metadata.finite_points !== actualFinitePoints ||
    metadata.null_points !== actualNullPoints
  ) {
    return 'metadata finite_points and null_points must match actual z_grid counts'
  }
  if (
    typeof metadata.is_complete !== 'boolean' ||
    typeof metadata.budget_exhausted !== 'boolean'
  ) {
    return 'metadata completeness flags must be booleans'
  }
  if (metadata.budget_exhausted && metadata.is_complete) {
    return 'metadata.is_complete cannot be true when budget_exhausted is true'
  }
  if (!success && metadata.is_complete) {
    return 'metadata.is_complete cannot be true when success is false'
  }
  if (
    !Array.isArray(metadata.stop_reasons) ||
    !metadata.stop_reasons.every((item) => typeof item === 'string')
  ) {
    return 'metadata.stop_reasons must be an array of strings'
  }
  return null
}

export function getExplicitSurface3DValidationError(
  value: unknown,
): string | null {
  if (!isRecord(value)) {
    return 'Response must be an object'
  }
  if (value.schema_version !== '1.0') {
    return 'schema_version must be "1.0"'
  }
  if (typeof value.success !== 'boolean') {
    return 'success must be a boolean'
  }
  if (value.coordinate_system !== 'z_up_right_handed') {
    return 'coordinate_system must be "z_up_right_handed"'
  }
  if (
    typeof value.expression !== 'string' ||
    value.expression.trim().length === 0 ||
    typeof value.normalized_expression !== 'string' ||
    value.normalized_expression.trim().length === 0
  ) {
    return 'expression and normalized_expression must be non-empty strings'
  }
  if (
    typeof value.nx !== 'number' ||
    !Number.isInteger(value.nx) ||
    value.nx < 2 ||
    typeof value.ny !== 'number' ||
    !Number.isInteger(value.ny) ||
    value.ny < 2
  ) {
    return 'nx and ny must be integers >= 2'
  }

  const totalPoints = value.nx * value.ny
  if (
    !Number.isSafeInteger(totalPoints) ||
    totalPoints > MAX_EXPLICIT_SURFACE_3D_POINTS
  ) {
    return `nx * ny must be <= ${MAX_EXPLICIT_SURFACE_3D_POINTS}`
  }

  const boundsError = validateBounds(value.bounds)
  if (boundsError) {
    return boundsError
  }
  const bounds = value.bounds as ExplicitSurface3DBounds

  if (!isStrictlyIncreasingFiniteArray(value.x_values, value.nx)) {
    return 'x_values must be a strictly increasing finite array of length nx'
  }
  if (!isStrictlyIncreasingFiniteArray(value.y_values, value.ny)) {
    return 'y_values must be a strictly increasing finite array of length ny'
  }

  if (
    !nearlyEqual(value.x_values[0], bounds.x_min) ||
    !nearlyEqual(value.x_values[value.nx - 1], bounds.x_max)
  ) {
    return 'x_values endpoints must match bounds.x_min and bounds.x_max'
  }
  if (
    !nearlyEqual(value.y_values[0], bounds.y_min) ||
    !nearlyEqual(value.y_values[value.ny - 1], bounds.y_max)
  ) {
    return 'y_values endpoints must match bounds.y_min and bounds.y_max'
  }

  if (!Array.isArray(value.z_grid) || value.z_grid.length !== value.ny) {
    return 'z_grid must have ny rows'
  }

  let actualFinitePoints = 0
  let actualNullPoints = 0
  let actualZMin = Number.POSITIVE_INFINITY
  let actualZMax = Number.NEGATIVE_INFINITY

  for (let rowY = 0; rowY < value.ny; rowY += 1) {
    const row = value.z_grid[rowY]
    if (!Array.isArray(row) || row.length !== value.nx) {
      return `z_grid row ${rowY} must have length nx`
    }
    for (let colX = 0; colX < value.nx; colX += 1) {
      const cell = row[colX]
      if (cell === null) {
        actualNullPoints += 1
        continue
      }
      if (!isFloat32Finite(cell)) {
        return `z_grid[${rowY}][${colX}] must be a finite normal Float32 value (or zero) or null`
      }
      actualFinitePoints += 1
      if (cell < actualZMin) actualZMin = cell
      if (cell > actualZMax) actualZMax = cell
    }
  }

  if (actualFinitePoints === 0) {
    if (bounds.z_min !== null || bounds.z_max !== null) {
      return 'bounds.z_min and bounds.z_max must be null when all z_grid values are null'
    }
  } else {
    if (bounds.z_min === null || bounds.z_max === null) {
      return 'bounds.z_min and bounds.z_max must be finite when z_grid contains finite values'
    }
    if (
      !nearlyEqual(bounds.z_min, actualZMin) ||
      !nearlyEqual(bounds.z_max, actualZMax)
    ) {
      return 'bounds.z_min and bounds.z_max must match actual finite z_grid extrema'
    }
  }

  return validateMetadata(
    value.metadata,
    actualFinitePoints,
    actualNullPoints,
    value.success,
  )
}

export function isExplicitSurface3DResponse(
  value: unknown,
): value is ExplicitSurface3DResponse {
  return getExplicitSurface3DValidationError(value) === null
}

export function validateExplicitSurface3DResponse(
  value: unknown,
): ExplicitSurface3DResponse {
  const error = getExplicitSurface3DValidationError(value)
  if (error !== null) {
    throw new Error(`Invalid ExplicitSurface3DResponse: ${error}`)
  }
  return value as ExplicitSurface3DResponse
}
