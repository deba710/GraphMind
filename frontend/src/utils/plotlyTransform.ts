import type { Config, Data, Layout, Shape } from 'plotly.js-dist-min'
import type { Theme } from '../hooks/useTheme'
import type {
  GraphCoordinatePoint,
  GraphResponsePayload,
} from '../services/graphTypes'
import type { DiscontinuityResult } from '../types/analysis'
import type {
  EquationPlotState,
  GraphInterval,
  GraphViewOptions,
  ValidatedEquation,
} from '../types/workspace'

const BREAKING_DISCONTINUITY_TYPES = new Set<DiscontinuityResult['type']>([
  'vertical_asymptote',
  'jump_discontinuity',
  'unknown',
])

export interface PlotlySeries {
  x: (number | null)[]
  y: (number | null)[]
}

/**
 * Converts backend coordinate samples into Plotly x/y arrays while guaranteeing
 * that lines never connect across undefined regions, vertical asymptotes, or
 * jump discontinuities.
 *
 * Backend `generate_coordinates` inserts `y: null` at denominator (`ast.Div`)
 * roots and domain errors, whereas expressions without `/` (such as `tan(x)`)
 * can have finite samples straddling a pole. We therefore insert `null` gaps
 * both at non-finite/null coordinates and whenever consecutive finite samples
 * straddle a breaking discontinuity reported by the backend.
 */
export function buildSeriesWithDiscontinuities(
  coordinates: GraphCoordinatePoint[],
  discontinuities: DiscontinuityResult[],
): PlotlySeries {
  const breakPoints = discontinuities
    .filter((item) => BREAKING_DISCONTINUITY_TYPES.has(item.type))
    .map((item) => item.x)
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => a - b)

  const x: (number | null)[] = []
  const y: (number | null)[] = []

  let lastFiniteX: number | null = null
  let breakCursor = 0

  const pushGap = () => {
    if (x.length > 0 && x[x.length - 1] !== null) {
      x.push(null)
      y.push(null)
    }
  }

  for (const point of coordinates) {
    if (
      point.y === null ||
      point.y === undefined ||
      !Number.isFinite(point.x) ||
      !Number.isFinite(point.y)
    ) {
      pushGap()
      lastFiniteX = null
      continue
    }

    if (lastFiniteX !== null) {
      while (
        breakCursor < breakPoints.length &&
        breakPoints[breakCursor] <= lastFiniteX
      ) {
        breakCursor += 1
      }

      let crossesDiscontinuity = false
      while (
        breakCursor < breakPoints.length &&
        breakPoints[breakCursor] <= point.x
      ) {
        crossesDiscontinuity = true
        breakCursor += 1
      }

      if (crossesDiscontinuity) {
        pushGap()
      }
    }

    x.push(point.x)
    y.push(point.y)
    lastFiniteX = point.x
  }

  if (x.length > 0 && x[x.length - 1] === null) {
    x.pop()
    y.pop()
  }

  return { x, y }
}

function quantile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0
  if (sorted.length === 1) return sorted[0]
  const index = (sorted.length - 1) * p
  const lower = Math.floor(index)
  const upper = Math.ceil(index)
  if (lower === upper) return sorted[lower]
  const weight = index - lower
  return sorted[lower] * (1 - weight) + sorted[upper] * weight
}

/**
 * Computes an initial `[yMin, yMax]` viewport range without discarding any
 * valid coordinate points from the Plotly trace data.
 *
 * When vertical asymptotes or extreme outliers cause massive y-spikes (for
 * example `tan(x)` with adaptive sampling reaching ±1e5), an unconstrained
 * autorange flattens the ordinary curve near y = 0. In that case we derive a
 * robust core range from the 5th–95th percentiles and IQR while keeping all
 * underlying points interactive for manual zoom/pan.
 */
