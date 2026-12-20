import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'

const FRONTEND_DIR = path.resolve(import.meta.dirname, '..')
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
const USE_PARAMETRIC_PLOT_SRC = fs.readFileSync(
  path.join(FRONTEND_DIR, 'src', 'hooks', 'useParametricPlot.ts'),
  'utf8',
)

describe('F5.7.4.4 GraphWorkspace & AnalysisPanel integration contracts', () => {
  it('GraphWorkspace uses dedicated parametric trace/viewport utilities and equalAspectRatio without Cartesian discontinuity shapes', () => {
    assert.match(GRAPH_WORKSPACE_SRC, /buildParametricPlotlyTraces\(/)
    assert.match(GRAPH_WORKSPACE_SRC, /computeParametricViewportRanges\(/)
    assert.match(GRAPH_WORKSPACE_SRC, /equalAspectRatio:\s*isParametric/)
    assert.match(
      GRAPH_WORKSPACE_SRC,
      /isParametric\s*\?\s*\[\]\s*:\s*buildDiscontinuityShapes\(equations,\s*plotStates\)/,
    )
    assert.match(
      GRAPH_WORKSPACE_SRC,
      /xRange:\s*isParametric\s*\?\s*defaultXRange\s*:\s*undefined/,
    )
    assert.match(
      GRAPH_WORKSPACE_SRC,
      /uiRevision\s*=\s*isParametric\s*\?\s*`parametric:/,
    )
    assert.match(
      GRAPH_WORKSPACE_SRC,
      /emptyGridInterval\s*=\s*isParametric\s*\?\s*\{\s*xMin:\s*-10,\s*xMax:\s*10\s*\}\s*:\s*interval/,
    )
    // Cartesian path remains preserved
    assert.match(GRAPH_WORKSPACE_SRC, /buildPlotlyTraces\(equations,\s*plotStates\)/)
    assert.match(GRAPH_WORKSPACE_SRC, /computeInitialYRange\(visibleResponses\)/)
  })

  it('AnalysisPanel uses all four parametric formatters, checks interval/adaptive staleness, and hides Cartesian-only tabs/limits', () => {
    assert.match(ANALYSIS_PANEL_SRC, /formatParametricDomains\(/)
    assert.match(ANALYSIS_PANEL_SRC, /formatParametricDiscontinuity\(/)
    assert.match(ANALYSIS_PANEL_SRC, /formatParametricSamplingMetadata\(/)
    assert.match(ANALYSIS_PANEL_SRC, /formatParametricCoordinateSummary\(/)
    assert.match(ANALYSIS_PANEL_SRC, /!isParametric && nonEmptyEquations\.length > 1/)
    assert.match(ANALYSIS_PANEL_SRC, /isParametricAnalysisStale\(/)
    assert.match(ANALYSIS_PANEL_SRC, /Showing the last successful graph\./)
    assert.match(USE_PARAMETRIC_PLOT_SRC, /transitionParametricFailure\(/)
    assert.match(USE_PARAMETRIC_PLOT_SRC, /transitionParametricSuccess\(/)
    assert.match(USE_PARAMETRIC_PLOT_SRC, /INITIAL_PARAMETRIC_PLOT_STATE/)
    // Cartesian analysis branch remains preserved
    assert.match(ANALYSIS_PANEL_SRC, /formatDomainResult\(activeData\.domain\)/)
    assert.match(ANALYSIS_PANEL_SRC, /title="Limits"/)
  })
})
