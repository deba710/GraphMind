import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it } from 'node:test'
import type { ExplicitSurface3DResponse } from '../src/services/surface3dTypes.ts'
import { formatSurface3DSummary } from '../src/utils/analysisFormat.ts'

function makeSurface3D(
  overrides?: Partial<ExplicitSurface3DResponse>,
): ExplicitSurface3DResponse {
  return {
    schema_version: '1.0',
    success: true,
    coordinate_system: 'z_up_right_handed',
    expression: 'z = x^2 + y^2',
    normalized_expression: 'x**2 + y**2',
    bounds: {
      x_min: -5,
      x_max: 5,
      y_min: -5,
      y_max: 5,
      z_min: 0,
      z_max: 50,
    },
    nx: 61,
    ny: 61,
    x_values: [-5, 0, 5],
    y_values: [-5, 0, 5],
    z_grid: [
      [50, 25, 50],
      [25, 0, 25],
      [50, 25, 50],
    ],
    metadata: {
      method: 'uniform_grid',
      evaluations_used: 3721,
      max_evaluations: 100_000,
      finite_points: 3721,
      null_points: 0,
      is_complete: true,
      budget_exhausted: false,
      stop_reasons: [],
    },
    ...overrides,
  }
}

describe('F10.3.4.4 3D workspace integration', () => {
  it('formats complete, all-null, and Float32-masked surface summaries accurately', () => {
    const complete = formatSurface3DSummary(makeSurface3D())
    assert.equal(complete.expression, 'z = x^2 + y^2')
    assert.equal(complete.normalizedExpression, 'x**2 + y**2')
    assert.equal(complete.xRangeLabel, '[-5, 5]')
    assert.equal(complete.yRangeLabel, '[-5, 5]')
    assert.equal(complete.zRangeLabel, '[0, 50]')
    assert.equal(complete.gridLabel, '61 × 61')
    assert.equal(complete.finitePoints, 3721)
    assert.equal(complete.nullPoints, 0)
    assert.equal(complete.totalPoints, 3721)
    assert.equal(complete.isComplete, true)
    assert.equal(complete.statusLabel, 'Complete')

    const allNull = formatSurface3DSummary(
      makeSurface3D({
        bounds: {
          x_min: -1,
          x_max: 1,
          y_min: -1,
          y_max: 1,
          z_min: null,
          z_max: null,
        },
        nx: 3,
        ny: 3,
        metadata: {
          method: 'uniform_grid',
          evaluations_used: 9,
          max_evaluations: 100_000,
          finite_points: 0,
          null_points: 9,
          is_complete: true,
          budget_exhausted: false,
          stop_reasons: [],
        },
      }),
    )
    assert.equal(allNull.zRangeLabel, 'All undefined')
    assert.equal(allNull.finitePoints, 0)
    assert.equal(allNull.nullPoints, 9)

    const masked = formatSurface3DSummary(
      makeSurface3D({
        metadata: {
          method: 'uniform_grid',
          evaluations_used: 9,
          max_evaluations: 100_000,
          finite_points: 5,
          null_points: 4,
          is_complete: false,
          budget_exhausted: false,
          stop_reasons: ['float32_out_of_range_masked_to_null'],
        },
      }),
    )
    assert.equal(masked.isComplete, false)
    assert.equal(masked.statusLabel, 'Masked for Float32 range')
    assert.deepEqual(masked.stopReasons, [
      'float32_out_of_range_masked_to_null',
    ])
  })

  it('wires surface3d through App, Workspace, EquationPanel, GraphWorkspace, and AnalysisPanel', () => {
    const appSrc = readFileSync(
      resolve(process.cwd(), 'src/App.tsx'),
      'utf8',
    )
    assert.match(appSrc, /surface3d=\{/)

    const eqSrc = readFileSync(
      resolve(process.cwd(), 'src/components/equation/EquationPanel.tsx'),
      'utf8',
    )
    assert.match(eqSrc, /onChangeGraphMode\('surface3d'\)/)
    assert.match(eqSrc, /<Surface3DEditor/)

    const gwSrc = readFileSync(
      resolve(process.cwd(), 'src/components/graph/GraphWorkspace.tsx'),
      'utf8',
    )
    assert.match(gwSrc, /lazy\(\(\) => import\('\.\/Surface3DCanvas'\)\)/)
    assert.match(gwSrc, /data-plot-engine="three"/)
    assert.match(gwSrc, /<Surface3DCanvas/)

    const apSrc = readFileSync(
      resolve(process.cwd(), 'src/components/analysis/AnalysisPanel.tsx'),
      'utf8',
    )
    assert.match(apSrc, /formatSurface3DSummary/)
    assert.match(apSrc, /isSurface3DAnalysisStale/)
  })
})
