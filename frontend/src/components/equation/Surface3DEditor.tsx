import { AlertCircle, Check, HelpCircle, Loader2 } from 'lucide-react'
import { useState } from 'react'
import type {
  ExpressionValidationResult,
  Surface3DPlotState,
} from '../../types/workspace'
import { MathText } from '../common/MathText'

interface Surface3DEditorProps {
  expression: string
  validation: ExpressionValidationResult
  plotState: Surface3DPlotState
  onChangeExpression: (value: string) => void
  onSubmit: () => void
}

export function Surface3DEditor({
  expression,
  validation,
  plotState,
  onChangeExpression,
  onSubmit,
}: Surface3DEditorProps) {
  const [showSyntaxGuide, setShowSyntaxGuide] = useState(false)

  const isLoading = plotState.status === 'loading'
  const isSyntaxInvalid = validation.status === 'invalid'
  const isSyntaxValid = validation.status === 'valid' && !isLoading
  const executionError =
    plotState.status === 'error' && plotState.error ? plotState.error : null
  const inputId = 'surface3d-expression-input'
  const errorId = `${inputId}-error`

  return (
    <section
      className="equation-section"
      aria-labelledby="surface3d-equations-heading"
    >
      <div className="section-title-row">
        <div className="section-title-with-help">
          <h2 id="surface3d-equations-heading">3D surface</h2>
          <button
            type="button"
            className={`icon-action-button help-toggle-button ${showSyntaxGuide ? 'help-toggle-button--active' : ''}`}
            onClick={() => setShowSyntaxGuide((prev) => !prev)}
            aria-expanded={showSyntaxGuide}
            aria-controls="surface3d-syntax-guide"
            aria-label="Toggle 3D surface syntax guide"
            title="3D surface syntax examples"
          >
            <HelpCircle size={13} />
          </button>
        </div>
      </div>

      {showSyntaxGuide && (
        <div id="surface3d-syntax-guide" className="syntax-guide">
          <p className="syntax-guide-title">Supported 3D explicit forms</p>
          <ul>
            <li>
              <code>z = x^2 + y^2</code> or <code>x^2 + y^2</code>
            </li>
            <li>
              <code>f(x, y) = sin(x) * cos(y)</code>
            </li>
            <li>
              <code>exp(-(x^2 + y^2) / 4)</code>,{' '}
              <code>sqrt(abs(x^2 - y^2))</code>
            </li>
            <li>
              Variables <code>x</code>, <code>y</code> and{' '}
              <code>sin, cos, tan, exp, log, sqrt, abs</code>
            </li>
          </ul>
        </div>
      )}

      <div className="equation-list">
        <div className="equation-item">
          <div
            className={`equation-input-wrap ${isSyntaxInvalid ? 'equation-input-wrap--invalid' : ''} ${isSyntaxValid ? 'equation-input-wrap--syntax-ok' : ''}`}
          >
            <label className="equation-field-label" htmlFor={inputId}>
              <span className="sr-only">3D surface equation z = f(x, y)</span>
              <span className="equation-prefix" aria-hidden="true">
                <MathText tex="z(x,y)" />
              </span>
            </label>
            <input
              id={inputId}
              className="equation-input"
              type="text"
              value={expression}
              onChange={(event) => onChangeExpression(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  onSubmit()
                }
              }}
              placeholder="e.g. z = x^2 + y^2"
              aria-label="3D surface equation"
              aria-invalid={isSyntaxInvalid}
              aria-describedby={
                isSyntaxInvalid && validation.message ? errorId : undefined
              }
              spellCheck={false}
              autoComplete="off"
              autoCapitalize="off"
            />

            {isLoading && (
              <span
                className="equation-status-icon equation-status-icon--ok"
                title="Evaluating 3D surface"
                aria-label="Evaluating 3D surface"
              >
                <Loader2 size={13} className="spin-icon" />
              </span>
            )}

            {isSyntaxValid && !executionError && (
              <span
                className="equation-status-icon equation-status-icon--ok"
                title="Syntax valid"
                aria-label="Syntax valid"
              >
                <Check size={13} />
              </span>
            )}

            {isSyntaxInvalid && (
              <span
                className="equation-status-icon equation-status-icon--error"
                title={validation.message ?? 'Invalid 3D syntax'}
                aria-label="Invalid 3D syntax"
              >
                <AlertCircle size={13} />
              </span>
            )}
          </div>

          {isSyntaxInvalid && validation.message && (
            <p id={errorId} className="equation-error" role="alert">
              <AlertCircle size={12} />
              <span>{validation.message}</span>
            </p>
          )}

          {!isSyntaxInvalid && executionError && (
            <p className="equation-error" role="alert">
              <AlertCircle size={12} />
              <span>{executionError}</span>
            </p>
          )}
        </div>
      </div>
    </section>
  )
}
