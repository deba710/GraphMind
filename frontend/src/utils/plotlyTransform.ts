import type { Config, Data, Layout, Shape } from 'plotly.js-dist-min'
import type { Theme } from '../hooks/useTheme'
import type {
  GraphCoordinatePoint,
  GraphResponsePayload,
  ImplicitResponsePayload,
  InequalityResponsePayload,
  ParametricCoordinatePoint,
  ParametricDiscontinuity,
  ParametricResponsePayload,
  PiecewiseResponsePayload,
  PolarCoordinatePoint,
  PolarDiscontinuity,
  PolarResponsePayload,
} from '../services/graphTypes'
import type { DiscontinuityResult } from '../types/analysis'
import type {
  EquationPlotState,
  GraphInterval,
  GraphMode,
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

export interface ParametricPlotlySeries {
  t: (number | null)[]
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
function computeYRangeFromValues(
  finiteY: number[],
  hasAsymptote: boolean,
): [number, number] {
  if (finiteY.length === 0) {
    return [-10, 10]
  }

  const sorted = [...finiteY].sort((a, b) => a - b)
  const minY = sorted[0]
  const maxY = sorted[sorted.length - 1]

  if (minY === maxY) {
    const pad = Math.max(Math.abs(minY) * 0.25, 2)
    return [minY - pad, maxY + pad]
  }

  const q05 = quantile(sorted, 0.05)
  const q25 = quantile(sorted, 0.25)
  const q75 = quantile(sorted, 0.75)
  const q95 = quantile(sorted, 0.95)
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

  return computeYRangeFromValues(finiteY, hasAsymptote)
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

const PARAMETRIC_BREAKING_KINDS = new Set<ParametricDiscontinuity['kind']>([
  'singularity',
  'excluded_boundary',
  'uncertain',
])

function segmentCrossesParametricDiscontinuity(
  prevT: number,
  nextT: number,
  discontinuity: ParametricDiscontinuity,
): boolean {
  const minT = Math.min(prevT, nextT)
  const maxT = Math.max(prevT, nextT)

  if (
    Number.isFinite(discontinuity.t) &&
    minT <= discontinuity.t &&
    discontinuity.t <= maxT
  ) {
    return true
  }

  if (
    Array.isArray(discontinuity.bracket) &&
    discontinuity.bracket.length === 2
  ) {
    const [b0, b1] = discontinuity.bracket
    if (Number.isFinite(b0) && Number.isFinite(b1)) {
      const bMin = Math.min(b0, b1)
      const bMax = Math.max(b0, b1)
      if (minT <= bMax && maxT >= bMin) {
        return true
      }
    }
  }

  return false
}

/**
 * Converts ordered parametric coordinates `{ t, x, y }` into Plotly series
 * strictly preserving backend `t`-order (never sorting by `x` or deduplicating
 * repeated `(x, y)` coordinates) while breaking segments across null/non-finite
 * samples and `t_discontinuities` (including uncertain brackets).
 */
export function buildParametricSeriesWithDiscontinuities(
  coordinates: ParametricCoordinatePoint[],
  discontinuities: ParametricDiscontinuity[],
): ParametricPlotlySeries {
  const breakingDiscontinuities = discontinuities.filter((item) =>
    PARAMETRIC_BREAKING_KINDS.has(item.kind),
  )

  const t: (number | null)[] = []
  const x: (number | null)[] = []
  const y: (number | null)[] = []

  let lastFiniteT: number | null = null

  const pushGap = () => {
    if (x.length > 0 && x[x.length - 1] !== null) {
      t.push(null)
      x.push(null)
      y.push(null)
    }
  }

  for (const point of coordinates) {
    if (
      point.x === null ||
      point.x === undefined ||
      point.y === null ||
      point.y === undefined ||
      !Number.isFinite(point.t) ||
      !Number.isFinite(point.x) ||
      !Number.isFinite(point.y)
    ) {
      pushGap()
      lastFiniteT = null
      continue
    }

    if (
      lastFiniteT !== null &&
      breakingDiscontinuities.some((item) =>
        segmentCrossesParametricDiscontinuity(lastFiniteT!, point.t, item),
      )
    ) {
      pushGap()
    }

    t.push(point.t)
    x.push(point.x)
    y.push(point.y)
    lastFiniteT = point.t
  }

  if (x.length > 0 && x[x.length - 1] === null) {
    t.pop()
    x.pop()
    y.pop()
  }

  return { t, x, y }
}

export function buildParametricPlotlyTraces(
  data: ParametricResponsePayload,
  options?: {
    color?: string
    name?: string
  },
): Data[] {
  const series = buildParametricSeriesWithDiscontinuities(
    data.coordinates,
    data.t_discontinuities,
  )

  if (series.x.length === 0) {
    return []
  }

  const color = options?.color ?? '#087f83'
  const label =
    options?.name ?? `(${data.x_expression}, ${data.y_expression})`

  return [
    {
      type: 'scatter',
      mode: 'lines',
      name: label,
      x: series.x,
      y: series.y,
      customdata: series.t,
      connectgaps: false,
      line: {
        color,
        width: 2.2,
      },
      hovertemplate: `${label}<br>t: %{customdata:.4g}<br>x: %{x:.4g}<br>y: %{y:.4g}<extra></extra>`,
    },
  ]
}

function computeAxisRange(
  values: number[],
  hasSingularity: boolean,
): [number, number] {
  if (values.length === 0) {
    return [-10, 10]
  }

  const sorted = [...values].sort((a, b) => a - b)
  const minVal = sorted[0]
  const maxVal = sorted[sorted.length - 1]

  if (minVal === maxVal) {
    const pad = Math.max(Math.abs(minVal) * 0.25, 2)
    return [minVal - pad, maxVal + pad]
  }

  const totalSpan = maxVal - minVal

  if (hasSingularity) {
    const q05 = quantile(sorted, 0.05)
    const q25 = quantile(sorted, 0.25)
    const q75 = quantile(sorted, 0.75)
    const q95 = quantile(sorted, 0.95)
    const coreSpan = Math.max(q95 - q05, q75 - q25, 1)

    const hasAsymptoteSpike = totalSpan > 15 * coreSpan

    if (hasAsymptoteSpike) {
      const iqr = Math.max(q75 - q25, 1)
      const lowerCore = Math.max(minVal, Math.min(q05, q25 - 2.5 * iqr))
      const upperCore = Math.min(maxVal, Math.max(q95, q75 + 2.5 * iqr))
      const span = Math.max(upperCore - lowerCore, 4)
      const pad = span * 0.18
      const clampedMin = lowerCore - pad
      const clampedMax = upperCore + pad
      if (clampedMin < clampedMax) {
        return [clampedMin, clampedMax]
      }
    }
  }

  const pad = Math.max(totalSpan * 0.08, 0.5)
  return [minVal - pad, maxVal + pad]
}

/**
 * Computes initial `[xRange, yRange]` for a parametric curve from finite
 * `(x, y)` coordinate pairs without modifying or discarding any response data.
 * Only applies asymptote spike clamping when discontinuity metadata reports
 * singularities or uncertain poles, preserving legitimate large coordinates.
 */
export function computeParametricViewportRanges(
  data: ParametricResponsePayload | null,
): ViewportRanges {
  if (!data || data.coordinates.length === 0) {
    return { xRange: [-10, 10], yRange: [-10, 10] }
  }

  const finiteX: number[] = []
  const finiteY: number[] = []

  for (const point of data.coordinates) {
    if (
      point.x !== null &&
      point.y !== null &&
      Number.isFinite(point.x) &&
      Number.isFinite(point.y)
    ) {
      finiteX.push(point.x)
      finiteY.push(point.y)
    }
  }

  if (finiteX.length === 0) {
    return { xRange: [-10, 10], yRange: [-10, 10] }
  }

  const hasXSingularity = data.t_discontinuities.some(
    (d) =>
      (d.kind === 'singularity' || d.kind === 'uncertain') &&
      (d.component === 'x' || d.component === 'both'),
  )
  const hasYSingularity = data.t_discontinuities.some(
    (d) =>
      (d.kind === 'singularity' || d.kind === 'uncertain') &&
      (d.component === 'y' || d.component === 'both'),
  )

  return {
    xRange: computeAxisRange(finiteX, hasXSingularity),
    yRange: computeAxisRange(finiteY, hasYSingularity),
  }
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
  xRange?: [number, number]
  yRange: [number, number]
  viewOptions: GraphViewOptions
  compact?: boolean
  uiRevision?: string
  shapes?: Partial<Shape>[]
  equalAspectRatio?: boolean
}): Partial<Layout> {
  const {
    theme,
    interval,
    xRange,
    yRange,
    viewOptions,
    compact = false,
    uiRevision,
    shapes = [],
    equalAspectRatio = false,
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
      range: xRange ?? [interval.xMin, interval.xMax],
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
      ...(equalAspectRatio
        ? { scaleanchor: 'x' as const, scaleratio: 1 }
        : {}),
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

function buildPolylineSeries(
  polylines: [number, number][][],
): PlotlySeries {
  const x: (number | null)[] = []
  const y: (number | null)[] = []

  for (const polyline of polylines) {
    if (!Array.isArray(polyline) || polyline.length === 0) {
      continue
    }

    let addedInBranch = false
    for (const point of polyline) {
      if (
        !Array.isArray(point) ||
        point.length < 2 ||
        !Number.isFinite(point[0]) ||
        !Number.isFinite(point[1])
      ) {
        if (addedInBranch && x[x.length - 1] !== null) {
          x.push(null)
          y.push(null)
          addedInBranch = false
        }
        continue
      }

      x.push(point[0])
      y.push(point[1])
      addedInBranch = true
    }

    if (addedInBranch && x[x.length - 1] !== null) {
      x.push(null)
      y.push(null)
    }
  }

  while (x.length > 0 && x[x.length - 1] === null) {
    x.pop()
    y.pop()
  }

  return { x, y }
}

export function buildImplicitPlotlyTraces(
  data: ImplicitResponsePayload,
  options?: { color?: string; name?: string },
): Data[] {
  if (!data || !Array.isArray(data.polylines) || data.polylines.length === 0) {
    return []
  }

  const { x, y } = buildPolylineSeries(data.polylines)

  if (x.length === 0) {
    return []
  }

  const color = options?.color ?? '#0f766e'
  const label = options?.name ?? data.expression

  return [
    {
      type: 'scatter',
      mode: 'lines',
      name: label,
      x,
      y,
      connectgaps: false,
      line: {
        color,
        width: 2.5,
      },
      hovertemplate: 'x: %{x:.4f}<br>y: %{y:.4f}<extra>%{fullData.name}</extra>',
    },
  ]
}

export function computeImplicitViewportRanges(data: ImplicitResponsePayload): {
  xRange: [number, number]
  yRange: [number, number]
} {
  const b = data.bounds
  const xMin = Number.isFinite(b?.x_min) ? b.x_min : -10
  const xMax = Number.isFinite(b?.x_max) ? b.x_max : 10
  const yMin = Number.isFinite(b?.y_min) ? b.y_min : -10
  const yMax = Number.isFinite(b?.y_max) ? b.y_max : 10

  return {
    xRange: xMin < xMax ? [xMin, xMax] : [-10, 10],
    yRange: yMin < yMax ? [yMin, yMax] : [-10, 10],
  }
}

export const PIECEWISE_BRANCH_PALETTE = [
  '#087f83',
  '#2563eb',
  '#c2410c',
  '#7c3aed',
  '#059669',
  '#be123c',
  '#0284c7',
  '#9333ea',
]

export function buildPiecewisePlotlyTraces(
  data: PiecewiseResponsePayload | null,
  options?: { colors?: string[] },
): Data[] {
  if (!data || !Array.isArray(data.pieces) || data.pieces.length === 0) {
    return []
  }

  const traces: Data[] = []

  for (let index = 0; index < data.pieces.length; index += 1) {
    const piece = data.pieces[index]
    const color =
      options?.colors?.[index] ??
      PIECEWISE_BRANCH_PALETTE[index % PIECEWISE_BRANCH_PALETTE.length]
    const branchLabel = `${piece.expression} (${piece.condition})`

    let hasLineTrace = false
    if (Array.isArray(piece.coordinates) && piece.coordinates.length > 0) {
      const series = buildSeriesWithDiscontinuities(
        piece.coordinates,
        piece.discontinuities ?? [],
      )
      if (series.x.length > 0) {
        hasLineTrace = true
        traces.push({
          type: 'scatter',
          mode: 'lines',
          name: branchLabel,
          x: series.x,
          y: series.y,
          connectgaps: false,
          line: {
            color,
            width: 2.2,
          },
          hovertemplate: `${branchLabel}<br>x: %{x:.4g}<br>y: %{y:.4g}<extra></extra>`,
        })
      }
    }

    const closedX: number[] = []
    const closedY: number[] = []
    const openX: number[] = []
    const openY: number[] = []

    for (const ep of piece.endpoints ?? []) {
      if (!Number.isFinite(ep.x) || !Number.isFinite(ep.y)) {
        continue
      }
      if (ep.kind === 'closed' || ep.included) {
        closedX.push(ep.x)
        closedY.push(ep.y)
      } else {
        openX.push(ep.x)
        openY.push(ep.y)
      }
    }

    if (closedX.length > 0) {
      traces.push({
        type: 'scatter',
        mode: 'markers',
        name: hasLineTrace ? `${branchLabel} (closed)` : branchLabel,
        showlegend: !hasLineTrace,
        x: closedX,
        y: closedY,
        marker: {
          symbol: 'circle',
          size: 8,
          color,
        },
        hovertemplate: `${branchLabel}<br>Closed endpoint<br>x: %{x:.4g}<br>y: %{y:.4g}<extra></extra>`,
      })
    }

    if (openX.length > 0) {
      traces.push({
        type: 'scatter',
        mode: 'markers',
        name: `${branchLabel} (open)`,
        showlegend: false,
        x: openX,
        y: openY,
        marker: {
          symbol: 'circle-open',
          size: 8,
          color,
          line: {
            color,
            width: 2,
          },
        },
        hovertemplate: `${branchLabel}<br>Open endpoint<br>x: %{x:.4g}<br>y: %{y:.4g}<extra></extra>`,
      })
    }

    const holeX: number[] = []
    const holeY: number[] = []
    const seenHoles = new Set<string>()
    for (const item of piece.discontinuities ?? []) {
      if (
        item.type !== 'removable' ||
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
        name: `${branchLabel} (holes)`,
        showlegend: false,
        x: holeX,
        y: holeY,
        marker: {
          symbol: 'circle-open',
          size: 8,
          color,
          line: {
            color,
            width: 2,
          },
        },
        hovertemplate: `${branchLabel}<br>Removable hole<br>x: %{x:.4g}<br>y: %{y:.4g}<extra></extra>`,
      })
    }
  }

  return traces
}

export function buildPiecewiseDiscontinuityShapes(
  data: PiecewiseResponsePayload | null,
  options?: { colors?: string[] },
): Partial<Shape>[] {
  if (!data || !Array.isArray(data.pieces)) {
    return []
  }

  const shapes: Partial<Shape>[] = []
  for (let index = 0; index < data.pieces.length; index += 1) {
    const piece = data.pieces[index]
    const color =
      options?.colors?.[index] ??
      PIECEWISE_BRANCH_PALETTE[index % PIECEWISE_BRANCH_PALETTE.length]
    const seenX = new Set<string>()
    for (const item of piece.discontinuities ?? []) {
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
          color,
          width: 1.4,
          dash: 'dash',
        },
      })
    }
  }

  return shapes
}

