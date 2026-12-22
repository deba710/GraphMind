import { AlertCircle, HelpCircle, Loader2, Plus, X } from 'lucide-react'
import { useState } from 'react'
import type {
  PiecewisePlotState,
  ValidatedPiecewiseBranch,
} from '../../types/workspace'
import { PIECEWISE_BRANCH_PALETTE } from '../../utils/plotlyTransform'
import {
  MAX_PIECEWISE_BRANCHES,
  type PiecewiseBranchesValidationResult,
} from '../../validation/piecewiseValidator'

interface PiecewiseEditorProps {
  branches: ValidatedPiecewiseBranch[]
  validation: PiecewiseBranchesValidationResult
  plotState: PiecewisePlotState
  onAddBranch: () => void
  onChangeExpression: (id: string, expression: string) => void
  onChangeCondition: (id: string, condition: string) => void
  onRemoveOrResetBranch: (id: string) => void
  onSubmit: () => void
}

export function PiecewiseEditor({
  branches,
  validation,
  plotState,
  onAddBranch,
  onChangeExpression,
  onChangeCondition,
  onRemoveOrResetBranch,
  onSubmit,
}: PiecewiseEditorProps) {
  const [showSyntaxGuide, setShowSyntaxGuide] = useState(false)

  const isLoading = plotState.status === 'loading'
  const executionError =
    plotState.status === 'error' && plotState.error ? plotState.error : null
  const atLimit = branches.length >= MAX_PIECEWISE_BRANCHES

  return (
    <section
      className="equation-section piecewise-editor"
      aria-labelledby="piecewise-equations-heading"
    >
      <div className="section-title-row">
        <div className="section-title-with-help">
          <h2 id="piecewise-equations-heading">Piecewise branches</h2>
          <button
            type="button"
            className={`icon-action-button help-toggle-button ${showSyntaxGuide ? 'help-toggle-button--active' : ''}`}
            onClick={() => setShowSyntaxGuide((prev) => !prev)}
            aria-expanded={showSyntaxGuide}
            aria-controls="piecewise-syntax-guide"
            aria-label="Toggle piecewise syntax guide"
            title="Piecewise syntax examples"
          >
            <HelpCircle size={13} />
          </button>
        </div>
        {isLoading && (
          <span
            className="equation-status-icon equation-status-icon--ok"
            aria-label="Evaluating piecewise function"
          >
            <Loader2 size={13} className="spin-icon" />
          </span>
        )}
      </div>

      {showSyntaxGuide && (
        <div id="piecewise-syntax-guide" className="syntax-guide">
          <p className="syntax-guide-title">Supported piecewise forms</p>
          <ul>
            <li>
              Expression: <code>x^2</code>, <code>2x + 1</code>,{' '}
              <code>f(x) = sin(x)</code>, <code>y = 5</code>
            </li>
            <li>
              Condition: <code>x &lt; 0</code>, <code>0 &lt;= x &lt; 3</code>,{' '}
              <code>3 &gt;= x &gt; 0</code>, <code>x = 3</code>
            </li>
            <li>
              Constant bounds: <code>1/3</code>, <code>-pi/2</code>,{' '}
              <code>2*pi</code>, <code>e</code>
            </li>
          </ul>
        </div>
      )}

      <div className="equation-list">
        {branches.map((branch, index) => {
          const branchColor =
            PIECEWISE_BRANCH_PALETTE[index % PIECEWISE_BRANCH_PALETTE.length]
          const exprId = `piecewise-expr-${branch.id}`
          const condId = `piecewise-cond-${branch.id}`
          const exprErrorId = `${exprId}-error`
          const condErrorId = `${condId}-error`
          const exprInvalid = branch.expressionValidation.status === 'invalid'
          const condInvalid = branch.conditionValidation.status === 'invalid'
          const isOnlyAndEmpty =
            branches.length === 1 &&
            !branch.expression.trim() &&
            !branch.condition.trim()

          return (
            <div key={branch.id} className="piecewise-branch-card">
              <div className="piecewise-branch-header">
                <span className="piecewise-branch-title">
                  <span
                    className="equation-color-dot"
                    style={{ backgroundColor: branchColor }}
                    aria-hidden="true"
                  />
                  <span>Branch {index + 1}</span>
                </span>
                <button
                  type="button"
                  className="icon-action-button"
                  onClick={() => onRemoveOrResetBranch(branch.id)}
                  disabled={isOnlyAndEmpty}
                  aria-label={
                    branches.length === 1
                      ? `Clear branch ${index + 1}`
                      : `Remove branch ${index + 1}`
                  }
                  title={
                    branches.length === 1 ? 'Clear branch' : 'Remove branch'
                  }
                >
                  <X size={13} />
                </button>
              </div>

              <div className="piecewise-branch-fields">
                <div
                  className={`equation-input-wrap ${exprInvalid ? 'equation-input-wrap--invalid' : branch.expressionValidation.status === 'valid' ? 'equation-input-wrap--syntax-ok' : ''}`}
                >
                  <label className="equation-field-label" htmlFor={exprId}>
                    <span className="sr-only">
                      Branch {index + 1} expression
                    </span>
                    <span className="equation-prefix" aria-hidden="true">
                      f(x)
                    </span>
                  </label>
                  <input
                    id={exprId}
                    className="equation-input"
                    type="text"
                    value={branch.expression}
                    onChange={(event) =>
                      onChangeExpression(branch.id, event.target.value)
                    }
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        onSubmit()
                      }
                    }}
                    placeholder="e.g. x^2 or 2x + 1"
                    aria-label={`Branch ${index + 1} expression`}
                    aria-invalid={exprInvalid}
                    aria-describedby={
                      exprInvalid && branch.expressionValidation.message
                        ? exprErrorId
                        : undefined
                    }
                    spellCheck={false}
                    autoComplete="off"
                    autoCapitalize="off"
                  />
                </div>
                {exprInvalid && branch.expressionValidation.message && (
                  <p id={exprErrorId} className="equation-error">
                    <AlertCircle size={12} aria-hidden="true" />
                    <span>{branch.expressionValidation.message}</span>
                  </p>
                )}

                <div
                  className={`equation-input-wrap ${condInvalid ? 'equation-input-wrap--invalid' : branch.conditionValidation.status === 'valid' ? 'equation-input-wrap--syntax-ok' : ''}`}
                >
                  <label className="equation-field-label" htmlFor={condId}>
                    <span className="sr-only">
                      Branch {index + 1} condition
                    </span>
                    <span className="equation-prefix" aria-hidden="true">
                      for
                    </span>
                  </label>
                  <input
                    id={condId}
                    className="equation-input"
                    type="text"
                    value={branch.condition}
                    onChange={(event) =>
                      onChangeCondition(branch.id, event.target.value)
                    }
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        onSubmit()
                      }
                    }}
                    placeholder="e.g. 0 <= x < 3"
                    aria-label={`Branch ${index + 1} condition`}
                    aria-invalid={condInvalid}
                    aria-describedby={
                      condInvalid && branch.conditionValidation.message
                        ? condErrorId
                        : undefined
                    }
                    spellCheck={false}
                    autoComplete="off"
                    autoCapitalize="off"
                  />
                </div>
                {condInvalid && branch.conditionValidation.message && (
                  <p id={condErrorId} className="equation-error">
                    <AlertCircle size={12} aria-hidden="true" />
                    <span>{branch.conditionValidation.message}</span>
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
          onClick={onAddBranch}
          disabled={atLimit}
          title={
            atLimit
              ? `Maximum ${MAX_PIECEWISE_BRANCHES} branches reached`
              : 'Add piecewise branch'
          }
        >
          <Plus size={15} />
          <span>Add branch</span>
        </button>
        <span className="row-limit-hint">
          {branches.length}/{MAX_PIECEWISE_BRANCHES}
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
