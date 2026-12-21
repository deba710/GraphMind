import { AlertCircle, Check, HelpCircle, Loader2 } from 'lucide-react'
import { useState } from 'react'
import type {
  ExpressionValidationResult,
  ImplicitPlotState,
} from '../../types/workspace'
import { MathText } from '../common/MathText'

interface ImplicitEditorProps {
  expression: string
  validation: ExpressionValidationResult
  plotState: ImplicitPlotState
  onChangeExpression: (value: string) => void
  onSubmit: () => void
}

export function ImplicitEditor({
  expression,
  validation,
  plotState,
  onChangeExpression,
  onSubmit,
}: ImplicitEditorProps) {
  const [showSyntaxGuide, setShowSyntaxGuide] = useState(false)

  const isLoading = plotState.status === 'loading'
  const isSyntaxInvalid = validation.status === 'invalid'
  const isSyntaxValid = validation.status === 'valid' && !isLoading
  const executionError =
    plotState.status === 'error' && plotState.error ? plotState.error : null
  const inputId = 'implicit-expression-input'
  const errorId = `${inputId}-error`

  return (
    <section
      className="equation-section"
      aria-labelledby="implicit-equations-heading"
    >
      <div className="section-title-row">
        <div className="section-title-with-help">
          <h2 id="implicit-equations-heading">Implicit equation</h2>
          <button
            type="button"
            className={`icon-action-button help-toggle-button ${showSyntaxGuide ? 'help-toggle-button--active' : ''}`}
            onClick={() => setShowSyntaxGuide((prev) => !prev)}
            aria-expanded={showSyntaxGuide}
            aria-controls="implicit-syntax-guide"
            aria-label="Toggle implicit syntax guide"
            title="Implicit syntax examples"
          >
            <HelpCircle size={13} />
          </button>
        </div>
      </div>

      {showSyntaxGuide && (
        <div id="implicit-syntax-guide" className="syntax-guide">
          <p className="syntax-guide-title">Supported implicit forms</p>
          <ul>
            <li>
              <code>x^2 + y^2 = 25</code> or <code>x^2 + y^2 - 25</code>
            </li>
            <li>
              <code>xy = 1</code>, <code>3xy + x^2 = y^2</code>
            </li>
            <li>
              <code>x^3 + y^3 = 3xy</code>, <code>sin(x*y) = cos(x+y)</code>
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
              <span className="sr-only">Implicit equation F(x, y) = 0</span>
              <span className="equation-prefix" aria-hidden="true">
                <MathText tex="F(x,y)" />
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
              placeholder="e.g. x^2 + y^2 = 25"
              aria-label="Implicit equation"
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
                title="Evaluating implicit curve"
                aria-label="Evaluating implicit curve"
              >
                <Loader2 size={13} className="spin-icon" />
              </span>
            )}

            {isSyntaxValid && (
              <span
                className="equation-status-icon equation-status-icon--ok"
                title="Syntax check passed"
                aria-hidden="true"
              >
                <Check size={13} />
              </span>
            )}

            {isSyntaxInvalid && (
              <span
                className="equation-status-icon equation-status-icon--error"
                title={validation.message ?? 'Invalid syntax'}
                aria-hidden="true"
              >
                <AlertCircle size={13} />
              </span>
            )}
          </div>

          {isSyntaxInvalid && validation.message && (
            <p id={errorId} className="equation-error" role="alert">
              {validation.message}
            </p>
          )}
        </div>

        {executionError && (
          <p className="equation-error" role="alert">
            {executionError}
          </p>
        )}
      </div>
    </section>
  )
}
