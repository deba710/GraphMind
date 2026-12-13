import { LineChart, RotateCcw } from 'lucide-react'
import type {
  IntervalInputState,
  IntervalValidationResult,
  SamplingConfig,
  ValidatedEquation,
} from '../../types/workspace'
import { EquationEditor } from './EquationEditor'
import { IntervalControls } from './IntervalControls'

interface EquationPanelProps {
  equations: ValidatedEquation[]
  lastAddedId: string | null
  intervalInputs: IntervalInputState
  intervalValidation: IntervalValidationResult
  sampling: SamplingConfig
  hasNonEmptyEquation: boolean
  hasInvalidEquation: boolean
  onAutoFocusHandled: () => void
  onChangeExpression: (id: string, expression: string) => void
  onToggleVisibility: (id: string) => void
  onAddEquation: () => void
  onRemoveOrResetEquation: (id: string) => void
  onUpdateXMin: (value: string) => void
  onUpdateXMax: (value: string) => void
  onUpdateSamplingPoints: (value: number) => void
  onToggleAdaptiveSampling: () => void
  onResetWorkspace: () => void
  onGraphAction: () => void
}

export function EquationPanel({
  equations,
  lastAddedId,
  intervalInputs,
  intervalValidation,
  sampling,
  hasNonEmptyEquation,
  hasInvalidEquation,
  onAutoFocusHandled,
  onChangeExpression,
  onToggleVisibility,
  onAddEquation,
  onRemoveOrResetEquation,
  onUpdateXMin,
  onUpdateXMax,
  onUpdateSamplingPoints,
  onToggleAdaptiveSampling,
  onResetWorkspace,
  onGraphAction,
}: EquationPanelProps) {
  const canSubmitGraph =
    intervalValidation.isValid && hasNonEmptyEquation && !hasInvalidEquation

  return (
    <div className="panel-content equation-panel">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">Workspace</p>
          <h1>Equations</h1>
        </div>
        <button
          className="compact-button"
          type="button"
          aria-label="Reset equation workspace"
          title="Reset inputs to defaults"
          onClick={onResetWorkspace}
        >
          <RotateCcw size={15} />
        </button>
      </div>

      <EquationEditor
        equations={equations}
        lastAddedId={lastAddedId}
        onAutoFocusHandled={onAutoFocusHandled}
        onChangeExpression={onChangeExpression}
        onToggleVisibility={onToggleVisibility}
        onAddEquation={onAddEquation}
        onRemoveOrResetEquation={onRemoveOrResetEquation}
        onSubmit={onGraphAction}
      />

      <IntervalControls
        inputs={intervalInputs}
        validation={intervalValidation}
        onChangeXMin={onUpdateXMin}
        onChangeXMax={onUpdateXMax}
      />

      <section className="control-section" aria-labelledby="sampling-heading">
        <h2 id="sampling-heading">Sampling</h2>
        <div className="sampling-row">
          <label>
            <span>Points</span>
            <input
              type="number"
              value={sampling.points}
              min={2}
              max={10000}
              step={50}
              onChange={(event) =>
                onUpdateSamplingPoints(Number(event.target.value))
              }
            />
          </label>
          <label className="toggle-row">
            <span>Adaptive</span>
            <input
              type="checkbox"
              checked={sampling.adaptive}
              onChange={onToggleAdaptiveSampling}
              aria-label="Adaptive sampling"
            />
          </label>
        </div>
      </section>

      <section className="control-section graph-action-section">
        <button
          type="button"
          className={`graph-action-button ${canSubmitGraph ? '' : 'graph-action-button--muted'}`}
          onClick={onGraphAction}
        >
          <LineChart size={16} />
          <span>Graph</span>
        </button>
        <p className="graph-action-hint">
          Syntax is checked locally. Mathematical evaluation and plotting connect in the next milestone.
        </p>
      </section>
    </div>
  )
}
