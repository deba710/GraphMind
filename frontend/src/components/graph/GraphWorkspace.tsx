import {
  AlertCircle,
  Loader2,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Theme } from '../../hooks/useTheme'
import type {
  BackendConnectionPhase,
  EquationPlotState,
  GraphInterval,
  GraphMode,
  GraphViewOptions,
  SamplingConfig,
  ValidatedEquation,
} from '../../types/workspace'
import {
  buildDiscontinuityShapes,
  buildImplicitPlotlyTraces,
  buildParametricPlotlyTraces,
  buildPlotlyConfig,
  buildPlotlyLayout,
  buildPlotlyTraces,
  computeImplicitViewportRanges,
  computeInitialYRange,
  computeParametricViewportRanges,
} from '../../utils/plotlyTransform'
import { MathText } from '../common/MathText'
import type {
  ImplicitInputProps,
  ParametricInputProps,
} from '../equation/EquationPanel'
import {
  PlotlyCanvas,
  type PlotlyCanvasHandle,
  type ViewportRange,
} from './PlotlyCanvas'

interface GraphWorkspaceProps {
  theme: Theme
  graphMode?: GraphMode
  equations: ValidatedEquation[]
  plotStates: Record<string, EquationPlotState>
  parametric?: ParametricInputProps
  implicit?: ImplicitInputProps
  connectionPhase: BackendConnectionPhase
  isPlotting: boolean
  hasRetryableError: boolean
  interval: GraphInterval
  sampling: SamplingConfig
  viewOptions: GraphViewOptions
  isIntervalValid: boolean
  hasExpression: boolean
  isExpanded: boolean
  statusMessage: string
  onToggleExpand: () => void
  onRetry: () => void
}

function formatTick(value: number): string {
  const rounded = Math.round(value * 100) / 100
  return Object.is(rounded, -0) ? '0' : String(rounded)
}

function formatRangeValue(value: number): string {
  if (
    Math.abs(value) >= 1000 ||
    (Math.abs(value) > 0 && Math.abs(value) < 0.01)
  ) {
    return value.toExponential(2)
  }
  const rounded = Math.round(value * 100) / 100
  return Object.is(rounded, -0) ? '0' : String(rounded)
}

function getLoadingPillText(phase: BackendConnectionPhase): string {
  switch (phase) {
    case 'connecting':
      return 'Connecting...'
    case 'waking_up':
      return 'Waking up engine...'
    default:
      return 'Calculating...'
  }
}

