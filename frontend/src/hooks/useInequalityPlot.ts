import { useCallback, useEffect, useRef, useState } from 'react'
import {
  fetchInequalityGraph,
  GraphApiError,
} from '../services/graphApi'
import type {
  BackendConnectionPhase,
  ImplicitBounds,
  InequalityPlotState,
} from '../types/workspace'
import {
  clearStaleInequalityError,
  INITIAL_INEQUALITY_PLOT_STATE,
  transitionInequalityFailure,
  transitionInequalityLoading,
  transitionInequalitySuccess,
} from '../utils/inequalityState'
import { validateInequalityResolution } from '../validation/inequalityValidator'

interface UseInequalityPlotParams {
  expressions: string[]
  isExpressionsValid: boolean
  bounds: ImplicitBounds
  isXIntervalValid: boolean
  isYIntervalValid: boolean
  resolution: number
  isActive?: boolean
}

const AUTO_REPLOT_DEBOUNCE_MS = 400

function buildInequalitySignature(
  expressions: string[],
  bounds: ImplicitBounds,
  resolution: number,
): string {
  const exprKey = expressions.map((expr) => expr.trim()).join('|')
  return `${exprKey}::${bounds.xMin}::${bounds.xMax}::${bounds.yMin}::${bounds.yMax}::${resolution}`
}

