import { AlertCircle, Check, EyeOff, Loader2, Trash2, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { EquationPlotState, ValidatedEquation } from '../../types/workspace'
import { MathText } from '../common/MathText'

interface EquationRowProps {
  equation: ValidatedEquation
  plotState?: EquationPlotState
  index: number
  totalEquations: number
  shouldAutoFocus: boolean
  onAutoFocusHandled: () => void
  onChangeExpression: (id: string, expression: string) => void
  onToggleVisibility: (id: string) => void
  onRemoveOrReset: (id: string) => void
  onSubmit: () => void
}

export function EquationRow({
  equation,
  plotState,
  index,
  totalEquations,
  shouldAutoFocus,
  onAutoFocusHandled,
  onChangeExpression,
  onToggleVisibility,
  onRemoveOrReset,
  onSubmit,
}: EquationRowProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const isSyntaxInvalid = equation.validation.status === 'invalid'
  const isBackendError = !isSyntaxInvalid && plotState?.status === 'error'
  const isInvalid = isSyntaxInvalid || isBackendError
  const isLoading = !isSyntaxInvalid && plotState?.status === 'loading'
  const isSyntaxValid =
    equation.validation.status === 'valid' && !isBackendError && !isLoading
  const errorMessage = isSyntaxInvalid
    ? equation.validation.message
    : plotState?.error ?? null
  const isLastEquation = totalEquations <= 1
  const canClearLast = isLastEquation && equation.expression.length > 0
  const errorId = `${equation.id}-error`

  useEffect(() => {
    if (shouldAutoFocus && inputRef.current) {
      inputRef.current.focus()
      onAutoFocusHandled()
    }
  }, [shouldAutoFocus, onAutoFocusHandled])

  return (
    <div
      className={`equation-item ${equation.visible ? '' : 'equation-item--hidden'}`}
    >
      <div className="equation-row">
        <button
          type="button"
          className="equation-index"
          style={{
            backgroundColor: equation.visible ? equation.color : 'transparent',
            borderColor: equation.color,
            color: equation.visible ? '#ffffff' : equation.color,
          }}
          aria-label={
            equation.visible
              ? `Hide equation ${index + 1}`
              : `Show equation ${index + 1}`
          }
          aria-pressed={equation.visible}
          title={
            equation.visible
              ? 'Visible (click to hide)'
              : 'Hidden (click to show)'
          }
          onClick={() => onToggleVisibility(equation.id)}
        >
          {equation.visible ? <span>{index + 1}</span> : <EyeOff size={12} />}
        </button>

        <div
          className={`equation-input-wrap ${isInvalid ? 'equation-input-wrap--invalid' : ''} ${isSyntaxValid ? 'equation-input-wrap--syntax-ok' : ''}`}
        >
          <label
            className="equation-field-label"
            htmlFor={`${equation.id}-input`}
          >
            <span className="sr-only">Equation {index + 1}</span>
            <span className="equation-prefix" aria-hidden="true">
              <MathText tex="y =" />
            </span>
          </label>
          <input
            ref={inputRef}
            id={`${equation.id}-input`}
            className="equation-input"
            type="text"
            value={equation.expression}
            onChange={(event) =>
              onChangeExpression(equation.id, event.target.value)
            }
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                onSubmit()
              }
            }}
            placeholder="e.g. x^2 - 4x + 3"
            aria-label={`Equation ${index + 1} expression`}
            aria-invalid={isInvalid}
            aria-describedby={isInvalid && errorMessage ? errorId : undefined}
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="off"
          />

          {isLoading && (
            <span
              className="equation-status-icon equation-status-icon--ok"
              title="Evaluating equation"
              aria-label="Evaluating equation"
            >
              <Loader2 size={13} className="spin-icon" />
            </span>
          )}

          {isSyntaxValid && (
            <span
              className="equation-status-icon equation-status-icon--ok"
              title="Syntax check passed"
              aria-label="Syntax check passed"
            >
              <Check size={13} />
            </span>
          )}

          {isInvalid && (
            <span
              className="equation-status-icon equation-status-icon--error"
              title="Equation error"
              aria-hidden="true"
            >
              <AlertCircle size={13} />
            </span>
          )}

          <button
            type="button"
            className="equation-remove"
            disabled={isLastEquation && !canClearLast}
            aria-label={
              isLastEquation
                ? 'Reset equation to empty'
                : `Delete equation ${index + 1}`
            }
            title={
              isLastEquation
                ? canClearLast
                  ? 'Reset equation to empty'
                  : 'At least one equation row is kept'
                : `Delete equation ${index + 1}`
            }
            onClick={() => onRemoveOrReset(equation.id)}
          >
            {isLastEquation ? <X size={14} /> : <Trash2 size={13} />}
          </button>
        </div>
      </div>

      {isInvalid && errorMessage && (
        <p id={errorId} className="equation-error" role="alert">
          {errorMessage}
        </p>
      )}
    </div>
  )
}