export function computePiecewiseViewportRanges(
  data: PiecewiseResponsePayload | null,
): ViewportRanges {
  if (!data) {
    return { xRange: [-10, 10], yRange: [-10, 10] }
  }

  const xMin = Number.isFinite(data.interval?.x_min) ? data.interval.x_min : -10
  const xMax = Number.isFinite(data.interval?.x_max) ? data.interval.x_max : 10
  const xRange: [number, number] = xMin < xMax ? [xMin, xMax] : [-10, 10]

  const finiteY: number[] = []
  let hasAsymptote = false

  for (const piece of data.pieces ?? []) {
    if (
      (piece.discontinuities ?? []).some((d) => d.type === 'vertical_asymptote')
    ) {
      hasAsymptote = true
    }
    for (const pt of piece.coordinates ?? []) {
      if (pt.y !== null && Number.isFinite(pt.y)) {
        finiteY.push(pt.y)
      }
    }
    for (const ep of piece.endpoints ?? []) {
      if (Number.isFinite(ep.y)) {
        finiteY.push(ep.y)
      }
    }
  }

  return {
    xRange,
    yRange: computeYRangeFromValues(finiteY, hasAsymptote),
  }
}

export function buildInequalityPlotlyTraces(
  data: InequalityResponsePayload | null,
  options?: {
    regionColor?: string
    boundaryColor?: string
    exclusionColor?: string
  },
): Data[] {
  if (!data) {
    return []
  }

  const traces: Data[] = []
  const regionColor = options?.regionColor ?? 'rgba(8, 127, 131, 0.22)'
  const boundaryColor = options?.boundaryColor ?? '#087f83'
  const exclusionColor = options?.exclusionColor ?? '#dc2626'

  if (
    data.region_grid &&
    Array.isArray(data.region_grid.x) &&
    Array.isArray(data.region_grid.y) &&
    Array.isArray(data.region_grid.mask) &&
    data.region_grid.x.length > 0 &&
    data.region_grid.y.length > 0 &&
    data.region_grid.mask.length > 0
  ) {
    traces.push({
      type: 'heatmap',
      name: 'Solution region',
      x: data.region_grid.x,
      y: data.region_grid.y,
      z: data.region_grid.mask,
      zmin: 0,
      zmax: 1,
      colorscale: [
        [0, 'rgba(0, 0, 0, 0)'],
        [1, regionColor],
      ],
      showscale: false,
      zsmooth: false,
      hoverinfo: 'skip',
    })
  }

  for (const boundary of data.boundaries ?? []) {
    if (!Array.isArray(boundary.polylines) || boundary.polylines.length === 0) {
      continue
    }
    const { x, y } = buildPolylineSeries(boundary.polylines)
    if (x.length === 0) {
      continue
    }
    traces.push({
      type: 'scatter',
      mode: 'lines',
      name: boundary.expression,
      x,
      y,
      connectgaps: false,
      line: {
        color: boundaryColor,
        width: 2.5,
        dash: boundary.strict ? 'dash' : 'solid',
      },
      hovertemplate: `${boundary.expression}<br>${boundary.strict ? 'Strict boundary (excluded)' : 'Inclusive boundary (included)'}<br>x: %{x:.4g}<br>y: %{y:.4g}<extra></extra>`,
    })
  }

  for (const exclusion of data.domain_exclusions ?? []) {
    if (
      !Array.isArray(exclusion.polylines) ||
      exclusion.polylines.length === 0
    ) {
      continue
    }
    const { x, y } = buildPolylineSeries(exclusion.polylines)
    if (x.length === 0) {
      continue
    }
    const exclusionLabel = `Excluded: ${exclusion.expression} (${exclusion.kind})`
    traces.push({
      type: 'scatter',
      mode: 'lines',
      name: exclusionLabel,
      x,
      y,
      connectgaps: false,
      line: {
        color: exclusionColor,
        width: 2,
        dash: 'dot',
      },
      hovertemplate: `${exclusionLabel}<br>x: %{x:.4g}<br>y: %{y:.4g}<extra></extra>`,
    })
  }

  return traces
}

