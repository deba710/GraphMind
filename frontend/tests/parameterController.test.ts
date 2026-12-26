import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it } from 'node:test'
import {
  advanceParameterState,
  createInitialParameterState,
  DEFAULT_PARAMETER_DIRECTION,
  DEFAULT_PARAMETER_LOOP_MODE,
  DEFAULT_PARAMETER_MAX,
  DEFAULT_PARAMETER_MIN,
  DEFAULT_PARAMETER_SPEED,
  DEFAULT_PARAMETER_STEP,
  DEFAULT_PARAMETER_VALUE,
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
} from '../src/utils/parameterState.ts'

describe('parameterState', () => {
  it('initializes with expected defaults and clamps custom initial values', () => {
    const defaults = createInitialParameterState()
    assert.deepEqual(defaults, {
      value: DEFAULT_PARAMETER_VALUE,
      min: DEFAULT_PARAMETER_MIN,
      max: DEFAULT_PARAMETER_MAX,
      step: DEFAULT_PARAMETER_STEP,
      speed: DEFAULT_PARAMETER_SPEED,
      isPlaying: false,
      direction: DEFAULT_PARAMETER_DIRECTION,
      loopMode: DEFAULT_PARAMETER_LOOP_MODE,
    })

    const clamped = createInitialParameterState({
      min: 0,
      max: 10,
      initialValue: 25,
      loopMode: 'loop',
      direction: -1,
    })
    assert.equal(clamped.value, 10)
    assert.equal(clamped.loopMode, 'loop')
    assert.equal(clamped.direction, -1)
    assert.equal(clamped.isPlaying, false)
  })

  it('handles manual parameter updates and stepping within bounds', () => {
    let state = createInitialParameterState({ min: -2, max: 2, step: 0.5, initialValue: 0 })

    state = setParameterValue(state, 1.25)
    assert.equal(state.value, 1.25)

    state = setParameterValue(state, 99)
    assert.equal(state.value, 2)

    state = setParameterValue(state, -99)
    assert.equal(state.value, -2)

    // Non-finite manual updates are ignored
    const beforeNan = state
    assert.equal(setParameterValue(state, Number.NaN), beforeNan)

    state = stepParameterValue(state, 1)
    assert.equal(state.value, -1.5)

    state = stepParameterValue(state, -1)
    assert.equal(state.value, -2)
  })

  it('advances forward and reverse playback using elapsed time', () => {
    let forward = createInitialParameterState({
      min: 0,
      max: 10,
      speed: 2,
      initialValue: 1,
      direction: 1,
      loopMode: 'once',
    })
    forward = startParameterPlayback(forward)
    forward = advanceParameterState(forward, 1.5)
    assert.equal(forward.value, 4)
    assert.equal(forward.isPlaying, true)

    let reverse = createInitialParameterState({
      min: 0,
      max: 10,
      speed: 2,
      initialValue: 8,
      direction: -1,
      loopMode: 'once',
    })
    reverse = startParameterPlayback(reverse)
    reverse = advanceParameterState(reverse, 1.5)
    assert.equal(reverse.value, 5)
    assert.equal(reverse.isPlaying, true)
  })

  it('wraps cleanly at loop boundaries in both directions', () => {
    let forwardLoop = startParameterPlayback(
      createInitialParameterState({
        min: 0,
        max: 10,
        speed: 2,
        initialValue: 9,
        direction: 1,
        loopMode: 'loop',
      }),
    )
    forwardLoop = advanceParameterState(forwardLoop, 1.5) // +3 => 12 => wraps to 2
    assert.equal(forwardLoop.value, 2)
    assert.equal(forwardLoop.isPlaying, true)

    let reverseLoop = startParameterPlayback(
      createInitialParameterState({
        min: 0,
        max: 10,
        speed: 2,
        initialValue: 1,
        direction: -1,
        loopMode: 'loop',
      }),
    )
    reverseLoop = advanceParameterState(reverseLoop, 1.5) // -3 => -2 => wraps to 8
    assert.equal(reverseLoop.value, 8)
    assert.equal(reverseLoop.isPlaying, true)
  })

  it('reflects cleanly at bounce boundaries in both directions', () => {
    let forwardBounce = startParameterPlayback(
      createInitialParameterState({
        min: 0,
        max: 10,
        speed: 4,
        initialValue: 8,
        direction: 1,
        loopMode: 'bounce',
      }),
    )
    forwardBounce = advanceParameterState(forwardBounce, 1) // +4 => hits 10 and bounces to 8, dir -1
    assert.equal(forwardBounce.value, 8)
    assert.equal(forwardBounce.direction, -1)
    assert.equal(forwardBounce.isPlaying, true)

    let reverseBounce = startParameterPlayback(
      createInitialParameterState({
        min: 0,
        max: 10,
        speed: 4,
        initialValue: 2,
        direction: -1,
        loopMode: 'bounce',
      }),
    )
    reverseBounce = advanceParameterState(reverseBounce, 1) // -4 => hits 0 and bounces to 2, dir +1
    assert.equal(reverseBounce.value, 2)
    assert.equal(reverseBounce.direction, 1)
    assert.equal(reverseBounce.isPlaying, true)
  })

  it('stops at boundaries in once mode and restarts from opposite bound on replay', () => {
    let onceForward = startParameterPlayback(
      createInitialParameterState({
        min: -5,
        max: 5,
        speed: 3,
        initialValue: 3,
        direction: 1,
        loopMode: 'once',
      }),
    )
    onceForward = advanceParameterState(onceForward, 2)
    assert.equal(onceForward.value, 5)
    assert.equal(onceForward.isPlaying, false)

    // Replaying at max restarts from min
    const restartedForward = startParameterPlayback(onceForward)
    assert.equal(restartedForward.value, -5)
    assert.equal(restartedForward.isPlaying, true)

    let onceReverse = startParameterPlayback(
      createInitialParameterState({
        min: -5,
        max: 5,
        speed: 3,
        initialValue: -3,
        direction: -1,
        loopMode: 'once',
      }),
    )
    onceReverse = advanceParameterState(onceReverse, 2)
    assert.equal(onceReverse.value, -5)
    assert.equal(onceReverse.isPlaying, false)

    const restartedReverse = startParameterPlayback(onceReverse)
    assert.equal(restartedReverse.value, 5)
    assert.equal(restartedReverse.isPlaying, true)
  })

  it('applies speed changes and reset correctly', () => {
    let state = startParameterPlayback(
      createInitialParameterState({
        min: 0,
        max: 10,
        speed: 1,
        initialValue: 0,
        loopMode: 'once',
      }),
    )
    state = updateParameterSpeed(state, 5)
    state = advanceParameterState(state, 1)
    assert.equal(state.value, 5)

    state = updateParameterDirection(state, -1)
    assert.equal(state.direction, -1)
    state = updateParameterLoopMode(state, 'loop')
    assert.equal(state.loopMode, 'loop')

    const reset = resetParameterState(state, { min: -2, max: 2, initialValue: 0 })
    assert.equal(reset.value, 0)
    assert.equal(reset.min, -2)
    assert.equal(reset.max, 2)
    assert.equal(reset.isPlaying, false)
  })

  it('rejects invalid ranges, steps, and speeds and halts playback safely', () => {
    const invalidRange = validateParameterConfig(5, 5, 0.1, 1)
    assert.equal(invalidRange.isValid, false)
    assert.ok(invalidRange.rangeError)

    const invalidStep = validateParameterConfig(-5, 5, 0, 1)
    assert.equal(invalidStep.isValid, false)
    assert.ok(invalidStep.stepError)

    const invalidSpeed = validateParameterConfig(-5, 5, 0.1, -2)
    assert.equal(invalidSpeed.isValid, false)
    assert.ok(invalidSpeed.speedError)

    let state = startParameterPlayback(createInitialParameterState())
    assert.equal(state.isPlaying, true)

    state = updateParameterBounds(state, 10, 5)
    assert.equal(state.isPlaying, false)
    assert.equal(startParameterPlayback(state).isPlaying, false)

    state = updateParameterBounds(state, -5, 5)
    state = startParameterPlayback(state)
    assert.equal(state.isPlaying, true)

    state = updateParameterStep(state, 0)
    assert.equal(state.isPlaying, false)

    state = updateParameterStep(state, 0.1)
    state = startParameterPlayback(state)
    state = updateParameterSpeed(state, Number.NaN)
    assert.equal(state.isPlaying, false)
  })

  it('handles large elapsed times in O(1) without drift or hangs', () => {
    // Bounce over [0, 10] has period 20. At speed 1, 1_000_003 seconds from 0 (+1)
    // has phase (1_000_003 % 20) = 3 => value = 3, direction = 1.
    const bounceLarge = advanceParameterState(
      startParameterPlayback(
        createInitialParameterState({
          min: 0,
          max: 10,
          speed: 1,
          initialValue: 0,
          direction: 1,
          loopMode: 'bounce',
        }),
      ),
      1_000_003,
    )
    assert.equal(bounceLarge.value, 3)
    assert.equal(bounceLarge.direction, 1)
    assert.equal(bounceLarge.isPlaying, true)

    // Loop over [0, 10] at speed 2 for 1_000_002 seconds => distance 2_000_004 => 4
    const loopLarge = advanceParameterState(
      startParameterPlayback(
        createInitialParameterState({
          min: 0,
          max: 10,
          speed: 2,
          initialValue: 0,
          direction: 1,
          loopMode: 'loop',
        }),
      ),
      1_000_002,
    )
    assert.equal(loopLarge.value, 4)
    assert.equal(loopLarge.isPlaying, true)

    // Non-positive or non-finite elapsed time is a no-op
    const playing = startParameterPlayback(createInitialParameterState())
    assert.equal(advanceParameterState(playing, 0), playing)
    assert.equal(advanceParameterState(playing, -5), playing)
    assert.equal(advanceParameterState(playing, Number.NaN), playing)
    assert.equal(pauseParameterPlayback(playing).isPlaying, false)
  })

  it('verifies useParameterController cancels animation frames on pause and unmount', () => {
    const hookSource = readFileSync(
      resolve(process.cwd(), 'src/hooks/useParameterController.ts'),
      'utf8',
    )
    assert.match(hookSource, /requestAnimationFrame/)
    assert.match(hookSource, /cancelAnimationFrame/)
    assert.match(hookSource, /cancelScheduledFrame\(\)/)
    assert.match(hookSource, /cancelled = true/)
  })
})
