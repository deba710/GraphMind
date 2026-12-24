import { AlertCircle, Check, HelpCircle, Loader2 } from 'lucide-react'
import { useState } from 'react'
import type {
  ExpressionValidationResult,
  PolarPlotState,
} from '../../types/workspace'
import { MathText } from '../common/MathText'

interface PolarEditorProps {
  expression: string
  validation: ExpressionValidationResult
  plotState: PolarPlotState
  onChangeExpression: (value: string) => void
  onSubmit: () => void
}

export function PolarEditor({
  expression,
  validation,
  plotState,
  onChangeExpression,
  onSubmit,
}: PolarEditorProps) {
  const [showSyntaxGuide, setShowSyntaxGuide] = useState(false)

  const isSyntaxInvalid = validation.status === 'invalid'
  const isLoading = !isSyntaxInvalid && plotState.status === 'loading'
  const isSyntaxValid = validation.status === 'valid' && !isLoading
  const plotError =
    !isSyntaxInvalid && plotState.status === 'error' ? plotState.error : null
  const errorId = 'polar-r-error'

  return (
    <div className="equation-editor polar-editor">
      <div className="equation-list">
        <div className="equation-item">
          <div
            className={`equation-input-wrap ${isSyntaxInvalid ? 'equation-input-wrap--invalid' : ''} ${isSyntaxValid ? 'equation-input-wrap--syntax-ok' : ''}`}
          >
            <label className="equation-field-label" htmlFor="polar-r-input">
              <span className="sr-only">Polar r(theta) expression</span>
              <span className="equation-prefix" aria-hidden="true">
                <MathText tex="r(\theta) =" />
              </span>
            </label>
            <input
              id="polar-r-input"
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
              placeholder="e.g. 2 + 2*cos(theta)"
              aria-label="Polar r(theta) expression"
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
                title="Evaluating polar curve"
                aria-label="Evaluating polar curve"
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
      </div>

      {plotError && (
        <p className="equation-error" role="alert">
          {plotError}
        </p>
      )}

      <div className="equation-editor-footer">
        <button
          type="button"
          className="syntax-guide-toggle"
          aria-expanded={showSyntaxGuide}
          onClick={() => setShowSyntaxGuide((prev) => !prev)}
        >
          <HelpCircle size={13} />
          <span>Syntax</span>
        </button>
      </div>

      {showSyntaxGuide && (
        <div
          className="syntax-guide"
          role="region"
          aria-label="Supported polar expression syntax"
        >
          <p className="syntax-guide-row">
            <strong>Variable &amp; constants:</strong> <code>theta</code>,{' '}
            <code>pi</code>, <code>e</code>
          </p>
          <p className="syntax-guide-row">
            <strong>Operators:</strong> <code>+</code> <code>-</code>{' '}
            <code>*</code> <code>/</code> <code>^</code> <code>**</code>{' '}
            <code>%</code>
          </p>
          <p className="syntax-guide-row">
            <strong>Functions:</strong> <code>sin</code>, <code>cos</code>,{' '}
            <code>tan</code>, <code>exp</code>, <code>log</code>,{' '}
            <code>sqrt</code>, <code>abs</code>
          </p>
          <p className="syntax-guide-row">
            <strong>Implicit &amp; prefixes:</strong> <code>2theta</code>,{' '}
            <code>2(theta+1)</code>, <code>r =</code>, <code>r(theta) =</code>
          </p>
        </div>
      )}
    </div>
  )
}
