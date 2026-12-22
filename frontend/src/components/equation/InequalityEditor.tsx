import { AlertCircle, HelpCircle, Loader2, Plus, X } from 'lucide-react'
import { useState } from 'react'
import type {
  InequalityPlotState,
  ValidatedInequalityCondition,
} from '../../types/workspace'
import {
  type InequalityListValidationResult,
  MAX_INEQUALITY_EXPRESSIONS,
} from '../../validation/inequalityValidator'

interface InequalityEditorProps {
  conditions: ValidatedInequalityCondition[]
  validation: InequalityListValidationResult
  plotState: InequalityPlotState
  onAddCondition: () => void
  onChangeCondition: (id: string, expression: string) => void
  onRemoveOrResetCondition: (id: string) => void
  onSubmit: () => void
}

export function InequalityEditor({
  conditions,
  validation,
  plotState,
  onAddCondition,
  onChangeCondition,
  onRemoveOrResetCondition,
  onSubmit,
}: InequalityEditorProps) {
  const [showSyntaxGuide, setShowSyntaxGuide] = useState(false)

  const isLoading = plotState.status === 'loading'
  const executionError =
    plotState.status === 'error' && plotState.error ? plotState.error : null
  const atLimit = conditions.length >= MAX_INEQUALITY_EXPRESSIONS

  return (
    <section
      className="equation-section inequality-editor"
      aria-labelledby="inequality-equations-heading"
    >
      <div className="section-title-row">
        <div className="section-title-with-help">
          <h2 id="inequality-equations-heading">Inequalities</h2>
          <button
            type="button"
            className={`icon-action-button help-toggle-button ${showSyntaxGuide ? 'help-toggle-button--active' : ''}`}
            onClick={() => setShowSyntaxGuide((prev) => !prev)}
            aria-expanded={showSyntaxGuide}
            aria-controls="inequality-syntax-guide"
            aria-label="Toggle inequality syntax guide"
            title="Inequality syntax examples"
          >
            <HelpCircle size={13} />
          </button>
        </div>
        {isLoading && (
          <span
            className="equation-status-icon equation-status-icon--ok"
            aria-label="Evaluating inequality"
          >
            <Loader2 size={13} className="spin-icon" />
          </span>
        )}
      </div>

      {showSyntaxGuide && (
        <div id="inequality-syntax-guide" className="syntax-guide">
          <p className="syntax-guide-title">Supported inequality forms</p>
          <ul>
            <li>
              1D explicit: <code>y &gt; x^2</code>, <code>y &lt;= 2x + 1</code>
            </li>
            <li>
              2D implicit: <code>x^2 + y^2 &lt;= 25</code>,{' '}
              <code>1/(x - y) &gt; 1</code>
            </li>
            <li>
              Operators: <code>&lt;</code>, <code>&lt;=</code>, <code>&gt;</code>
              , <code>&gt;=</code> (multiple rows combine with <code>AND</code>)
            </li>
          </ul>
        </div>
      )}

      <div className="equation-list">
        {conditions.map((condition, index) => {
          const inputId = `inequality-input-${condition.id}`
          const errorId = `${inputId}-error`
          const isSyntaxInvalid = condition.validation.status === 'invalid'
          const isSyntaxValid = condition.validation.status === 'valid'
          const isOnlyAndEmpty =
            conditions.length === 1 && !condition.expression.trim()

          return (
            <div key={condition.id} className="inequality-row-group">
              {index > 0 && (
                <div className="inequality-and-divider" aria-hidden="true">
                  <span className="inequality-and-badge">AND</span>
                </div>
              )}
              <div className="equation-item">
                <div
                  className={`equation-input-wrap ${isSyntaxInvalid ? 'equation-input-wrap--invalid' : ''} ${isSyntaxValid ? 'equation-input-wrap--syntax-ok' : ''}`}
                >
                  <label className="equation-field-label" htmlFor={inputId}>
                    <span className="sr-only">
                      Inequality condition {index + 1}
                    </span>
                    <span className="equation-prefix" aria-hidden="true">
                      #{index + 1}
                    </span>
                  </label>
                  <input
                    id={inputId}
                    className="equation-input"
                    type="text"
                    value={condition.expression}
                    onChange={(event) =>
                      onChangeCondition(condition.id, event.target.value)
                    }
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        onSubmit()
                      }
                    }}
                    placeholder="e.g. y > x^2 or x^2 + y^2 <= 25"
                    aria-label={`Inequality condition ${index + 1}`}
                    aria-invalid={isSyntaxInvalid}
                    aria-describedby={
                      isSyntaxInvalid && condition.validation.message
                        ? errorId
                        : undefined
                    }
                    spellCheck={false}
                    autoComplete="off"
                    autoCapitalize="off"
                  />
                  <button
                    type="button"
                    className="icon-action-button"
                    onClick={() => onRemoveOrResetCondition(condition.id)}
                    disabled={isOnlyAndEmpty}
                    aria-label={
                      conditions.length === 1
                        ? `Clear condition ${index + 1}`
                        : `Remove condition ${index + 1}`
                    }
                    title={
                      conditions.length === 1
                        ? 'Clear condition'
                        : 'Remove condition'
                    }
                  >
                    <X size={13} />
                  </button>
                </div>
                {isSyntaxInvalid && condition.validation.message && (
                  <p id={errorId} className="equation-error">
                    <AlertCircle size={12} aria-hidden="true" />
                    <span>{condition.validation.message}</span>
                  </p>
                )}
              </div>
            </div>
          )
        })}
      </div>

      <div className="equation-editor-footer">
        <button
          className="add-equation"
          type="button"
          onClick={onAddCondition}
          disabled={atLimit}
          title={
            atLimit
              ? `Maximum ${MAX_INEQUALITY_EXPRESSIONS} conditions reached`
              : 'Add AND condition'
          }
        >
          <Plus size={15} />
          <span>Add AND condition</span>
        </button>
        <span className="row-limit-hint">
          {conditions.length}/{MAX_INEQUALITY_EXPRESSIONS}
        </span>
      </div>

      {validation.formError && (
        <p className="equation-error" role="alert">
          <AlertCircle size={12} aria-hidden="true" />
          <span>{validation.formError}</span>
        </p>
      )}

      {executionError && (
        <p className="equation-error" role="alert">
          <AlertCircle size={12} aria-hidden="true" />
          <span>{executionError}</span>
        </p>
      )}
    </section>
  )
}
