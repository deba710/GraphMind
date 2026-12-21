import { ChevronDown, LineChart, Loader2, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import type {
  EquationPlotState,
  ExpressionValidationResult,
  GraphInterval,
  GraphMode,
  ImplicitBounds,
  ImplicitPlotState,
  IntervalInputState,
  IntervalValidationResult,
  ParametricPlotState,
  SamplingConfig,
  ValidatedEquation,
} from '../../types/workspace'
import { EquationEditor } from './EquationEditor'
import { ImplicitEditor } from './ImplicitEditor'
import { IntervalControls } from './IntervalControls'
import { ParametricEditor } from './ParametricEditor'

export interface ImplicitInputProps {
  expression: string
  validation: ExpressionValidationResult
  yMinInput: string
  yMaxInput: string
  yValidation: IntervalValidationResult
  displayYInterval: GraphInterval
  bounds: ImplicitBounds
  resolution: number
  plotState: ImplicitPlotState
  onChangeExpression: (value: string) => void
  onUpdateYMin: (value: string) => void
  onUpdateYMax: (value: string) => void
  onUpdateResolution: (value: number) => void
}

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
  implicit?: ImplicitInputProps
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
  implicit,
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
  const isImplicit = graphMode === 'implicit' && Boolean(implicit)
  const activeIntervalValidation = isParametric
    ? parametric.tValidation
    : intervalValidation
  const hasInvalidBounds = isImplicit && implicit
    ? !intervalValidation.isValid || !implicit.yValidation.isValid
    : !activeIntervalValidation.isValid

  const canSubmitGraph = isImplicit && implicit
    ? intervalValidation.isValid &&
      implicit.yValidation.isValid &&
      implicit.validation.status === 'valid'
    : isParametric
      ? parametric.tValidation.isValid &&
        parametric.xValidation.status === 'valid' &&
        parametric.yValidation.status === 'valid'
      : intervalValidation.isValid && hasNonEmptyEquation && !hasInvalidEquation

  const showOptionsOnMobile = isMobileOptionsOpen || hasInvalidBounds

  const intervalSummary = isImplicit && implicit
    ? !hasInvalidBounds
      ? `[${intervalValidation.xMin}, ${intervalValidation.xMax}] × [${implicit.yValidation.xMin}, ${implicit.yValidation.xMax}]`
      : 'Invalid bounds'
    : activeIntervalValidation.isValid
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
          className={`mode-selector-button ${!isParametric && !isImplicit ? 'mode-selector-button--active' : ''}`}
          aria-pressed={!isParametric && !isImplicit}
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
        <button
          type="button"
          className={`mode-selector-button ${isImplicit ? 'mode-selector-button--active' : ''}`}
          aria-pressed={isImplicit}
          onClick={() => onChangeGraphMode('implicit')}
        >
          Implicit
        </button>
      </div>

      {isImplicit && implicit ? (
        <ImplicitEditor
          expression={implicit.expression}
          validation={implicit.validation}
          plotState={implicit.plotState}
          onChangeExpression={implicit.onChangeExpression}
          onSubmit={onGraphAction}
        />
      ) : isParametric ? (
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
        className={`mobile-options-toggle ${hasInvalidBounds ? 'mobile-options-toggle--invalid' : ''}`}
        aria-expanded={showOptionsOnMobile}
        onClick={() => setIsMobileOptionsOpen((prev) => !prev)}
      >
        <span className="mobile-options-summary">
          <strong>
            {isImplicit
              ? 'Bounds & Resolution'
              : isParametric
                ? 'Parameter & Sampling'
                : 'Interval & Sampling'}
          </strong>
          <span>
            {isImplicit && implicit
              ? `${intervalSummary} · ${implicit.resolution}×${implicit.resolution}`
              : `${intervalSummary} · ${sampling.points} pts${sampling.adaptive ? ' · Adaptive' : ''}`}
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
        {isImplicit && implicit ? (
          <>
            <IntervalControls
              inputs={intervalInputs}
              validation={intervalValidation}
              heading="X bounds"
              headingId="implicit-x-bounds-heading"
              minLabel="x min"
              maxLabel="x max"
              minAriaLabel="x minimum"
              maxAriaLabel="x maximum"
              onChangeXMin={onUpdateXMin}
              onChangeXMax={onUpdateXMax}
            />
            <IntervalControls
              inputs={{
                xMinInput: implicit.yMinInput,
                xMaxInput: implicit.yMaxInput,
              }}
              validation={implicit.yValidation}
              heading="Y bounds"
              headingId="implicit-y-bounds-heading"
              minLabel="y min"
              maxLabel="y max"
              minAriaLabel="y minimum"
              maxAriaLabel="y maximum"
              onChangeXMin={implicit.onUpdateYMin}
              onChangeXMax={implicit.onUpdateYMax}
            />
            <section className="control-section" aria-labelledby="resolution-heading">
              <h2 id="resolution-heading">Grid resolution</h2>
              <div className="sampling-row">
                <label>
                  <span>Resolution</span>
                  <input
                    type="number"
                    value={implicit.resolution}
                    min={2}
                    max={400}
                    step={10}
                    aria-label="Grid resolution"
                    onChange={(event) =>
                      implicit.onUpdateResolution(Number(event.target.value))
                    }
                  />
                </label>
              </div>
            </section>
          </>
        ) : isParametric ? (
          <>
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
          </>
        ) : (
          <>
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
          </>
        )}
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
