import type {
  Config,
  Data,
  Layout,
  PlotlyHTMLElement,
  PlotRelayoutEvent,
} from 'plotly.js-dist-min'
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react'

export interface ViewportRange {
  xRange: [number, number]
  yRange: [number, number]
}

export interface PlotlyCanvasHandle {
  zoomBy: (factor: number) => void
  resetView: () => void
}

interface PlotlyCanvasProps {
  traces: Data[]
  layout: Partial<Layout>
  config: Partial<Config>
  defaultXRange: [number, number]
  defaultYRange: [number, number]
  onViewportChange?: (viewport: ViewportRange) => void
}

type PlotlyInstance = typeof import('plotly.js-dist-min')

function unwrapPlotly(
  module: typeof import('plotly.js-dist-min'),
): PlotlyInstance {
  if ('react' in module && typeof module.react === 'function') {
    return module
  }
  return (module as unknown as { default: PlotlyInstance }).default
}

export const PlotlyCanvas = forwardRef<PlotlyCanvasHandle, PlotlyCanvasProps>(
  function PlotlyCanvas(
    {
      traces,
      layout,
      config,
      defaultXRange,
      defaultYRange,
      onViewportChange,
    },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement>(null)
    const plotlyRef = useRef<PlotlyInstance | null>(null)
    const [plotlyReady, setPlotlyReady] = useState(false)
    const [loadError, setLoadError] = useState<string | null>(null)
    const activeViewportRef = useRef<ViewportRange>({
      xRange: defaultXRange,
      yRange: defaultYRange,
    })

    useEffect(() => {
      activeViewportRef.current = {
        xRange: defaultXRange,
        yRange: defaultYRange,
      }
      onViewportChange?.({
        xRange: defaultXRange,
        yRange: defaultYRange,
      })
    }, [defaultXRange, defaultYRange, onViewportChange])

    useEffect(() => {
      let mounted = true
      import('plotly.js-dist-min')
        .then((mod) => {
          if (!mounted) return
          plotlyRef.current = unwrapPlotly(mod)
          setPlotlyReady(true)
        })
        .catch(() => {
          if (!mounted) return
          setLoadError('Failed to load Plotly graphing library.')
        })

      return () => {
        mounted = false
      }
    }, [])

    useImperativeHandle(
      ref,
      () => ({
        zoomBy(factor: number) {
          const plotly = plotlyRef.current
          const element = containerRef.current as PlotlyHTMLElement | null
          if (!plotly || !element) return

          const { xRange, yRange } = activeViewportRef.current
          const xCenter = (xRange[0] + xRange[1]) / 2
          const yCenter = (yRange[0] + yRange[1]) / 2
          const nextHalfX = ((xRange[1] - xRange[0]) * factor) / 2
          const nextHalfY = ((yRange[1] - yRange[0]) * factor) / 2

          const nextXRange: [number, number] = [
            xCenter - nextHalfX,
            xCenter + nextHalfX,
          ]
          const nextYRange: [number, number] = [
            yCenter - nextHalfY,
            yCenter + nextHalfY,
          ]

          activeViewportRef.current = {
            xRange: nextXRange,
            yRange: nextYRange,
          }
          onViewportChange?.(activeViewportRef.current)

          void plotly.relayout(element, {
            'xaxis.range': nextXRange,
            'yaxis.range': nextYRange,
          })
        },
        resetView() {
          const plotly = plotlyRef.current
          const element = containerRef.current as PlotlyHTMLElement | null
          if (!plotly || !element) return

          activeViewportRef.current = {
            xRange: defaultXRange,
            yRange: defaultYRange,
          }
          onViewportChange?.(activeViewportRef.current)

          void plotly.relayout(element, {
            'xaxis.range': defaultXRange,
            'yaxis.range': defaultYRange,
          })
        },
      }),
      [defaultXRange, defaultYRange, onViewportChange],
    )

    useEffect(() => {
      const plotly = plotlyRef.current
      const element = containerRef.current as PlotlyHTMLElement | null
      if (!plotlyReady || !plotly || !element) return

      if (traces.length === 0) {
        plotly.purge(element)
        return
      }

      let cancelled = false

      const handleRelayout = (eventData: PlotRelayoutEvent) => {
        const record = eventData as Record<string, unknown>
        if (record['xaxis.autorange'] || record['yaxis.autorange']) {
          activeViewportRef.current = {
            xRange: defaultXRange,
            yRange: defaultYRange,
          }
          onViewportChange?.(activeViewportRef.current)
          void plotly.relayout(element, {
            'xaxis.range': defaultXRange,
            'yaxis.range': defaultYRange,
          })
          return
        }

        const x0 = record['xaxis.range[0]']
        const x1 = record['xaxis.range[1]']
        const y0 = record['yaxis.range[0]']
        const y1 = record['yaxis.range[1]']

        const nextX: [number, number] =
          typeof x0 === 'number' && typeof x1 === 'number'
            ? [x0, x1]
            : activeViewportRef.current.xRange
        const nextY: [number, number] =
          typeof y0 === 'number' && typeof y1 === 'number'
            ? [y0, y1]
            : activeViewportRef.current.yRange

        if (
          (typeof x0 === 'number' && typeof x1 === 'number') ||
          (typeof y0 === 'number' && typeof y1 === 'number')
        ) {
          activeViewportRef.current = { xRange: nextX, yRange: nextY }
          onViewportChange?.(activeViewportRef.current)
        }
      }

      void plotly.react(element, traces, layout, config).then(() => {
        if (cancelled) return
        element.removeAllListeners?.('plotly_relayout')
        element.on?.('plotly_relayout', handleRelayout)
      })

      const resizeObserver = new ResizeObserver(() => {
        void plotly.Plots.resize(element)
      })
      resizeObserver.observe(element)

      return () => {
        cancelled = true
        resizeObserver.disconnect()
        element.removeAllListeners?.('plotly_relayout')
      }
    }, [
      plotlyReady,
      traces,
      layout,
      config,
      defaultXRange,
      defaultYRange,
      onViewportChange,
    ])

    useEffect(() => {
      const plotly = plotlyRef.current
      const element = containerRef.current
      return () => {
        if (plotly && element) {
          plotly.purge(element)
        }
      }
    }, [])

    if (loadError) {
      return (
        <div className="graph-error-banner" role="alert">
          {loadError}
        </div>
      )
    }

    return <div ref={containerRef} className="plotly-mount" />
  },
)
