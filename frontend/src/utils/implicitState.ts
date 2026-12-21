import type { ImplicitResponsePayload } from '../services/graphTypes'
import type {
  ImplicitBounds,
  ImplicitPlotState,
} from '../types/workspace'

export const INITIAL_IMPLICIT_PLOT_STATE: ImplicitPlotState = {
  status: 'idle',
  data: null,
  error: null,
  retryable: false,
  plottedExpression: null,
  plottedBounds: null,
  plottedResolution: null,
}

export function transitionImplicitLoading(
  prev: ImplicitPlotState,
): ImplicitPlotState {
  return {
    status: 'loading',
    data: prev.data,
    error: null,
    retryable: false,
    plottedExpression: prev.plottedExpression,
    plottedBounds: prev.plottedBounds,
    plottedResolution: prev.plottedResolution,
  }
}

export function transitionImplicitSuccess(
  data: ImplicitResponsePayload,
  expression: string,
  bounds: ImplicitBounds,
  resolution: number,
): ImplicitPlotState {
  return {
    status: 'success',
    data,
    error: null,
    retryable: false,
    plottedExpression: expression,
    plottedBounds: { ...bounds },
    plottedResolution: resolution,
  }
}

export function transitionImplicitFailure(
  prev: ImplicitPlotState,
  error: string,
  retryable: boolean,
): ImplicitPlotState {
  return {
    status: 'error',
    data: prev.data,
    error,
    retryable,
    plottedExpression: prev.plottedExpression,
    plottedBounds: prev.plottedBounds,
    plottedResolution: prev.plottedResolution,
  }
}

export function clearStaleImplicitError(
  plotState: ImplicitPlotState,
  hasValidInputs: boolean,
): ImplicitPlotState {
  if (hasValidInputs || plotState.status !== 'error') {
    return plotState
  }
  return {
    ...plotState,
    status: plotState.data ? 'success' : 'idle',
    error: null,
    retryable: false,
  }
}

export function isImplicitAnalysisStale(params: {
  plotState?: ImplicitPlotState
  expression: string
  bounds: ImplicitBounds
  isXIntervalValid: boolean
  isYIntervalValid: boolean
  resolution: number
}): boolean {
  const {
    plotState,
    expression,
    bounds,
    isXIntervalValid,
    isYIntervalValid,
    resolution,
  } = params

  if (plotState?.status !== 'success' || !plotState.data) {
    return false
  }

  if (plotState.plottedExpression !== expression.trim()) {
    return true
  }

  if (
    !isXIntervalValid ||
    !isYIntervalValid ||
    !plotState.plottedBounds ||
    plotState.plottedBounds.xMin !== bounds.xMin ||
    plotState.plottedBounds.xMax !== bounds.xMax ||
    plotState.plottedBounds.yMin !== bounds.yMin ||
    plotState.plottedBounds.yMax !== bounds.yMax
  ) {
    return true
  }

  if (plotState.plottedResolution !== resolution) {
    return true
  }

  return false
}
