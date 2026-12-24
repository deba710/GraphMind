import type {
  GraphResponsePayload,
  ImplicitResponsePayload,
  InequalityResponsePayload,
  ParametricResponsePayload,
  PiecewiseResponsePayload,
  PolarResponsePayload,
} from '../services/graphTypes'

export type GraphMode =
  | 'cartesian'
  | 'parametric'
  | 'implicit'
  | 'piecewise'
  | 'inequality'
  | 'polar'

export interface EquationItem {
  id: string
  expression: string
  color: string
  visible: boolean
}

export type ExpressionValidationStatus = 'empty' | 'valid' | 'invalid'

export interface ExpressionValidationResult {
  status: ExpressionValidationStatus
  message: string | null
}

export interface ValidatedEquation extends EquationItem {
  validation: ExpressionValidationResult
}

export type EquationPlotStatus = 'idle' | 'loading' | 'success' | 'error'

export type BackendConnectionPhase =
  | 'idle'
  | 'connecting'
  | 'waking_up'
  | 'processing'
  | 'success'
  | 'temporary_failure'
  | 'error'

export interface EquationPlotState {
  status: EquationPlotStatus
  data: GraphResponsePayload | null
  error: string | null
  retryable?: boolean
  plottedExpression: string | null
}

export interface ParametricPlotState {
  status: EquationPlotStatus
  data: ParametricResponsePayload | null
  error: string | null
  retryable?: boolean
  plottedXExpression: string | null
  plottedYExpression: string | null
  plottedSampling: SamplingConfig | null
}

export interface PolarPlotState {
  status: EquationPlotStatus
  data: PolarResponsePayload | null
  error: string | null
  retryable?: boolean
  plottedExpression: string | null
  plottedSampling: SamplingConfig | null
}

export interface PolarInputProps {
  expression: string
  validation: ExpressionValidationResult
  thetaMinInput: string
  thetaMaxInput: string
  thetaValidation: IntervalValidationResult
  displayThetaInterval: GraphInterval
  plotState: PolarPlotState
  onChangeExpression: (value: string) => void
  onUpdateThetaMin: (value: string) => void
  onUpdateThetaMax: (value: string) => void
}

export interface ImplicitBounds {
  xMin: number
  xMax: number
  yMin: number
  yMax: number
}

export interface ImplicitPlotState {
  status: EquationPlotStatus
  data: ImplicitResponsePayload | null
  error: string | null
  retryable?: boolean
  plottedExpression: string | null
  plottedBounds: ImplicitBounds | null
  plottedResolution: number | null
}

export interface PiecewiseBranchInput {
  id: string
  expression: string
  condition: string
  color: string
}

export interface ValidatedPiecewiseBranch extends PiecewiseBranchInput {
  expressionValidation: ExpressionValidationResult
  conditionValidation: ExpressionValidationResult
}

export interface PiecewisePlotState {
  status: EquationPlotStatus
  data: PiecewiseResponsePayload | null
  error: string | null
  retryable?: boolean
  plottedPieces: { expression: string; condition: string }[] | null
  plottedInterval: GraphInterval | null
  plottedSampling: SamplingConfig | null
}

export interface InequalityConditionInput {
  id: string
  expression: string
}

export interface ValidatedInequalityCondition extends InequalityConditionInput {
  validation: ExpressionValidationResult
}

export interface InequalityPlotState {
  status: EquationPlotStatus
  data: InequalityResponsePayload | null
  error: string | null
  retryable?: boolean
  plottedExpressions: string[] | null
  plottedBounds: ImplicitBounds | null
  plottedResolution: number | null
}

export interface GraphInterval {
  xMin: number
  xMax: number
}

export interface IntervalInputState {
  xMinInput: string
  xMaxInput: string
}

export interface IntervalValidationResult {
  isValid: boolean
  xMin: number | null
  xMax: number | null
  xMinError: string | null
  xMaxError: string | null
  rangeError: string | null
}

export interface SamplingConfig {
  points: number
  adaptive: boolean
}

export interface GraphViewOptions {
  showGrid: boolean
  showAxes: boolean
  showTicks: boolean
}
