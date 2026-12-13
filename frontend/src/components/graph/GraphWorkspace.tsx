import {
  Maximize2,
  Minimize2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { useMemo } from 'react'
import type {
  GraphInterval,
  GraphViewOptions,
  SamplingConfig,
} from '../../types/workspace'
import { MathText } from '../common/MathText'

interface GraphWorkspaceProps {
  interval: GraphInterval
  sampling: SamplingConfig
  viewOptions: GraphViewOptions
  isIntervalValid: boolean
  hasExpression: boolean
  isExpanded: boolean
  statusMessage: string
  onToggleExpand: () => void
}

function formatTick(value: number): string {
  const rounded = Math.round(value * 100) / 100
  return Object.is(rounded, -0) ? '0' : String(rounded)
}

export function GraphWorkspace({
  interval,
  sampling,
  viewOptions,
  isIntervalValid,
  hasExpression,
  isExpanded,
  statusMessage,
  onToggleExpand,
}: GraphWorkspaceProps) {
  const xTicks = useMemo(() => {
    if (!isIntervalValid) return [-10, -5, 0, 5, 10]
    const span = interval.xMax - interval.xMin
    return [0, 0.25, 0.5, 0.75, 1].map((t) => interval.xMin + span * t)
  }, [interval.xMin, interval.xMax, isIntervalValid])

  const yTicks = [10, 5, 0, -5, -10]

  const xAxisZeroPercent = useMemo(() => {
    if (!isIntervalValid) return 50
    if (interval.xMin <= 0 && interval.xMax >= 0) {
      return ((0 - interval.xMin) / (interval.xMax - interval.xMin)) * 100
    }
    return interval.xMin > 0 ? 0 : 100
  }, [interval.xMin, interval.xMax, isIntervalValid])

  const xAxisVisible =
    viewOptions.showAxes &&
    (!isIntervalValid || (interval.xMin <= 0 && interval.xMax >= 0))

  return (
    <div className="graph-container">
      <div className="graph-toolbar">
        <div>
          <p className="eyebrow">Cartesian workspace</p>
          <h2>Graph</h2>
        </div>

        <div className="graph-toolbar-actions">
          <button
            className="icon-button"
            type="button"
            disabled
            aria-label="Zoom in"
            title="Available after plotting"
          >
            <ZoomIn size={16} />
          </button>
          <button
            className="icon-button"
            type="button"
            disabled
            aria-label="Zoom out"
            title="Available after plotting"
          >
            <ZoomOut size={16} />
          </button>
          <button
            className="icon-button"
            type="button"
            disabled
            aria-label="Reset viewport"
            title="Available after plotting"
          >
            <RotateCcw size={15} />
          </button>
          <span className="toolbar-separator" aria-hidden="true" />
          <button
            className="icon-button"
            type="button"
            aria-label={isExpanded ? 'Restore workspace panels' : 'Expand graph'}
            title={isExpanded ? 'Restore workspace panels' : 'Expand graph'}
            onClick={onToggleExpand}
          >
            {isExpanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
        </div>
      </div>

      <div className="graph-stage">
        {viewOptions.showAxes && (
          <>
            <div className="axis-label axis-label-y" aria-hidden="true">
              <MathText tex="y" />
            </div>
            <div className="axis-label axis-label-x" aria-hidden="true">
              <MathText tex="x" />
            </div>
          </>
        )}

        <div
          className={`plot-grid ${viewOptions.showGrid ? '' : 'plot-grid--no-grid'}`}
          aria-label="Empty Cartesian graph canvas"
        >
          {/* Reserved mount surface for interactive Plotly.js canvas in Milestone F2 */}
          <div
            id="graph-plot-surface"
            className="plot-surface-slot"
            data-plot-engine="plotly"
            aria-hidden="true"
          />

          {viewOptions.showAxes && (
            <>
              <div className="axis axis-x" />
              {xAxisVisible && (
                <div
                  className="axis axis-y"
                  style={{ left: `${xAxisZeroPercent}%` }}
                />
              )}
            </>
          )}

          {viewOptions.showTicks && (
            <>
              <div className="ticks-x" aria-hidden="true">
                {xTicks.map((tick, index) => (
                  <span
                    key={`x-${index}`}
                    className="tick-label tick-label-x"
                    style={{ left: `${index * 25}%` }}
                  >
                    {formatTick(tick)}
                  </span>
                ))}
              </div>
              <div className="ticks-y" aria-hidden="true">
                {yTicks.map((tick, index) => {
                  if (tick === 0 && xAxisVisible && xTicks.includes(0)) {
                    return null
                  }
                  return (
                    <span
                      key={`y-${index}`}
                      className="tick-label tick-label-y"
                      style={{
                        top: `${index * 25}%`,
                        left: xAxisVisible
                          ? `calc(${xAxisZeroPercent}% + 6px)`
                          : '8px',
                      }}
                    >
                      {formatTick(tick)}
                    </span>
                  )
                })}
              </div>
            </>
          )}

          <div className="graph-empty-state">
            <div className="empty-plot-icon" aria-hidden="true">
              <svg viewBox="0 0 48 48">
                <path d="M8 34.5c7-1 8.2-13.8 16-16.5 6-2.1 9.8 4.1 16-8" />
                <circle cx="8" cy="34.5" r="2" />
                <circle cx="40" cy="10" r="2" />
              </svg>
            </div>
            <h3>
              {hasExpression ? 'Graph canvas reserved' : 'Begin with an equation'}
            </h3>
            <p>
              {hasExpression
                ? 'Interactive Plotly rendering and backend evaluation will appear here.'
                : 'Enter an expression and select Graph to create and analyze your plot.'}
            </p>
          </div>
        </div>
      </div>

      <div className="graph-status">
        <span className="status-indicator">
          <span className="status-dot" aria-hidden="true" />
          <span>{statusMessage}</span>
        </span>
        <span className="status-divider" />
        <span>
          x: {isIntervalValid ? `${interval.xMin} to ${interval.xMax}` : 'invalid'}
        </span>
        <span className="status-divider" />
        <span>y: −10 to 10 (auto)</span>
        <span className="status-divider" />
        <span>
          {sampling.points} pts · {sampling.adaptive ? 'Adaptive' : 'Uniform'}
        </span>
      </div>
    </div>
  )
}
