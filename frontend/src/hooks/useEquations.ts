import { useMemo, useRef, useState } from 'react'
import type { EquationItem, ValidatedEquation } from '../types/workspace'
import { validateExpressionSyntax } from '../validation/expressionValidator'

const EQUATION_PALETTE = [
  '#087f83', // Teal
  '#2563eb', // Cobalt
  '#c2410c', // Burnt orange
  '#7c3aed', // Violet
  '#059669', // Emerald
  '#be123c', // Crimson
  '#0284c7', // Cerulean
  '#9333ea', // Purple
]

function pickDistinctColor(existing: EquationItem[]): string {
  const usedColors = new Set(existing.map((eq) => eq.color))
  const unused = EQUATION_PALETTE.find((color) => !usedColors.has(color))
  if (unused) {
    return unused
  }
  return EQUATION_PALETTE[existing.length % EQUATION_PALETTE.length]
}

export function useEquations() {
  const nextIdRef = useRef(2)
  const [rawEquations, setRawEquations] = useState<EquationItem[]>([
    {
      id: 'eq-1',
      expression: '',
      color: EQUATION_PALETTE[0],
      visible: true,
    },
  ])
  const [lastAddedId, setLastAddedId] = useState<string | null>(null)

  const equations = useMemo<ValidatedEquation[]>(
    () =>
      rawEquations.map((eq) => ({
        ...eq,
        validation: validateExpressionSyntax(eq.expression),
      })),
    [rawEquations],
  )

  const hasNonEmptyEquation = equations.some(
    (eq) => eq.validation.status !== 'empty',
  )
  const hasInvalidEquation = equations.some(
    (eq) => eq.validation.status === 'invalid',
  )
  const hasPlottableEquation = equations.some(
    (eq) => eq.visible && eq.validation.status === 'valid',
  )

  const addEquation = () => {
    const id = `eq-${nextIdRef.current}`
    nextIdRef.current += 1
    setRawEquations((prev) => [
      ...prev,
      {
        id,
        expression: '',
        color: pickDistinctColor(prev),
        visible: true,
      },
    ])
    setLastAddedId(id)
  }

  const updateExpression = (id: string, expression: string) => {
    setRawEquations((prev) =>
      prev.map((eq) => (eq.id === id ? { ...eq, expression } : eq)),
    )
  }

  const toggleVisibility = (id: string) => {
    setRawEquations((prev) =>
      prev.map((eq) => (eq.id === id ? { ...eq, visible: !eq.visible } : eq)),
    )
  }

  const removeOrResetEquation = (id: string) => {
    setRawEquations((prev) => {
      if (prev.length <= 1) {
        return prev.map((eq) =>
          eq.id === id ? { ...eq, expression: '', visible: true } : eq,
        )
      }
      return prev.filter((eq) => eq.id !== id)
    })
  }

  const resetEquations = () => {
    const id = `eq-${nextIdRef.current}`
    nextIdRef.current += 1
    setRawEquations([
      {
        id,
        expression: '',
        color: EQUATION_PALETTE[0],
        visible: true,
      },
    ])
    setLastAddedId(null)
  }

  const clearLastAddedId = () => {
    setLastAddedId(null)
  }

  return {
    equations,
    lastAddedId,
    hasNonEmptyEquation,
    hasInvalidEquation,
    hasPlottableEquation,
    addEquation,
    updateExpression,
    toggleVisibility,
    removeOrResetEquation,
    resetEquations,
    clearLastAddedId,
  }
}
