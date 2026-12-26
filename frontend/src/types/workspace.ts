import type {
  GraphResponsePayload,
  ImplicitResponsePayload,
  InequalityResponsePayload,
  ParametricResponsePayload,
  PiecewiseResponsePayload,
  PolarResponsePayload,
} from '../services/graphTypes'
import type { ExplicitSurface3DResponse } from '../services/surface3dTypes'

export type GraphMode =
  | 'cartesian'
  | 'parametric'
  | 'implicit'
  | 'piecewise'
  | 'inequality'
  | 'polar'
  | 'surface3d'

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

export type Surface3DRenderMode = 'solid' | 'wireframe' | 'combined'

export interface Surface3DBounds {
  xMin: number
  xMax: number
  yMin: number
  yMax: number
}

export interface Surface3DGridValidationResult {
  isValid: boolean
  nxError: string | null
  nyError: string | null
  productError: string | null
}

export interface Surface3DPlotState {
  status: EquationPlotStatus
  data: ExplicitSurface3DResponse | null
  error: string | null
  retryable?: boolean
  plottedExpression: string | null
  plottedBounds: Surface3DBounds | null
  plottedNx: number | null
  plottedNy: number | null
}

export interface Surface3DInputProps {
  expression: string
  validation: ExpressionValidationResult
  xMinInput: string
  xMaxInput: string
  xValidation: IntervalValidationResult
  displayXInterval: GraphInterval
  yMinInput: string
  yMaxInput: string
  yValidation: IntervalValidationResult
  displayYInterval: GraphInterval
  bounds: Surface3DBounds
  nx: number
  ny: number
  gridValidation: Surface3DGridValidationResult
  renderMode: Surface3DRenderMode
  normalizeZScale: boolean
  plotState: Surface3DPlotState
  onChangeExpression: (value: string) => void
  onUpdateXMin: (value: string) => void
  onUpdateXMax: (value: string) => void
  onUpdateYMin: (value: string) => void
  onUpdateYMax: (value: string) => void
  onUpdateNx: (value: number) => void
  onUpdateNy: (value: number) => void
  onChangeRenderMode: (mode: Surface3DRenderMode) => void
  onToggleNormalizeZScale: () => void
}
