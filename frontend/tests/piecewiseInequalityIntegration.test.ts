import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import type {
  InequalityResponsePayload,
  PiecewiseResponsePayload,
} from '../src/services/graphTypes.ts'
import type {
  InequalityPlotState,
  PiecewisePlotState,
} from '../src/types/workspace.ts'
import {
  formatInequalitySummary,
  formatPiecewiseSummary,
} from '../src/utils/analysisFormat.ts'
import {
  isInequalityAnalysisStale,
  transitionInequalityFailure,
} from '../src/utils/inequalityState.ts'
import {
  isPiecewiseAnalysisStale,
  transitionPiecewiseFailure,
} from '../src/utils/piecewiseState.ts'
import {
  areFiniteOrderedBounds,
  buildInequalityPlotlyTraces,
  buildPiecewiseDiscontinuityShapes,
  buildPiecewisePlotlyTraces,
  computeEmptyGridAxisState,
  computeInequalityViewportRanges,
  computePiecewiseViewportRanges,
} from '../src/utils/plotlyTransform.ts'

const FRONTEND_DIR = path.resolve(import.meta.dirname, '..')
const WORKSPACE_SRC = fs.readFileSync(
  path.join(FRONTEND_DIR, 'src', 'components', 'layout', 'Workspace.tsx'),
  'utf8',
)
const GRAPH_WORKSPACE_SRC = fs.readFileSync(
  path.join(FRONTEND_DIR, 'src', 'components', 'graph', 'GraphWorkspace.tsx'),
  'utf8',
)
const ANALYSIS_PANEL_SRC = fs.readFileSync(
  path.join(FRONTEND_DIR, 'src', 'components', 'analysis', 'AnalysisPanel.tsx'),
  'utf8',
)

