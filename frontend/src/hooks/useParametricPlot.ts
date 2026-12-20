import { useCallback, useEffect, useRef, useState } from 'react'
import {
  fetchParametricGraph,
  GraphApiError,
} from '../services/graphApi'
import type {
  BackendConnectionPhase,
  GraphInterval,
  ParametricPlotState,
  SamplingConfig,
} from '../types/workspace'
import { clearStaleParametricError } from '../utils/parametricState'

interface UseParametricPlotParams {
  xExpression: string
  yExpression: string
  isXValid: boolean
  isYValid: boolean
  interval: GraphInterval
  isIntervalValid: boolean
  sampling: SamplingConfig
  isActive?: boolean
}

const AUTO_REPLOT_DEBOUNCE_MS = 400

const INITIAL_PARAMETRIC_STATE: ParametricPlotState = {
  status: 'idle',
  data: null,
  error: null,
  retryable: false,
  plottedXExpression: null,
  plottedYExpression: null,
}

export function useParametricPlot({
  xExpression,
  yExpression,
  isXValid,
  isYValid,
  interval,
  isIntervalValid,
  sampling,
  isActive = true,
}: UseParametricPlotParams) {
  const [plotState, setPlotState] = useState<ParametricPlotState>(
    INITIAL_PARAMETRIC_STATE,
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
    xExpression,
    yExpression,
    isXValid,
    isYValid,
    interval,
    sampling,
  })
  const xTrimmed = xExpression.trim()
  const yTrimmed = yExpression.trim()
  const hasValidInputs =
    isXValid &&
    isYValid &&
    isIntervalValid &&
    xTrimmed.length > 0 &&
    yTrimmed.length > 0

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
      setPlotState((prev) => clearStaleParametricError(prev, false))
      setConnectionPhase((prev) =>
        prev === 'error' || prev === 'temporary_failure' ? 'idle' : prev,
      )
    }
  }

  useEffect(() => {
    latestParamsRef.current = {
      xExpression,
      yExpression,
      isXValid,
      isYValid,
      interval,
      sampling,
    }
  }, [xExpression, yExpression, isXValid, isYValid, interval, sampling])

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
      targetX: string,
      targetY: string,
      targetInterval: GraphInterval,
      targetSampling: SamplingConfig,
    ) => {
      cancelPendingRequests()
      const generation = generationRef.current + 1
      generationRef.current = generation

      const trimmedX = targetX.trim()
      const trimmedY = targetY.trim()
      if (!trimmedX || !trimmedY) {
        lastExecutedSignatureRef.current = null
        setPlotState(INITIAL_PARAMETRIC_STATE)
        setConnectionPhase('idle')
        return
      }

      lastExecutedSignatureRef.current = `${trimmedX}::${trimmedY}::${targetInterval.xMin}::${targetInterval.xMax}::${targetSampling.points}::${targetSampling.adaptive}`

      const controller = new AbortController()
      abortControllerRef.current = controller

      setConnectionPhase(
        isBackendWarmRef.current ? 'processing' : 'connecting',
      )

      setPlotState((prev) => ({
        status: 'loading',
        data: prev.data,
        error: null,
        retryable: false,
        plottedXExpression: prev.plottedXExpression,
        plottedYExpression: prev.plottedYExpression,
      }))

      try {
        const data = await fetchParametricGraph(
          {
            x_expression: trimmedX,
            y_expression: trimmedY,
            t_min: targetInterval.xMin,
            t_max: targetInterval.xMax,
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
        setPlotState({
          status: 'success',
          data,
          error: null,
          retryable: false,
          plottedXExpression: trimmedX,
          plottedYExpression: trimmedY,
        })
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
            : 'Failed to evaluate parametric equations.'

        setConnectionPhase(retryable ? 'temporary_failure' : 'error')
        setPlotState({
          status: 'error',
          data: null,
          error: message,
          retryable,
          plottedXExpression: null,
          plottedYExpression: null,
        })
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null
        }
      }
    },
    [cancelPendingRequests],
  )

  const plotNow = useCallback(() => {
    if (!isIntervalValid || !isXValid || !isYValid) {
      return
    }
    setHasPlottedOnce(true)
    void executePlot(xExpression, yExpression, interval, sampling)
  }, [
    xExpression,
    yExpression,
    isXValid,
    isYValid,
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
    setPlotState(INITIAL_PARAMETRIC_STATE)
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
    ? `${xTrimmed}::${yTrimmed}::${interval.xMin}::${interval.xMax}::${sampling.points}::${sampling.adaptive}`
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
      if (latest.isXValid && latest.isYValid) {
        void executePlot(
          latest.xExpression,
          latest.yExpression,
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

  const effectivePlotState: ParametricPlotState =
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
