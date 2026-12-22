import type { PiecewiseResponsePayload } from '../services/graphTypes'
import type {
  GraphInterval,
  PiecewisePlotState,
  SamplingConfig,
} from '../types/workspace'

export const INITIAL_PIECEWISE_PLOT_STATE: PiecewisePlotState = {
  status: 'idle',
  data: null,
  error: null,
  retryable: false,
  plottedPieces: null,
  plottedInterval: null,
  plottedSampling: null,
}

export function transitionPiecewiseLoading(
  prev: PiecewisePlotState,
): PiecewisePlotState {
  return {
    status: 'loading',
    data: prev.data,
    error: null,
    retryable: false,
    plottedPieces: prev.plottedPieces,
    plottedInterval: prev.plottedInterval,
    plottedSampling: prev.plottedSampling,
  }
}

export function transitionPiecewiseSuccess(
  data: PiecewiseResponsePayload,
  pieces: { expression: string; condition: string }[],
  interval: GraphInterval,
  sampling: SamplingConfig,
): PiecewisePlotState {
  return {
    status: 'success',
    data,
    error: null,
    retryable: false,
    plottedPieces: pieces.map((piece) => ({
      expression: piece.expression.trim(),
      condition: piece.condition.trim(),
    })),
    plottedInterval: { ...interval },
    plottedSampling: { ...sampling },
  }
}

export function transitionPiecewiseFailure(
  prev: PiecewisePlotState,
  error: string,
  retryable: boolean,
): PiecewisePlotState {
  return {
    status: 'error',
    data: prev.data,
    error,
    retryable,
    plottedPieces: prev.plottedPieces,
    plottedInterval: prev.plottedInterval,
    plottedSampling: prev.plottedSampling,
  }
}

export function clearStalePiecewiseError(
  plotState: PiecewisePlotState,
  hasValidInputs: boolean,
): PiecewisePlotState {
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

export function isPiecewiseAnalysisStale(params: {
  plotState?: PiecewisePlotState
  pieces: { expression: string; condition: string }[]
  interval: GraphInterval
  sampling: SamplingConfig
}): boolean {
  const { plotState, pieces, interval, sampling } = params
  if (!plotState?.data) return false

  if (plotState.plottedPieces !== null) {
    if (plotState.plottedPieces.length !== pieces.length) {
      return true
    }
    for (let i = 0; i < pieces.length; i += 1) {
      if (
        plotState.plottedPieces[i].expression !== pieces[i].expression.trim() ||
        plotState.plottedPieces[i].condition !== pieces[i].condition.trim()
      ) {
        return true
      }
    }
  }

  if (
    plotState.data.interval.x_min !== interval.xMin ||
    plotState.data.interval.x_max !== interval.xMax
  ) {
    return true
  }

  if (
    plotState.plottedSampling &&
    (plotState.plottedSampling.points !== sampling.points ||
      plotState.plottedSampling.adaptive !== sampling.adaptive)
  ) {
    return true
  }

  return false
}
