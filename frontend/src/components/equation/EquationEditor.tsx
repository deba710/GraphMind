import { HelpCircle, Plus } from 'lucide-react'
import { useState } from 'react'
import type { EquationPlotState, ValidatedEquation } from '../../types/workspace'
import { EquationRow } from './EquationRow'

interface EquationEditorProps {
  equations: ValidatedEquation[]
  plotStates: Record<string, EquationPlotState>
  lastAddedId: string | null
  onAutoFocusHandled: () => void
  onChangeExpression: (id: string, expression: string) => void
  onToggleVisibility: (id: string) => void
  onAddEquation: () => void
  onRemoveOrResetEquation: (id: string) => void
  onSubmit: () => void
}

export function EquationEditor({
  equations,
  plotStates,
  lastAddedId,
  onAutoFocusHandled,
  onChangeExpression,
  onToggleVisibility,
  onAddEquation,
  onRemoveOrResetEquation,
  onSubmit,
}: EquationEditorProps) {
  const [showSyntaxGuide, setShowSyntaxGuide] = useState(false)

  return (
    <div className="equation-editor">
      <div className="equation-list">
        {equations.map((equation, index) => (
          <EquationRow
            key={equation.id}
            equation={equation}
            plotState={plotStates[equation.id]}
            index={index}
            totalEquations={equations.length}
            shouldAutoFocus={equation.id === lastAddedId}
            onAutoFocusHandled={onAutoFocusHandled}
            onChangeExpression={onChangeExpression}
            onToggleVisibility={onToggleVisibility}
            onRemoveOrReset={onRemoveOrResetEquation}
            onSubmit={onSubmit}
          />
        ))}
      </div>

      <div className="equation-editor-footer">
        <button
          className="add-equation"
          type="button"
          onClick={onAddEquation}
        >
          <Plus size={15} />
          Add equation
        </button>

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
          aria-label="Supported expression syntax"
        >
          <p className="syntax-guide-row">
            <strong>Variable &amp; constants:</strong> <code>x</code>,{' '}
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
            <strong>Implicit multiply:</strong> <code>2x</code>,{' '}
            <code>3(x+1)</code>, <code>(x+1)/(x-2)</code>
          </p>
        </div>
      )}
    </div>
  )
}
