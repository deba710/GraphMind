import { useState } from 'react'
import type {
  EquationItem,
  GraphInterval,
  GraphViewOptions,
  SamplingConfig,
} from '../types/workspace'

const EQUATION_PALETTE = [
  '#087f83',
  '#2563eb',
  '#b45309',
  '#7c3aed',
  '#be123c',
]

function createEquation(index: number): EquationItem {
  return {
    id: `eq-${Date.now()}-${index}`,
    expression: '',
    color: EQUATION_PALETTE[index % EQUATION_PALETTE.length],
    visible: true,
  }
}

export function useWorkspaceState() {
  const [equations, setEquations] = useState<EquationItem[]>([
    {
      id: 'eq-1',
      expression: '',
      color: EQUATION_PALETTE[0],
      visible: true,
    },
  ])
  const [interval, setInterval] = useState<GraphInterval>({
    xMin: -10,
    xMax: 10,
  })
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

  const isIntervalValid =
    Number.isFinite(interval.xMin) &&
    Number.isFinite(interval.xMax) &&
    interval.xMin < interval.xMax

  const hasExpression = equations.some((eq) => eq.expression.trim().length > 0)

  const updateExpression = (id: string, expression: string) => {
    setEquations((prev) =>
      prev.map((eq) => (eq.id === id ? { ...eq, expression } : eq)),
    )
    setStatusMessage('Ready')
  }

  const toggleEquationVisibility = (id: string) => {
    setEquations((prev) =>
      prev.map((eq) => (eq.id === id ? { ...eq, visible: !eq.visible } : eq)),
    )
  }

  const addEquation = () => {
    setEquations((prev) => [...prev, createEquation(prev.length)])
  }

  const removeEquation = (id: string) => {
    setEquations((prev) => {
      if (prev.length <= 1) {
        return prev.map((eq) => (eq.id === id ? { ...eq, expression: '' } : eq))
      }
      return prev.filter((eq) => eq.id !== id)
    })
  }

  const updateInterval = (field: keyof GraphInterval, value: number) => {
    setInterval((prev) => ({
      ...prev,
      [field]: Number.isNaN(value) ? prev[field] : value,
    }))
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
    setEquations([{ id: 'eq-1', expression: '', color: EQUATION_PALETTE[0], visible: true }])
    setInterval({ xMin: -10, xMax: 10 })
    setSampling({ points: 500, adaptive: false })
    setStatusMessage('Ready')
  }

  const triggerGraphPlaceholder = () => {
    if (!isIntervalValid) {
      setStatusMessage('Invalid interval: x min must be less than x max')
      return
    }
    if (!hasExpression) {
      setStatusMessage('Enter an equation expression first')
      return
    }
    setStatusMessage('Plotting & engine integration scheduled for next milestone')
  }

  return {
    equations,
    interval,
    sampling,
    viewOptions,
    isGraphExpanded,
    statusMessage,
    isIntervalValid,
    hasExpression,
    updateExpression,
    toggleEquationVisibility,
    addEquation,
    removeEquation,
    updateInterval,
    updateSamplingPoints,
    toggleAdaptiveSampling,
    toggleViewOption,
    toggleGraphExpanded,
    resetWorkspace,
    triggerGraphPlaceholder,
  }
}
