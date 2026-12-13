import { useMemo, useState } from 'react'
import type { GraphInterval } from '../types/workspace'
import { validateIntervalInputs } from '../validation/intervalValidator'

const DEFAULT_X_MIN = '-10'
const DEFAULT_X_MAX = '10'
const DEFAULT_INTERVAL: GraphInterval = { xMin: -10, xMax: 10 }

export function useIntervalState() {
  const [xMinInput, setXMinInput] = useState(DEFAULT_X_MIN)
  const [xMaxInput, setXMaxInput] = useState(DEFAULT_X_MAX)
  const [lastValidInterval, setLastValidInterval] =
    useState<GraphInterval>(DEFAULT_INTERVAL)

  const validation = useMemo(
    () => validateIntervalInputs(xMinInput, xMaxInput),
    [xMinInput, xMaxInput],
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
    const nextValidation = validateIntervalInputs(nextValue, xMaxInput)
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
    const nextValidation = validateIntervalInputs(xMinInput, nextValue)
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
    setXMinInput(DEFAULT_X_MIN)
    setXMaxInput(DEFAULT_X_MAX)
    setLastValidInterval(DEFAULT_INTERVAL)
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
