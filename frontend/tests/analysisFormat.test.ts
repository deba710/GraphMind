import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type {
  DiscontinuityResult,
  DomainResult,
  SerializedDomainSet,
} from '../src/types/analysis.ts'
import {
  formatDiscontinuityAnalysisStatus,
  formatDiscontinuityDetail,
  formatDiscontinuityType,
  formatDomainBoundary,
  formatDomainEndpoint,
  formatDomainResult,
  formatNumericValue,
  formatSerializedDomainSet,
} from '../src/utils/analysisFormat.ts'

describe('analysisFormat helpers', () => {
  it('formats numeric and symbolic domain endpoints', () => {
    assert.equal(formatDomainEndpoint('oo'), '∞')
    assert.equal(formatDomainEndpoint('-oo'), '−∞')
    assert.equal(formatDomainEndpoint('pi/2'), 'pi/2')
    assert.equal(formatDomainEndpoint(-0), '0')
    assert.equal(formatDomainEndpoint(2.5), '2.5')
    assert.equal(formatDomainEndpoint(null), '?')
    assert.equal(formatNumericValue(Number.NaN), 'unavailable')
  })

  it('formats all seven serialized domain variants including recursive union and complement', () => {
    const allReals: SerializedDomainSet = { type: 'all_reals' }
    assert.equal(formatSerializedDomainSet(allReals), 'ℝ (−∞, ∞)')

    const empty: SerializedDomainSet = { type: 'empty' }
    assert.equal(formatSerializedDomainSet(empty), '∅ (empty set)')

    const interval: SerializedDomainSet = {
      type: 'interval',
      start: -1,
      end: 'oo',
      left_included: true,
      right_included: false,
    }
    assert.equal(formatSerializedDomainSet(interval), '[-1, ∞)')

    const union: SerializedDomainSet = {
      type: 'union',
      components: [
        {
          type: 'interval',
          start: 0,
          end: 1,
          left_included: true,
          right_included: false,
        },
        {
          type: 'interval',
          start: 1,
          end: 'oo',
          left_included: false,
          right_included: false,
        },
      ],
    }
    assert.equal(formatSerializedDomainSet(union), '[0, 1) ∪ (1, ∞)')

    const finiteSet: SerializedDomainSet = {
      type: 'finite_set',
      values: [0, 'pi'],
    }
    assert.equal(formatSerializedDomainSet(finiteSet), '{0, pi}')

    const latticeZero: SerializedDomainSet = {
      type: 'integer_lattice',
      offset: '0',
      step: '2*pi',
    }
    assert.equal(formatSerializedDomainSet(latticeZero), '{ 2*pi·k | k ∈ ℤ }')

    const complement: SerializedDomainSet = {
      type: 'complement',
      base: { type: 'all_reals' },
      excluded: {
        type: 'union',
        components: [
          { type: 'integer_lattice', offset: 'pi/2', step: '2*pi' },
          { type: 'integer_lattice', offset: '3*pi/2', step: '2*pi' },
        ],
      },
    }
    assert.equal(
      formatSerializedDomainSet(complement),
      'ℝ (−∞, ∞) \\ ({ pi/2 + 2*pi·k | k ∈ ℤ } ∪ { 3*pi/2 + 2*pi·k | k ∈ ℤ })',
    )
  })

  it('formats unresolved domain results and boundary inclusion states', () => {
    const unresolved: DomainResult = {
      status: 'unresolved',
      equation: 'tan(x + cos(x))',
      domain: null,
      boundaries: [],
      reason: 'Could not determine continuous domain',
    }
    assert.deepEqual(formatDomainResult(unresolved), {
      summary: 'Unresolved domain',
      isUnresolved: true,
      reason: 'Could not determine continuous domain',
    })

    assert.deepEqual(formatDomainBoundary({ value: 0, included: true }), {
      label: '0',
      inclusionLabel: 'included',
      isUnresolved: false,
    })
    assert.deepEqual(
      formatDomainBoundary({
        value: 'sqrt(2)',
        included: null,
        status: 'unresolved',
      }),
      {
        label: 'sqrt(2)',
        inclusionLabel: 'unresolved',
        isUnresolved: true,
      },
    )
  })

  it('formats discontinuity types, details, and completeness metadata', () => {
    assert.equal(formatDiscontinuityType('vertical_asymptote'), 'Vertical asymptote')
    assert.equal(formatDiscontinuityType('removable'), 'Removable discontinuity')
    assert.equal(formatDiscontinuityType('jump_discontinuity'), 'Jump discontinuity')
    assert.equal(formatDiscontinuityType('unknown'), 'Uncertain / oscillatory')

    const removable: DiscontinuityResult = {
      x: 1,
      type: 'removable',
      limit_value: 2,
      missing_point: [1, 2],
    }
    assert.deepEqual(formatDiscontinuityDetail(removable), {
      xLabel: 'x = 1',
      typeLabel: 'Removable discontinuity',
      detail: 'limit = 2',
    })

    const asymptote: DiscontinuityResult = {
      x: 0,
      type: 'vertical_asymptote',
    }
    assert.deepEqual(formatDiscontinuityDetail(asymptote), {
      xLabel: 'x = 0',
      typeLabel: 'Vertical asymptote',
      detail: 'asymptotic divergence',
    })

    assert.deepEqual(
      formatDiscontinuityAnalysisStatus({
        status: 'truncated',
        is_complete: false,
        truncated: true,
        failed: false,
        max_candidates: 2000,
        reason: 'Too many periodic poles',
      }),
      {
        label: 'Truncated (max 2000 candidates)',
        isComplete: false,
        reason: 'Too many periodic poles',
      },
    )
  })
})
