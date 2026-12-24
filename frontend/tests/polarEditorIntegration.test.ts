import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { validateExpressionSyntax } from '../src/validation/expressionValidator.ts'
import { validateIntervalInputs } from '../src/validation/intervalValidator.ts'

const FRONTEND_DIR = path.resolve(import.meta.dirname, '..')
const WORKSPACE_SRC = fs.readFileSync(
  path.join(FRONTEND_DIR, 'src', 'components', 'layout', 'Workspace.tsx'),
  'utf8',
)
const EQUATION_PANEL_SRC = fs.readFileSync(
  path.join(FRONTEND_DIR, 'src', 'components', 'equation', 'EquationPanel.tsx'),
  'utf8',
)
const POLAR_EDITOR_SRC = fs.readFileSync(
  path.join(FRONTEND_DIR, 'src', 'components', 'equation', 'PolarEditor.tsx'),
  'utf8',
)
const INDEX_CSS = fs.readFileSync(
  path.join(FRONTEND_DIR, 'src', 'index.css'),
  'utf8',
)

describe('F9.5.2 Polar EquationPanel & PolarEditor source contracts', () => {
  it('forwards polar props from Workspace to EquationPanel', () => {
    assert.match(WORKSPACE_SRC, /<EquationPanel[\s\S]*polar=\{polar\}/)
  })

  it('adds Polar as the sixth mode button, excludes Polar from isCartesian, and keeps existing modes intact', () => {
    assert.match(
      EQUATION_PANEL_SRC,
      /onClick=\{\(\) => onChangeGraphMode\('polar'\)\}/,
    )
    assert.match(
      EQUATION_PANEL_SRC,
      /const isCartesian =\s*!isParametric && !isImplicit && !isPiecewise && !isInequality && !isPolar/,
    )
    for (const mode of ['cartesian', 'parametric', 'implicit', 'piecewise', 'inequality']) {
      assert.match(
        EQUATION_PANEL_SRC,
        new RegExp(`onChangeGraphMode\\('${mode}'\\)`),
      )
    }
  })

  it('renders PolarEditor with polar-r-input, r(\\theta) = prefix, syntax-only aria-invalid, and shared alert', () => {
    assert.match(POLAR_EDITOR_SRC, /id="polar-r-input"/)
    assert.match(POLAR_EDITOR_SRC, /tex="r\(\\theta\) ="/)
    assert.match(POLAR_EDITOR_SRC, /placeholder="e\.g\. 2 \+ 2\*cos\(theta\)"/)
    assert.match(POLAR_EDITOR_SRC, /const isSyntaxInvalid = validation\.status === 'invalid'/)
    assert.match(POLAR_EDITOR_SRC, /aria-invalid=\{isSyntaxInvalid\}/)
    assert.match(
      POLAR_EDITOR_SRC,
      /aria-describedby=\{\s*isSyntaxInvalid && validation\.message \? errorId : undefined/,
    )
    // Backend execution errors do not set aria-invalid on the input
    assert.match(
      POLAR_EDITOR_SRC,
      /const plotError =\s*!isSyntaxInvalid && plotState\.status === 'error' \? plotState\.error : null/,
    )
    assert.match(POLAR_EDITOR_SRC, /\{plotError && \(\s*<p className="equation-error" role="alert">/)
  })

  it('wires theta IntervalControls, shared Sampling controls, and onGraphAction submit in EquationPanel', () => {
    assert.match(
      EQUATION_PANEL_SRC,
      /<PolarEditor[\s\S]*onChangeExpression=\{polar\.onChangeExpression\}[\s\S]*onSubmit=\{onGraphAction\}/,
    )
    assert.match(
      EQUATION_PANEL_SRC,
      /isPolar && polar \?[\s\S]*<IntervalControls[\s\S]*minLabel="θ min"[\s\S]*maxLabel="θ max"[\s\S]*onChangeXMin=\{polar\.onUpdateThetaMin\}[\s\S]*onChangeXMax=\{polar\.onUpdateThetaMax\}/,
    )
    assert.match(
      EQUATION_PANEL_SRC,
      /isPolar && polar \?[\s\S]*onUpdateSamplingPoints\(Number\(event\.target\.value\)\)[\s\S]*onToggleAdaptiveSampling/,
    )
    assert.match(
      EQUATION_PANEL_SRC,
      /const canSubmitGraph =\s*isPolar && polar\s*\?\s*polar\.thetaValidation\.isValid && polar\.validation\.status === 'valid'/,
    )
  })

  it('preserves responsive mode-selector grid contract and adds polar-editor CSS rules', () => {
    assert.match(
      INDEX_CSS,
      /\.mode-selector\s*\{[^}]*repeat\(auto-fit,\s*minmax\(84px,\s*1fr\)\)/,
    )
    assert.match(INDEX_CSS, /\.polar-editor \.equation-error/)
    assert.match(INDEX_CSS, /\.polar-editor \.equation-editor-footer/)
  })
})

describe('F9.5.2 Polar editor runtime validation behavior', () => {
  it('validates Polar expressions and theta interval bounds using shared validators', () => {
    assert.equal(
      validateExpressionSyntax('r = 2 + 2*cos(theta)', { variable: 'theta' })
        .status,
      'valid',
    )
    assert.equal(
      validateExpressionSyntax('2theta', { variable: 'theta' }).status,
      'valid',
    )
    const badSyntax = validateExpressionSyntax('2*x', { variable: 'theta' })
    assert.equal(badSyntax.status, 'invalid')
    assert.ok(badSyntax.message)

    const validTheta = validateIntervalInputs('0', String(2 * Math.PI), {
      minLabel: 'theta min',
      maxLabel: 'theta max',
    })
    assert.equal(validTheta.isValid, true)

    const invertedTheta = validateIntervalInputs('6.28', '0', {
      minLabel: 'theta min',
      maxLabel: 'theta max',
    })
    assert.equal(invertedTheta.isValid, false)
    assert.ok(invertedTheta.rangeError)
  })
})
