import { useState } from 'react'
import type { GraphViewOptions, SamplingConfig } from '../types/workspace'
import { useEquations } from './useEquations'
import { useIntervalState } from './useIntervalState'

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
  const [statusMessage, setStatusMessage] = useState('Ready')

  const updateExpression = (id: string, expression: string) => {
    equationState.updateExpression(id, expression)
    setStatusMessage('Ready')
  }

  const updateXMin = (value: string) => {
    intervalState.updateXMinInput(value)
    setStatusMessage('Ready')
  }

  const updateXMax = (value: string) => {
    intervalState.updateXMaxInput(value)
    setStatusMessage('Ready')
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
    setSampling({ points: 500, adaptive: false })
    setStatusMessage('Ready')
  }

  const triggerGraphPlaceholder = () => {
    if (!intervalState.validation.isValid) {
      setStatusMessage('Fix the x interval bounds before graphing')
      return
    }
    if (!equationState.hasNonEmptyEquation) {
      setStatusMessage('Enter at least one equation expression first')
      return
    }
    if (equationState.hasInvalidEquation) {
      setStatusMessage('Fix expression syntax errors before graphing')
      return
    }
    if (!equationState.hasPlottableEquation) {
      setStatusMessage('Enable visibility on at least one equation')
      return
    }
    setStatusMessage(
      'Syntax checks passed — engine plotting connects in the next milestone',
    )
  }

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
    triggerGraphPlaceholder,
  }
}