export function computeInequalityViewportRanges(
  data: InequalityResponsePayload | null,
): ViewportRanges {
  if (!data) {
    return { xRange: [-10, 10], yRange: [-10, 10] }
  }
  const b = data.bounds
  const xMin = Number.isFinite(b?.x_min) ? b.x_min : -10
  const xMax = Number.isFinite(b?.x_max) ? b.x_max : 10
  const yMin = Number.isFinite(b?.y_min) ? b.y_min : -10
  const yMax = Number.isFinite(b?.y_max) ? b.y_max : 10

  return {
    xRange: xMin < xMax ? [xMin, xMax] : [-10, 10],
    yRange: yMin < yMax ? [yMin, yMax] : [-10, 10],
  }
}

export interface EmptyGridAxisState {
  xInterval: GraphInterval
  xTicks: number[]
  xAxisZeroPercent: number
  xAxisVisible: boolean
}

export function areFiniteOrderedBounds(
  xMin: number,
  xMax: number,
): boolean {
  return Number.isFinite(xMin) && Number.isFinite(xMax) && xMin < xMax
}

export function computeEmptyGridAxisState(params: {
  graphMode: GraphMode
  interval: GraphInterval
  isIntervalValid: boolean
  inequalityBounds?: { xMin: number; xMax: number }
  showAxes: boolean
}): EmptyGridAxisState {
  const { graphMode, interval, isIntervalValid, inequalityBounds, showAxes } =
    params
  const isParametric = graphMode === 'parametric'
  const isPolar = graphMode === 'polar'
  const isInequality = graphMode === 'inequality'

  const xInterval: GraphInterval =
    isParametric || isPolar
      ? { xMin: -10, xMax: 10 }
      : isInequality && inequalityBounds
        ? { xMin: inequalityBounds.xMin, xMax: inequalityBounds.xMax }
        : interval

  const hasValidXBounds =
    isParametric || isPolar
      ? true
      : isInequality
        ? areFiniteOrderedBounds(xInterval.xMin, xInterval.xMax)
        : isIntervalValid

  if (!hasValidXBounds) {
    return {
      xInterval,
      xTicks: [-10, -5, 0, 5, 10],
      xAxisZeroPercent: 50,
      xAxisVisible: showAxes,
    }
  }

  const span = xInterval.xMax - xInterval.xMin
  const xTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => xInterval.xMin + span * t)

  let xAxisZeroPercent: number
  if (xInterval.xMin <= 0 && xInterval.xMax >= 0) {
    xAxisZeroPercent = ((0 - xInterval.xMin) / span) * 100
  } else {
    xAxisZeroPercent = xInterval.xMin > 0 ? 0 : 100
  }

  const xAxisVisible =
    showAxes && xInterval.xMin <= 0 && xInterval.xMax >= 0

  return {
    xInterval,
    xTicks,
    xAxisZeroPercent,
    xAxisVisible,
  }
}

