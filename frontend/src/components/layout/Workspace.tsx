import type { Theme } from '../../hooks/useTheme'
import type {
  BackendConnectionPhase,
  EquationPlotState,
  GraphInterval,
  GraphMode,
  GraphViewOptions,
  IntervalInputState,
  IntervalValidationResult,
  PolarInputProps,
  SamplingConfig,
  Surface3DInputProps,
  ValidatedEquation,
} from '../../types/workspace'
import { AnalysisPanel } from '../analysis/AnalysisPanel'
import {
  EquationPanel,
  type ImplicitInputProps,
  type InequalityInputProps,
  type ParametricInputProps,
  type PiecewiseInputProps,
} from '../equation/EquationPanel'
import { GraphWorkspace } from '../graph/GraphWorkspace'

interface WorkspaceProps {
  theme: Theme
  graphMode: GraphMode
  onChangeGraphMode: (mode: GraphMode) => void
  equations: ValidatedEquation[]
  plotStates: Record<string, EquationPlotState>
  connectionPhase: BackendConnectionPhase
  isPlotting: boolean
  hasRetryableError: boolean
  lastAddedId: string | null
  intervalInputs: IntervalInputState
  intervalValidation: IntervalValidationResult
  displayInterval: GraphInterval
  parametric: ParametricInputProps
  implicit: ImplicitInputProps
  piecewise: PiecewiseInputProps
  inequality: InequalityInputProps
  polar?: PolarInputProps
  surface3d?: Surface3DInputProps
  sampling: SamplingConfig
  viewOptions: GraphViewOptions
  hasNonEmptyEquation: boolean
  hasInvalidEquation: boolean
  isGraphExpanded: boolean
  statusMessage: string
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
  onRetryPlot: () => void
  onToggleExpand: () => void
}

export function Workspace({
  theme,
  graphMode,
  onChangeGraphMode,
  equations,
  plotStates,
  connectionPhase,
  isPlotting,
  hasRetryableError,
  lastAddedId,
  intervalInputs,
  intervalValidation,
  displayInterval,
  parametric,
  implicit,
  piecewise,
  inequality,
  polar,
  surface3d,
  sampling,
  viewOptions,
  hasNonEmptyEquation,
  hasInvalidEquation,
  isGraphExpanded,
  statusMessage,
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
  onRetryPlot,
  onToggleExpand,
}: WorkspaceProps) {
  return (
    <main
      className={`workspace ${isGraphExpanded ? 'workspace--expanded' : ''}`}
    >
      <aside className="left-panel" aria-label="Equation workspace">
        <EquationPanel
          graphMode={graphMode}
          onChangeGraphMode={onChangeGraphMode}
          equations={equations}
          plotStates={plotStates}
          isPlotting={isPlotting}
          lastAddedId={lastAddedId}
          intervalInputs={intervalInputs}
          intervalValidation={intervalValidation}
          parametric={parametric}
          implicit={implicit}
          piecewise={piecewise}
          inequality={inequality}
          polar={polar}
          surface3d={surface3d}
          sampling={sampling}
          hasNonEmptyEquation={hasNonEmptyEquation}
          hasInvalidEquation={hasInvalidEquation}
          onAutoFocusHandled={onAutoFocusHandled}
          onChangeExpression={onChangeExpression}
          onToggleVisibility={onToggleVisibility}
          onAddEquation={onAddEquation}
          onRemoveOrResetEquation={onRemoveOrResetEquation}
          onUpdateXMin={onUpdateXMin}
          onUpdateXMax={onUpdateXMax}
          onUpdateSamplingPoints={onUpdateSamplingPoints}
          onToggleAdaptiveSampling={onToggleAdaptiveSampling}
          onResetWorkspace={onResetWorkspace}
          onGraphAction={onGraphAction}
        />
      </aside>

      <section className="graph-panel" aria-label="Graph workspace">
        <GraphWorkspace
          theme={theme}
          graphMode={graphMode}
          equations={equations}
          plotStates={plotStates}
          parametric={parametric}
          implicit={implicit}
          piecewise={piecewise}
          inequality={inequality}
          polar={polar}
          surface3d={surface3d}
          connectionPhase={connectionPhase}
          isPlotting={isPlotting}
          hasRetryableError={hasRetryableError}
          interval={displayInterval}
          sampling={sampling}
          viewOptions={viewOptions}
          isIntervalValid={intervalValidation.isValid}
          hasExpression={hasNonEmptyEquation}
          isExpanded={isGraphExpanded}
          statusMessage={statusMessage}
          onToggleExpand={onToggleExpand}
          onRetry={onRetryPlot}
        />
      </section>

      <aside className="right-panel" aria-label="Mathematical analysis">
        <AnalysisPanel
          graphMode={graphMode}
          hasExpression={hasNonEmptyEquation}
          equations={equations}
          plotStates={plotStates}
          parametric={parametric}
          implicit={implicit}
          piecewise={piecewise}
          inequality={inequality}
          polar={polar}
          surface3d={surface3d}
          interval={displayInterval}
          sampling={sampling}
          isXIntervalValid={intervalValidation.isValid}
        />
      </aside>
    </main>
  )
}
