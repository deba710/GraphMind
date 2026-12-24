import type { Config, Data, Layout, PlotlyHTMLElement } from 'plotly.js-dist-min'
import { useEffect, useRef, useState } from 'react'
import type {
  ExplicitSurfaceDataset,
  SurfaceRenderMode,
} from '../../utils/surface3dBenchmark'

export interface RendererMetrics {
  initialRenderMs: number | null
  fps: number | null
  resizeCount: number
  disposed: boolean
}

interface PlotlySurface3DCardProps {
  dataset: ExplicitSurfaceDataset
  renderMode: SurfaceRenderMode
  onMetricsChange: (metrics: RendererMetrics) => void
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

export function PlotlySurface3DCard({
  dataset,
  renderMode,
  onMetricsChange,
}: PlotlySurface3DCardProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<string | null>(null)
  const metricsRef = useRef<RendererMetrics>({
    initialRenderMs: null,
    fps: null,
    resizeCount: 0,
    disposed: false,
  })
  const onMetricsRef = useRef(onMetricsChange)

  useEffect(() => {
    onMetricsRef.current = onMetricsChange
  }, [onMetricsChange])

  useEffect(() => {
    const element = containerRef.current
    if (!element) return

    let disposed = false
    let plotlyModule: PlotlyInstance | null = null
    let rafId = 0
    let frameCount = 0
    let lastSampleTime = performance.now()
    let observer: ResizeObserver | null = null

    const emitMetrics = (partial: Partial<RendererMetrics>) => {
      metricsRef.current = { ...metricsRef.current, ...partial }
      onMetricsRef.current(metricsRef.current)
    }

    const startFpsLoop = () => {
      const tick = (now: number) => {
        if (disposed) return
        frameCount += 1
        const elapsed = now - lastSampleTime
        if (elapsed >= 500) {
          emitMetrics({ fps: Math.round((frameCount * 1000) / elapsed) })
          frameCount = 0
          lastSampleTime = now
        }
        rafId = window.requestAnimationFrame(tick)
      }
      rafId = window.requestAnimationFrame(tick)
    }

    async function mountOrUpdate() {
      if (!element) return
      const start = performance.now()
      try {
        const mod = await import('plotly.js-dist-min')
        if (disposed) return
        plotlyModule = unwrapPlotly(mod)

        const showSurface = renderMode !== 'wireframe'
        const showWire = renderMode !== 'solid'

        const trace: Data = {
          type: 'surface',
          x: dataset.xValues,
          y: dataset.yValues,
          z: dataset.zGrid,
          colorscale: [
            [0, '#0e5874'],
            [0.35, '#0891b2'],
            [0.72, '#22d3ee'],
            [1, '#bae6fd'],
          ],
          showscale: false,
          opacity: showSurface ? 1 : 0.04,
          hidesurface: !showSurface,
          contours: {
            x: {
              show: showWire,
              color: showSurface ? 'rgba(186, 230, 253, 0.45)' : '#38bdf8',
              width: showSurface ? 1 : 2,
              start: dataset.xMin,
              end: dataset.xMax,
              size: (dataset.xMax - dataset.xMin) / 16,
            },
            y: {
              show: showWire,
              color: showSurface ? 'rgba(186, 230, 253, 0.45)' : '#38bdf8',
              width: showSurface ? 1 : 2,
              start: dataset.yMin,
              end: dataset.yMax,
              size: (dataset.yMax - dataset.yMin) / 16,
            },
            z: { show: false },
          },
          hovertemplate:
            'x: %{x:.3f}<br>y: %{y:.3f}<br>z: %{z:.3f}<extra>Plotly 3D</extra>',
        }

        const layout: Partial<Layout> = {
          autosize: true,
          margin: { l: 0, r: 0, t: 8, b: 0 },
          paper_bgcolor: '#0a1019',
          plot_bgcolor: '#0a1019',
          font: { color: '#cbd5e1', family: 'Inter, sans-serif', size: 11 },
          scene: {
            bgcolor: '#0a1019',
            aspectmode: 'manual',
            aspectratio: { x: 1, y: 1, z: 1 },
            xaxis: {
              title: { text: 'x' },
              range: [dataset.xMin, dataset.xMax],
              gridcolor: '#1e293b',
              zerolinecolor: '#475569',
              backgroundcolor: '#0d1522',
              showbackground: true,
            },
            yaxis: {
              title: { text: 'y' },
              range: [dataset.yMin, dataset.yMax],
              gridcolor: '#1e293b',
              zerolinecolor: '#475569',
              backgroundcolor: '#0d1522',
              showbackground: true,
            },
            zaxis: {
              title: { text: 'z' },
              range: [dataset.zMin, dataset.zMax],
              gridcolor: '#1e293b',
              zerolinecolor: '#475569',
              backgroundcolor: '#0d1522',
              showbackground: true,
            },
            camera: {
              up: { x: 0, y: 0, z: 1 },
              eye: { x: 1.45, y: -1.6, z: 1.1 },
            },
          },
        }

        const config: Partial<Config> = {
          responsive: true,
          displaylogo: false,
          modeBarButtonsToRemove: ['toImage', 'sendChartToCloud'],
        }

        await plotlyModule.react(
          element as unknown as PlotlyHTMLElement,
          [trace],
          layout,
          config,
        )
        if (disposed) return

        const elapsedMs = Math.round((performance.now() - start) * 100) / 100
        emitMetrics({
          initialRenderMs:
            metricsRef.current.initialRenderMs === null
              ? elapsedMs
              : metricsRef.current.initialRenderMs,
          disposed: false,
        })

        observer = new ResizeObserver(() => {
          if (disposed || !plotlyModule) return
          plotlyModule.Plots.resize(element as unknown as PlotlyHTMLElement)
          emitMetrics({ resizeCount: metricsRef.current.resizeCount + 1 })
        })
        observer.observe(element)
        startFpsLoop()
      } catch (err) {
        if (!disposed) {
          setError(
            err instanceof Error ? err.message : 'Failed to load Plotly 3D.',
          )
        }
      }
    }

    void mountOrUpdate()

    return () => {
      disposed = true
      if (rafId) window.cancelAnimationFrame(rafId)
      if (observer) observer.disconnect()
      if (plotlyModule && element) {
        plotlyModule.purge(element as unknown as PlotlyHTMLElement)
      }
      emitMetrics({ disposed: true })
    }
  }, [dataset, renderMode])

  return (
    <div className="benchmark-canvas-shell">
      {error ? (
        <div className="benchmark-error">{error}</div>
      ) : (
        <div
          ref={containerRef}
          className="benchmark-canvas-mount"
          aria-label="Plotly 3D surface benchmark"
        />
      )}
    </div>
  )
}
