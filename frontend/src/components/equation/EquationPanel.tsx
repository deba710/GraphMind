import { LineChart, RotateCcw } from 'lucide-react'
import type {
  EquationItem,
  GraphInterval,
  SamplingConfig,
} from '../../types/workspace'
import { MathText } from '../common/MathText'
import { EquationEditor } from './EquationEditor'

interface EquationPanelProps {
  equations: EquationItem[]
  interval: GraphInterval
  sampling: SamplingConfig
  isIntervalValid: boolean
  onChangeExpression: (id: string, expression: string) => void
  onToggleVisibility: (id: string) => void
  onAddEquation: () => void
  onRemoveEquation: (id: string) => void
  onUpdateInterval: (field: keyof GraphInterval, value: number) => void
  onUpdateSamplingPoints: (value: number) => void
  onToggleAdaptiveSampling: () => void
  onResetWorkspace: () => void
  onGraphAction: () => void
}

export function EquationPanel({
  equations,
  interval,
  sampling,
  isIntervalValid,
  onChangeExpression,
  onToggleVisibility,
  onAddEquation,
  onRemoveEquation,
  onUpdateInterval,
  onUpdateSamplingPoints,
  onToggleAdaptiveSampling,
  onResetWorkspace,
  onGraphAction,
}: EquationPanelProps) {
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
        onChangeExpression={onChangeExpression}
        onToggleVisibility={onToggleVisibility}
        onAddEquation={onAddEquation}
        onRemoveEquation={onRemoveEquation}
      />

      <section className="control-section" aria-labelledby="interval-heading">
        <div className="section-title-row">
          <h2 id="interval-heading">Graph interval</h2>
          <span className="math-badge" aria-hidden="true">
            <MathText tex={`[${interval.xMin},\\,${interval.xMax}]`} />
          </span>
        </div>
        <div className="interval-grid">
          <label>
            <span>x min</span>
            <input
              type="number"
              step="any"
              value={interval.xMin}
              onChange={(event) =>
                onUpdateInterval('xMin', Number(event.target.value))
              }
            />
          </label>
          <label>
            <span>x max</span>
            <input
              type="number"
              step="any"
              value={interval.xMax}
              onChange={(event) =>
                onUpdateInterval('xMax', Number(event.target.value))
              }
            />
          </label>
        </div>
        {!isIntervalValid && (
          <p className="field-error" role="alert">
            x min must be strictly less than x max.
          </p>
        )}
      </section>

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
          className="graph-action-button"
          onClick={onGraphAction}
        >
          <LineChart size={16} />
          <span>Graph</span>
        </button>
        <p className="graph-action-hint">
          Plotting and symbolic analysis connect in the API milestone.
        </p>
      </section>
    </div>
  )
}