export function useInequalityPlot({
  expressions,
  isExpressionsValid,
  bounds,
  isXIntervalValid,
  isYIntervalValid,
  resolution,
  isActive = true,
}: UseInequalityPlotParams) {
  const [plotState, setPlotState] = useState<InequalityPlotState>(
    INITIAL_INEQUALITY_PLOT_STATE,
  )
  const [hasPlottedOnce, setHasPlottedOnce] = useState(false)
  const [connectionPhase, setConnectionPhase] =
    useState<BackendConnectionPhase>('idle')

  const isBackendWarmRef = useRef(false)
  const abortControllerRef = useRef<AbortController | null>(null)
  const generationRef = useRef(0)
  const debounceTimerRef = useRef<number | null>(null)
  const lastExecutedSignatureRef = useRef<string | null>(null)
  const latestParamsRef = useRef({
    expressions,
    isExpressionsValid,
    bounds,
    isXIntervalValid,
    isYIntervalValid,
    resolution,
  })

  const isResolutionValid = validateInequalityResolution(resolution).isValid
  const hasValidInputs =
    isExpressionsValid &&
    isXIntervalValid &&
    isYIntervalValid &&
    isResolutionValid &&
    expressions.length > 0

  const [prevIsActive, setPrevIsActive] = useState(isActive)
  const [prevHasValidInputs, setPrevHasValidInputs] = useState(hasValidInputs)

  if (prevIsActive !== isActive) {
    setPrevIsActive(isActive)
    if (!isActive) {
      setPlotState((prev) =>
        prev.status === 'loading'
          ? {
              ...prev,
              status: prev.data ? 'success' : 'idle',
            }
          : prev,
      )
      setConnectionPhase((prev) =>
        prev === 'connecting' ||
        prev === 'waking_up' ||
        prev === 'processing'
          ? 'idle'
          : prev,
      )
    }
  }

  if (prevHasValidInputs !== hasValidInputs) {
    setPrevHasValidInputs(hasValidInputs)
    if (!hasValidInputs && plotState.status === 'error') {
      setPlotState((prev) => clearStaleInequalityError(prev, false))
      setConnectionPhase((prev) =>
        prev === 'error' || prev === 'temporary_failure' ? 'idle' : prev,
      )
    }
  }

  useEffect(() => {
    latestParamsRef.current = {
      expressions,
      isExpressionsValid,
      bounds,
      isXIntervalValid,
      isYIntervalValid,
      resolution,
    }
  }, [
    expressions,
    isExpressionsValid,
    bounds,
    isXIntervalValid,
    isYIntervalValid,
    resolution,
  ])

  const cancelPendingRequests = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current)
      debounceTimerRef.current = null
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort()
      abortControllerRef.current = null
    }
  }, [])

  const executePlot = useCallback(
    async (
      targetExpressions: string[],
      targetBounds: ImplicitBounds,
      targetResolution: number,
    ) => {
      cancelPendingRequests()
      const generation = generationRef.current + 1
      generationRef.current = generation

      const trimmedExpressions = targetExpressions.map((expr) => expr.trim())
      if (
        trimmedExpressions.length === 0 ||
        trimmedExpressions.some((expr) => !expr)
      ) {
        lastExecutedSignatureRef.current = null
        setPlotState(INITIAL_INEQUALITY_PLOT_STATE)
        setConnectionPhase('idle')
        return
      }

      lastExecutedSignatureRef.current = buildInequalitySignature(
        trimmedExpressions,
        targetBounds,
        targetResolution,
      )

      const controller = new AbortController()
      abortControllerRef.current = controller

      setConnectionPhase(
        isBackendWarmRef.current ? 'processing' : 'connecting',
      )

      setPlotState(transitionInequalityLoading)

      try {
        const data = await fetchInequalityGraph(
          {
            expressions: trimmedExpressions,
            x_min: targetBounds.xMin,
            x_max: targetBounds.xMax,
            y_min: targetBounds.yMin,
            y_max: targetBounds.yMax,
            resolution: targetResolution,
          },
          controller.signal,
          {
            isBackendWarm: isBackendWarmRef.current,
            onPhaseChange: (phase) => {
              if (
                !controller.signal.aborted &&
                generation === generationRef.current
              ) {
                setConnectionPhase(phase)
              }
            },
          },
        )

        if (
          controller.signal.aborted ||
          generation !== generationRef.current
        ) {
          return
        }

        isBackendWarmRef.current = true
        setConnectionPhase('success')
        setPlotState(
          transitionInequalitySuccess(
            data,
            trimmedExpressions,
            targetBounds,
            targetResolution,
          ),
        )
      } catch (error) {
        if (
          (error instanceof DOMException && error.name === 'AbortError') ||
          controller.signal.aborted ||
          generation !== generationRef.current
        ) {
          return
        }

        const retryable =
          error instanceof GraphApiError ? error.retryable : false
        const message =
          error instanceof Error
            ? error.message
            : 'Failed to evaluate inequality.'

        setConnectionPhase(retryable ? 'temporary_failure' : 'error')
        setPlotState((prev) =>
          transitionInequalityFailure(prev, message, retryable),
        )
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null
        }
      }
    },
    [cancelPendingRequests],
  )

  const plotNow = useCallback(() => {
    if (!hasValidInputs) {
      return
    }
    setHasPlottedOnce(true)
    void executePlot(expressions, bounds, resolution)
  }, [hasValidInputs, expressions, bounds, resolution, executePlot])

  const resetPlot = useCallback(() => {
    generationRef.current += 1
    lastExecutedSignatureRef.current = null
    cancelPendingRequests()
    setHasPlottedOnce(false)
    setConnectionPhase('idle')
    setPlotState(INITIAL_INEQUALITY_PLOT_STATE)
  }, [cancelPendingRequests])

  useEffect(() => {
    if (!isActive) {
      if (abortControllerRef.current) {
        lastExecutedSignatureRef.current = null
      }
      generationRef.current += 1
      cancelPendingRequests()
    }
  }, [isActive, cancelPendingRequests])

  const currentInputSignature = hasValidInputs
    ? buildInequalitySignature(expressions, bounds, resolution)
    : ''

  useEffect(() => {
    if (
      !isActive ||
      !hasPlottedOnce ||
      !hasValidInputs ||
      !currentInputSignature ||
      currentInputSignature === lastExecutedSignatureRef.current
    ) {
      return
    }

    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current)
    }

    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null
      const latest = latestParamsRef.current
      if (
        latest.isExpressionsValid &&
        latest.isXIntervalValid &&
        latest.isYIntervalValid &&
        validateInequalityResolution(latest.resolution).isValid
      ) {
        void executePlot(
          latest.expressions,
          latest.bounds,
          latest.resolution,
        )
      }
    }, AUTO_REPLOT_DEBOUNCE_MS)

    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current)
        debounceTimerRef.current = null
      }
    }
  }, [
    isActive,
    hasPlottedOnce,
    hasValidInputs,
    currentInputSignature,
    executePlot,
  ])

  useEffect(() => {
    return () => {
      generationRef.current += 1
      cancelPendingRequests()
    }
  }, [cancelPendingRequests])

  const effectivePlotState: InequalityPlotState =
    !isActive && plotState.status === 'loading'
      ? {
          ...plotState,
          status: plotState.data ? 'success' : 'idle',
        }
      : plotState

  return {
    plotState: effectivePlotState,
    connectionPhase,
    hasPlottedOnce,
    plotNow,
    resetPlot,
  }
}
