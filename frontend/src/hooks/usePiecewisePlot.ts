import { useCallback, useEffect, useRef, useState } from 'react'
import {
  fetchPiecewiseGraph,
  GraphApiError,
} from '../services/graphApi'
import type {
  BackendConnectionPhase,
  GraphInterval,
  PiecewisePlotState,
  SamplingConfig,
} from '../types/workspace'
import {
  clearStalePiecewiseError,
  INITIAL_PIECEWISE_PLOT_STATE,
  transitionPiecewiseFailure,
  transitionPiecewiseLoading,
  transitionPiecewiseSuccess,
} from '../utils/piecewiseState'

interface UsePiecewisePlotParams {
  branches: { expression: string; condition: string }[]
  isBranchesValid: boolean
  interval: GraphInterval
  isIntervalValid: boolean
  sampling: SamplingConfig
  isActive?: boolean
}

const AUTO_REPLOT_DEBOUNCE_MS = 400

function buildPiecewiseSignature(
  branches: { expression: string; condition: string }[],
  interval: GraphInterval,
  sampling: SamplingConfig,
): string {
  const branchesKey = branches
    .map((b) => `${b.expression.trim()}@${b.condition.trim()}`)
    .join('|')
  return `${branchesKey}::${interval.xMin}::${interval.xMax}::${sampling.points}::${sampling.adaptive}`
}

export function usePiecewisePlot({
  branches,
  isBranchesValid,
  interval,
  isIntervalValid,
  sampling,
  isActive = true,
}: UsePiecewisePlotParams) {
  const [plotState, setPlotState] = useState<PiecewisePlotState>(
    INITIAL_PIECEWISE_PLOT_STATE,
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
    branches,
    isBranchesValid,
    interval,
    isIntervalValid,
    sampling,
  })

  const hasValidInputs =
    isBranchesValid && isIntervalValid && branches.length > 0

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
      setPlotState((prev) => clearStalePiecewiseError(prev, false))
      setConnectionPhase((prev) =>
        prev === 'error' || prev === 'temporary_failure' ? 'idle' : prev,
      )
    }
  }

  useEffect(() => {
    latestParamsRef.current = {
      branches,
      isBranchesValid,
      interval,
      isIntervalValid,
      sampling,
    }
  }, [branches, isBranchesValid, interval, isIntervalValid, sampling])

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
      targetBranches: { expression: string; condition: string }[],
      targetInterval: GraphInterval,
      targetSampling: SamplingConfig,
    ) => {
      cancelPendingRequests()
      const generation = generationRef.current + 1
      generationRef.current = generation

      const trimmedPieces = targetBranches.map((b) => ({
        expression: b.expression.trim(),
        condition: b.condition.trim(),
      }))

      if (trimmedPieces.length === 0) {
        lastExecutedSignatureRef.current = null
        setPlotState(INITIAL_PIECEWISE_PLOT_STATE)
        setConnectionPhase('idle')
        return
      }

      lastExecutedSignatureRef.current = buildPiecewiseSignature(
        trimmedPieces,
        targetInterval,
        targetSampling,
      )

      const controller = new AbortController()
      abortControllerRef.current = controller

      setConnectionPhase(
        isBackendWarmRef.current ? 'processing' : 'connecting',
      )

      setPlotState(transitionPiecewiseLoading)

      try {
        const data = await fetchPiecewiseGraph(
          {
            pieces: trimmedPieces,
            x_min: targetInterval.xMin,
            x_max: targetInterval.xMax,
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
        setPlotState(
          transitionPiecewiseSuccess(
            data,
            trimmedPieces,
            targetInterval,
            targetSampling,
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
            : 'Failed to evaluate piecewise function.'

        setConnectionPhase(retryable ? 'temporary_failure' : 'error')
        setPlotState((prev) =>
          transitionPiecewiseFailure(prev, message, retryable),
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
    void executePlot(branches, interval, sampling)
  }, [hasValidInputs, branches, interval, sampling, executePlot])

  const resetPlot = useCallback(() => {
    generationRef.current += 1
    lastExecutedSignatureRef.current = null
    cancelPendingRequests()
    setHasPlottedOnce(false)
    setConnectionPhase('idle')
    setPlotState(INITIAL_PIECEWISE_PLOT_STATE)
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
    ? buildPiecewiseSignature(branches, interval, sampling)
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
      if (latest.isBranchesValid && latest.isIntervalValid) {
        void executePlot(
          latest.branches,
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

  const effectivePlotState: PiecewisePlotState =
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
