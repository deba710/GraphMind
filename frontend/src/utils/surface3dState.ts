import { GraphApiError, type GraphApiRequestOptions } from '../services/graphApi.ts'
import {
  type ExplicitSurface3DRequest,
  type ExplicitSurface3DResponse,
  MAX_EXPLICIT_SURFACE_3D_POINTS,
} from '../services/surface3dTypes.ts'
import type {
  BackendConnectionPhase,
  Surface3DBounds,
  Surface3DGridValidationResult,
  Surface3DPlotState,
} from '../types/workspace'

export const DEFAULT_SURFACE3D_NX = 61
export const DEFAULT_SURFACE3D_NY = 61

export const INITIAL_SURFACE3D_PLOT_STATE: Surface3DPlotState = {
  status: 'idle',
  data: null,
  error: null,
  retryable: false,
  plottedExpression: null,
  plottedBounds: null,
  plottedNx: null,
  plottedNy: null,
}

export function validateSurface3DGridDimensions(
  nx: number,
  ny: number,
): Surface3DGridValidationResult {
  const nxValid = Number.isInteger(nx) && nx >= 2
  const nyValid = Number.isInteger(ny) && ny >= 2

  const nxError = nxValid ? null : 'nx must be an integer >= 2.'
  const nyError = nyValid ? null : 'ny must be an integer >= 2.'

  let productError: string | null = null
  if (nxValid && nyValid && nx * ny > MAX_EXPLICIT_SURFACE_3D_POINTS) {
    productError = `Grid size nx * ny (${nx * ny}) exceeds maximum of ${MAX_EXPLICIT_SURFACE_3D_POINTS} points.`
  }

  return {
    isValid: nxValid && nyValid && productError === null,
    nxError,
    nyError,
    productError,
  }
}

export function buildSurface3DRequestSignature(
  expression: string,
  bounds: Surface3DBounds,
  nx: number,
  ny: number,
): string {
  return `${expression.trim()}::${bounds.xMin}::${bounds.xMax}::${bounds.yMin}::${bounds.yMax}::${nx}::${ny}`
}

export function transitionSurface3DLoading(
  prev: Surface3DPlotState,
): Surface3DPlotState {
  return {
    status: 'loading',
    data: prev.data,
    error: null,
    retryable: false,
    plottedExpression: prev.plottedExpression,
    plottedBounds: prev.plottedBounds,
    plottedNx: prev.plottedNx,
    plottedNy: prev.plottedNy,
  }
}

export function transitionSurface3DSuccess(
  data: ExplicitSurface3DResponse,
  expression: string,
  bounds: Surface3DBounds,
  nx: number,
  ny: number,
): Surface3DPlotState {
  return {
    status: 'success',
    data,
    error: null,
    retryable: false,
    plottedExpression: expression,
    plottedBounds: { ...bounds },
    plottedNx: nx,
    plottedNy: ny,
  }
}

export function transitionSurface3DFailure(
  prev: Surface3DPlotState,
  error: string,
  retryable: boolean,
): Surface3DPlotState {
  return {
    status: 'error',
    data: prev.data,
    error,
    retryable,
    plottedExpression: prev.plottedExpression,
    plottedBounds: prev.plottedBounds,
    plottedNx: prev.plottedNx,
    plottedNy: prev.plottedNy,
  }
}

