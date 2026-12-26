import type {
  ParameterConfigOptions,
  ParameterDirection,
  ParameterLoopMode,
  ParameterState,
  ParameterValidationResult,
} from '../types/parameter.ts'

export const DEFAULT_PARAMETER_MIN = -5
export const DEFAULT_PARAMETER_MAX = 5
export const DEFAULT_PARAMETER_STEP = 0.05
export const DEFAULT_PARAMETER_SPEED = 1
export const DEFAULT_PARAMETER_VALUE = 0
export const DEFAULT_PARAMETER_DIRECTION: ParameterDirection = 1
export const DEFAULT_PARAMETER_LOOP_MODE: ParameterLoopMode = 'bounce'

function normalizeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value
}

export function clampParameterValue(
  value: number,
  min: number,
  max: number,
): number {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max) {
    return Number.isFinite(value) ? normalizeZero(value) : DEFAULT_PARAMETER_VALUE
  }
  if (!Number.isFinite(value)) {
    return normalizeZero(min)
  }
  if (value <= min) {
    return normalizeZero(min)
  }
  if (value >= max) {
    return normalizeZero(max)
  }
  return normalizeZero(value)
}

export function validateParameterConfig(
  min: number,
  max: number,
  step: number,
  speed: number,
): ParameterValidationResult {
  let rangeError: string | null = null
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    rangeError = 'Parameter min and max must be finite numbers.'
  } else if (min >= max) {
    rangeError = 'Parameter min must be less than max.'
  }

  let stepError: string | null = null
  if (!Number.isFinite(step) || step <= 0) {
    stepError = 'Parameter step must be a positive finite number.'
  }

  let speedError: string | null = null
  if (!Number.isFinite(speed) || speed <= 0) {
    speedError = 'Animation speed must be a positive finite number.'
  }

  return {
    isValid: rangeError === null && stepError === null && speedError === null,
    rangeError,
    stepError,
    speedError,
  }
}

export function createInitialParameterState(
  options?: ParameterConfigOptions,
): ParameterState {
  const min = options?.min ?? DEFAULT_PARAMETER_MIN
  const max = options?.max ?? DEFAULT_PARAMETER_MAX
  const step = options?.step ?? DEFAULT_PARAMETER_STEP
  const speed = options?.speed ?? DEFAULT_PARAMETER_SPEED
  const direction = options?.direction ?? DEFAULT_PARAMETER_DIRECTION
  const loopMode = options?.loopMode ?? DEFAULT_PARAMETER_LOOP_MODE
  const rawInitial = options?.initialValue ?? DEFAULT_PARAMETER_VALUE
  const value = clampParameterValue(rawInitial, min, max)

  return {
    value,
    min,
    max,
    step,
    speed,
    isPlaying: false,
    direction,
    loopMode,
  }
}

export function setParameterValue(
  state: ParameterState,
  nextValue: number,
): ParameterState {
  if (!Number.isFinite(nextValue)) {
    return state
  }
  const clamped = clampParameterValue(nextValue, state.min, state.max)
  if (clamped === state.value) {
    return state
  }
  return {
    ...state,
    value: clamped,
  }
}

export function stepParameterValue(
  state: ParameterState,
  stepDirection: ParameterDirection = state.direction,
): ParameterState {
  const validation = validateParameterConfig(
    state.min,
    state.max,
    state.step,
    state.speed,
  )
  if (!validation.isValid) {
    return state
  }
  const next = clampParameterValue(
    state.value + state.step * stepDirection,
    state.min,
    state.max,
  )
  if (next === state.value) {
    return state
  }
  return {
    ...state,
    value: next,
  }
}

export function updateParameterBounds(
  state: ParameterState,
  min: number,
  max: number,
): ParameterState {
  if (min === state.min && max === state.max) {
    return state
  }
  const isRangeValid = Number.isFinite(min) && Number.isFinite(max) && min < max
  const nextValue = isRangeValid
    ? clampParameterValue(state.value, min, max)
    : state.value
  return {
    ...state,
    min,
    max,
    value: nextValue,
    isPlaying: isRangeValid ? state.isPlaying : false,
  }
}

export function updateParameterStep(
  state: ParameterState,
  step: number,
): ParameterState {
  if (step === state.step) {
    return state
  }
  const isStepValid = Number.isFinite(step) && step > 0
  return {
    ...state,
    step,
    isPlaying: isStepValid ? state.isPlaying : false,
  }
}

