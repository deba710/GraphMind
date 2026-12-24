import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import type { ScatterData } from 'plotly.js-dist-min'
import type { PolarResponsePayload } from '../src/services/graphTypes.ts'
import {
  transitionPolarFailure,
  transitionPolarLoading,
  transitionPolarSuccess,
} from '../src/utils/polarState.ts'
import {
  buildPlotlyLayout,
  buildPolarPlotlyTraces,
  computeEmptyGridAxisState,
  computePolarViewportRanges,
} from '../src/utils/plotlyTransform.ts'

const FRONTEND_DIR = path.resolve(import.meta.dirname, '..')
const APP_SRC = fs.readFileSync(path.join(FRONTEND_DIR, 'src', 'App.tsx'), 'utf8')
const WORKSPACE_SRC = fs.readFileSync(
  path.join(FRONTEND_DIR, 'src', 'components', 'layout', 'Workspace.tsx'),
  'utf8',
)
const GRAPH_WORKSPACE_SRC = fs.readFileSync(
  path.join(FRONTEND_DIR, 'src', 'components', 'graph', 'GraphWorkspace.tsx'),
  'utf8',
)
const ANALYSIS_PANEL_SRC = fs.readFileSync(
  path.join(
    FRONTEND_DIR,
    'src',
    'components',
    'analysis',
    'AnalysisPanel.tsx',
  ),
  'utf8',
)

