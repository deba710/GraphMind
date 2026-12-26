import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchExplicitSurface3D } from '../services/graphApi'
import type {
  BackendConnectionPhase,
  Surface3DBounds,
  Surface3DPlotState,
} from '../types/workspace'
import {
  buildSurface3DRequestSignature,
  clearStaleSurface3DError,
  createSurface3DRunner,
  INITIAL_SURFACE3D_PLOT_STATE,
  validateSurface3DGridDimensions,
} from '../utils/surface3dState'

interface UseSurface3DParams {
  expression: string
  isExpressionValid: boolean
  bounds: Surface3DBounds
  isXIntervalValid: boolean
  isYIntervalValid: boolean
  nx: number
  ny: number
  isActive?: boolean
}

const AUTO_REPLOT_DEBOUNCE_MS = 400

export function useSurface3D({
  expression,
  isExpressionValid,
  bounds,
  isXIntervalValid,
  isYIntervalValid,
  nx,
  ny,
  isActive = true,
}: UseSurface3DParams) {
  const [plotState, setPlotState] = useState<Surface3DPlotState>(
    INITIAL_SURFACE3D_PLOT_STATE,
  )
  const [hasPlottedOnce, setHasPlottedOnce] = useState(false)
  const [connectionPhase, setConnectionPhase] =
    useState<BackendConnectionPhase>('idle')

  const debounceTimerRef = useRef<number | null>(null)
  const [runner] = useState(() =>
    createSurface3DRunner(fetchExplicitSurface3D, {
      onPlotStateChange: setPlotState,
      onPhaseChange: setConnectionPhase,
    }),
  )

  const latestParamsRef = useRef({
    expression,
    isExpressionValid,
    bounds,
    isXIntervalValid,
    isYIntervalValid,
    nx,
    ny,
  })

  const trimmedExpression = expression.trim()
  const gridValidation = validateSurface3DGridDimensions(nx, ny)
  const hasValidInputs =
    isExpressionValid &&
    isXIntervalValid &&
    isYIntervalValid &&
    gridValidation.isValid &&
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
    if (!hasValidInputs) {
      if (plotState.status === 'loading') {
        setPlotState((prev) =>
          prev.status === 'loading'
            ? {
                ...prev,
                status: prev.data ? 'success' : 'idle',
              }
            : prev,
        )
      } else if (plotState.status === 'error') {
        setPlotState((prev) => clearStaleSurface3DError(prev, false))
      }
      setConnectionPhase((prev) =>
        prev === 'connecting' ||
        prev === 'waking_up' ||
        prev === 'processing' ||
        prev === 'error' ||
        prev === 'temporary_failure'
          ? 'idle'
          : prev,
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
      nx,
      ny,
    }
  }, [
    expression,
    isExpressionValid,
    bounds,
    isXIntervalValid,
    isYIntervalValid,
    nx,
    ny,
  ])

  const clearDebounce = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current)
      debounceTimerRef.current = null
    }
  }, [])

  const plotNow = useCallback(() => {
    if (!hasValidInputs) {
      return
    }
    clearDebounce()
    setHasPlottedOnce(true)
    void runner.execute(expression, bounds, nx, ny)
  }, [hasValidInputs, clearDebounce, runner, expression, bounds, nx, ny])

  const resetPlot = useCallback(() => {
    clearDebounce()
    setHasPlottedOnce(false)
    runner.reset()
  }, [clearDebounce, runner])

  useEffect(() => {
    if (!isActive) {
      clearDebounce()
      const hadActive = runner.hasActiveController()
      runner.cancel(hadActive)
    }
  }, [isActive, clearDebounce, runner])

  useEffect(() => {
    if (!hasValidInputs) {
      clearDebounce()
      runner.cancelInFlight()
    }
  }, [hasValidInputs, clearDebounce, runner])

  const currentInputSignature = hasValidInputs
    ? buildSurface3DRequestSignature(trimmedExpression, bounds, nx, ny)
    : ''

  useEffect(() => {
    if (
      !isActive ||
      !hasPlottedOnce ||
      !hasValidInputs ||
      !currentInputSignature ||
      currentInputSignature === runner.getLastSignature()
    ) {
      return
    }

    clearDebounce()

    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null
      const latest = latestParamsRef.current
      const latestGrid = validateSurface3DGridDimensions(
        latest.nx,
        latest.ny,
      )
      if (
        latest.isExpressionValid &&
        latest.isXIntervalValid &&
        latest.isYIntervalValid &&
        latestGrid.isValid
      ) {
        void runner.execute(
          latest.expression,
          latest.bounds,
          latest.nx,
          latest.ny,
        )
      }
    }, AUTO_REPLOT_DEBOUNCE_MS)

    return () => {
      clearDebounce()
    }
  }, [
    isActive,
    hasPlottedOnce,
    hasValidInputs,
    currentInputSignature,
    clearDebounce,
    runner,
  ])

  useEffect(() => {
    return () => {
      clearDebounce()
      runner.cancel(false)
    }
  }, [clearDebounce, runner])

  const effectivePlotState: Surface3DPlotState =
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
