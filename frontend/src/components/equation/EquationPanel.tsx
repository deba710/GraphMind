import { ChevronDown, LineChart, Loader2, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import type {
  EquationPlotState,
  ExpressionValidationResult,
  GraphInterval,
  GraphMode,
  ImplicitBounds,
  ImplicitPlotState,
  InequalityPlotState,
  IntervalInputState,
  IntervalValidationResult,
  ParametricPlotState,
  PiecewisePlotState,
  PolarInputProps,
  SamplingConfig,
  Surface3DInputProps,
  Surface3DRenderMode,
  ValidatedEquation,
  ValidatedInequalityCondition,
  ValidatedPiecewiseBranch,
} from '../../types/workspace'
import type { InequalityListValidationResult } from '../../validation/inequalityValidator'
import type { PiecewiseBranchesValidationResult } from '../../validation/piecewiseValidator'
import { EquationEditor } from './EquationEditor'
import { ImplicitEditor } from './ImplicitEditor'
import { InequalityEditor } from './InequalityEditor'
import { IntervalControls } from './IntervalControls'
import { ParametricEditor } from './ParametricEditor'
import { PiecewiseEditor } from './PiecewiseEditor'
import { PolarEditor } from './PolarEditor'
import { Surface3DEditor } from './Surface3DEditor'

export interface PiecewiseInputProps {
  branches: ValidatedPiecewiseBranch[]
  validation: PiecewiseBranchesValidationResult
  plotState: PiecewisePlotState
  onAddBranch: () => void
  onChangeExpression: (id: string, expression: string) => void
  onChangeCondition: (id: string, condition: string) => void
  onRemoveOrResetBranch: (id: string) => void
}

export interface InequalityInputProps {
  conditions: ValidatedInequalityCondition[]
  validation: InequalityListValidationResult
  yMinInput: string
  yMaxInput: string
  yValidation: IntervalValidationResult
  displayYInterval: GraphInterval
  bounds: ImplicitBounds
  resolution: number
  resolutionValidation: { isValid: boolean; message: string | null }
  plotState: InequalityPlotState
  onAddCondition: () => void
  onChangeCondition: (id: string, expression: string) => void
  onRemoveOrResetCondition: (id: string) => void
  onUpdateYMin: (value: string) => void
  onUpdateYMax: (value: string) => void
  onUpdateResolution: (value: number) => void
}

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
  piecewise?: PiecewiseInputProps
  inequality?: InequalityInputProps
  polar?: PolarInputProps
  surface3d?: Surface3DInputProps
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
  piecewise,
  inequality,
  polar,
  surface3d,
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
  const isPiecewise = graphMode === 'piecewise' && Boolean(piecewise)
  const isInequality = graphMode === 'inequality' && Boolean(inequality)
  const isPolar = graphMode === 'polar' && Boolean(polar)
  const isSurface3D = graphMode === 'surface3d' && Boolean(surface3d)
  const isCartesian =
    !isParametric && !isImplicit && !isPiecewise && !isInequality && !isPolar && !isSurface3D

  const activeIntervalValidation =
    isPolar && polar
      ? polar.thetaValidation
      : isParametric
        ? parametric.tValidation
        : intervalValidation
  const hasInvalidBounds =
    (isSurface3D && surface3d
      ? !surface3d.xValidation.isValid ||
        !surface3d.yValidation.isValid ||
        !surface3d.gridValidation.isValid
      : isImplicit && implicit
        ? !intervalValidation.isValid || !implicit.yValidation.isValid
        : isInequality && inequality
          ? !intervalValidation.isValid ||
            !inequality.yValidation.isValid ||
            !inequality.resolutionValidation.isValid
          : !activeIntervalValidation.isValid)

  const canSubmitGraph =
    isPolar && polar
      ? polar.thetaValidation.isValid && polar.validation.status === 'valid'
      : isSurface3D && surface3d
        ? surface3d.xValidation.isValid &&
          surface3d.yValidation.isValid &&
          surface3d.gridValidation.isValid &&
          surface3d.validation.status === 'valid'
        : isPiecewise && piecewise
      ? intervalValidation.isValid && piecewise.validation.isValid
      : isInequality && inequality
        ? intervalValidation.isValid &&
          inequality.yValidation.isValid &&
          inequality.resolutionValidation.isValid &&
          inequality.validation.isValid
        : isImplicit && implicit
          ? intervalValidation.isValid &&
            implicit.yValidation.isValid &&
            implicit.validation.status === 'valid'
          : isParametric
            ? parametric.tValidation.isValid &&
              parametric.xValidation.status === 'valid' &&
              parametric.yValidation.status === 'valid'
            : intervalValidation.isValid &&
              hasNonEmptyEquation &&
              !hasInvalidEquation

  const showOptionsOnMobile = isMobileOptionsOpen || hasInvalidBounds

  const intervalSummary =
    isSurface3D && surface3d
      ? !hasInvalidBounds
        ? `[${surface3d.xValidation.xMin}, ${surface3d.xValidation.xMax}] × [${surface3d.yValidation.xMin}, ${surface3d.yValidation.xMax}]`
        : 'Invalid bounds'
      : isImplicit && implicit
      ? !hasInvalidBounds
        ? `[${intervalValidation.xMin}, ${intervalValidation.xMax}] × [${implicit.yValidation.xMin}, ${implicit.yValidation.xMax}]`
        : 'Invalid bounds'
      : isInequality && inequality
        ? !hasInvalidBounds
          ? `[${intervalValidation.xMin}, ${intervalValidation.xMax}] × [${inequality.yValidation.xMin}, ${inequality.yValidation.xMax}]`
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
          className={`mode-selector-button ${isCartesian ? 'mode-selector-button--active' : ''}`}
          aria-pressed={isCartesian}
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
        <button
          type="button"
          className={`mode-selector-button ${isPiecewise ? 'mode-selector-button--active' : ''}`}
          aria-pressed={isPiecewise}
          onClick={() => onChangeGraphMode('piecewise')}
        >
          Piecewise
        </button>
        <button
          type="button"
          className={`mode-selector-button ${isInequality ? 'mode-selector-button--active' : ''}`}
          aria-pressed={isInequality}
          onClick={() => onChangeGraphMode('inequality')}
        >
          Inequality
        </button>
        <button
          type="button"
          className={`mode-selector-button ${isPolar ? 'mode-selector-button--active' : ''}`}
          aria-pressed={isPolar}
          onClick={() => onChangeGraphMode('polar')}
        >
          Polar
        </button>
        <button
          type="button"
          className={`mode-selector-button ${isSurface3D ? 'mode-selector-button--active' : ''}`}
          aria-pressed={isSurface3D}
          onClick={() => onChangeGraphMode('surface3d')}
        >
          3D
        </button>
      </div>

      {isSurface3D && surface3d ? (
        <Surface3DEditor
          expression={surface3d.expression}
          validation={surface3d.validation}
          plotState={surface3d.plotState}
          onChangeExpression={surface3d.onChangeExpression}
          onSubmit={onGraphAction}
        />
      ) : isPolar && polar ? (
        <PolarEditor
          expression={polar.expression}
          validation={polar.validation}
          plotState={polar.plotState}
          onChangeExpression={polar.onChangeExpression}
          onSubmit={onGraphAction}
        />
      ) : isPiecewise && piecewise ? (
        <PiecewiseEditor
          branches={piecewise.branches}
          validation={piecewise.validation}
          plotState={piecewise.plotState}
          onAddBranch={piecewise.onAddBranch}
          onChangeExpression={piecewise.onChangeExpression}
          onChangeCondition={piecewise.onChangeCondition}
          onRemoveOrResetBranch={piecewise.onRemoveOrResetBranch}
          onSubmit={onGraphAction}
        />
      ) : isInequality && inequality ? (
        <InequalityEditor
          conditions={inequality.conditions}
          validation={inequality.validation}
          plotState={inequality.plotState}
          onAddCondition={inequality.onAddCondition}
          onChangeCondition={inequality.onChangeCondition}
          onRemoveOrResetCondition={inequality.onRemoveOrResetCondition}
          onSubmit={onGraphAction}
        />
      ) : isImplicit && implicit ? (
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
            {isSurface3D || isImplicit || isInequality
              ? 'Bounds & Resolution'
              : isParametric || isPolar
                ? 'Parameter & Sampling'
                : 'Interval & Sampling'}
          </strong>
          <span>
            {isSurface3D && surface3d
              ? `${intervalSummary} · ${surface3d.nx}×${surface3d.ny}`
              : isImplicit && implicit
              ? `${intervalSummary} · ${implicit.resolution}×${implicit.resolution}`
              : isInequality && inequality
                ? `${intervalSummary} · ${inequality.resolution}×${inequality.resolution}`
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
        {isSurface3D && surface3d ? (
          <>
            <IntervalControls
              inputs={{
                xMinInput: surface3d.xMinInput,
                xMaxInput: surface3d.xMaxInput,
              }}
              validation={surface3d.xValidation}
              heading="X bounds"
              headingId="surface3d-x-bounds-heading"
              minLabel="x min"
              maxLabel="x max"
              minAriaLabel="3D x minimum"
              maxAriaLabel="3D x maximum"
              onChangeXMin={surface3d.onUpdateXMin}
              onChangeXMax={surface3d.onUpdateXMax}
            />
            <IntervalControls
              inputs={{
                xMinInput: surface3d.yMinInput,
                xMaxInput: surface3d.yMaxInput,
              }}
              validation={surface3d.yValidation}
              heading="Y bounds"
              headingId="surface3d-y-bounds-heading"
              minLabel="y min"
              maxLabel="y max"
              minAriaLabel="3D y minimum"
              maxAriaLabel="3D y maximum"
              onChangeXMin={surface3d.onUpdateYMin}
              onChangeXMax={surface3d.onUpdateYMax}
            />
            <section
              className="control-section"
              aria-labelledby="surface3d-grid-heading"
            >
              <h2 id="surface3d-grid-heading">Grid &amp; display</h2>
              <div className="sampling-row">
                <label>
                  <span>nx</span>
                  <input
                    type="number"
                    value={surface3d.nx}
                    min={2}
                    max={500}
                    step={1}
                    aria-label="3D grid X samples"
                    aria-invalid={
                      Boolean(surface3d.gridValidation.nxError) ||
                      Boolean(surface3d.gridValidation.productError)
                    }
                    onChange={(event) =>
                      surface3d.onUpdateNx(Number(event.target.value))
                    }
                  />
                </label>
                <label>
                  <span>ny</span>
                  <input
                    type="number"
                    value={surface3d.ny}
                    min={2}
                    max={500}
                    step={1}
                    aria-label="3D grid Y samples"
                    aria-invalid={
                      Boolean(surface3d.gridValidation.nyError) ||
                      Boolean(surface3d.gridValidation.productError)
                    }
                    onChange={(event) =>
                      surface3d.onUpdateNy(Number(event.target.value))
                    }
                  />
                </label>
              </div>
              {!surface3d.gridValidation.isValid && (
                <p className="equation-error" role="alert">
                  <span>
                    {surface3d.gridValidation.productError ??
                      surface3d.gridValidation.nxError ??
                      surface3d.gridValidation.nyError}
                  </span>
                </p>
              )}
              <div
                className="mode-selector"
                role="group"
                aria-label="3D render mode"
                style={{ marginTop: 10, marginBottom: 8 }}
              >
                {(
                  [
                    ['solid', 'Solid'],
                    ['wireframe', 'Wireframe'],
                    ['combined', 'Combined'],
                  ] as [Surface3DRenderMode, string][]
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    className={`mode-selector-button ${surface3d.renderMode === mode ? 'mode-selector-button--active' : ''}`}
                    aria-pressed={surface3d.renderMode === mode}
                    onClick={() => surface3d.onChangeRenderMode(mode)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <label className="toggle-row">
                <span>Normalize Z scale</span>
                <input
                  type="checkbox"
                  checked={surface3d.normalizeZScale}
                  onChange={surface3d.onToggleNormalizeZScale}
                  aria-label="Normalize Z scale"
                />
              </label>
            </section>
          </>
        ) : isInequality && inequality ? (
          <>
            <IntervalControls
              inputs={intervalInputs}
              validation={intervalValidation}
              heading="X bounds"
              headingId="inequality-x-bounds-heading"
              minLabel="x min"
              maxLabel="x max"
              minAriaLabel="x minimum"
              maxAriaLabel="x maximum"
              onChangeXMin={onUpdateXMin}
              onChangeXMax={onUpdateXMax}
            />
            <IntervalControls
              inputs={{
                xMinInput: inequality.yMinInput,
                xMaxInput: inequality.yMaxInput,
              }}
              validation={inequality.yValidation}
              heading="Y bounds"
              headingId="inequality-y-bounds-heading"
              minLabel="y min"
              maxLabel="y max"
              minAriaLabel="y minimum"
              maxAriaLabel="y maximum"
              onChangeXMin={inequality.onUpdateYMin}
              onChangeXMax={inequality.onUpdateYMax}
            />
            <section className="control-section" aria-labelledby="inequality-resolution-heading">
              <h2 id="inequality-resolution-heading">Grid resolution</h2>
              <div className="sampling-row">
                <label>
                  <span>Resolution</span>
                  <input
                    type="number"
                    value={inequality.resolution}
                    min={20}
                    max={200}
                    step={10}
                    aria-label="Inequality grid resolution"
                    aria-invalid={!inequality.resolutionValidation.isValid}
                    onChange={(event) =>
                      inequality.onUpdateResolution(Number(event.target.value))
                    }
                  />
                </label>
              </div>
              {!inequality.resolutionValidation.isValid &&
                inequality.resolutionValidation.message && (
                  <p className="equation-error" role="alert">
                    <span>{inequality.resolutionValidation.message}</span>
                  </p>
                )}
            </section>
          </>
        ) : isImplicit && implicit ? (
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
        ) : isPolar && polar ? (
          <>
            <IntervalControls
              inputs={{
                xMinInput: polar.thetaMinInput,
                xMaxInput: polar.thetaMaxInput,
              }}
              validation={polar.thetaValidation}
              heading="Angle interval"
              headingId="polar-interval-heading"
              minLabel="θ min"
              maxLabel="θ max"
              minAriaLabel="theta minimum"
              maxAriaLabel="theta maximum"
              onChangeXMin={polar.onUpdateThetaMin}
              onChangeXMax={polar.onUpdateThetaMax}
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
