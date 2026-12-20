import { useMemo, useState } from 'react'
import type { GraphInterval } from '../types/workspace'
import { validateIntervalInputs } from '../validation/intervalValidator'

const DEFAULT_X_MIN = '-10'
const DEFAULT_X_MAX = '10'

export interface UseIntervalStateOptions {
  defaultMin?: string
  defaultMax?: string
  minLabel?: string
  maxLabel?: string
}

export function useIntervalState(options?: UseIntervalStateOptions) {
  const defaultMin = options?.defaultMin ?? DEFAULT_X_MIN
  const defaultMax = options?.defaultMax ?? DEFAULT_X_MAX
  const minLabel = options?.minLabel ?? 'x min'
  const maxLabel = options?.maxLabel ?? 'x max'

  const defaultInterval: GraphInterval = {
    xMin: Number(defaultMin),
    xMax: Number(defaultMax),
  }

  const [xMinInput, setXMinInput] = useState(defaultMin)
  const [xMaxInput, setXMaxInput] = useState(defaultMax)
  const [lastValidInterval, setLastValidInterval] =
    useState<GraphInterval>(defaultInterval)

  const validation = useMemo(
    () =>
      validateIntervalInputs(xMinInput, xMaxInput, {
        minLabel,
        maxLabel,
      }),
    [xMinInput, xMaxInput, minLabel, maxLabel],
  )

  const displayInterval = useMemo<GraphInterval>(() => {
    if (
      validation.isValid &&
      validation.xMin !== null &&
      validation.xMax !== null
    ) {
      return { xMin: validation.xMin, xMax: validation.xMax }
    }
    return lastValidInterval
  }, [validation, lastValidInterval])

  const updateXMinInput = (nextValue: string) => {
    setXMinInput(nextValue)
    const nextValidation = validateIntervalInputs(nextValue, xMaxInput, {
      minLabel,
      maxLabel,
    })
    if (
      nextValidation.isValid &&
      nextValidation.xMin !== null &&
      nextValidation.xMax !== null
    ) {
      setLastValidInterval({
        xMin: nextValidation.xMin,
        xMax: nextValidation.xMax,
      })
    }
  }

  const updateXMaxInput = (nextValue: string) => {
    setXMaxInput(nextValue)
    const nextValidation = validateIntervalInputs(xMinInput, nextValue, {
      minLabel,
      maxLabel,
    })
    if (
      nextValidation.isValid &&
      nextValidation.xMin !== null &&
      nextValidation.xMax !== null
    ) {
      setLastValidInterval({
        xMin: nextValidation.xMin,
        xMax: nextValidation.xMax,
      })
    }
  }

  const resetInterval = () => {
    setXMinInput(defaultMin)
    setXMaxInput(defaultMax)
    setLastValidInterval({
      xMin: Number(defaultMin),
      xMax: Number(defaultMax),
    })
  }

  return {
    xMinInput,
    xMaxInput,
    validation,
    displayInterval,
    updateXMinInput,
    updateXMaxInput,
    resetInterval,
  }
}