export function computeInitialYRange(
  responses: GraphResponsePayload[],
): [number, number] {
  const finiteY: number[] = []
  let hasAsymptote = false

  for (const response of responses) {
    if (
      response.discontinuities.some((d) => d.type === 'vertical_asymptote')
    ) {
      hasAsymptote = true
    }
    for (const point of response.coordinates) {
      if (point.y !== null && Number.isFinite(point.y)) {
        finiteY.push(point.y)
      }
    }
  }

  if (finiteY.length === 0) {
    return [-10, 10]
  }

  finiteY.sort((a, b) => a - b)
  const minY = finiteY[0]
  const maxY = finiteY[finiteY.length - 1]

  if (minY === maxY) {
    const pad = Math.max(Math.abs(minY) * 0.25, 2)
    return [minY - pad, maxY + pad]
  }

  const q05 = quantile(finiteY, 0.05)
  const q25 = quantile(finiteY, 0.25)
  const q75 = quantile(finiteY, 0.75)
  const q95 = quantile(finiteY, 0.95)
  const coreSpan = Math.max(q95 - q05, q75 - q25, 1)
  const totalSpan = maxY - minY

  const hasExtremeSpikes =
    totalSpan > 15 * coreSpan ||
    (hasAsymptote && (Math.abs(minY) > 25 || Math.abs(maxY) > 25))

  if (hasExtremeSpikes) {
    const iqr = Math.max(q75 - q25, 1)
    const lowerCore = Math.max(minY, Math.min(q05, q25 - 2.5 * iqr))
    const upperCore = Math.min(maxY, Math.max(q95, q75 + 2.5 * iqr))
    const span = Math.max(upperCore - lowerCore, 4)
    const pad = span * 0.18
    const clampedMin = Math.max(lowerCore - pad, -25)
    const clampedMax = Math.min(upperCore + pad, 25)
    if (clampedMin < clampedMax) {
      return [clampedMin, clampedMax]
    }
  }

  const pad = Math.max(totalSpan * 0.08, 0.5)
  return [minY - pad, maxY + pad]
}

export function buildDiscontinuityShapes(
  equations: ValidatedEquation[],
  plotStates: Record<string, EquationPlotState>,
): Partial<Shape>[] {
  const shapes: Partial<Shape>[] = []

  for (const equation of equations) {
    if (!equation.visible) {
      continue
    }
    const plotState = plotStates[equation.id]
    if (!plotState || plotState.status !== 'success' || !plotState.data) {
      continue
    }

    const seenX = new Set<string>()
    for (const item of plotState.data.discontinuities) {
      if (item.type !== 'vertical_asymptote' || !Number.isFinite(item.x)) {
        continue
      }
      const key = String(item.x)
      if (seenX.has(key)) {
        continue
      }
      seenX.add(key)

      shapes.push({
        type: 'line',
        xref: 'x',
        yref: 'paper',
        x0: item.x,
        x1: item.x,
        y0: 0,
        y1: 1,
        opacity: 0.72,
        line: {
          color: equation.color,
          width: 1.4,
          dash: 'dash',
        },
      })
    }
  }

  return shapes
}

export function buildPlotlyTraces(
  equations: ValidatedEquation[],
  plotStates: Record<string, EquationPlotState>,
): Data[] {
  const traces: Data[] = []

  for (const equation of equations) {
    if (!equation.visible) {
      continue
    }
    const plotState = plotStates[equation.id]
    if (!plotState || plotState.status !== 'success' || !plotState.data) {
      continue
    }

    const series = buildSeriesWithDiscontinuities(
      plotState.data.coordinates,
      plotState.data.discontinuities,
    )

    const labelExpression = plotState.plottedExpression ?? equation.expression

    if (series.x.length > 0) {
      traces.push({
        type: 'scatter',
        mode: 'lines',
        name: `y = ${labelExpression}`,
        x: series.x,
        y: series.y,
        connectgaps: false,
        line: {
          color: equation.color,
          width: 2.2,
        },
        hovertemplate: `y = ${labelExpression}<br>x: %{x:.4g}<br>y: %{y:.4g}<extra></extra>`,
      })
    }

    const holeX: number[] = []
    const holeY: number[] = []
    const seenHoles = new Set<string>()

    for (const item of plotState.data.discontinuities) {
      if (item.type !== 'removable') {
        continue
      }
      if (
        !Array.isArray(item.missing_point) ||
        item.missing_point.length !== 2
      ) {
        continue
      }
      const [mx, my] = item.missing_point
      if (!Number.isFinite(mx) || !Number.isFinite(my)) {
        continue
      }
      const key = `${mx}:${my}`
      if (seenHoles.has(key)) {
        continue
      }
      seenHoles.add(key)
      holeX.push(mx)
      holeY.push(my)
    }

    if (holeX.length > 0) {
      traces.push({
        type: 'scatter',
        mode: 'markers',
        name: `y = ${labelExpression} (holes)`,
        showlegend: false,
        x: holeX,
        y: holeY,
        marker: {
          symbol: 'circle-open',
          size: 8,
          color: equation.color,
          line: {
            color: equation.color,
            width: 2,
          },
        },
        hovertemplate: `y = ${labelExpression}<br>Removable hole<br>x: %{x:.4g}<br>y: %{y:.4g}<extra></extra>`,
      })
    }
  }

  return traces
}

