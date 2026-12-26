import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  ParameterConfigOptions,
  ParameterDirection,
  ParameterLoopMode,
  ParameterState,
  ParameterValidationResult,
} from '../types/parameter.ts'
import {
  advanceParameterState,
  createInitialParameterState,
  pauseParameterPlayback,
  resetParameterState,
  setParameterValue,
  startParameterPlayback,
  stepParameterValue,
  updateParameterBounds,
  updateParameterDirection,
  updateParameterLoopMode,
  updateParameterSpeed,
  updateParameterStep,
  validateParameterConfig,
} from '../utils/parameterState.ts'

const MAX_FRAME_DELTA_MS = 250

interface PlaybackAnchor {
  startTimestampMs: number
  lastTimestampMs: number
  baseState: ParameterState
}

export interface UseParameterControllerResult {
  state: ParameterState
  validation: ParameterValidationResult
  setValue: (nextValue: number) => void
  stepForward: () => void
  stepBackward: () => void
  setBounds: (min: number, max: number) => void
  setStep: (step: number) => void
  setSpeed: (speed: number) => void
  setDirection: (direction: ParameterDirection) => void
  toggleDirection: () => void
  setLoopMode: (loopMode: ParameterLoopMode) => void
  play: () => void
  pause: () => void
  togglePlay: () => void
  reset: () => void
}

export function useParameterController(
  initialOptions?: ParameterConfigOptions,
): UseParameterControllerResult {
  const initialOptionsRef = useRef(initialOptions)
  const [state, setState] = useState<ParameterState>(() =>
    createInitialParameterState(initialOptions),
  )

  const anchorRef = useRef<PlaybackAnchor | null>(null)
  const rafIdRef = useRef<number | null>(null)
  const stateRef = useRef(state)

  useEffect(() => {
    stateRef.current = state
  }, [state])

  const validation = useMemo(
    () => validateParameterConfig(state.min, state.max, state.step, state.speed),
    [state.min, state.max, state.step, state.speed],
  )

  const cancelScheduledFrame = useCallback(() => {
    if (rafIdRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafIdRef.current)
    }
    rafIdRef.current = null
  }, [])

  const invalidateAnchor = useCallback(() => {
    anchorRef.current = null
  }, [])

  useEffect(() => {
    if (!state.isPlaying || !validation.isValid) {
      cancelScheduledFrame()
      invalidateAnchor()
      return
    }

    if (typeof requestAnimationFrame !== 'function') {
      return
    }

    let cancelled = false

    const tick = (timestampMs: number) => {
      if (cancelled) {
        return
      }

      const current = stateRef.current
      if (!current.isPlaying) {
        cancelScheduledFrame()
        invalidateAnchor()
        return
      }

      if (anchorRef.current === null) {
        anchorRef.current = {
          startTimestampMs: timestampMs,
          lastTimestampMs: timestampMs,
          baseState: current,
        }
        rafIdRef.current = requestAnimationFrame(tick)
        return
      }

      const frameDeltaMs = timestampMs - anchorRef.current.lastTimestampMs
      if (frameDeltaMs > MAX_FRAME_DELTA_MS) {
        // Shift the anchor forward to prevent jarring jumps after tab suspension
        // while keeping zero drift during normal frame cadence.
        anchorRef.current.startTimestampMs += frameDeltaMs - MAX_FRAME_DELTA_MS
      }
      anchorRef.current.lastTimestampMs = timestampMs

      const elapsedSeconds = Math.max(
        0,
        (timestampMs - anchorRef.current.startTimestampMs) / 1000,
      )
      const next = advanceParameterState(
        anchorRef.current.baseState,
        elapsedSeconds,
      )

      if (
        next.value !== current.value ||
        next.direction !== current.direction ||
        next.isPlaying !== current.isPlaying
      ) {
        setState(next)
      }

      if (next.isPlaying) {
        rafIdRef.current = requestAnimationFrame(tick)
      } else {
        rafIdRef.current = null
        invalidateAnchor()
      }
    }

    rafIdRef.current = requestAnimationFrame(tick)

    return () => {
      cancelled = true
      cancelScheduledFrame()
      invalidateAnchor()
    }
  }, [
    state.isPlaying,
    validation.isValid,
    cancelScheduledFrame,
    invalidateAnchor,
  ])

  const setValue = useCallback(
    (nextValue: number) => {
      invalidateAnchor()
      setState((prev) => setParameterValue(prev, nextValue))
    },
    [invalidateAnchor],
  )

  const stepForward = useCallback(() => {
    invalidateAnchor()
    setState((prev) => stepParameterValue(prev, 1))
  }, [invalidateAnchor])

  const stepBackward = useCallback(() => {
    invalidateAnchor()
    setState((prev) => stepParameterValue(prev, -1))
  }, [invalidateAnchor])

  const setBounds = useCallback(
    (min: number, max: number) => {
      invalidateAnchor()
      setState((prev) => updateParameterBounds(prev, min, max))
    },
    [invalidateAnchor],
  )

  const setStep = useCallback(
    (step: number) => {
      invalidateAnchor()
      setState((prev) => updateParameterStep(prev, step))
    },
    [invalidateAnchor],
  )

  const setSpeed = useCallback(
    (speed: number) => {
      invalidateAnchor()
      setState((prev) => updateParameterSpeed(prev, speed))
    },
    [invalidateAnchor],
  )

  const setDirection = useCallback(
    (direction: ParameterDirection) => {
      invalidateAnchor()
      setState((prev) => updateParameterDirection(prev, direction))
    },
    [invalidateAnchor],
  )

  const toggleDirection = useCallback(() => {
    invalidateAnchor()
    setState((prev) =>
      updateParameterDirection(prev, prev.direction === 1 ? -1 : 1),
    )
  }, [invalidateAnchor])

  const setLoopMode = useCallback(
    (loopMode: ParameterLoopMode) => {
      invalidateAnchor()
      setState((prev) => updateParameterLoopMode(prev, loopMode))
    },
    [invalidateAnchor],
  )

  const play = useCallback(() => {
    invalidateAnchor()
    setState((prev) => startParameterPlayback(prev))
  }, [invalidateAnchor])

  const pause = useCallback(() => {
    cancelScheduledFrame()
    invalidateAnchor()
    setState((prev) => pauseParameterPlayback(prev))
  }, [cancelScheduledFrame, invalidateAnchor])

  const togglePlay = useCallback(() => {
    setState((prev) => {
      if (prev.isPlaying) {
        cancelScheduledFrame()
        invalidateAnchor()
        return pauseParameterPlayback(prev)
      }
      invalidateAnchor()
      return startParameterPlayback(prev)
    })
  }, [cancelScheduledFrame, invalidateAnchor])

  const reset = useCallback(() => {
    cancelScheduledFrame()
    invalidateAnchor()
    setState((prev) => resetParameterState(prev, initialOptionsRef.current))
  }, [cancelScheduledFrame, invalidateAnchor])

  return {
    state,
    validation,
    setValue,
    stepForward,
    stepBackward,
    setBounds,
    setStep,
    setSpeed,
    setDirection,
    toggleDirection,
    setLoopMode,
    play,
    pause,
    togglePlay,
    reset,
  }
}
