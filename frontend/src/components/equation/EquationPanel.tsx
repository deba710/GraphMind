import { ChevronDown, LineChart, Loader2, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import type {
  EquationPlotState,
  ExpressionValidationResult,
  GraphInterval,
  GraphMode,
  IntervalInputState,
  IntervalValidationResult,
  ParametricPlotState,
  SamplingConfig,
  ValidatedEquation,
} from '../../types/workspace'
import { EquationEditor } from './EquationEditor'
import { IntervalControls } from './IntervalControls'
import { ParametricEditor } from './ParametricEditor'

export interface ParametricInputProps {
  xExpression: string
  yExpression: string
  xValidation: ExpressionValidationResult
  yValidation: ExpressionValidationResult
  tMinInput: string
  tMaxInput: string
  tValidation: IntervalValidationResult
  displayTInterval: GraphInterval
  plotState: ParametricPlotState
  onChangeXExpression: (value: string) => void
  onChangeYExpression: (value: string) => void
  onUpdateTMin: (value: string) => void
  onUpdateTMax: (value: string) => void
}

interface EquationPanelProps {
  graphMode: GraphMode
  onChangeGraphMode: (mode: GraphMode) => void
  equations: ValidatedEquation[]
  plotStates: Record<string, EquationPlotState>
  isPlotting: boolean
  lastAddedId: string | null
  intervalInputs: IntervalInputState
  intervalValidation: IntervalValidationResult
  parametric: ParametricInputProps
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
  graphMode,
  onChangeGraphMode,
  equations,
  plotStates,
  isPlotting,
  lastAddedId,
  intervalInputs,
  intervalValidation,
  parametric,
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

  const isParametric = graphMode === 'parametric'
  const activeIntervalValidation = isParametric
    ? parametric.tValidation
    : intervalValidation

  const canSubmitGraph = isParametric
    ? parametric.tValidation.isValid &&
      parametric.xValidation.status === 'valid' &&
      parametric.yValidation.status === 'valid'
    : intervalValidation.isValid && hasNonEmptyEquation && !hasInvalidEquation

  const showOptionsOnMobile =
    isMobileOptionsOpen || !activeIntervalValidation.isValid

  const intervalSummary = activeIntervalValidation.isValid
    ? `[${activeIntervalValidation.xMin}, ${activeIntervalValidation.xMax}]`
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

      <div
        className="mode-selector"
        role="group"
        aria-label="Graph mode"
      >
        <button
          type="button"
          className={`mode-selector-button ${!isParametric ? 'mode-selector-button--active' : ''}`}
          aria-pressed={!isParametric}
          onClick={() => onChangeGraphMode('cartesian')}
        >
          Cartesian
        </button>
        <button
          type="button"
          className={`mode-selector-button ${isParametric ? 'mode-selector-button--active' : ''}`}
          aria-pressed={isParametric}
          onClick={() => onChangeGraphMode('parametric')}
        >
          Parametric
        </button>
      </div>

      {isParametric ? (
        <ParametricEditor
          xExpression={parametric.xExpression}
          yExpression={parametric.yExpression}
          xValidation={parametric.xValidation}
          yValidation={parametric.yValidation}
          plotState={parametric.plotState}
          onChangeXExpression={parametric.onChangeXExpression}
          onChangeYExpression={parametric.onChangeYExpression}
          onSubmit={onGraphAction}
        />
      ) : (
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
      )}

      <button
        type="button"
        className={`mobile-options-toggle ${!activeIntervalValidation.isValid ? 'mobile-options-toggle--invalid' : ''}`}
        aria-expanded={showOptionsOnMobile}
        onClick={() => setIsMobileOptionsOpen((prev) => !prev)}
      >
        <span className="mobile-options-summary">
          <strong>{isParametric ? 'Parameter & Sampling' : 'Interval & Sampling'}</strong>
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
        {isParametric ? (
          <IntervalControls
            inputs={{
              xMinInput: parametric.tMinInput,
              xMaxInput: parametric.tMaxInput,
            }}
            validation={parametric.tValidation}
            heading="Parameter interval"
            minLabel="t min"
            maxLabel="t max"
            minAriaLabel="t minimum"
            maxAriaLabel="t maximum"
            onChangeXMin={parametric.onUpdateTMin}
            onChangeXMax={parametric.onUpdateTMax}
          />
        ) : (
          <IntervalControls
            inputs={intervalInputs}
            validation={intervalValidation}
            onChangeXMin={onUpdateXMin}
            onChangeXMax={onUpdateXMax}
          />
        )}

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