export interface PinchViewportInput {
  xRange: [number, number]
  yRange: [number, number]
  plotRect: {
    left: number
    top: number
    width: number
    height: number
  }
  prevDistance: number
  nextDistance: number
  prevMidX: number
  prevMidY: number
  nextMidX: number
  nextMidY: number
}

export interface ViewportRanges {
  xRange: [number, number]
  yRange: [number, number]
}

const MIN_SPAN = 1e-9
const MAX_SPAN = 1e9

function clampUnit(value: number): number {
  return Math.min(1, Math.max(0, value))
}

function clampSpan(span: number): number {
  if (!Number.isFinite(span)) return 20
  return Math.min(MAX_SPAN, Math.max(MIN_SPAN, span))
}

/**
 * Computes updated `[xRange, yRange]` for a two-finger pinch-zoom and midpoint
 * pan gesture relative to the Plotly plot area.
 *
 * - Spreading fingers (`nextDistance > prevDistance`) scales span down (zooms in).
 * - Pinching fingers (`nextDistance < prevDistance`) scales span up (zooms out).
 * - Anchors the mathematical point under `(prevMidX, prevMidY)` to `(nextMidX, nextMidY)`.
 */
export function computePinchedViewportRange(
  input: PinchViewportInput,
): ViewportRanges {
  const {
    xRange,
    yRange,
    plotRect,
    prevDistance,
    nextDistance,
    prevMidX,
    prevMidY,
    nextMidX,
    nextMidY,
  } = input

  if (
    !Number.isFinite(prevDistance) ||
    !Number.isFinite(nextDistance) ||
    prevDistance <= 0 ||
    nextDistance <= 0 ||
    plotRect.width <= 0 ||
    plotRect.height <= 0
  ) {
    return { xRange, yRange }
  }

  const rawScale = prevDistance / nextDistance
  const scale = Math.min(20, Math.max(0.05, rawScale))

  const spanX = clampSpan(xRange[1] - xRange[0])
  const spanY = clampSpan(yRange[1] - yRange[0])

  const prevFx = clampUnit((prevMidX - plotRect.left) / plotRect.width)
  const prevFy = clampUnit(1 - (prevMidY - plotRect.top) / plotRect.height)

  const nextFx = clampUnit((nextMidX - plotRect.left) / plotRect.width)
  const nextFy = clampUnit(1 - (nextMidY - plotRect.top) / plotRect.height)

  const anchorX = xRange[0] + prevFx * spanX
  const anchorY = yRange[0] + prevFy * spanY

  const nextSpanX = clampSpan(spanX * scale)
  const nextSpanY = clampSpan(spanY * scale)

  const nextX0 = anchorX - nextFx * nextSpanX
  const nextY0 = anchorY - nextFy * nextSpanY

  if (
    !Number.isFinite(nextX0) ||
    !Number.isFinite(nextSpanX) ||
    !Number.isFinite(nextY0) ||
    !Number.isFinite(nextSpanY)
  ) {
    return { xRange, yRange }
  }

  return {
    xRange: [nextX0, nextX0 + nextSpanX],
    yRange: [nextY0, nextY0 + nextSpanY],
  }
}

