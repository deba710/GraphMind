import type { ParametricResponsePayload } from '../services/graphTypes'
import type {
  GraphInterval,
  ParametricPlotState,
  SamplingConfig,
} from '../types/workspace'

export const INITIAL_PARAMETRIC_PLOT_STATE: ParametricPlotState = {
  status: 'idle',
  data: null,
  error: null,
  retryable: false,
  plottedXExpression: null,
  plottedYExpression: null,
  plottedSampling: null,
}

export function transitionParametricLoading(
  prev: ParametricPlotState,
): ParametricPlotState {
  return {
    status: 'loading',
    data: prev.data,
    error: null,
    retryable: false,
    plottedXExpression: prev.plottedXExpression,
    plottedYExpression: prev.plottedYExpression,
    plottedSampling: prev.plottedSampling,
  }
}

export function transitionParametricSuccess(
  data: ParametricResponsePayload,
  xExpression: string,
  yExpression: string,
  sampling: SamplingConfig,
): ParametricPlotState {
  return {
    status: 'success',
    data,
    error: null,
    retryable: false,
    plottedXExpression: xExpression,
    plottedYExpression: yExpression,
    plottedSampling: {
      points: sampling.points,
      adaptive: sampling.adaptive,
    },
  }
}

export function transitionParametricFailure(
  prev: ParametricPlotState,
  error: string,
  retryable: boolean,
): ParametricPlotState {
  return {
    status: 'error',
    data: prev.data,
    error,
    retryable,
    plottedXExpression: prev.plottedXExpression,
    plottedYExpression: prev.plottedYExpression,
    plottedSampling: prev.plottedSampling,
  }
}

export function clearStaleParametricError(
  plotState: ParametricPlotState,
  hasValidInputs: boolean,
): ParametricPlotState {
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

export function isParametricAnalysisStale(params: {
  plotState?: ParametricPlotState
  xExpression: string
  yExpression: string
  tInterval: GraphInterval
  isTIntervalValid: boolean
  sampling?: SamplingConfig
}): boolean {
  const {
    plotState,
    xExpression,
    yExpression,
    tInterval,
    isTIntervalValid,
    sampling,
  } = params

  if (plotState?.status !== 'success' || !plotState.data) {
    return false
  }

  const pData = plotState.data
  if (
    plotState.plottedXExpression !== xExpression.trim() ||
    plotState.plottedYExpression !== yExpression.trim()
  ) {
    return true
  }

  if (
    !isTIntervalValid ||
    pData.interval.t_min !== tInterval.xMin ||
    pData.interval.t_max !== tInterval.xMax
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
