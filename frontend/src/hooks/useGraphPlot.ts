import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  checkBackendHealth,
  fetchEquationGraph,
  GraphApiError,
} from '../services/graphApi'
import type {
  BackendConnectionPhase,
  EquationPlotState,
  GraphInterval,
  SamplingConfig,
  ValidatedEquation,
} from '../types/workspace'

interface UseGraphPlotParams {
  equations: ValidatedEquation[]
  interval: GraphInterval
  isIntervalValid: boolean
  sampling: SamplingConfig
}

const AUTO_REPLOT_DEBOUNCE_MS = 400

export function useGraphPlot({
  equations,
  interval,
  isIntervalValid,
  sampling,
}: UseGraphPlotParams) {
  const [rawPlotStates, setRawPlotStates] = useState<
    Record<string, EquationPlotState>
  >({})
  const [hasPlottedOnce, setHasPlottedOnce] = useState(false)
  const [connectionPhase, setConnectionPhase] =
    useState<BackendConnectionPhase>('idle')

  const isBackendWarmRef = useRef(false)
  const abortControllerRef = useRef<AbortController | null>(null)
  const generationRef = useRef(0)
  const debounceTimerRef = useRef<number | null>(null)
  const latestParamsRef = useRef({ equations, interval, sampling })

  useEffect(() => {
    latestParamsRef.current = { equations, interval, sampling }
  }, [equations, interval, sampling])

  // Single non-blocking warm-up ping on mount to wake sleeping Render instances.
  useEffect(() => {
    if (typeof window === 'undefined') {
      return
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return
    }

    const controller = new AbortController()
    void checkBackendHealth(controller.signal).then((healthy) => {
      if (healthy && !controller.signal.aborted) {
        isBackendWarmRef.current = true
      }
    })

    return () => {
      controller.abort()
    }
  }, [])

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
      targetEquations: ValidatedEquation[],
      targetInterval: GraphInterval,
      targetSampling: SamplingConfig,
    ) => {
      cancelPendingRequests()
      const generation = generationRef.current + 1
      generationRef.current = generation

      const validEquations = targetEquations.filter(
        (eq) => eq.validation.status === 'valid',
      )

      if (validEquations.length === 0) {
        setRawPlotStates({})
        setConnectionPhase('idle')
        return
      }

      const controller = new AbortController()
      abortControllerRef.current = controller

      setConnectionPhase(
        isBackendWarmRef.current ? 'processing' : 'connecting',
      )

      setRawPlotStates((prev) => {
        const next: Record<string, EquationPlotState> = {}
        for (const eq of validEquations) {
          const existing = prev[eq.id]
          next[eq.id] = {
            status: 'loading',
            data: existing?.data ?? null,
            error: null,
            retryable: false,
            plottedExpression: existing?.plottedExpression ?? null,
          }
        }
        return next
      })

      const results = await Promise.allSettled(
        validEquations.map(async (eq) => {
          const data = await fetchEquationGraph(
            {
              equation: eq.expression.trim(),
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
          return { eq, data }
        }),
      )

      if (
        controller.signal.aborted ||
        generation !== generationRef.current
      ) {
        return
      }

      let hasSuccess = false
      let hasRetryableError = false
      let hasPermanentError = false

      setRawPlotStates(() => {
        const next: Record<string, EquationPlotState> = {}
        results.forEach((result, index) => {
          const eq = validEquations[index]
          if (result.status === 'fulfilled') {
            hasSuccess = true
            next[eq.id] = {
              status: 'success',
              data: result.value.data,
              error: null,
              retryable: false,
              plottedExpression: eq.expression.trim(),
            }
          } else {
            const reason = result.reason
            if (
              reason instanceof DOMException &&
              reason.name === 'AbortError'
            ) {
              return
            }
            const retryable =
              reason instanceof GraphApiError ? reason.retryable : false
            if (retryable) {
              hasRetryableError = true
            } else {
              hasPermanentError = true
            }
            const message =
              reason instanceof Error
                ? reason.message
                : 'Failed to evaluate equation.'
            next[eq.id] = {
              status: 'error',
              data: null,
              error: message,
              retryable,
              plottedExpression: null,
            }
          }
        })
        return next
      })

      if (hasSuccess) {
        isBackendWarmRef.current = true
        setConnectionPhase('success')
      } else if (hasRetryableError) {
        setConnectionPhase('temporary_failure')
      } else if (hasPermanentError) {
        setConnectionPhase('error')
      } else {
        setConnectionPhase('idle')
      }
    },
    [cancelPendingRequests],
  )

  const plotNow = useCallback(() => {
    if (!isIntervalValid) {
      return
    }
    setHasPlottedOnce(true)
    void executePlot(equations, interval, sampling)
  }, [equations, executePlot, interval, isIntervalValid, sampling])

  const resetPlots = useCallback(() => {
    generationRef.current += 1
    cancelPendingRequests()
    setHasPlottedOnce(false)
    setConnectionPhase('idle')
    setRawPlotStates({})
  }, [cancelPendingRequests])

  const plotStates = useMemo(() => {
    const validIds = new Set(
      equations
        .filter((eq) => eq.validation.status === 'valid')
        .map((eq) => eq.id),
    )
    const filtered: Record<string, EquationPlotState> = {}
    for (const [id, state] of Object.entries(rawPlotStates)) {
      if (validIds.has(id)) {
        filtered[id] = state
      }
    }
    return filtered
  }, [equations, rawPlotStates])

  const validSignature = equations
    .filter((eq) => eq.validation.status === 'valid')
    .map((eq) => `${eq.id}:${eq.expression.trim()}`)
    .join('|')

  useEffect(() => {
    if (!hasPlottedOnce || !isIntervalValid || !validSignature) {
      return
    }

    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current)
    }

    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null
      const latest = latestParamsRef.current
      void executePlot(latest.equations, latest.interval, latest.sampling)
    }, AUTO_REPLOT_DEBOUNCE_MS)

    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current)
        debounceTimerRef.current = null
      }
    }
  }, [
    hasPlottedOnce,
    isIntervalValid,
    validSignature,
    interval.xMin,
    interval.xMax,
    sampling.points,
    sampling.adaptive,
    executePlot,
  ])

  useEffect(() => {
    return () => {
      generationRef.current += 1
      cancelPendingRequests()
    }
  }, [cancelPendingRequests])

  return {
    plotStates,
    connectionPhase,
    hasPlottedOnce,
    plotNow,
    resetPlots,
  }
}