export function GraphWorkspace({
  theme,
  graphMode = 'cartesian',
  equations,
  plotStates,
  parametric,
  implicit,
  connectionPhase,
  isPlotting,
  hasRetryableError,
  interval,
  sampling,
  viewOptions,
  isIntervalValid,
  hasExpression,
  isExpanded,
  statusMessage,
  onToggleExpand,
  onRetry,
}: GraphWorkspaceProps) {
  const isParametric = graphMode === 'parametric' && Boolean(parametric)
  const isImplicit = graphMode === 'implicit' && Boolean(implicit)
  const plotlyCanvasRef = useRef<PlotlyCanvasHandle>(null)
  const plotGridRef = useRef<HTMLDivElement>(null)
  const [viewport, setViewport] = useState<ViewportRange | null>(null)
  const [isCompactCanvas, setIsCompactCanvas] = useState(false)

  useEffect(() => {
    const element = plotGridRef.current
    if (!element || typeof ResizeObserver === 'undefined') return

    const updateSize = () => {
      const width = element.clientWidth
      if (width > 0) {
        setIsCompactCanvas(width < 520)
      }
    }

    updateSize()
    const observer = new ResizeObserver(updateSize)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const handleViewportChange = useCallback((nextViewport: ViewportRange) => {
    setViewport(nextViewport)
  }, [])

  const parametricPlotState = parametric?.plotState
  const parametricData = isParametric ? parametricPlotState?.data ?? null : null
  const implicitPlotState = implicit?.plotState
  const implicitData = isImplicit ? implicitPlotState?.data ?? null : null

  const traces = useMemo(() => {
    if (isImplicit) {
      return implicitData ? buildImplicitPlotlyTraces(implicitData) : []
    }
    if (isParametric) {
      return parametricData ? buildParametricPlotlyTraces(parametricData) : []
    }
    return buildPlotlyTraces(equations, plotStates)
  }, [isImplicit, implicitData, isParametric, parametricData, equations, plotStates])

  const visibleResponses = useMemo(
    () =>
      isParametric || isImplicit
        ? []
        : equations
            .filter((eq) => eq.visible)
            .map((eq) => plotStates[eq.id]?.data)
            .filter((data): data is NonNullable<typeof data> => Boolean(data)),
    [isParametric, isImplicit, equations, plotStates],
  )

  const hasHiddenPlottedEquations = useMemo(
    () =>
      !isParametric &&
      !isImplicit &&
      equations.some(
        (eq) => !eq.visible && plotStates[eq.id]?.status === 'success',
      ),
    [isParametric, isImplicit, equations, plotStates],
  )

  const plotErrors = useMemo(() => {
    if (isImplicit) {
      const err =
        implicitPlotState?.status === 'error' ? implicitPlotState.error : null
      return err ? [{ id: 'implicit', index: 1, error: err }] : []
    }
    if (isParametric) {
      const err =
        parametricPlotState?.status === 'error'
          ? parametricPlotState.error
          : null
      return err ? [{ id: 'parametric', index: 1, error: err }] : []
    }
    return equations
      .map((eq, index) => ({
        id: eq.id,
        index: index + 1,
        error: plotStates[eq.id]?.error ?? null,
      }))
      .filter(
        (item): item is { id: string; index: number; error: string } =>
          Boolean(item.error),
      )
  }, [isImplicit, implicitPlotState, isParametric, parametricPlotState, equations, plotStates])

  const parametricRanges = useMemo(
    () =>
      isParametric ? computeParametricViewportRanges(parametricData) : null,
    [isParametric, parametricData],
  )

  const implicitRanges = useMemo(() => {
    if (!isImplicit) return null
    if (implicitData) return computeImplicitViewportRanges(implicitData)
    if (implicit) {
      return {
        xRange: [implicit.bounds.xMin, implicit.bounds.xMax] as [number, number],
        yRange: [implicit.bounds.yMin, implicit.bounds.yMax] as [number, number],
      }
    }
    return null
  }, [isImplicit, implicitData, implicit])

  const defaultXRange = useMemo<[number, number]>(
    () =>
      isImplicit && implicitRanges
        ? implicitRanges.xRange
        : isParametric && parametricRanges
          ? parametricRanges.xRange
          : [interval.xMin, interval.xMax],
    [isImplicit, implicitRanges, isParametric, parametricRanges, interval.xMin, interval.xMax],
  )

  const defaultYRange = useMemo<[number, number]>(
    () =>
      isImplicit && implicitRanges
        ? implicitRanges.yRange
        : isParametric && parametricRanges
          ? parametricRanges.yRange
          : computeInitialYRange(visibleResponses),
    [isImplicit, implicitRanges, isParametric, parametricRanges, visibleResponses],
  )

  const discontinuityShapes = useMemo(
    () =>
      isImplicit
        ? []
        : isParametric
          ? []
          : buildDiscontinuityShapes(equations, plotStates),
    [isParametric, isImplicit, equations, plotStates],
  )

  const activeTInterval = parametric?.displayTInterval ?? interval
  const uiRevision = isParametric
    ? `parametric:${activeTInterval.xMin}:${activeTInterval.xMax}`
    : isImplicit && implicitRanges
      ? `implicit:${implicitRanges.xRange[0]}:${implicitRanges.xRange[1]}:${implicitRanges.yRange[0]}:${implicitRanges.yRange[1]}`
      : `cartesian:${interval.xMin}:${interval.xMax}`

  const plotlyLayout = useMemo(
    () =>
      buildPlotlyLayout({
        theme,
        interval,
        xRange: isParametric ? defaultXRange : undefined,
        ...(isImplicit ? { xRange: defaultXRange } : {}),
        yRange: defaultYRange,
        viewOptions,
        compact: isCompactCanvas,
        uiRevision,
        shapes: discontinuityShapes,
        equalAspectRatio: isParametric || isImplicit,
      }),
    [
      theme,
      interval,
      isParametric,
      isImplicit,
      defaultXRange,
      defaultYRange,
      viewOptions,
      isCompactCanvas,
      uiRevision,
      discontinuityShapes,
    ],
  )

  const plotlyConfig = useMemo(() => buildPlotlyConfig(), [])

  const hasActivePlot = traces.length > 0

  const emptyGridInterval = isParametric ? { xMin: -10, xMax: 10 } : interval
  const activeIntervalValid = isImplicit
    ? Boolean(isIntervalValid && implicit?.yValidation.isValid)
    : isParametric
      ? Boolean(parametric?.tValidation.isValid)
      : isIntervalValid
  const activeHasExpression = isImplicit
    ? Boolean(implicit?.expression.trim())
    : isParametric
      ? Boolean(
          parametric?.xExpression.trim() && parametric?.yExpression.trim(),
        )
      : hasExpression

  const xTicks = useMemo(() => {
    if (!isParametric && !isIntervalValid) return [-10, -5, 0, 5, 10]
    const span = emptyGridInterval.xMax - emptyGridInterval.xMin
    return [0, 0.25, 0.5, 0.75, 1].map(
      (t) => emptyGridInterval.xMin + span * t,
    )
  }, [
    isParametric,
    isIntervalValid,
    emptyGridInterval.xMin,
    emptyGridInterval.xMax,
  ])

  const yTicks = [10, 5, 0, -5, -10]

  const xAxisZeroPercent = useMemo(() => {
    if (!isParametric && !isIntervalValid) return 50
    if (emptyGridInterval.xMin <= 0 && emptyGridInterval.xMax >= 0) {
      return (
        ((0 - emptyGridInterval.xMin) /
          (emptyGridInterval.xMax - emptyGridInterval.xMin)) *
        100
      )
    }
    return emptyGridInterval.xMin > 0 ? 0 : 100
  }, [
    isParametric,
    isIntervalValid,
    emptyGridInterval.xMin,
    emptyGridInterval.xMax,
  ])

  const xAxisVisible =
    viewOptions.showAxes &&
    ((!isParametric && !isIntervalValid) ||
      (emptyGridInterval.xMin <= 0 && emptyGridInterval.xMax >= 0))

  const activeXRange = hasActivePlot && viewport ? viewport.xRange : defaultXRange
  const activeYRange = hasActivePlot && viewport ? viewport.yRange : defaultYRange

  return (
    <div className="graph-container">
      <div className="graph-toolbar">
        <div>
          <p className="eyebrow">
            {isImplicit
              ? 'Implicit workspace'
              : isParametric
                ? 'Parametric workspace'
                : 'Cartesian workspace'}
          </p>
          <h2>Graph</h2>
        </div>

        <div className="graph-toolbar-actions">
          <button
            className="icon-button"
            type="button"
            disabled={!hasActivePlot}
            aria-label="Zoom in"
            title={hasActivePlot ? 'Zoom in' : 'Available after plotting'}
            onClick={() => plotlyCanvasRef.current?.zoomBy(0.75)}
          >
            <ZoomIn size={16} />
          </button>
          <button
            className="icon-button"
            type="button"
            disabled={!hasActivePlot}
            aria-label="Zoom out"
            title={hasActivePlot ? 'Zoom out' : 'Available after plotting'}
            onClick={() => plotlyCanvasRef.current?.zoomBy(1.35)}
          >
            <ZoomOut size={16} />
          </button>
          <button
            className="icon-button"
            type="button"
            disabled={!hasActivePlot}
            aria-label="Reset viewport"
            title={hasActivePlot ? 'Reset viewport' : 'Available after plotting'}
            onClick={() => plotlyCanvasRef.current?.resetView()}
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

      <div className={`graph-stage ${hasActivePlot ? 'graph-stage--plotted' : ''}`}>
        {!hasActivePlot && viewOptions.showAxes && (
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
          ref={plotGridRef}
          className={`plot-grid ${!hasActivePlot && !viewOptions.showGrid ? 'plot-grid--no-grid' : ''} ${hasActivePlot ? 'plot-grid--interactive' : ''}`}
          aria-label={
            isParametric
              ? hasActivePlot
                ? 'Interactive parametric graph'
                : 'Empty parametric graph canvas'
              : hasActivePlot
                ? 'Interactive Cartesian graph'
                : 'Empty Cartesian graph canvas'
          }
        >
          <div
            id="graph-plot-surface"
            className="plot-surface-slot"
            data-plot-engine="plotly"
          >
            {hasActivePlot && (
              <PlotlyCanvas
                ref={plotlyCanvasRef}
                traces={traces}
                layout={plotlyLayout}
                config={plotlyConfig}
                defaultXRange={defaultXRange}
                defaultYRange={defaultYRange}
                onViewportChange={handleViewportChange}
              />
            )}
          </div>

          {isPlotting && (
            <div className="graph-loading-pill" role="status" aria-live="polite">
              <Loader2 size={14} className="spin-icon" />
              <span>{getLoadingPillText(connectionPhase)}</span>
            </div>
          )}

          {plotErrors.length > 0 && (
            <div className="graph-error-banner" role="alert">
              <AlertCircle size={14} className="error-banner-icon" />
              <span className="error-banner-text">
                {isParametric
                  ? plotErrors[0].error
                  : `Eq ${plotErrors[0].index}: ${plotErrors[0].error}`}
              </span>
              {hasRetryableError && !isPlotting && (
                <button
                  type="button"
                  className="graph-retry-button"
                  onClick={onRetry}
                >
                  <RefreshCw size={12} />
                  <span>Retry</span>
                </button>
              )}
            </div>
          )}

          {!hasActivePlot && viewOptions.showAxes && (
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

          {!hasActivePlot && viewOptions.showTicks && (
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

          {!hasActivePlot && (
            <div className="graph-empty-state">
              <div className="empty-plot-icon" aria-hidden="true">
                <svg viewBox="0 0 48 48">
                  <path d="M8 34.5c7-1 8.2-13.8 16-16.5 6-2.1 9.8 4.1 16-8" />
                  <circle cx="8" cy="34.5" r="2" />
                  <circle cx="40" cy="10" r="2" />
                </svg>
              </div>
              <h3>
                {isPlotting
                  ? connectionPhase === 'waking_up'
                    ? 'Waking up the mathematical engine'
                    : connectionPhase === 'connecting'
                      ? 'Connecting to GraphMind engine'
                      : 'Calculating your graph'
                  : hasHiddenPlottedEquations
                    ? 'All plotted equations are hidden'
                    : activeHasExpression
                      ? 'Ready to graph'
                      : isParametric
                        ? 'Begin with parametric equations'
                        : 'Begin with an equation'}
              </h3>
              <p>
                {isPlotting
                  ? connectionPhase === 'waking_up'
                    ? 'Waking up the mathematical engine. This may take a little longer on the first visit.'
                    : 'Fetching coordinates and discontinuity analysis from the mathematical engine.'
                  : hasHiddenPlottedEquations
                    ? 'Toggle equation visibility on the left panel to display a curve.'
                    : activeHasExpression
                      ? 'Select Graph or press Enter to evaluate and plot your equation.'
                      : isParametric
                        ? 'Enter x(t) and y(t) expressions and select Graph to plot the curve.'
                        : 'Enter an expression and select Graph to create and analyze your plot.'}
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="graph-status">
        <span className="status-indicator">
          <span
            className={`status-dot ${plotErrors.length > 0 ? 'status-dot--error' : ''}`}
            aria-hidden="true"
          />
          <span>{statusMessage}</span>
        </span>
        <span className="status-divider" />
        {isParametric && (
          <>
            <span>
              t:{' '}
              {activeIntervalValid
                ? `${formatRangeValue(activeTInterval.xMin)} to ${formatRangeValue(activeTInterval.xMax)}`
                : 'invalid'}
            </span>
            <span className="status-divider" />
          </>
        )}
        <span>
          x:{' '}
          {isParametric
            ? hasActivePlot
              ? `${formatRangeValue(activeXRange[0])} to ${formatRangeValue(activeXRange[1])}`
              : '−10 to 10 (auto)'
            : activeIntervalValid
              ? `${formatRangeValue(activeXRange[0])} to ${formatRangeValue(activeXRange[1])}`
              : 'invalid'}
        </span>
        <span className="status-divider" />
        <span>
          {hasActivePlot
            ? `y: ${formatRangeValue(activeYRange[0])} to ${formatRangeValue(activeYRange[1])}`
            : 'y: −10 to 10 (auto)'}
        </span>
        <span className="status-divider" />
        <span>
          {sampling.points} pts · {sampling.adaptive ? 'Adaptive' : 'Uniform'}
        </span>
      </div>
    </div>
  )
}
