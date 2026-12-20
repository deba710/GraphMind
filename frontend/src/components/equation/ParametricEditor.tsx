import { AlertCircle, Check, HelpCircle, Loader2 } from 'lucide-react'
import { useState } from 'react'
import type {
  ExpressionValidationResult,
  ParametricPlotState,
} from '../../types/workspace'
import { MathText } from '../common/MathText'

interface ParametricEditorProps {
  xExpression: string
  yExpression: string
  xValidation: ExpressionValidationResult
  yValidation: ExpressionValidationResult
  plotState: ParametricPlotState
  onChangeXExpression: (value: string) => void
  onChangeYExpression: (value: string) => void
  onSubmit: () => void
}

interface ParametricFieldProps {
  id: string
  label: string
  prefixTex: string
  placeholder: string
  value: string
  validation: ExpressionValidationResult
  isLoading: boolean
  onChange: (value: string) => void
  onSubmit: () => void
}

function ParametricField({
  id,
  label,
  prefixTex,
  placeholder,
  value,
  validation,
  isLoading,
  onChange,
  onSubmit,
}: ParametricFieldProps) {
  const isSyntaxInvalid = validation.status === 'invalid'
  const isSyntaxValid = validation.status === 'valid' && !isLoading
  const errorId = `${id}-error`

  return (
    <div className="equation-item">
      <div
        className={`equation-input-wrap ${isSyntaxInvalid ? 'equation-input-wrap--invalid' : ''} ${isSyntaxValid ? 'equation-input-wrap--syntax-ok' : ''}`}
      >
        <label className="equation-field-label" htmlFor={id}>
          <span className="sr-only">{label}</span>
          <span className="equation-prefix" aria-hidden="true">
            <MathText tex={prefixTex} />
          </span>
        </label>
        <input
          id={id}
          className="equation-input"
          type="text"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              onSubmit()
            }
          }}
          placeholder={placeholder}
          aria-label={label}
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
            title="Evaluating parametric curve"
            aria-label="Evaluating parametric curve"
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
  )
}

export function ParametricEditor({
  xExpression,
  yExpression,
  xValidation,
  yValidation,
  plotState,
  onChangeXExpression,
  onChangeYExpression,
  onSubmit,
}: ParametricEditorProps) {
  const [showSyntaxGuide, setShowSyntaxGuide] = useState(false)

  const hasSyntaxError =
    xValidation.status === 'invalid' || yValidation.status === 'invalid'
  const isLoading = !hasSyntaxError && plotState.status === 'loading'
  const plotError =
    !hasSyntaxError && plotState.status === 'error' ? plotState.error : null

  return (
    <div className="equation-editor parametric-editor">
      <div className="equation-list">
        <ParametricField
          id="parametric-x-input"
          label="Parametric x(t) expression"
          prefixTex="x(t) ="
          placeholder="e.g. cos(t)"
          value={xExpression}
          validation={xValidation}
          isLoading={isLoading}
          onChange={onChangeXExpression}
          onSubmit={onSubmit}
        />

        <ParametricField
          id="parametric-y-input"
          label="Parametric y(t) expression"
          prefixTex="y(t) ="
          placeholder="e.g. sin(t)"
          value={yExpression}
          validation={yValidation}
          isLoading={isLoading}
          onChange={onChangeYExpression}
          onSubmit={onSubmit}
        />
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
          aria-label="Supported parametric expression syntax"
        >
          <p className="syntax-guide-row">
            <strong>Parameter &amp; constants:</strong> <code>t</code>,{' '}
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
            <strong>Implicit &amp; prefixes:</strong> <code>3t</code>,{' '}
            <code>2(t+1)</code>, <code>x(t)=</code>, <code>y(t)=</code>
          </p>
        </div>
      )}
    </div>
  )
}
