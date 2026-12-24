import type { PolarResponsePayload } from '../services/graphTypes'
import type {
  GraphInterval,
  PolarPlotState,
  SamplingConfig,
} from '../types/workspace'

export const INITIAL_POLAR_PLOT_STATE: PolarPlotState = {
  status: 'idle',
  data: null,
  error: null,
  retryable: false,
  plottedExpression: null,
  plottedSampling: null,
}

export function transitionPolarLoading(
  prev: PolarPlotState,
): PolarPlotState {
  return {
    status: 'loading',
    data: prev.data,
    error: null,
    retryable: false,
    plottedExpression: prev.plottedExpression,
    plottedSampling: prev.plottedSampling,
  }
}

export function transitionPolarSuccess(
  data: PolarResponsePayload,
  rExpression: string,
  sampling: SamplingConfig,
): PolarPlotState {
  return {
    status: 'success',
    data,
    error: null,
    retryable: false,
    plottedExpression: rExpression.trim(),
    plottedSampling: {
      points: sampling.points,
      adaptive: sampling.adaptive,
    },
  }
}

export function transitionPolarFailure(
  prev: PolarPlotState,
  error: string,
  retryable: boolean,
): PolarPlotState {
  return {
    status: 'error',
    data: prev.data,
    error,
    retryable,
    plottedExpression: prev.plottedExpression,
    plottedSampling: prev.plottedSampling,
  }
}

export function clearStalePolarError(
  plotState: PolarPlotState,
  hasValidInputs: boolean,
): PolarPlotState {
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

export function isPolarAnalysisStale(params: {
  plotState?: PolarPlotState
  rExpression: string
  thetaInterval: GraphInterval
  isThetaIntervalValid: boolean
  sampling?: SamplingConfig
}): boolean {
  const {
    plotState,
    rExpression,
    thetaInterval,
    isThetaIntervalValid,
    sampling,
  } = params

  if (plotState?.status !== 'success' || !plotState.data) {
    return false
  }

  const pData = plotState.data
  if (plotState.plottedExpression !== rExpression.trim()) {
    return true
  }

  if (
    !isThetaIntervalValid ||
    pData.interval.theta_min !== thetaInterval.xMin ||
    pData.interval.theta_max !== thetaInterval.xMax
  ) {
    return true
  }

  if (sampling) {
    if (plotState.plottedSampling) {
      if (
        plotState.plottedSampling.points !== sampling.points ||
        plotState.plottedSampling.adaptive !== sampling.adaptive
      ) {
        return true
      }
    } else if (pData.adaptive !== sampling.adaptive) {
      return true
    }
  }

  return false
}
