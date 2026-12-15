import { ChevronDown, LineChart, Loader2, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import type {
  EquationPlotState,
  IntervalInputState,
  IntervalValidationResult,
  SamplingConfig,
  ValidatedEquation,
} from '../../types/workspace'
import { EquationEditor } from './EquationEditor'
import { IntervalControls } from './IntervalControls'

interface EquationPanelProps {
  equations: ValidatedEquation[]
  plotStates: Record<string, EquationPlotState>
  isPlotting: boolean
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
  plotStates,
  isPlotting,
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
  const [isMobileOptionsOpen, setIsMobileOptionsOpen] = useState(false)

  const canSubmitGraph =
    intervalValidation.isValid && hasNonEmptyEquation && !hasInvalidEquation

  const showOptionsOnMobile =
    isMobileOptionsOpen || !intervalValidation.isValid

  const intervalSummary = intervalValidation.isValid
    ? `[${intervalValidation.xMin}, ${intervalValidation.xMax}]`
    : 'Invalid range'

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
        plotStates={plotStates}
        lastAddedId={lastAddedId}
        onAutoFocusHandled={onAutoFocusHandled}
        onChangeExpression={onChangeExpression}
        onToggleVisibility={onToggleVisibility}
        onAddEquation={onAddEquation}
        onRemoveOrResetEquation={onRemoveOrResetEquation}
        onSubmit={onGraphAction}
      />

      <button
        type="button"
        className={`mobile-options-toggle ${!intervalValidation.isValid ? 'mobile-options-toggle--invalid' : ''}`}
        aria-expanded={showOptionsOnMobile}
        onClick={() => setIsMobileOptionsOpen((prev) => !prev)}
      >
        <span className="mobile-options-summary">
          <strong>Interval &amp; Sampling</strong>
          <span>
            {intervalSummary} · {sampling.points} pts
            {sampling.adaptive ? ' · Adaptive' : ''}
          </span>
        </span>
        <ChevronDown
          size={16}
          className={`mobile-chevron ${showOptionsOnMobile ? 'mobile-chevron--open' : ''}`}
        />
      </button>

      <div
        className={`equation-controls-group ${showOptionsOnMobile ? '' : 'equation-controls-group--mobile-collapsed'}`}
      >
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
      </div>

      <section className="control-section graph-action-section">
        <button
          type="button"
          className={`graph-action-button ${canSubmitGraph ? '' : 'graph-action-button--muted'}`}
          disabled={isPlotting}
          onClick={onGraphAction}
        >
          {isPlotting ? (
            <Loader2 size={16} className="spin-icon" />
          ) : (
            <LineChart size={16} />
          )}
          <span>{isPlotting ? 'Graphing...' : 'Graph'}</span>
        </button>
        <p className="graph-action-hint">
          Coordinates and discontinuities are computed by the GraphMind mathematical engine.
        </p>
      </section>
    </div>
  )
}
