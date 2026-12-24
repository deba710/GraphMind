import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type {
  InequalityResponsePayload,
  ParametricDiscontinuity,
  ParametricDomainResult,
  ParametricResponsePayload,
  ParametricSamplingMetadata,
  PiecewiseResponsePayload,
  PolarResponsePayload,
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
  formatInequalitySummary,
  formatNumericValue,
  formatParametricCoordinateSummary,
  formatParametricDiscontinuity,
  formatParametricDiscontinuityComponent,
  formatParametricDiscontinuityKind,
  formatPiecewiseSummary,
  formatPolarDiscontinuity,
  formatPolarDiscontinuityKind,
  formatPolarSummary,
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

describe('piecewise and inequality analysisFormat helpers', () => {
  it('formats complete piecewise responses and budget-exhausted responses with unrepresented endpoints', () => {
    const complete: PiecewiseResponsePayload = {
      success: true,
      interval: { x_min: -4, x_max: 5 },
      pieces: [
        {
          expression: 'x^2',
          condition: 'x < 0',
          clipped_interval: {
            start: -4,
            end: 0,
            left_included: false,
            right_included: false,
          },
          coordinates: [
            { x: -4, y: 16 },
            { x: 0, y: 0 },
          ],
          endpoints: [{ x: 0, y: 0, included: false, kind: 'open' }],
          unrepresented_endpoints: [],
          discontinuities: [],
          is_complete: true,
        },
        {
          expression: '5',
          condition: 'x > 10',
          clipped_interval: null,
          coordinates: [],
          endpoints: [],
          discontinuities: [],
          is_complete: true,
        },
      ],
      total_points: 2,
      metadata: {
        is_complete: true,
        piece_count: 2,
        point_budget_exhausted: false,
        max_total_points: 50000,
      },
    }

    const ok = formatPiecewiseSummary(complete)
    assert.equal(ok.isComplete, true)
    assert.equal(ok.statusLabel, 'Complete')
    assert.equal(ok.intervalLabel, '[-4, 5]')
    assert.equal(ok.pieceCount, 2)
    assert.equal(ok.branches[0].clippedLabel, '(-4, 0)')
    assert.equal(ok.branches[0].endpoints[0].kindLabel, 'Open')
    assert.equal(ok.branches[1].clippedLabel, 'Outside viewport')

    const exhausted: PiecewiseResponsePayload = {
      ...complete,
      pieces: [
        {
          ...complete.pieces[0],
          unrepresented_endpoints: [{ boundary: 'end', x: 0 }],
          is_complete: false,
        },
      ],
      metadata: {
        is_complete: false,
        piece_count: 1,
        point_budget_exhausted: true,
        max_total_points: 10,
      },
    }
    const partial = formatPiecewiseSummary(exhausted)
    assert.equal(partial.isComplete, false)
    assert.equal(partial.pointBudgetExhausted, true)
    assert.equal(partial.statusLabel, 'Point budget exhausted')
    assert.equal(partial.totalUnrepresentedEndpoints, 1)
    assert.deepEqual(partial.branches[0].unrepresentedEndpoints, [
      { boundary: 'end', xLabel: 'x = 0' },
    ])

    const missing = formatPiecewiseSummary(null)
    assert.equal(missing.isComplete, false)
    assert.equal(missing.statusLabel, 'Not reported')
    assert.equal(missing.intervalLabel, 'Unavailable')
  })

  it('formats complete, mixed-strictness, domain-exclusion, region_grid: null, and uncertain inequality results', () => {
    const complete: InequalityResponsePayload = {
      success: true,
      expressions: ['y > x^2', 'y <= 2*x + 1'],
      kind: 'compound',
      bounds: { x_min: -3, x_max: 4, y_min: -1, y_max: 9 },
      resolution: 120,
      strict: null,
      region_grid: {
        x: [-1, 1],
        y: [0, 4],
        mask: [
          [0, 1],
          [1, 0],
        ],
      },
      boundaries: [
        {
          expression: 'y > x^2',
          boundary_kind: 'zero_level',
          strict: true,
          included: false,
          polylines: [[[-1, 1], [1, 1]]],
        },
        {
          expression: 'y <= 2*x + 1',
          boundary_kind: 'zero_level',
          strict: false,
          included: true,
          polylines: [[[0, 1], [2, 5]]],
        },
      ],
      domain_exclusions: [
        {
          expression: 'x - 1 = 0',
          boundary_kind: 'domain_exclusion',
          kind: 'pole',
          included: false,
          strict: true,
          polylines: [[[1, -1], [1, 9]]],
        },
      ],
      explicit_branches: null,
      metadata: {
        is_complete: true,
        budget_exhausted: false,
        evaluations_used: 15000,
        max_evaluations: 250000,
        rejected_candidates: 1,
        uncertain_boundaries: 0,
        uncertain_domain_boundaries: 0,
        stop_reasons: [],
      },
    }

    const ok = formatInequalitySummary(complete)
    assert.equal(ok.isComplete, true)
    assert.equal(ok.statusLabel, 'Complete')
    assert.equal(ok.kindLabel, 'Compound (AND)')
    assert.equal(ok.strictnessLabel, 'Mixed (strict & inclusive)')
    assert.equal(ok.resolutionLabel, '120 × 120')
    assert.equal(ok.hasRegionGrid, true)
    assert.equal(ok.exclusionCount, 1)
    assert.equal(ok.exclusions[0].kindLabel, 'Pole')

    const noGrid: InequalityResponsePayload = {
      ...complete,
      region_grid: null,
      metadata: {
        ...complete.metadata,
        is_complete: false,
        budget_exhausted: true,
        stop_reasons: ['evaluation_budget_exhausted'],
      },
    }
    const exhausted = formatInequalitySummary(noGrid)
    assert.equal(exhausted.isComplete, false)
    assert.equal(exhausted.hasRegionGrid, false)
    assert.equal(exhausted.statusLabel, 'Budget limit reached')
    assert.deepEqual(exhausted.stopReasons, ['Evaluation budget exhausted'])

    const uncertain: InequalityResponsePayload = {
      ...complete,
      metadata: {
        ...complete.metadata,
        is_complete: false,
        uncertain_domain_boundaries: 2,
      },
    }
    const uncSummary = formatInequalitySummary(uncertain)
    assert.equal(uncSummary.isComplete, false)
    assert.equal(uncSummary.statusLabel, 'Uncertain boundaries')

    const missing = formatInequalitySummary(undefined)
    assert.equal(missing.isComplete, false)
    assert.equal(missing.statusLabel, 'Not reported')
    assert.equal(missing.boundsLabel, 'Unavailable')
  })
})

describe('polar analysisFormat helpers', () => {
  it('formats all five polar discontinuity kinds, limit values, and brackets', () => {
    assert.equal(formatPolarDiscontinuityKind('singularity'), 'Singularity')
    assert.equal(
      formatPolarDiscontinuityKind('jump_discontinuity'),
      'Jump discontinuity',
    )
    assert.equal(formatPolarDiscontinuityKind('removable'), 'Removable')
    assert.equal(
      formatPolarDiscontinuityKind('excluded_boundary'),
      'Excluded boundary',
    )
    assert.equal(formatPolarDiscontinuityKind('uncertain'), 'Uncertain')
    assert.equal(
      formatPolarDiscontinuityKind('other'),
      'Unknown discontinuity',
    )

    const removable = formatPolarDiscontinuity({
      theta: 0,
      kind: 'removable',
      source: 'limit',
      limit_value: 1,
    })
    assert.equal(removable.thetaLabel, 'θ = 0')
    assert.equal(removable.kindLabel, 'Removable')
    assert.equal(removable.limitLabel, 'r → 1')
    assert.equal(removable.bracketLabel, null)

    const uncertain = formatPolarDiscontinuity({
      theta: 1.57,
      kind: 'uncertain',
      source: 'numerical',
      bracket: [1.56, 1.58],
    })
    assert.equal(uncertain.bracketLabel, '[1.56, 1.58]')
  })

  it('formats complete, incomplete/truncated, budget-exhausted, and missing-metadata polar responses', () => {
    const complete: PolarResponsePayload = {
      success: true,
      r_expression: 'r = 1/cos(theta)',
      adaptive: true,
      total_points: 3,
      coordinates: [
        { theta: 0, r: 1, x: 1, y: 0 },
        { theta: Math.PI / 2, r: null, x: null, y: null },
        { theta: Math.PI, r: -1, x: -1, y: 0 },
      ],
      interval: { theta_min: 0, theta_max: Math.PI },
      domain: {
        status: 'success',
        equation: '1/cos(theta)',
        domain: {
          type: 'interval',
          start: 0,
          end: 3.14159,
          left_included: true,
          right_included: true,
        },
        boundaries: [],
      },
      theta_discontinuities: [
        { theta: Math.PI / 2, kind: 'singularity', source: 'symbolic' },
      ],
      theta_discontinuity_analysis: {
        status: 'complete',
        is_complete: true,
        truncated: false,
        failed: false,
        max_candidates: 200,
      },
      sampling_metadata: {
        sampling_method: 'adaptive',
        evaluations_used: 120,
        max_evaluations: 150000,
        max_depth_reached: 4,
        max_depth: 10,
        coordinate_count: 3,
        max_coordinates: 50000,
        is_complete: true,
        budget_exhausted: false,
        evaluation_budget_exhausted: false,
        coordinate_budget_exhausted: false,
        depth_limit_reached: false,
        stop_reasons: [],
      },
    }

    const ok = formatPolarSummary(complete)
    assert.equal(ok.isComplete, true)
    assert.equal(ok.rExpression, 'r = 1/cos(theta)')
    assert.equal(ok.discontinuityCount, 1)
    assert.equal(ok.definedCount, 2)
    assert.equal(ok.undefinedCount, 1)
    assert.equal(ok.rRangeLabel, '-1 to 1')
    assert.equal(ok.sampling.methodLabel, 'Adaptive')
    assert.equal(ok.sampling.budgetExhausted, false)

    const truncatedAndBudget: PolarResponsePayload = {
      ...complete,
      coordinates: [{ theta: 0, r: null, x: null, y: null }],
      total_points: 1,
      theta_discontinuity_analysis: {
        status: 'truncated',
        is_complete: false,
        truncated: true,
        failed: false,
        max_candidates: 200,
        reason: 'Candidate limit reached',
      },
      sampling_metadata: {
        ...complete.sampling_metadata,
        is_complete: false,
        budget_exhausted: true,
        evaluation_budget_exhausted: true,
        stop_reasons: ['evaluation_budget_exhausted'],
      },
    }

    const partial = formatPolarSummary(truncatedAndBudget)
    assert.equal(partial.isComplete, false)
    assert.equal(partial.completeness.isComplete, false)
    assert.equal(partial.completeness.label, 'Truncated (max 200 candidates)')
    assert.equal(partial.completeness.reason, 'Candidate limit reached')
    assert.equal(partial.sampling.budgetExhausted, true)
    assert.deepEqual(partial.sampling.stopReasons, ['Evaluation budget exhausted'])
    assert.equal(partial.rRangeLabel, 'No finite samples')

    const missing = formatPolarSummary(null)
    assert.equal(missing.isComplete, false)
    assert.equal(missing.rExpression, 'Unavailable')
    assert.equal(missing.thetaIntervalLabel, 'Unavailable')
    assert.equal(missing.completeness.isComplete, false)
    assert.equal(missing.sampling.isComplete, false)
  })
})
