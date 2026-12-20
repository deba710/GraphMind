import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type {
  ParametricDiscontinuity,
  ParametricDomainResult,
  ParametricResponsePayload,
  ParametricSamplingMetadata,
} from '../src/services/graphTypes.ts'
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
  formatParametricCoordinateSummary,
  formatParametricDiscontinuity,
  formatParametricDiscontinuityComponent,
  formatParametricDiscontinuityKind,
  formatParametricDomains,
  formatParametricSamplingMetadata,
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

describe('parametric analysisFormat helpers', () => {
  it('formats shared, x-component, and y-component parameter domains with t= boundaries and unresolved states', () => {
    const domain: ParametricDomainResult = {
      x_component_domain: {
        status: 'success',
        equation: 'sqrt(t)',
        domain: {
          type: 'interval',
          start: 0,
          end: 'oo',
          left_included: true,
          right_included: false,
        },
        boundaries: [{ value: 0, included: true }],
      },
      y_component_domain: {
        status: 'success',
        equation: '1/(t - 1)',
        domain: {
          type: 'complement',
          base: { type: 'all_reals' },
          excluded: { type: 'finite_set', values: [1] },
        },
        boundaries: [{ value: 1, included: false }],
      },
      shared_parameter_domain: {
        status: 'unresolved',
        equation: 'x(t)=sqrt(t), y(t)=1/(t - 1)',
        domain: null,
        boundaries: [
          { value: 0, included: null, status: 'unresolved' },
        ],
        reason: 'Symbolic intersection could not be simplified',
      },
    }

    const formatted = formatParametricDomains(domain)
    assert.equal(formatted.xComponent.summary, '[0, ∞)')
    assert.equal(formatted.xComponent.isUnresolved, false)
    assert.deepEqual(formatted.xComponent.boundaries, [
      {
        label: '0',
        tLabel: 't = 0',
        inclusionLabel: 'included',
        isUnresolved: false,
      },
    ])

    assert.equal(formatted.yComponent.summary, 'ℝ (−∞, ∞) \\ {1}')
    assert.deepEqual(formatted.yComponent.boundaries, [
      {
        label: '1',
        tLabel: 't = 1',
        inclusionLabel: 'excluded',
        isUnresolved: false,
      },
    ])

    assert.equal(formatted.shared.summary, 'Unresolved domain')
    assert.equal(formatted.shared.isUnresolved, true)
    assert.equal(
      formatted.shared.reason,
      'Symbolic intersection could not be simplified',
    )
    assert.equal(formatted.shared.boundaries[0].tLabel, 't = 0')
    assert.equal(formatted.shared.boundaries[0].inclusionLabel, 'unresolved')

    const missing = formatParametricDomains(null)
    assert.equal(missing.shared.summary, 'No domain data')
    assert.equal(missing.shared.isUnresolved, true)
    assert.deepEqual(missing.xComponent.boundaries, [])
  })

  it('formats parametric discontinuity kinds, components, brackets, and non-finite t safely', () => {
    assert.equal(formatParametricDiscontinuityKind('singularity'), 'Singularity')
    assert.equal(
      formatParametricDiscontinuityKind('excluded_boundary'),
      'Excluded boundary',
    )
    assert.equal(formatParametricDiscontinuityKind('uncertain'), 'Uncertain')

    assert.equal(formatParametricDiscontinuityComponent('x'), 'x(t)')
    assert.equal(formatParametricDiscontinuityComponent('y'), 'y(t)')
    assert.equal(formatParametricDiscontinuityComponent('both'), 'x(t) & y(t)')

    const validUncertain: ParametricDiscontinuity = {
      t: 0,
      component: 'both',
      kind: 'uncertain',
      source: 'numerical_bracket',
      bracket: [-0.05, 0.05],
    }
    assert.deepEqual(formatParametricDiscontinuity(validUncertain), {
      tLabel: 't = 0',
      kindLabel: 'Uncertain',
      componentLabel: 'x(t) & y(t)',
      source: 'numerical_bracket',
      bracketLabel: '[-0.05, 0.05]',
    })

    // Inverted or non-finite brackets and non-finite t are handled safely
    const invalidBracket: ParametricDiscontinuity = {
      t: Number.NaN,
      component: 'x',
      kind: 'singularity',
      source: 'denominator_root',
      bracket: [1, -1],
    }
    assert.deepEqual(formatParametricDiscontinuity(invalidBracket), {
      tLabel: 't = unavailable',
      kindLabel: 'Singularity',
      componentLabel: 'x(t)',
      source: 'denominator_root',
      bracketLabel: null,
    })

    const nonFiniteBracket: ParametricDiscontinuity = {
      t: 1,
      component: 'y',
      kind: 'excluded_boundary',
      source: 'domain_boundary',
      bracket: [0, Number.POSITIVE_INFINITY],
    }
    assert.equal(
      formatParametricDiscontinuity(nonFiniteBracket).bracketLabel,
      null,
    )
  })

  it('formats parametric sampling metadata, stop reasons, and missing metadata', () => {
    const uniformComplete: ParametricSamplingMetadata = {
      sampling_method: 'uniform',
      evaluations_used: 500,
      max_evaluations: 150000,
      max_depth_reached: 0,
      max_depth: 10,
      coordinate_count: 500,
      max_coordinates: 50000,
      is_complete: true,
      budget_exhausted: false,
      evaluation_budget_exhausted: false,
      coordinate_budget_exhausted: false,
      depth_limit_reached: false,
      stop_reasons: [],
    }
    assert.deepEqual(formatParametricSamplingMetadata(uniformComplete), {
      methodLabel: 'Uniform',
      evaluationsLabel: '500 / 150000',
      coordinatesLabel: '500 / 50000',
      depthLabel: '0 / 10',
      isComplete: true,
      completenessLabel: 'Complete',
      budgetExhausted: false,
      stopReasons: [],
    })

    const adaptiveExhausted: ParametricSamplingMetadata = {
      sampling_method: 'adaptive',
      evaluations_used: 150000,
      max_evaluations: 150000,
      max_depth_reached: 10,
      max_depth: 10,
      coordinate_count: 50000,
      max_coordinates: 50000,
      is_complete: false,
      budget_exhausted: true,
      evaluation_budget_exhausted: true,
      coordinate_budget_exhausted: true,
      depth_limit_reached: true,
      stop_reasons: [
        'evaluation_budget_exhausted',
        'coordinate_budget_exhausted',
        'depth_limit_reached',
        'custom_solver_limit',
      ],
    }
    assert.deepEqual(formatParametricSamplingMetadata(adaptiveExhausted), {
      methodLabel: 'Adaptive',
      evaluationsLabel: '150000 / 150000',
      coordinatesLabel: '50000 / 50000',
      depthLabel: '10 / 10',
      isComplete: false,
      completenessLabel: 'Incomplete',
      budgetExhausted: true,
      stopReasons: [
        'Evaluation budget exhausted',
        'Coordinate budget exhausted',
        'Maximum recursion depth reached',
        'Custom solver limit',
      ],
    })

    assert.deepEqual(formatParametricSamplingMetadata(null), {
      methodLabel: 'Unavailable',
      evaluationsLabel: 'unavailable',
      coordinatesLabel: 'unavailable',
      depthLabel: 'unavailable',
      isComplete: false,
      completenessLabel: 'Not reported',
      budgetExhausted: false,
      stopReasons: [],
    })
  })

  it('formats parametric coordinate summaries for mixed, all-null, empty, and invalid-interval cases', () => {
    const baseMeta: ParametricSamplingMetadata = {
      sampling_method: 'uniform',
      evaluations_used: 4,
      max_evaluations: 150000,
      max_depth_reached: 0,
      max_depth: 10,
      coordinate_count: 4,
      max_coordinates: 50000,
      is_complete: true,
      budget_exhausted: false,
      evaluation_budget_exhausted: false,
      coordinate_budget_exhausted: false,
      depth_limit_reached: false,
      stop_reasons: [],
    }
    const baseDomain: ParametricDomainResult = {
      x_component_domain: {
        status: 'success',
        equation: '1/t',
        domain: { type: 'all_reals' },
        boundaries: [],
      },
      y_component_domain: {
        status: 'success',
        equation: 't',
        domain: { type: 'all_reals' },
        boundaries: [],
      },
      shared_parameter_domain: {
        status: 'success',
        equation: 'x(t)=1/t, y(t)=t',
        domain: { type: 'all_reals' },
        boundaries: [],
      },
    }

    const mixed: ParametricResponsePayload = {
      success: true,
      x_expression: '1/t',
      y_expression: 't',
      adaptive: false,
      total_points: 4,
      coordinates: [
        { t: -1, x: -1, y: -1 },
        { t: 0, x: null, y: 0 },
        { t: 0.5, x: Number.NaN, y: 0.5 },
        { t: 1, x: 1, y: 1 },
      ],
      interval: { t_min: -1, t_max: 1 },
      domain: baseDomain,
      t_discontinuities: [],
      t_discontinuity_analysis: {
        status: 'complete',
        is_complete: true,
        truncated: false,
        failed: false,
        max_candidates: 2000,
      },
      sampling_metadata: baseMeta,
    }

    assert.deepEqual(formatParametricCoordinateSummary(mixed), {
      totalPoints: 4,
      tIntervalLabel: '[-1, 1]',
      definedCount: 2,
      undefinedCount: 2,
      xRangeLabel: '-1 to 1',
      yRangeLabel: '-1 to 1',
    })

    const allNull: ParametricResponsePayload = {
      ...mixed,
      total_points: 2,
      coordinates: [
        { t: -1, x: null, y: null },
        { t: 1, x: Number.NaN, y: null },
      ],
    }
    assert.deepEqual(formatParametricCoordinateSummary(allNull), {
      totalPoints: 2,
      tIntervalLabel: '[-1, 1]',
      definedCount: 0,
      undefinedCount: 2,
      xRangeLabel: 'No finite samples',
      yRangeLabel: 'No finite samples',
    })

    const emptyInvalidInterval: ParametricResponsePayload = {
      ...mixed,
      total_points: 0,
      coordinates: [],
      interval: { t_min: Number.NaN, t_max: 1 },
    }
    assert.deepEqual(formatParametricCoordinateSummary(emptyInvalidInterval), {
      totalPoints: 0,
      tIntervalLabel: 'Unavailable',
      definedCount: 0,
      undefinedCount: 0,
      xRangeLabel: 'No finite samples',
      yRangeLabel: 'No finite samples',
    })

    const reversedInterval: ParametricResponsePayload = {
      ...mixed,
      interval: { t_min: 5, t_max: -5 },
    }
    assert.equal(
      formatParametricCoordinateSummary(reversedInterval).tIntervalLabel,
      'Unavailable',
    )

    const equalEndpointsInterval: ParametricResponsePayload = {
      ...mixed,
      interval: { t_min: 2, t_max: 2 },
    }
    assert.equal(
      formatParametricCoordinateSummary(equalEndpointsInterval).tIntervalLabel,
      'Unavailable',
    )
  })
})
