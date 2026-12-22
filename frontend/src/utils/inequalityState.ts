import type { InequalityResponsePayload } from '../services/graphTypes'
import type {
  ImplicitBounds,
  InequalityPlotState,
} from '../types/workspace'

export const INITIAL_INEQUALITY_PLOT_STATE: InequalityPlotState = {
  status: 'idle',
  data: null,
  error: null,
  retryable: false,
  plottedExpressions: null,
  plottedBounds: null,
  plottedResolution: null,
}

export function transitionInequalityLoading(
  prev: InequalityPlotState,
): InequalityPlotState {
  return {
    status: 'loading',
    data: prev.data,
    error: null,
    retryable: false,
    plottedExpressions: prev.plottedExpressions,
    plottedBounds: prev.plottedBounds,
    plottedResolution: prev.plottedResolution,
  }
}

export function transitionInequalitySuccess(
  data: InequalityResponsePayload,
  expressions: string[],
  bounds: ImplicitBounds,
  resolution: number,
): InequalityPlotState {
  return {
    status: 'success',
    data,
    error: null,
    retryable: false,
    plottedExpressions: expressions.map((expr) => expr.trim()),
    plottedBounds: { ...bounds },
    plottedResolution: resolution,
  }
}

export function transitionInequalityFailure(
  prev: InequalityPlotState,
  error: string,
  retryable: boolean,
): InequalityPlotState {
  return {
    status: 'error',
    data: prev.data,
    error,
    retryable,
    plottedExpressions: prev.plottedExpressions,
    plottedBounds: prev.plottedBounds,
    plottedResolution: prev.plottedResolution,
  }
}

export function clearStaleInequalityError(
  plotState: InequalityPlotState,
  hasValidInputs: boolean,
): InequalityPlotState {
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

export function isInequalityAnalysisStale(params: {
  plotState?: InequalityPlotState
  expressions: string[]
  bounds: ImplicitBounds
  resolution: number
}): boolean {
  const { plotState, expressions, bounds, resolution } = params
  if (!plotState?.data) return false

  if (plotState.plottedExpressions !== null) {
    if (plotState.plottedExpressions.length !== expressions.length) {
      return true
    }
    for (let i = 0; i < expressions.length; i += 1) {
      if (plotState.plottedExpressions[i] !== expressions[i].trim()) {
        return true
      }
    }
  }

  if (
    plotState.data.bounds.x_min !== bounds.xMin ||
    plotState.data.bounds.x_max !== bounds.xMax ||
    plotState.data.bounds.y_min !== bounds.yMin ||
    plotState.data.bounds.y_max !== bounds.yMax
  ) {
    return true
  }

  if (
    plotState.plottedResolution !== null &&
    plotState.plottedResolution !== resolution
  ) {
    return true
  }

  return false
}
