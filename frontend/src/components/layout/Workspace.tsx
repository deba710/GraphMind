import type { Theme } from '../../hooks/useTheme'
import type {
  BackendConnectionPhase,
  EquationPlotState,
  GraphInterval,
  GraphViewOptions,
  IntervalInputState,
  IntervalValidationResult,
  SamplingConfig,
  ValidatedEquation,
} from '../../types/workspace'
import { AnalysisPanel } from '../analysis/AnalysisPanel'
import { EquationPanel } from '../equation/EquationPanel'
import { GraphWorkspace } from '../graph/GraphWorkspace'

interface WorkspaceProps {
  theme: Theme
  equations: ValidatedEquation[]
  plotStates: Record<string, EquationPlotState>
  connectionPhase: BackendConnectionPhase
  isPlotting: boolean
  hasRetryableError: boolean
  lastAddedId: string | null
  intervalInputs: IntervalInputState
  intervalValidation: IntervalValidationResult
  displayInterval: GraphInterval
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
  equations,
  plotStates,
  connectionPhase,
  isPlotting,
  hasRetryableError,
  lastAddedId,
  intervalInputs,
  intervalValidation,
  displayInterval,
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
          equations={equations}
          plotStates={plotStates}
          isPlotting={isPlotting}
          lastAddedId={lastAddedId}
          intervalInputs={intervalInputs}
          intervalValidation={intervalValidation}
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
          equations={equations}
          plotStates={plotStates}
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
          hasExpression={hasNonEmptyEquation}
          equations={equations}
          plotStates={plotStates}
        />
      </aside>
    </main>
  )
}
