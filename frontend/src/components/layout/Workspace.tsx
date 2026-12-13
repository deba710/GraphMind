import type {
  EquationItem,
  GraphInterval,
  GraphViewOptions,
  SamplingConfig,
} from '../../types/workspace'
import { AnalysisPanel } from '../analysis/AnalysisPanel'
import { EquationPanel } from '../equation/EquationPanel'
import { GraphWorkspace } from '../graph/GraphWorkspace'

interface WorkspaceProps {
  equations: EquationItem[]
  interval: GraphInterval
  sampling: SamplingConfig
  viewOptions: GraphViewOptions
  isIntervalValid: boolean
  hasExpression: boolean
  isGraphExpanded: boolean
  statusMessage: string
  onChangeExpression: (id: string, expression: string) => void
  onToggleVisibility: (id: string) => void
  onAddEquation: () => void
  onRemoveEquation: (id: string) => void
  onUpdateInterval: (field: keyof GraphInterval, value: number) => void
  onUpdateSamplingPoints: (value: number) => void
  onToggleAdaptiveSampling: () => void
  onResetWorkspace: () => void
  onGraphAction: () => void
  onToggleExpand: () => void
}

export function Workspace({
  equations,
  interval,
  sampling,
  viewOptions,
  isIntervalValid,
  hasExpression,
  isGraphExpanded,
  statusMessage,
  onChangeExpression,
  onToggleVisibility,
  onAddEquation,
  onRemoveEquation,
  onUpdateInterval,
  onUpdateSamplingPoints,
  onToggleAdaptiveSampling,
  onResetWorkspace,
  onGraphAction,
  onToggleExpand,
}: WorkspaceProps) {
  return (
    <main
      className={`workspace ${isGraphExpanded ? 'workspace--expanded' : ''}`}
    >
      <aside className="left-panel" aria-label="Equation workspace">
        <EquationPanel
          equations={equations}
          interval={interval}
          sampling={sampling}
          isIntervalValid={isIntervalValid}
          onChangeExpression={onChangeExpression}
          onToggleVisibility={onToggleVisibility}
          onAddEquation={onAddEquation}
          onRemoveEquation={onRemoveEquation}
          onUpdateInterval={onUpdateInterval}
          onUpdateSamplingPoints={onUpdateSamplingPoints}
          onToggleAdaptiveSampling={onToggleAdaptiveSampling}
          onResetWorkspace={onResetWorkspace}
          onGraphAction={onGraphAction}
        />
      </aside>

      <section className="graph-panel" aria-label="Graph workspace">
        <GraphWorkspace
          interval={interval}
          sampling={sampling}
          viewOptions={viewOptions}
          isIntervalValid={isIntervalValid}
          hasExpression={hasExpression}
          isExpanded={isGraphExpanded}
          statusMessage={statusMessage}
          onToggleExpand={onToggleExpand}
        />
      </section>

      <aside className="right-panel" aria-label="Mathematical analysis">
        <AnalysisPanel hasExpression={hasExpression} />
      </aside>
    </main>
  )
}