describe('F9.4.3 Polar GraphWorkspace integration contracts', () => {
  it('wires polar state from App through Workspace into GraphWorkspace and AnalysisPanel', () => {
    assert.match(APP_SRC, /polar=\{\{[\s\S]*workspace\.polar\.expression/)
    assert.match(WORKSPACE_SRC, /<GraphWorkspace[\s\S]*polar=\{polar\}/)
    assert.match(WORKSPACE_SRC, /<AnalysisPanel[\s\S]*polar=\{polar\}/)
    assert.match(
      GRAPH_WORKSPACE_SRC,
      /const isPolar = graphMode === 'polar' && Boolean\(polar\)/,
    )
    assert.match(
      GRAPH_WORKSPACE_SRC,
      /const polarData = isPolar \? polarPlotState\?\.data \?\? null : null/,
    )
  })

  it('integrates Polar formatters, staleness, error-retention, and hides Cartesian tabs in AnalysisPanel while preserving Parametric', () => {
    assert.match(ANALYSIS_PANEL_SRC, /formatPolarSummary\(/)
    assert.match(ANALYSIS_PANEL_SRC, /isPolarAnalysisStale\(/)
    assert.match(
      ANALYSIS_PANEL_SRC,
      /polarPlotState\?\.status === 'success' &&[\s\S]*polarPlotState\.data &&[\s\S]*!isPolarStale/,
    )
    assert.match(
      ANALYSIS_PANEL_SRC,
      /polarPlotState\.data[\s\S]*Showing the last successful graph\./,
    )
    assert.match(ANALYSIS_PANEL_SRC, /title="Polar Domain"/)
    assert.match(ANALYSIS_PANEL_SRC, /title="Theta Discontinuities"/)
    // Parametric analysis remains preserved
    assert.match(ANALYSIS_PANEL_SRC, /formatParametricDomains\(/)
    assert.match(ANALYSIS_PANEL_SRC, /!isParametric && nonEmptyEquations\.length > 1/)
  })

  it('selects Polar trace and viewport utilities with equalAspectRatio and preserves Cartesian/Parametric paths', () => {
    assert.match(GRAPH_WORKSPACE_SRC, /buildPolarPlotlyTraces\(polarData\)/)
    assert.match(GRAPH_WORKSPACE_SRC, /computePolarViewportRanges\(polarData\)/)
    assert.match(
      GRAPH_WORKSPACE_SRC,
      /equalAspectRatio:\s*isParametric\s*\|\|\s*isImplicit\s*\|\|\s*isPolar/,
    )
    assert.match(GRAPH_WORKSPACE_SRC, /Polar workspace/)
    // Existing Cartesian and Parametric paths remain preserved
    assert.match(GRAPH_WORKSPACE_SRC, /buildPlotlyTraces\(equations,\s*plotStates\)/)
    assert.match(GRAPH_WORKSPACE_SRC, /buildParametricPlotlyTraces\(parametricData\)/)
    assert.match(GRAPH_WORKSPACE_SRC, /computeParametricViewportRanges\(parametricData\)/)
  })

  it('gates Polar errors and empty-state checks without leaking data across modes', () => {
    assert.match(
      GRAPH_WORKSPACE_SRC,
      /if \(isPolar\) \{\s*const err =\s*polarPlotState\?\.status === 'error'/,
    )
    assert.match(
      GRAPH_WORKSPACE_SRC,
      /isPolar\s*\?\s*Boolean\(polar\?\.thetaValidation\.isValid\)/,
    )
    assert.match(
      GRAPH_WORKSPACE_SRC,
      /isPolar\s*\?\s*Boolean\(polar\?\.expression\.trim\(\)\)/,
    )
  })
})

describe('F9.4.3 Polar GraphWorkspace behavioral integration', () => {
  it('produces theta-ordered traces, discontinuity breaks, removable markers, and equal-aspect layout', () => {
    const response: PolarResponsePayload = {
      success: true,
      r_expression: 'r = 1/cos(theta)',
      adaptive: false,
      total_points: 4,
      coordinates: [
        { theta: 0, r: 1, x: 1, y: 0 },
        { theta: 1.0, r: 1 / Math.cos(1.0), x: 1, y: Math.tan(1.0) },
        { theta: Math.PI / 2, r: null, x: null, y: null },
        { theta: 2.0, r: 1 / Math.cos(2.0), x: 1, y: Math.tan(2.0) },
      ],
      interval: { theta_min: 0, theta_max: Math.PI },
      domain: {
        status: 'success',
        equation: '1/cos(theta)',
        domain: { type: 'all_reals' },
        boundaries: [],
      },
      theta_discontinuities: [
        { theta: Math.PI / 2, kind: 'singularity', source: 'symbolic' },
        {
          theta: 0.25,
          kind: 'removable',
          source: 'limit',
          limit_value: 1 / Math.cos(0.25),
        },
      ],
      theta_discontinuity_analysis: {
        status: 'complete',
        is_complete: true,
        truncated: false,
        failed: false,
        max_candidates: 200,
      },
      sampling_metadata: {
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
      },
    }

    const traces = buildPolarPlotlyTraces(response)
    assert.equal(traces.length, 2)
    const curve = traces[0] as Partial<ScatterData>
    const markers = traces[1] as Partial<ScatterData>
    assert.equal(curve.connectgaps, false)
    assert.equal((curve.x as (number | null)[])[2], null)
    assert.equal((markers.marker as { symbol?: string })?.symbol, 'circle-open')
    assert.equal(markers.showlegend, false)

    const ranges = computePolarViewportRanges(response)
    assert.deepEqual(ranges.xRange, ranges.yRange)

    const layout = buildPlotlyLayout({
      theme: 'light',
      interval: { xMin: 0, xMax: Math.PI },
      xRange: ranges.xRange,
      yRange: ranges.yRange,
      viewOptions: { showGrid: true, showAxes: true, showTicks: true },
      equalAspectRatio: true,
      uiRevision: 'polar:0:3.14159',
    })
    assert.equal(layout.yaxis?.scaleanchor, 'x')
    assert.equal(layout.yaxis?.scaleratio, 1)
    assert.deepEqual(layout.xaxis?.range, ranges.xRange)
    assert.deepEqual(layout.yaxis?.range, ranges.yRange)
  })

  it('uses [-10, 10] empty grid in Polar mode regardless of theta interval and retains data on loading/error', () => {
    const emptyAxis = computeEmptyGridAxisState({
      graphMode: 'polar',
      interval: { xMin: 0, xMax: 2 * Math.PI },
      isIntervalValid: false,
      showAxes: true,
    })
    assert.deepEqual(emptyAxis.xInterval, { xMin: -10, xMax: 10 })
    assert.deepEqual(emptyAxis.xTicks, [-10, -5, 0, 5, 10])
    assert.equal(emptyAxis.xAxisZeroPercent, 50)

    const payload: PolarResponsePayload = {
      success: true,
      r_expression: 'r = 2',
      adaptive: false,
      total_points: 1,
      coordinates: [{ theta: 0, r: 2, x: 2, y: 0 }],
      interval: { theta_min: 0, theta_max: 2 * Math.PI },
      domain: {
        status: 'success',
        equation: '2',
        domain: { type: 'all_reals' },
        boundaries: [],
      },
      theta_discontinuities: [],
      theta_discontinuity_analysis: {
        status: 'complete',
        is_complete: true,
        truncated: false,
        failed: false,
        max_candidates: 200,
      },
      sampling_metadata: {
        sampling_method: 'uniform',
        evaluations_used: 1,
        max_evaluations: 150000,
        max_depth_reached: 0,
        max_depth: 10,
        coordinate_count: 1,
        max_coordinates: 50000,
        is_complete: true,
        budget_exhausted: false,
        evaluation_budget_exhausted: false,
        coordinate_budget_exhausted: false,
        depth_limit_reached: false,
        stop_reasons: [],
      },
    }

    const success = transitionPolarSuccess(payload, 'r = 2', {
      points: 500,
      adaptive: false,
    })
    const loading = transitionPolarLoading(success)
    assert.equal(loading.status, 'loading')
    assert.equal(loading.data, payload)

    const failed = transitionPolarFailure(loading, 'Engine error', true)
    assert.equal(failed.status, 'error')
    assert.equal(failed.data, payload)
    assert.equal(buildPolarPlotlyTraces(failed.data).length, 1)
  })
})