export function clearStaleSurface3DError(
  plotState: Surface3DPlotState,
  hasValidInputs: boolean,
): Surface3DPlotState {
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

export function isSurface3DAnalysisStale(params: {
  plotState?: Surface3DPlotState
  expression: string
  bounds: Surface3DBounds
  isXIntervalValid: boolean
  isYIntervalValid: boolean
  nx: number
  ny: number
  isGridValid: boolean
}): boolean {
  const {
    plotState,
    expression,
    bounds,
    isXIntervalValid,
    isYIntervalValid,
    nx,
    ny,
    isGridValid,
  } = params

  if (
    !plotState?.data ||
    plotState.plottedExpression === null ||
    !plotState.plottedBounds ||
    plotState.plottedNx === null ||
    plotState.plottedNy === null
  ) {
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

  if (
    !isGridValid ||
    plotState.plottedNx !== nx ||
    plotState.plottedNy !== ny
  ) {
    return true
  }

  return false
}

export type Surface3DFetcher = (
  payload: ExplicitSurface3DRequest,
  signal?: AbortSignal,
  options?: GraphApiRequestOptions,
) => Promise<ExplicitSurface3DResponse>

export interface Surface3DRunnerCallbacks {
  onPlotStateChange: (updater: (prev: Surface3DPlotState) => Surface3DPlotState) => void
  onPhaseChange: (phase: BackendConnectionPhase) => void
}

/**
 * Framework-agnostic request lifecycle runner for explicit 3D surfaces.
 * Manages AbortController cancellation, monotonic generation guards,
 * warm-up state, and signature deduplication.
 */
export function createSurface3DRunner(
  fetcher: Surface3DFetcher,
  callbacks: Surface3DRunnerCallbacks,
) {
  let isBackendWarm = false
  let activeController: AbortController | null = null
  let generation = 0
  let lastExecutedSignature: string | null = null

  const cancel = (clearSignature = false) => {
    if (clearSignature) {
      lastExecutedSignature = null
    }
    generation += 1
    if (activeController) {
      activeController.abort()
      activeController = null
    }
  }

  const reset = () => {
    cancel(true)
    callbacks.onPhaseChange('idle')
    callbacks.onPlotStateChange(() => INITIAL_SURFACE3D_PLOT_STATE)
  }

  /**
   * Cancels an active in-flight request when inputs become invalid, clearing
   * the signature so re-entering valid inputs can replot, while preserving
   * any previous successful surface data and plotted snapshots.
   */
  const settleCancelledLoading = () => {
    callbacks.onPhaseChange('idle')
    callbacks.onPlotStateChange((prev) =>
      prev.status === 'loading'
        ? {
            ...prev,
            status: prev.data ? 'success' : 'idle',
          }
        : prev,
    )
  }

  const cancelInFlight = () => {
    if (!activeController) {
      return
    }
    cancel(true)
    settleCancelledLoading()
  }

  const execute = async (
    targetExpression: string,
    targetBounds: Surface3DBounds,
    targetNx: number,
    targetNy: number,
  ): Promise<void> => {
    const hadActiveRequest = activeController !== null
    cancel(false)
    const requestGeneration = generation

    const trimmed = targetExpression.trim()
    if (!trimmed) {
      lastExecutedSignature = null
      callbacks.onPlotStateChange(() => INITIAL_SURFACE3D_PLOT_STATE)
      callbacks.onPhaseChange('idle')
      return
    }

    const gridCheck = validateSurface3DGridDimensions(targetNx, targetNy)
    if (!gridCheck.isValid) {
      // cancel(false) above already aborted any in-flight request and cleared
      // its controller, so cancelInFlight() could not run its reset here.
      // Settle the lifecycle explicitly. Previous successful data is kept.
      // The signature is cleared so the same inputs can replot once valid.
      lastExecutedSignature = null
      if (hadActiveRequest) {
        settleCancelledLoading()
      }
      return
    }

    lastExecutedSignature = buildSurface3DRequestSignature(
      trimmed,
      targetBounds,
      targetNx,
      targetNy,
    )

    const controller = new AbortController()
    activeController = controller

    callbacks.onPhaseChange(isBackendWarm ? 'processing' : 'connecting')
    callbacks.onPlotStateChange(transitionSurface3DLoading)

    try {
      const data = await fetcher(
        {
          expression: trimmed,
          x_min: targetBounds.xMin,
          x_max: targetBounds.xMax,
          y_min: targetBounds.yMin,
          y_max: targetBounds.yMax,
          nx: targetNx,
          ny: targetNy,
        },
        controller.signal,
        {
          isBackendWarm,
          onPhaseChange: (phase) => {
            if (!controller.signal.aborted && requestGeneration === generation) {
              callbacks.onPhaseChange(phase)
            }
          },
        },
      )

      if (controller.signal.aborted || requestGeneration !== generation) {
        return
      }

      isBackendWarm = true
      callbacks.onPhaseChange('success')
      callbacks.onPlotStateChange(() =>
        transitionSurface3DSuccess(
          data,
          trimmed,
          targetBounds,
          targetNx,
          targetNy,
        ),
      )
    } catch (error) {
      if (
        (error instanceof DOMException && error.name === 'AbortError') ||
        (error instanceof Error && error.name === 'AbortError') ||
        controller.signal.aborted ||
        requestGeneration !== generation
      ) {
        return
      }

      const retryable = error instanceof GraphApiError ? error.retryable : false
      const message =
        error instanceof Error
          ? error.message
          : 'Failed to evaluate explicit 3D surface.'

      callbacks.onPhaseChange(retryable ? 'temporary_failure' : 'error')
      callbacks.onPlotStateChange((prev) =>
        transitionSurface3DFailure(prev, message, retryable),
      )
    } finally {
      if (activeController === controller) {
        activeController = null
      }
    }
  }

  return {
    execute,
    cancel,
    cancelInFlight,
    reset,
    getLastSignature: () => lastExecutedSignature,
    hasActiveController: () => activeController !== null,
    getActiveController: () => activeController,
  }
}