export interface PolarPlotlySeries {
  x: (number | null)[]
  y: (number | null)[]
  customdata: ([number, number] | [null, null])[]
}

const POLAR_BREAKING_KINDS = new Set<PolarDiscontinuity['kind']>([
  'singularity',
  'jump_discontinuity',
  'excluded_boundary',
  'uncertain',
])

function segmentCrossesPolarDiscontinuity(
  previousTheta: number,
  currentTheta: number,
  discontinuity: PolarDiscontinuity,
): boolean {
  const segmentMin = Math.min(previousTheta, currentTheta)
  const segmentMax = Math.max(previousTheta, currentTheta)

  if (
    Number.isFinite(discontinuity.theta) &&
    discontinuity.theta >= segmentMin &&
    discontinuity.theta <= segmentMax
  ) {
    return true
  }

  if (
    Array.isArray(discontinuity.bracket) &&
    discontinuity.bracket.length === 2
  ) {
    const [b0, b1] = discontinuity.bracket
    if (Number.isFinite(b0) && Number.isFinite(b1)) {
      const bMin = Math.min(b0, b1)
      const bMax = Math.max(b0, b1)
      if (bMin <= segmentMax && bMax >= segmentMin) {
        return true
      }
    }
  }

  return false
}

export function buildPolarSeriesWithDiscontinuities(
  coordinates: PolarCoordinatePoint[],
  discontinuities: PolarDiscontinuity[],
): PolarPlotlySeries {
  const breakingDiscontinuities = discontinuities.filter((item) =>
    POLAR_BREAKING_KINDS.has(item.kind),
  )

  const x: (number | null)[] = []
  const y: (number | null)[] = []
  const customdata: ([number, number] | [null, null])[] = []

  let lastFiniteTheta: number | null = null

  const pushGap = () => {
    if (x.length > 0 && x[x.length - 1] !== null) {
      x.push(null)
      y.push(null)
      customdata.push([null, null])
    }
  }

  for (const point of coordinates) {
    if (
      point.r === null ||
      point.r === undefined ||
      point.x === null ||
      point.x === undefined ||
      point.y === null ||
      point.y === undefined ||
      !Number.isFinite(point.theta) ||
      !Number.isFinite(point.r) ||
      !Number.isFinite(point.x) ||
      !Number.isFinite(point.y)
    ) {
      pushGap()
      lastFiniteTheta = null
      continue
    }

    if (
      lastFiniteTheta !== null &&
      breakingDiscontinuities.some((item) =>
        segmentCrossesPolarDiscontinuity(lastFiniteTheta!, point.theta, item),
      )
    ) {
      pushGap()
    }

    x.push(point.x)
    y.push(point.y)
    customdata.push([point.theta, point.r])
    lastFiniteTheta = point.theta
  }

  if (x.length > 0 && x[x.length - 1] === null) {
    x.pop()
    y.pop()
    customdata.pop()
  }

  return { x, y, customdata }
}

