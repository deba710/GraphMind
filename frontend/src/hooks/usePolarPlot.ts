import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchPolarGraph, GraphApiError } from '../services/graphApi'
import type {
  BackendConnectionPhase,
  GraphInterval,
  PolarPlotState,
  SamplingConfig,
} from '../types/workspace'
import {
  clearStalePolarError,
  INITIAL_POLAR_PLOT_STATE,
  transitionPolarFailure,
  transitionPolarLoading,
  transitionPolarSuccess,
} from '../utils/polarState'

interface UsePolarPlotParams {
  rExpression: string
  isExpressionValid: boolean
  interval: GraphInterval
  isIntervalValid: boolean
  sampling: SamplingConfig
  isActive?: boolean
}

const AUTO_REPLOT_DEBOUNCE_MS = 400

export function usePolarPlot({
  rExpression,
  isExpressionValid,
  interval,
  isIntervalValid,
  sampling,
  isActive = true,
}: UsePolarPlotParams) {
  const [plotState, setPlotState] = useState<PolarPlotState>(
    INITIAL_POLAR_PLOT_STATE,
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
    rExpression,
    isExpressionValid,
    interval,
    sampling,
  })
  const trimmedExpr = rExpression.trim()
  const hasValidInputs =
    isExpressionValid && isIntervalValid && trimmedExpr.length > 0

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
      setPlotState((prev) => clearStalePolarError(prev, false))
      setConnectionPhase((prev) =>
        prev === 'error' || prev === 'temporary_failure' ? 'idle' : prev,
      )
    }
  }

  useEffect(() => {
    latestParamsRef.current = {
      rExpression,
      isExpressionValid,
      interval,
      sampling,
    }
  }, [rExpression, isExpressionValid, interval, sampling])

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
      targetExpr: string,
      targetInterval: GraphInterval,
      targetSampling: SamplingConfig,
    ) => {
      cancelPendingRequests()
      const generation = generationRef.current + 1
      generationRef.current = generation

      const targetTrimmed = targetExpr.trim()
      if (!targetTrimmed) {
        lastExecutedSignatureRef.current = null
        setPlotState(INITIAL_POLAR_PLOT_STATE)
        setConnectionPhase('idle')
        return
      }

      lastExecutedSignatureRef.current = `${targetTrimmed}::${targetInterval.xMin}::${targetInterval.xMax}::${targetSampling.points}::${targetSampling.adaptive}`

      const controller = new AbortController()
      abortControllerRef.current = controller

      setConnectionPhase(
        isBackendWarmRef.current ? 'processing' : 'connecting',
      )

      setPlotState(transitionPolarLoading)

      try {
        const data = await fetchPolarGraph(
          {
            r_expression: targetTrimmed,
            theta_min: targetInterval.xMin,
            theta_max: targetInterval.xMax,
            samples: targetSampling.points,
            adaptive: targetSampling.adaptive,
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
        setPlotState(transitionPolarSuccess(data, targetTrimmed, targetSampling))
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
            : 'Failed to evaluate polar equation.'

        setConnectionPhase(retryable ? 'temporary_failure' : 'error')
        setPlotState((prev) =>
          transitionPolarFailure(prev, message, retryable),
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
    if (!isIntervalValid || !isExpressionValid) {
      return
    }
    setHasPlottedOnce(true)
    void executePlot(rExpression, interval, sampling)
  }, [
    rExpression,
    isExpressionValid,
    interval,
    isIntervalValid,
    sampling,
    executePlot,
  ])

  const resetPlot = useCallback(() => {
    generationRef.current += 1
    lastExecutedSignatureRef.current = null
    cancelPendingRequests()
    setHasPlottedOnce(false)
    setConnectionPhase('idle')
    setPlotState(INITIAL_POLAR_PLOT_STATE)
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
    ? `${trimmedExpr}::${interval.xMin}::${interval.xMax}::${sampling.points}::${sampling.adaptive}`
    : ''

  useEffect(() => {
    if (
      !isActive ||
      !hasPlottedOnce ||
      !isIntervalValid ||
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
      if (latest.isExpressionValid) {
        void executePlot(
          latest.rExpression,
          latest.interval,
          latest.sampling,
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
    isIntervalValid,
    currentInputSignature,
    executePlot,
  ])

  useEffect(() => {
    return () => {
      generationRef.current += 1
      cancelPendingRequests()
    }
  }, [cancelPendingRequests])

  const effectivePlotState: PolarPlotState =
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