export function updateParameterSpeed(
  state: ParameterState,
  speed: number,
): ParameterState {
  if (speed === state.speed) {
    return state
  }
  const isSpeedValid = Number.isFinite(speed) && speed > 0
  return {
    ...state,
    speed,
    isPlaying: isSpeedValid ? state.isPlaying : false,
  }
}

export function updateParameterDirection(
  state: ParameterState,
  direction: ParameterDirection,
): ParameterState {
  if (direction === state.direction) {
    return state
  }
  return {
    ...state,
    direction,
  }
}

export function updateParameterLoopMode(
  state: ParameterState,
  loopMode: ParameterLoopMode,
): ParameterState {
  if (loopMode === state.loopMode) {
    return state
  }
  return {
    ...state,
    loopMode,
  }
}

export function startParameterPlayback(state: ParameterState): ParameterState {
  const validation = validateParameterConfig(
    state.min,
    state.max,
    state.step,
    state.speed,
  )
  if (!validation.isValid) {
    return state.isPlaying ? { ...state, isPlaying: false } : state
  }

  let nextValue = clampParameterValue(state.value, state.min, state.max)
  if (state.loopMode === 'once') {
    if (state.direction === 1 && nextValue >= state.max) {
      nextValue = normalizeZero(state.min)
    } else if (state.direction === -1 && nextValue <= state.min) {
      nextValue = normalizeZero(state.max)
    }
  }

  if (state.isPlaying && nextValue === state.value) {
    return state
  }

  return {
    ...state,
    value: nextValue,
    isPlaying: true,
  }
}

export function pauseParameterPlayback(state: ParameterState): ParameterState {
  if (!state.isPlaying) {
    return state
  }
  return {
    ...state,
    isPlaying: false,
  }
}

export function resetParameterState(
  state: ParameterState,
  options?: ParameterConfigOptions,
): ParameterState {
  if (options) {
    return createInitialParameterState(options)
  }
  const initialValue = clampParameterValue(
    DEFAULT_PARAMETER_VALUE,
    state.min,
    state.max,
  )
  return {
    ...state,
    value: initialValue,
    isPlaying: false,
  }
}

/**
 * Advances parameter state by `elapsedSeconds` in O(1) using modular
 * arithmetic so large elapsed durations never loop or accumulate drift.
 */
export function advanceParameterState(
  state: ParameterState,
  elapsedSeconds: number,
): ParameterState {
  if (!state.isPlaying) {
    return state
  }

  const validation = validateParameterConfig(
    state.min,
    state.max,
    state.step,
    state.speed,
  )
  if (!validation.isValid) {
    return {
      ...state,
      isPlaying: false,
    }
  }

  if (!Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0) {
    return state
  }

  const span = state.max - state.min
  const distance = elapsedSeconds * state.speed

  if (state.loopMode === 'once') {
    const raw = state.value + distance * state.direction
    if (state.direction === 1 && raw >= state.max) {
      return {
        ...state,
        value: normalizeZero(state.max),
        isPlaying: false,
      }
    }
    if (state.direction === -1 && raw <= state.min) {
      return {
        ...state,
        value: normalizeZero(state.min),
        isPlaying: false,
      }
    }
    const nextValue = clampParameterValue(raw, state.min, state.max)
    return nextValue === state.value
      ? state
      : {
          ...state,
          value: nextValue,
        }
  }

  if (state.loopMode === 'loop') {
    const shifted = state.value - state.min + distance * state.direction
    const wrapped = ((shifted % span) + span) % span
    const nextValue = normalizeZero(state.min + wrapped)
    return nextValue === state.value
      ? state
      : {
          ...state,
          value: nextValue,
        }
  }

  // Bounce mode: unfold position onto a [0, 2 * span) triangle-wave cycle
  // where [0, span) is ascending (+1) and [span, 2 * span) is descending (-1).
  const period = 2 * span
  const clampedValue = clampParameterValue(state.value, state.min, state.max)
  const initialPhase =
    state.direction === 1
      ? clampedValue - state.min
      : period - (clampedValue - state.min)
  const nextPhase = ((initialPhase + distance) % period + period) % period

  let nextValue: number
  let nextDirection: ParameterDirection
  if (nextPhase < span) {
    nextValue = normalizeZero(state.min + nextPhase)
    nextDirection = 1
  } else {
    nextValue = normalizeZero(state.min + (period - nextPhase))
    nextDirection = -1
  }

  if (nextValue === state.value && nextDirection === state.direction) {
    return state
  }

  return {
    ...state,
    value: nextValue,
    direction: nextDirection,
  }
}