export function buildPolarPlotlyTraces(
  data: PolarResponsePayload | null,
  options?: {
    color?: string
    name?: string
  },
): Data[] {
  if (!data || !Array.isArray(data.coordinates)) {
    return []
  }

  const color = options?.color ?? '#087f83'
  const label = options?.name ?? data.r_expression
  const discontinuities = Array.isArray(data.theta_discontinuities)
    ? data.theta_discontinuities
    : []

  const series = buildPolarSeriesWithDiscontinuities(
    data.coordinates,
    discontinuities,
  )

  const traces: Data[] = []

  if (series.x.length > 0) {
    traces.push({
      type: 'scatter',
      mode: 'lines',
      name: label,
      x: series.x,
      y: series.y,
      customdata: series.customdata,
      connectgaps: false,
      line: {
        color,
        width: 2.2,
      },
      hovertemplate: `${label}<br>θ: %{customdata[0]:.4g}<br>r: %{customdata[1]:.4g}<br>x: %{x:.4g}<br>y: %{y:.4g}<extra></extra>`,
    })
  }

  const holeX: number[] = []
  const holeY: number[] = []
  const holeCustomdata: [number, number][] = []
  const seenMarkers = new Set<string>()

  for (const item of discontinuities) {
    if (
      item.kind !== 'removable' ||
      !Number.isFinite(item.theta) ||
      item.limit_value === undefined ||
      !Number.isFinite(item.limit_value)
    ) {
      continue
    }

    const hx = item.limit_value * Math.cos(item.theta)
    const hy = item.limit_value * Math.sin(item.theta)
    if (!Number.isFinite(hx) || !Number.isFinite(hy)) {
      continue
    }

    const key = `${hx.toFixed(6)}:${hy.toFixed(6)}`
    if (seenMarkers.has(key)) {
      continue
    }
    seenMarkers.add(key)

    holeX.push(hx)
    holeY.push(hy)
    holeCustomdata.push([item.theta, item.limit_value])
  }

  if (holeX.length > 0) {
    traces.push({
      type: 'scatter',
      mode: 'markers',
      name: `${label} (removable)`,
      showlegend: false,
      x: holeX,
      y: holeY,
      customdata: holeCustomdata,
      marker: {
        symbol: 'circle-open',
        size: 8,
        color: '#ffffff',
        line: {
          color,
          width: 2,
        },
      },
      hovertemplate: `${label}<br>Removable hole<br>θ: %{customdata[0]:.4g}<br>r: %{customdata[1]:.4g}<br>x: %{x:.4g}<br>y: %{y:.4g}<extra></extra>`,
    })
  }

  return traces
}

