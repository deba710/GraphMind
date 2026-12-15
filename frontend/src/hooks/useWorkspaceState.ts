import { useMemo, useState } from 'react'
import type {
  BackendConnectionPhase,
  GraphViewOptions,
  SamplingConfig,
} from '../types/workspace'
import { useEquations } from './useEquations'
import { useGraphPlot } from './useGraphPlot'
import { useIntervalState } from './useIntervalState'

function getConnectionPhaseLabel(phase: BackendConnectionPhase): string | null {
  switch (phase) {
    case 'connecting':
      return 'Connecting to GraphMind engine...'
    case 'waking_up':
      return 'Waking up the mathematical engine. This may take a little longer on the first visit.'
    case 'processing':
      return 'Calculating your graph...'
    case 'temporary_failure':
      return 'The mathematical engine is taking longer than expected. Please try again.'
    default:
      return null
  }
}

export function useWorkspaceState() {
  const equationState = useEquations()
  const intervalState = useIntervalState()

  const [sampling, setSampling] = useState<SamplingConfig>({
    points: 500,
    adaptive: false,
  })
  const [viewOptions, setViewOptions] = useState<GraphViewOptions>({
    showGrid: true,
    showAxes: true,
    showTicks: true,
  })
  const [isGraphExpanded, setIsGraphExpanded] = useState(false)
  const [validationNotice, setValidationNotice] = useState<string | null>(null)

  const graphPlot = useGraphPlot({
    equations: equationState.equations,
    interval: intervalState.displayInterval,
    isIntervalValid: intervalState.validation.isValid,
    sampling,
  })

  const updateExpression = (id: string, expression: string) => {
    equationState.updateExpression(id, expression)
    setValidationNotice(null)
  }

  const updateXMin = (value: string) => {
    intervalState.updateXMinInput(value)
    setValidationNotice(null)
  }

  const updateXMax = (value: string) => {
    intervalState.updateXMaxInput(value)
    setValidationNotice(null)
  }

  const updateSamplingPoints = (value: number) => {
    const clamped = Number.isNaN(value)
      ? sampling.points
      : Math.min(10000, Math.max(2, Math.round(value)))
    setSampling((prev) => ({ ...prev, points: clamped }))
  }

  const toggleAdaptiveSampling = () => {
    setSampling((prev) => ({ ...prev, adaptive: !prev.adaptive }))
  }

  const toggleViewOption = (option: keyof GraphViewOptions) => {
    setViewOptions((prev) => ({ ...prev, [option]: !prev[option] }))
  }

  const toggleGraphExpanded = () => {
    setIsGraphExpanded((prev) => !prev)
  }

  const resetWorkspace = () => {
    equationState.resetEquations()
    intervalState.resetInterval()
    graphPlot.resetPlots()
    setSampling({ points: 500, adaptive: false })
    setValidationNotice(null)
  }

  const triggerGraph = () => {
    if (!intervalState.validation.isValid) {
      setValidationNotice('Fix the x interval bounds before graphing')
      return
    }
    if (!equationState.hasNonEmptyEquation) {
      setValidationNotice('Enter at least one equation expression first')
      return
    }
    if (equationState.hasInvalidEquation) {
      setValidationNotice('Fix expression syntax errors before graphing')
      return
    }
    if (!equationState.hasPlottableEquation) {
      setValidationNotice('Enable visibility on at least one equation')
      return
    }
    setValidationNotice(null)
    graphPlot.plotNow()
  }

  const isPlotting = useMemo(
    () =>
      Object.values(graphPlot.plotStates).some(
        (state) => state.status === 'loading',
      ),
    [graphPlot.plotStates],
  )

  const plotSummary = useMemo(() => {
    let plottedVisibleCount = 0
    let errorCount = 0
    let firstError: string | null = null
    let hasRetryableError = false

    for (const eq of equationState.equations) {
      const state = graphPlot.plotStates[eq.id]
      if (!state) continue
      if (state.status === 'success' && state.data && eq.visible) {
        plottedVisibleCount += 1
      } else if (state.status === 'error' && state.error) {
        errorCount += 1
        if (state.retryable) {
          hasRetryableError = true
        }
        if (!firstError) {
          firstError = state.error
        }
      }
    }

    return {
      plottedVisibleCount,
      errorCount,
      firstError,
      hasRetryableError,
    }
  }, [equationState.equations, graphPlot.plotStates])

  const statusMessage = useMemo(() => {
    if (validationNotice) return validationNotice
    if (isPlotting) {
      return (
        getConnectionPhaseLabel(graphPlot.connectionPhase) ??
        'Calculating your graph...'
      )
    }
    if (plotSummary.errorCount > 0 && plotSummary.plottedVisibleCount === 0) {
      if (graphPlot.connectionPhase === 'temporary_failure') {
        return (
          getConnectionPhaseLabel('temporary_failure') ??
          plotSummary.firstError ??
          'Graph request failed'
        )
      }
      return plotSummary.firstError ?? 'Graph request failed'
    }
    if (plotSummary.errorCount > 0) {
      return `Plotted ${plotSummary.plottedVisibleCount} · ${plotSummary.errorCount} error`
    }
    if (plotSummary.plottedVisibleCount > 0) {
      return `Plotted ${plotSummary.plottedVisibleCount} equation${plotSummary.plottedVisibleCount > 1 ? 's' : ''}`
    }
    return 'Ready'
  }, [validationNotice, isPlotting, graphPlot.connectionPhase, plotSummary])

  return {
    equations: equationState.equations,
    lastAddedId: equationState.lastAddedId,
    hasNonEmptyEquation: equationState.hasNonEmptyEquation,
    hasInvalidEquation: equationState.hasInvalidEquation,
    intervalInputs: {
      xMinInput: intervalState.xMinInput,
      xMaxInput: intervalState.xMaxInput,
    },
    intervalValidation: intervalState.validation,
    displayInterval: intervalState.displayInterval,
    sampling,
    viewOptions,
    isGraphExpanded,
    plotStates: graphPlot.plotStates,
    connectionPhase: graphPlot.connectionPhase,
    isPlotting,
    hasRetryableError: plotSummary.hasRetryableError,
    statusMessage,
    updateExpression,
    toggleEquationVisibility: equationState.toggleVisibility,
    addEquation: equationState.addEquation,
    removeEquation: equationState.removeOrResetEquation,
    clearLastAddedId: equationState.clearLastAddedId,
    updateXMin,
    updateXMax,
    updateSamplingPoints,
    toggleAdaptiveSampling,
    toggleViewOption,
    toggleGraphExpanded,
    resetWorkspace,
    triggerGraph,
    retryPlot: graphPlot.plotNow,
  }
}
