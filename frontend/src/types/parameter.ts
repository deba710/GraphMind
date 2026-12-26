export type ParameterLoopMode = 'loop' | 'bounce' | 'once'

export type ParameterDirection = 1 | -1

export interface ParameterState {
  value: number
  min: number
  max: number
  step: number
  speed: number
  isPlaying: boolean
  direction: ParameterDirection
  loopMode: ParameterLoopMode
}

export interface ParameterValidationResult {
  isValid: boolean
  rangeError: string | null
  stepError: string | null
  speedError: string | null
}

export interface ParameterConfigOptions {
  initialValue?: number
  min?: number
  max?: number
  step?: number
  speed?: number
  direction?: ParameterDirection
  loopMode?: ParameterLoopMode
}
