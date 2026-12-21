import { useCallback, useEffect, useRef, useState } from 'react'
import {
  fetchImplicitGraph,
  GraphApiError,
} from '../services/graphApi'
import type {
  BackendConnectionPhase,
  ImplicitBounds,
  ImplicitPlotState,
} from '../types/workspace'
import {
  clearStaleImplicitError,
  INITIAL_IMPLICIT_PLOT_STATE,
  transitionImplicitFailure,
  transitionImplicitLoading,
  transitionImplicitSuccess,
} from '../utils/implicitState'

interface UseImplicitPlotParams {
  expression: string
  isExpressionValid: boolean
  bounds: ImplicitBounds
  isXIntervalValid: boolean
  isYIntervalValid: boolean
  resolution: number
  isActive?: boolean
}

const AUTO_REPLOT_DEBOUNCE_MS = 400

export function useImplicitPlot({
  expression,
  isExpressionValid,
  bounds,
  isXIntervalValid,
  isYIntervalValid,
  resolution,
  isActive = true,
}: UseImplicitPlotParams) {
  const [plotState, setPlotState] = useState<ImplicitPlotState>(
    INITIAL_IMPLICIT_PLOT_STATE,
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
    expression,
    isExpressionValid,
    bounds,
    isXIntervalValid,
    isYIntervalValid,
    resolution,
  })

  const trimmedExpression = expression.trim()
  const isResolutionValid =
    Number.isInteger(resolution) && resolution >= 2 && resolution <= 400
  const hasValidInputs =
    isExpressionValid &&
    isXIntervalValid &&
    isYIntervalValid &&
    isResolutionValid &&
    trimmedExpression.length > 0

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
      setPlotState((prev) => clearStaleImplicitError(prev, false))
      setConnectionPhase((prev) =>
        prev === 'error' || prev === 'temporary_failure' ? 'idle' : prev,
      )
    }
  }

  useEffect(() => {
    latestParamsRef.current = {
      expression,
      isExpressionValid,
      bounds,
      isXIntervalValid,
      isYIntervalValid,
      resolution,
    }
  }, [
    expression,
    isExpressionValid,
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
      targetExpression: string,
      targetBounds: ImplicitBounds,
      targetResolution: number,
    ) => {
      cancelPendingRequests()
      const generation = generationRef.current + 1
      generationRef.current = generation

      const trimmed = targetExpression.trim()
      if (!trimmed) {
        lastExecutedSignatureRef.current = null
        setPlotState(INITIAL_IMPLICIT_PLOT_STATE)
        setConnectionPhase('idle')
        return
      }

      lastExecutedSignatureRef.current = `${trimmed}::${targetBounds.xMin}::${targetBounds.xMax}::${targetBounds.yMin}::${targetBounds.yMax}::${targetResolution}`

      const controller = new AbortController()
      abortControllerRef.current = controller

      setConnectionPhase(
        isBackendWarmRef.current ? 'processing' : 'connecting',
      )

      setPlotState(transitionImplicitLoading)

      try {
        const data = await fetchImplicitGraph(
          {
            expression: trimmed,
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
          transitionImplicitSuccess(
            data,
            trimmed,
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
            : 'Failed to evaluate implicit equation.'

        setConnectionPhase(retryable ? 'temporary_failure' : 'error')
        setPlotState((prev) =>
          transitionImplicitFailure(prev, message, retryable),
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
    void executePlot(expression, bounds, resolution)
  }, [hasValidInputs, expression, bounds, resolution, executePlot])

  const resetPlot = useCallback(() => {
    generationRef.current += 1
    lastExecutedSignatureRef.current = null
    cancelPendingRequests()
    setHasPlottedOnce(false)
    setConnectionPhase('idle')
    setPlotState(INITIAL_IMPLICIT_PLOT_STATE)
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
    ? `${trimmedExpression}::${bounds.xMin}::${bounds.xMax}::${bounds.yMin}::${bounds.yMax}::${resolution}`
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
        latest.isExpressionValid &&
        latest.isXIntervalValid &&
        latest.isYIntervalValid
      ) {
        void executePlot(
          latest.expression,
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

  const effectivePlotState: ImplicitPlotState =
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
