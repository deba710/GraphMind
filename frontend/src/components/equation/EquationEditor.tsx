import { Eye, EyeOff, Plus, X } from 'lucide-react'
import type { EquationItem } from '../../types/workspace'
import { MathText } from '../common/MathText'

interface EquationEditorProps {
  equations: EquationItem[]
  onChangeExpression: (id: string, expression: string) => void
  onToggleVisibility: (id: string) => void
  onAddEquation: () => void
  onRemoveEquation: (id: string) => void
}

export function EquationEditor({
  equations,
  onChangeExpression,
  onToggleVisibility,
  onAddEquation,
  onRemoveEquation,
}: EquationEditorProps) {
  return (
    <div className="equation-editor">
      {equations.map((equation, index) => {
        const showClearOrRemove =
          equations.length > 1 || equation.expression.length > 0

        return (
          <div
            className={`equation-row ${equation.visible ? '' : 'equation-row--muted'}`}
            key={equation.id}
          >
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
              title={equation.visible ? 'Visible on graph' : 'Hidden on graph'}
              onClick={() => onToggleVisibility(equation.id)}
            >
              {equation.visible ? (
                <span>{index + 1}</span>
              ) : (
                <EyeOff size={12} />
              )}
            </button>

            <label className="equation-input-wrap">
              <span className="sr-only">Equation {index + 1}</span>
              <span className="equation-prefix" aria-hidden="true">
                <MathText tex="y =" />
              </span>
              <input
                className="equation-input"
                type="text"
                value={equation.expression}
                onChange={(event) =>
                  onChangeExpression(equation.id, event.target.value)
                }
                placeholder="Enter an expression"
                aria-label={`Equation ${index + 1} expression`}
                spellCheck={false}
                autoComplete="off"
              />
              {showClearOrRemove && (
                <button
                  type="button"
                  className="equation-remove"
                  aria-label={
                    equations.length > 1
                      ? `Remove equation ${index + 1}`
                      : 'Clear equation'
                  }
                  onClick={() => onRemoveEquation(equation.id)}
                >
                  <X size={14} />
                </button>
              )}
              {!showClearOrRemove && (
                <span className="equation-visibility-hint" aria-hidden="true">
                  <Eye size={13} />
                </span>
              )}
            </label>
          </div>
        )
      })}

      <button
        className="add-equation"
        type="button"
        onClick={onAddEquation}
      >
        <Plus size={15} />
        Add equation
      </button>
    </div>
  )
}
