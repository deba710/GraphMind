import type { ParametricPlotState } from '../types/workspace'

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