export function buildPlotlyLayout(options: {
  theme: Theme
  interval: GraphInterval
  yRange: [number, number]
  viewOptions: GraphViewOptions
  compact?: boolean
  uiRevision?: string
  shapes?: Partial<Shape>[]
}): Partial<Layout> {
  const {
    theme,
    interval,
    yRange,
    viewOptions,
    compact = false,
    uiRevision,
    shapes = [],
  } = options
  const isDark = theme === 'dark'

  const surfaceBg = isDark ? '#151d1c' : '#ffffff'
  const gridColor = isDark ? '#24302d' : '#e5ece9'
  const zeroLineColor = isDark ? '#6f7e7a' : '#859692'
  const textColor = isDark ? '#e9efed' : '#1b2828'
  const tickColor = isDark ? '#9aaaa6' : '#687976'
  const hoverBg = isDark ? '#192220' : '#ffffff'
  const hoverBorder = isDark ? '#364440' : '#ccd7d4'

  return {
    autosize: true,
    uirevision: uiRevision ?? `${interval.xMin}:${interval.xMax}`,
    margin: compact
      ? { l: 38, r: 12, t: 14, b: 36 }
      : { l: 48, r: 20, t: 18, b: 40 },
    paper_bgcolor: surfaceBg,
    plot_bgcolor: surfaceBg,
    dragmode: 'pan',
    showlegend: true,
    legend: compact
      ? {
          orientation: 'h',
          x: 0,
          y: 1.02,
          xanchor: 'left',
          yanchor: 'bottom',
          bgcolor: isDark
            ? 'rgba(21, 29, 28, 0.9)'
            : 'rgba(255, 255, 255, 0.92)',
          bordercolor: isDark ? '#293431' : '#dde5e3',
          borderwidth: 1,
          font: {
            size: 10,
            color: textColor,
          },
        }
      : {
          orientation: 'h',
          x: 0.01,
          y: 0.99,
          xanchor: 'left',
          yanchor: 'top',
          bgcolor: isDark
            ? 'rgba(21, 29, 28, 0.86)'
            : 'rgba(255, 255, 255, 0.88)',
          bordercolor: isDark ? '#293431' : '#dde5e3',
          borderwidth: 1,
          font: {
            size: 11,
            color: textColor,
          },
        },
    font: {
      family:
        'Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      color: textColor,
    },
    hovermode: 'closest',
    shapes,
    hoverlabel: {
      bgcolor: hoverBg,
      bordercolor: hoverBorder,
      font: {
        color: textColor,
        size: compact ? 11 : 12,
      },
    },
    xaxis: {
      range: [interval.xMin, interval.xMax],
      showgrid: viewOptions.showGrid,
      gridcolor: gridColor,
      gridwidth: 1,
      zeroline: viewOptions.showAxes,
      zerolinecolor: zeroLineColor,
      zerolinewidth: 1.5,
      showticklabels: viewOptions.showTicks,
      nticks: compact ? 5 : undefined,
      tickfont: { size: compact ? 10 : 11, color: tickColor },
      showline: true,
      linecolor: isDark ? '#293431' : '#dde5e3',
      mirror: true,
      title: viewOptions.showAxes
        ? {
            text: 'x',
            font: { size: compact ? 11 : 12, color: tickColor },
            standoff: compact ? 4 : 8,
          }
        : undefined,
    },
    yaxis: {
      range: yRange,
      showgrid: viewOptions.showGrid,
      gridcolor: gridColor,
      gridwidth: 1,
      zeroline: viewOptions.showAxes,
      zerolinecolor: zeroLineColor,
      zerolinewidth: 1.5,
      showticklabels: viewOptions.showTicks,
      nticks: compact ? 6 : undefined,
      tickfont: { size: compact ? 10 : 11, color: tickColor },
      showline: true,
      linecolor: isDark ? '#293431' : '#dde5e3',
      mirror: true,
      title: viewOptions.showAxes
        ? {
            text: 'y',
            font: { size: compact ? 11 : 12, color: tickColor },
            standoff: compact ? 4 : 8,
          }
        : undefined,
    },
  }
}

export function buildPlotlyConfig(): Partial<Config> {
  return {
    responsive: true,
    scrollZoom: true,
    displayModeBar: false,
    displaylogo: false,
    doubleClick: 'reset',
  }
}