describe('F8.6.3 Stage 3 GraphWorkspace & AnalysisPanel integration contracts', () => {
  it('forwards piecewise, inequality, and interval props through Workspace to GraphWorkspace and AnalysisPanel', () => {
    assert.match(WORKSPACE_SRC, /<GraphWorkspace[\s\S]*piecewise=\{piecewise\}[\s\S]*inequality=\{inequality\}/)
    assert.match(WORKSPACE_SRC, /<AnalysisPanel[\s\S]*piecewise=\{piecewise\}[\s\S]*inequality=\{inequality\}[\s\S]*interval=\{displayInterval\}/)
  })

  it('integrates piecewise and inequality transforms and enforces equalAspectRatio only for 2D/compound inequalities', () => {
    assert.match(GRAPH_WORKSPACE_SRC, /buildPiecewisePlotlyTraces\(piecewiseData\)/)
    assert.match(GRAPH_WORKSPACE_SRC, /buildPiecewiseDiscontinuityShapes\(piecewiseData\)/)
    assert.match(GRAPH_WORKSPACE_SRC, /computePiecewiseViewportRanges\(piecewiseData\)/)
    assert.match(GRAPH_WORKSPACE_SRC, /buildInequalityPlotlyTraces\(inequalityData\)/)
    assert.match(GRAPH_WORKSPACE_SRC, /computeInequalityViewportRanges\(inequalityData\)/)

    // Aspect ratio rule: explicit_1d must NOT force equalAspectRatio
    assert.match(
      GRAPH_WORKSPACE_SRC,
      /inequalityData\?\.kind === 'implicit_2d' \|\|[\s\S]*inequalityData\?\.kind === 'compound'/,
    )
    assert.doesNotMatch(
      GRAPH_WORKSPACE_SRC,
      /equalAspectRatio:\s*isParametric\s*\|\|\s*isImplicit\s*\|\|\s*isInequality\b/,
    )
    assert.match(GRAPH_WORKSPACE_SRC, /computeEmptyGridAxisState\(/)
    assert.match(
      GRAPH_WORKSPACE_SRC,
      /isInequality\s*\?\s*Boolean\(\s*inequality\s*&&\s*areFiniteOrderedBounds\(\s*inequality\.bounds\.xMin,\s*inequality\.bounds\.xMax,\s*\)/,
    )
    assert.match(
      GRAPH_WORKSPACE_SRC,
      /b\.expression\.trim\(\)\s*&&\s*b\.condition\.trim\(\)/,
    )
  })

  it('integrates stale checks, formatters, and incomplete/no-grid warnings in AnalysisPanel', () => {
    assert.match(ANALYSIS_PANEL_SRC, /isPiecewiseAnalysisStale\(/)
    assert.match(ANALYSIS_PANEL_SRC, /isInequalityAnalysisStale\(/)
    assert.match(ANALYSIS_PANEL_SRC, /formatPiecewiseSummary\(/)
    assert.match(ANALYSIS_PANEL_SRC, /formatInequalitySummary\(/)
    assert.match(ANALYSIS_PANEL_SRC, /Unavailable \(not plotted\)/)
    // Error-state contract: gate active data on status === 'success' & !stale,
    // and label retained graphs explicitly as last successful
    assert.match(
      ANALYSIS_PANEL_SRC,
      /piecewisePlotState\?\.status === 'success' &&[\s\S]*piecewisePlotState\.data &&[\s\S]*!isPiecewiseStale/,
    )
    assert.match(
      ANALYSIS_PANEL_SRC,
      /inequalityPlotState\?\.status === 'success' &&[\s\S]*inequalityPlotState\.data &&[\s\S]*!isInequalityStale/,
    )
    assert.match(
      ANALYSIS_PANEL_SRC,
      /piecewisePlotState\.data[\s\S]*Showing the last successful graph\./,
    )
    assert.match(
      ANALYSIS_PANEL_SRC,
      /inequalityPlotState\.data[\s\S]*Showing the last successful graph\./,
    )
  })
})

describe('Stage 3 end-to-end transform and analysis behavior', () => {
  it('produces piecewise traces, shapes, viewport ranges, and incomplete summary for exhausted budgets', () => {
    const response: PiecewiseResponsePayload = {
      success: true,
      interval: { x_min: -5, x_max: 5 },
      pieces: [
        {
          expression: '1/x',
          condition: 'x < 1',
          clipped_interval: {
            start: -5,
            end: 1,
            left_included: false,
            right_included: false,
          },
          coordinates: [
            { x: -5, y: -0.2 },
            { x: 0, y: null },
            { x: 0.5, y: 2 },
          ],
          endpoints: [{ x: 1, y: 1, included: false, kind: 'open' }],
          unrepresented_endpoints: [{ boundary: 'end', x: 1 }],
          discontinuities: [{ x: 0, type: 'vertical_asymptote' }],
          is_complete: false,
        },
      ],
      total_points: 3,
      metadata: {
        is_complete: false,
        piece_count: 1,
        point_budget_exhausted: true,
        max_total_points: 3,
      },
    }

    const traces = buildPiecewisePlotlyTraces(response)
    const shapes = buildPiecewiseDiscontinuityShapes(response)
    const ranges = computePiecewiseViewportRanges(response)
    const summary = formatPiecewiseSummary(response)

    assert.equal(traces.length, 2)
    assert.equal(shapes.length, 1)
    assert.deepEqual(ranges.xRange, [-5, 5])
    assert.equal(summary.isComplete, false)
    assert.equal(summary.pointBudgetExhausted, true)
    assert.equal(summary.totalUnrepresentedEndpoints, 1)

    const plotState: PiecewisePlotState = {
      status: 'success',
      data: response,
      error: null,
      retryable: false,
      plottedPieces: [{ expression: '1/x', condition: 'x < 1' }],
      plottedInterval: { xMin: -5, xMax: 5 },
      plottedSampling: { points: 500, adaptive: false },
    }
    assert.equal(
      isPiecewiseAnalysisStale({
        plotState,
        pieces: [{ expression: '1/x', condition: 'x < 1' }],
        interval: { xMin: -5, xMax: 5 },
        sampling: { points: 500, adaptive: false },
      }),
      false,
    )
    assert.equal(
      isPiecewiseAnalysisStale({
        plotState,
        pieces: [{ expression: '1/x', condition: 'x < 2' }],
        interval: { xMin: -5, xMax: 5 },
        sampling: { points: 500, adaptive: false },
      }),
      true,
    )
  })

  it('produces inequality traces, viewport ranges, and incomplete summary when region_grid is null', () => {
    const response: InequalityResponsePayload = {
      success: true,
      expressions: ['y > x^2'],
      kind: 'explicit_1d',
      bounds: { x_min: -4, x_max: 4, y_min: -1, y_max: 10 },
      resolution: 120,
      strict: true,
      region_grid: null,
      boundaries: [
        {
          expression: 'y > x^2',
          boundary_kind: 'zero_level',
          strict: true,
          included: false,
          polylines: [[[-2, 4], [0, 0], [2, 4]]],
        },
      ],
      domain_exclusions: [],
      explicit_branches: [
        {
          coordinates: [
            { x: -2, y: 4 },
            { x: 0, y: 0 },
            { x: 2, y: 4 },
          ],
          strict: true,
          shade_direction: 'above',
        },
      ],
      metadata: {
        is_complete: false,
        budget_exhausted: true,
        evaluations_used: 250000,
        max_evaluations: 250000,
        rejected_candidates: 0,
        uncertain_boundaries: 1,
        uncertain_domain_boundaries: 0,
        stop_reasons: ['evaluation_budget_exhausted'],
      },
    }

    const traces = buildInequalityPlotlyTraces(response)
    const ranges = computeInequalityViewportRanges(response)
    const summary = formatInequalitySummary(response)

    assert.equal(traces.length, 1)
    assert.deepEqual(ranges, { xRange: [-4, 4], yRange: [-1, 10] })
    assert.equal(summary.hasRegionGrid, false)
    assert.equal(summary.isComplete, false)
    assert.equal(summary.uncertainBoundaries, 1)
    assert.equal(summary.statusLabel, 'Budget limit reached')

    const plotState: InequalityPlotState = {
      status: 'success',
      data: response,
      error: null,
      retryable: false,
      plottedExpressions: ['y > x^2'],
      plottedBounds: { xMin: -4, xMax: 4, yMin: -1, yMax: 10 },
      plottedResolution: 120,
    }
    assert.equal(
      isInequalityAnalysisStale({
        plotState,
        expressions: ['y > x^2'],
        bounds: { xMin: -4, xMax: 4, yMin: -1, yMax: 10 },
        resolution: 120,
      }),
      false,
    )
    assert.equal(
      isInequalityAnalysisStale({
        plotState,
        expressions: ['y > x^2'],
        bounds: { xMin: -4, xMax: 4, yMin: -1, yMax: 10 },
        resolution: 160,
      }),
      true,
    )
  })

  it('computes mode-specific empty-state X bounds, ticks, and zero-axis alignment', () => {
    // Inequality validates inequalityBounds independently of isIntervalValid:
    // valid inequality bounds still apply even when isIntervalValid is false
    const ineqValidWithFalseFlag = computeEmptyGridAxisState({
      graphMode: 'inequality',
      interval: { xMin: 5, xMax: 5 },
      isIntervalValid: false,
      inequalityBounds: { xMin: -2, xMax: 6 },
      showAxes: true,
    })
    assert.deepEqual(ineqValidWithFalseFlag.xInterval, { xMin: -2, xMax: 6 })
    assert.deepEqual(ineqValidWithFalseFlag.xTicks, [-2, 0, 2, 4, 6])
    assert.equal(ineqValidWithFalseFlag.xAxisZeroPercent, 25)
    assert.equal(ineqValidWithFalseFlag.xAxisVisible, true)

    // Invalid inequality bounds fall back safely even when isIntervalValid is true
    const invalidIneqAxis = computeEmptyGridAxisState({
      graphMode: 'inequality',
      interval: { xMin: -10, xMax: 10 },
      isIntervalValid: true,
      inequalityBounds: { xMin: 4, xMax: 4 },
      showAxes: true,
    })
    assert.deepEqual(invalidIneqAxis.xTicks, [-10, -5, 0, 5, 10])
    assert.equal(invalidIneqAxis.xAxisZeroPercent, 50)
    assert.equal(invalidIneqAxis.xAxisVisible, true)
    assert.equal(areFiniteOrderedBounds(-2, 6), true)
    assert.equal(areFiniteOrderedBounds(4, 4), false)
    assert.equal(areFiniteOrderedBounds(Number.NaN, 5), false)

    // Piecewise uses displayed X interval
    const pwAxis = computeEmptyGridAxisState({
      graphMode: 'piecewise',
      interval: { xMin: 2, xMax: 10 },
      isIntervalValid: true,
      showAxes: true,
    })
    assert.deepEqual(pwAxis.xInterval, { xMin: 2, xMax: 10 })
    assert.deepEqual(pwAxis.xTicks, [2, 4, 6, 8, 10])
    assert.equal(pwAxis.xAxisZeroPercent, 0)
    assert.equal(pwAxis.xAxisVisible, false)

    // Parametric retains [-10, 10] even if interval is invalid
    const paramAxis = computeEmptyGridAxisState({
      graphMode: 'parametric',
      interval: { xMin: 5, xMax: 5 },
      isIntervalValid: false,
      showAxes: true,
    })
    assert.deepEqual(paramAxis.xInterval, { xMin: -10, xMax: 10 })
    assert.deepEqual(paramAxis.xTicks, [-10, -5, 0, 5, 10])
    assert.equal(paramAxis.xAxisZeroPercent, 50)
    assert.equal(paramAxis.xAxisVisible, true)

    // Cartesian and Implicit retain existing interval behavior
    const cartAxis = computeEmptyGridAxisState({
      graphMode: 'cartesian',
      interval: { xMin: -8, xMax: 0 },
      isIntervalValid: true,
      showAxes: true,
    })
    assert.deepEqual(cartAxis.xTicks, [-8, -6, -4, -2, 0])
    assert.equal(cartAxis.xAxisZeroPercent, 100)
    assert.equal(cartAxis.xAxisVisible, true)

    const implicitAxis = computeEmptyGridAxisState({
      graphMode: 'implicit',
      interval: { xMin: -4, xMax: 4 },
      isIntervalValid: true,
      showAxes: false,
    })
    assert.deepEqual(implicitAxis.xTicks, [-4, -2, 0, 2, 4])
    assert.equal(implicitAxis.xAxisZeroPercent, 50)
    assert.equal(implicitAxis.xAxisVisible, false)
  })

  it('retains last successful data on failure in state transitions while marking status as error', () => {
    const pwPrev: PiecewisePlotState = {
      status: 'success',
      data: {
        success: true,
        interval: { x_min: -5, x_max: 5 },
        pieces: [],
        total_points: 0,
        metadata: {
          is_complete: true,
          piece_count: 0,
          point_budget_exhausted: false,
          max_total_points: 50000,
        },
      },
      error: null,
      retryable: false,
      plottedPieces: [{ expression: 'x', condition: 'x >= 0' }],
      plottedInterval: { xMin: -5, xMax: 5 },
      plottedSampling: { points: 500, adaptive: false },
    }
    const pwFailed = transitionPiecewiseFailure(pwPrev, 'Network error', true)
    assert.equal(pwFailed.status, 'error')
    assert.equal(pwFailed.data, pwPrev.data)
    assert.equal(pwFailed.plottedPieces, pwPrev.plottedPieces)
    assert.equal(pwFailed.error, 'Network error')
    assert.equal(pwFailed.retryable, true)

    const ineqPrev: InequalityPlotState = {
      status: 'success',
      data: {
        success: true,
        expressions: ['y > x'],
        kind: 'explicit_1d',
        bounds: { x_min: -5, x_max: 5, y_min: -5, y_max: 5 },
        resolution: 120,
        strict: true,
        region_grid: null,
        boundaries: [],
        domain_exclusions: [],
        explicit_branches: [],
        metadata: {
          is_complete: true,
          budget_exhausted: false,
          evaluations_used: 100,
          max_evaluations: 250000,
          rejected_candidates: 0,
          uncertain_boundaries: 0,
          uncertain_domain_boundaries: 0,
          stop_reasons: [],
        },
      },
      error: null,
      retryable: false,
      plottedExpressions: ['y > x'],
      plottedBounds: { xMin: -5, xMax: 5, yMin: -5, yMax: 5 },
      plottedResolution: 120,
    }
    const ineqFailed = transitionInequalityFailure(ineqPrev, 'Timeout', true)
    assert.equal(ineqFailed.status, 'error')
    assert.equal(ineqFailed.data, ineqPrev.data)
    assert.equal(ineqFailed.plottedExpressions, ineqPrev.plottedExpressions)
    assert.equal(ineqFailed.error, 'Timeout')
    assert.equal(ineqFailed.retryable, true)
  })
})