export function computePolarViewportRanges(
  data: PolarResponsePayload | null,
): ViewportRanges {
  if (!data || !Array.isArray(data.coordinates) || data.coordinates.length === 0) {
    return { xRange: [-10, 10], yRange: [-10, 10] }
  }

  const finiteX: number[] = []
  const finiteY: number[] = []

  for (const point of data.coordinates) {
    if (
      point.r !== null &&
      point.r !== undefined &&
      point.x !== null &&
      point.x !== undefined &&
      point.y !== null &&
      point.y !== undefined &&
      Number.isFinite(point.theta) &&
      Number.isFinite(point.r) &&
      Number.isFinite(point.x) &&
      Number.isFinite(point.y)
    ) {
      finiteX.push(point.x)
      finiteY.push(point.y)
    }
  }

  if (finiteX.length === 0) {
    return { xRange: [-10, 10], yRange: [-10, 10] }
  }

  const discontinuities = Array.isArray(data.theta_discontinuities)
    ? data.theta_discontinuities
    : []
  const hasSingularity = discontinuities.some(
    (d) => d.kind === 'singularity' || d.kind === 'uncertain',
  )

  const [xMin, xMax] = computeAxisRange(finiteX, hasSingularity)
  const [yMin, yMax] = computeAxisRange(finiteY, hasSingularity)

  const rawExtent = Math.max(
    Math.abs(xMin),
    Math.abs(xMax),
    Math.abs(yMin),
    Math.abs(yMax),
  )
  const extent = Number.isFinite(rawExtent) ? Math.max(rawExtent, 1) : 10

  return {
    xRange: [-extent, extent],
    yRange: [-extent, extent],
  }
}
