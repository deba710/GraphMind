import { useMemo, useState } from 'react'
import type {
  BackendConnectionPhase,
  GraphMode,
  GraphViewOptions,
  SamplingConfig,
} from '../types/workspace'
import { validateExpressionSyntax } from '../validation/expressionValidator'
import { validateImplicitExpressionSyntax } from '../validation/implicitValidator'
import { useEquations } from './useEquations'
import { useGraphPlot } from './useGraphPlot'
import { useImplicitPlot } from './useImplicitPlot'
import { useIntervalState } from './useIntervalState'
import { useParametricPlot } from './useParametricPlot'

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
  const [graphMode, setGraphMode] = useState<GraphMode>('cartesian')
  const equationState = useEquations()
  const intervalState = useIntervalState()

  const [xExpression, setXExpression] = useState('')
  const [yExpression, setYExpression] = useState('')
  const tIntervalState = useIntervalState({
    defaultMin: '-10',
    defaultMax: '10',
    minLabel: 't min',
    maxLabel: 't max',
  })

  const xValidation = useMemo(
    () => validateExpressionSyntax(xExpression, { variable: 't' }),
    [xExpression],
  )
  const yValidation = useMemo(
    () => validateExpressionSyntax(yExpression, { variable: 't' }),
    [yExpression],
  )

  const [implicitExpression, setImplicitExpression] = useState('')
  const yIntervalState = useIntervalState({
    defaultMin: '-10',
    defaultMax: '10',
    minLabel: 'y min',
    maxLabel: 'y max',
  })
  const [implicitResolution, setImplicitResolution] = useState(150)

  const implicitValidation = useMemo(
    () => validateImplicitExpressionSyntax(implicitExpression),
    [implicitExpression],
  )

  const implicitBounds = useMemo(
    () => ({
      xMin: intervalState.displayInterval.xMin,
      xMax: intervalState.displayInterval.xMax,
      yMin: yIntervalState.displayInterval.xMin,
      yMax: yIntervalState.displayInterval.xMax,
    }),
    [
      intervalState.displayInterval.xMin,
      intervalState.displayInterval.xMax,
      yIntervalState.displayInterval.xMin,
      yIntervalState.displayInterval.xMax,
    ],
  )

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
    isActive: graphMode === 'cartesian',
  })

  const parametricPlot = useParametricPlot({
    xExpression,
    yExpression,
    isXValid: xValidation.status === 'valid',
    isYValid: yValidation.status === 'valid',
    interval: tIntervalState.displayInterval,
    isIntervalValid: tIntervalState.validation.isValid,
    sampling,
    isActive: graphMode === 'parametric',
  })

  const implicitPlot = useImplicitPlot({
    expression: implicitExpression,
    isExpressionValid: implicitValidation.status === 'valid',
    bounds: implicitBounds,
    isXIntervalValid: intervalState.validation.isValid,
    isYIntervalValid: yIntervalState.validation.isValid,
    resolution: implicitResolution,
    isActive: graphMode === 'implicit',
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

  const updateParametricX = (value: string) => {
    setXExpression(value)
    setValidationNotice(null)
  }

  const updateParametricY = (value: string) => {
    setYExpression(value)
    setValidationNotice(null)
  }

  const updateTMin = (value: string) => {
    tIntervalState.updateXMinInput(value)
    setValidationNotice(null)
  }

  const updateTMax = (value: string) => {
    tIntervalState.updateXMaxInput(value)
    setValidationNotice(null)
  }

  const updateImplicitExpression = (value: string) => {
    setImplicitExpression(value)
    setValidationNotice(null)
  }

  const updateYMin = (value: string) => {
    yIntervalState.updateXMinInput(value)
    setValidationNotice(null)
  }

  const updateYMax = (value: string) => {
    yIntervalState.updateXMaxInput(value)
    setValidationNotice(null)
  }

  const updateImplicitResolution = (value: number) => {
    const clamped = Number.isNaN(value)
      ? implicitResolution
      : Math.min(400, Math.max(2, Math.round(value)))
    setImplicitResolution(clamped)
    setValidationNotice(null)
  }

  const changeGraphMode = (nextMode: GraphMode) => {
    setGraphMode(nextMode)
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

    setXExpression('')
    setYExpression('')
    tIntervalState.resetInterval()
    parametricPlot.resetPlot()

    setImplicitExpression('')
    yIntervalState.resetInterval()
    setImplicitResolution(150)
    implicitPlot.resetPlot()

    setSampling({ points: 500, adaptive: false })
    setValidationNotice(null)
  }

  const triggerGraph = () => {
    if (graphMode === 'implicit') {
      if (!intervalState.validation.isValid || !yIntervalState.validation.isValid) {
        setValidationNotice('Fix the x and y viewing bounds before graphing')
        return
      }
      if (implicitValidation.status === 'empty') {
        setValidationNotice('Enter an implicit equation first')
        return
      }
      if (implicitValidation.status === 'invalid') {
        setValidationNotice('Fix implicit expression syntax errors before graphing')
        return
      }
      setValidationNotice(null)
      implicitPlot.plotNow()
      return
    }

    if (graphMode === 'parametric') {
      if (!tIntervalState.validation.isValid) {
        setValidationNotice('Fix the t interval bounds before graphing')
        return
      }
      if (xValidation.status === 'empty' || yValidation.status === 'empty') {
        setValidationNotice('Enter both x(t) and y(t) expressions first')
        return
      }
      if (xValidation.status === 'invalid' || yValidation.status === 'invalid') {
        setValidationNotice('Fix parametric expression syntax errors before graphing')
        return
      }
      setValidationNotice(null)
      parametricPlot.plotNow()
      return
    }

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

  const isCartesianPlotting = useMemo(
    () =>
      Object.values(graphPlot.plotStates).some(
        (state) => state.status === 'loading',
      ),
    [graphPlot.plotStates],
  )

  const isPlotting =
    graphMode === 'implicit'
      ? implicitPlot.plotState.status === 'loading'
      : graphMode === 'parametric'
        ? parametricPlot.plotState.status === 'loading'
        : isCartesianPlotting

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

  const activeConnectionPhase =
    graphMode === 'implicit'
      ? implicitPlot.connectionPhase
      : graphMode === 'parametric'
        ? parametricPlot.connectionPhase
        : graphPlot.connectionPhase

  const activeHasRetryableError =
    graphMode === 'implicit'
      ? Boolean(
          implicitPlot.plotState.status === 'error' &&
            implicitPlot.plotState.retryable,
        )
      : graphMode === 'parametric'
        ? Boolean(
            parametricPlot.plotState.status === 'error' &&
              parametricPlot.plotState.retryable,
          )
        : plotSummary.hasRetryableError

  const statusMessage = useMemo(() => {
    if (validationNotice) return validationNotice
    if (isPlotting) {
      return (
        getConnectionPhaseLabel(activeConnectionPhase) ??
        'Calculating your graph...'
      )
    }
    if (graphMode === 'implicit') {
      const iState = implicitPlot.plotState
      if (iState.status === 'error' && iState.error) {
        if (implicitPlot.connectionPhase === 'temporary_failure') {
          return (
            getConnectionPhaseLabel('temporary_failure') ??
            iState.error ??
            'Implicit graph request failed'
          )
        }
        return iState.error
      }
      if (iState.status === 'success' && iState.data) {
        return 'Plotted implicit curve'
      }
      return 'Ready'
    }
    if (graphMode === 'parametric') {
      const pState = parametricPlot.plotState
      if (pState.status === 'error' && pState.error) {
        if (parametricPlot.connectionPhase === 'temporary_failure') {
          return (
            getConnectionPhaseLabel('temporary_failure') ??
            pState.error ??
            'Parametric graph request failed'
          )
        }
        return pState.error
      }
      if (pState.status === 'success' && pState.data) {
        return 'Plotted parametric curve'
      }
      return 'Ready'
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
  }, [
    validationNotice,
    isPlotting,
    activeConnectionPhase,
    graphMode,
    implicitPlot.plotState,
    implicitPlot.connectionPhase,
    parametricPlot.plotState,
    parametricPlot.connectionPhase,
    graphPlot.connectionPhase,
    plotSummary,
  ])

  const retryPlot = () => {
    if (graphMode === 'implicit') {
      implicitPlot.plotNow()
      return
    }
    if (graphMode === 'parametric') {
      parametricPlot.plotNow()
      return
    }
    graphPlot.plotNow()
  }

  return {
    graphMode,
    setGraphMode: changeGraphMode,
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
    parametric: {
      xExpression,
      yExpression,
      xValidation,
      yValidation,
      tMinInput: tIntervalState.xMinInput,
      tMaxInput: tIntervalState.xMaxInput,
      tValidation: tIntervalState.validation,
      displayTInterval: tIntervalState.displayInterval,
      plotState: parametricPlot.plotState,
      connectionPhase: parametricPlot.connectionPhase,
      updateXExpression: updateParametricX,
      updateYExpression: updateParametricY,
      updateTMin,
      updateTMax,
    },
    implicit: {
      expression: implicitExpression,
      validation: implicitValidation,
      yMinInput: yIntervalState.xMinInput,
      yMaxInput: yIntervalState.xMaxInput,
      yValidation: yIntervalState.validation,
      displayYInterval: yIntervalState.displayInterval,
      bounds: implicitBounds,
      resolution: implicitResolution,
      plotState: implicitPlot.plotState,
      connectionPhase: implicitPlot.connectionPhase,
      updateExpression: updateImplicitExpression,
      updateYMin,
      updateYMax,
      updateResolution: updateImplicitResolution,
    },
    sampling,
    viewOptions,
    isGraphExpanded,
    plotStates: graphPlot.plotStates,
    connectionPhase: activeConnectionPhase,
    isPlotting,
    hasRetryableError: activeHasRetryableError,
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
    retryPlot,
  }
}
