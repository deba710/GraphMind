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
import { computePinchedViewportRange } from '../../utils/plotlyTransform'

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

interface PlotlySizedElement extends PlotlyHTMLElement {
  _fullLayout?: {
    _size?: {
      l?: number
      t?: number
      w?: number
      h?: number
    }
  }
}

interface PinchGestureState {
  prevDistance: number
  prevMidX: number
  prevMidY: number
}

function unwrapPlotly(
  module: typeof import('plotly.js-dist-min'),
): PlotlyInstance {
  if ('react' in module && typeof module.react === 'function') {
    return module
  }
  return (module as unknown as { default: PlotlyInstance }).default
}

function getTouchMetrics(touches: TouchList): {
  distance: number
  midX: number
  midY: number
} {
  const first = touches[0]
  const second = touches[1]
  const dx = second.clientX - first.clientX
  const dy = second.clientY - first.clientY
  return {
    distance: Math.hypot(dx, dy),
    midX: (first.clientX + second.clientX) / 2,
    midY: (first.clientY + second.clientY) / 2,
  }
}

function getPlotRect(element: PlotlySizedElement): {
  left: number
  top: number
  width: number
  height: number
} {
  const rect = element.getBoundingClientRect()
  const size = element._fullLayout?._size
  if (
    size &&
    typeof size.l === 'number' &&
    typeof size.t === 'number' &&
    typeof size.w === 'number' &&
    typeof size.h === 'number' &&
    size.w > 0 &&
    size.h > 0
  ) {
    return {
      left: rect.left + size.l,
      top: rect.top + size.t,
      width: size.w,
      height: size.h,
    }
  }
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
  }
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
      const element = containerRef.current as PlotlySizedElement | null
      if (!plotlyReady || !plotly || !element) return

      if (traces.length === 0) {
        plotly.purge(element)
        return
      }

      let cancelled = false
      let resizeFrameId: number | null = null
      let orientationTimeoutId: number | null = null
      let pinchFrameId: number | null = null
      let pinchState: PinchGestureState | null = null
      let suppressSingleTouchUntilClear = false
      let pendingPinchViewport: ViewportRange | null = null

      const scheduleResize = () => {
        if (resizeFrameId !== null) {
          window.cancelAnimationFrame(resizeFrameId)
        }
        resizeFrameId = window.requestAnimationFrame(() => {
          resizeFrameId = null
          if (!cancelled) {
            void plotly.Plots.resize(element)
          }
        })
      }

      const handleOrientationChange = () => {
        scheduleResize()
        if (orientationTimeoutId !== null) {
          window.clearTimeout(orientationTimeoutId)
        }
        orientationTimeoutId = window.setTimeout(() => {
          orientationTimeoutId = null
          scheduleResize()
        }, 160)
      }

      const flushPinchViewport = () => {
        pinchFrameId = null
        if (cancelled || !pendingPinchViewport) return
        const target = pendingPinchViewport
        pendingPinchViewport = null
        onViewportChange?.(target)
        void plotly.relayout(element, {
          'xaxis.range': target.xRange,
          'yaxis.range': target.yRange,
        })
      }

      const handleTouchStart = (event: TouchEvent) => {
        if (event.touches.length >= 2) {
          event.preventDefault()
          event.stopPropagation()
          suppressSingleTouchUntilClear = true
          const metrics = getTouchMetrics(event.touches)
          pinchState = {
            prevDistance: metrics.distance,
            prevMidX: metrics.midX,
            prevMidY: metrics.midY,
          }
        } else if (suppressSingleTouchUntilClear) {
          event.stopPropagation()
        }
      }

      const handleTouchMove = (event: TouchEvent) => {
        if (event.touches.length >= 2) {
          event.preventDefault()
          event.stopPropagation()
          suppressSingleTouchUntilClear = true

          const metrics = getTouchMetrics(event.touches)
          if (!pinchState) {
            pinchState = {
              prevDistance: metrics.distance,
              prevMidX: metrics.midX,
              prevMidY: metrics.midY,
            }
            return
          }

          if (metrics.distance > 0 && pinchState.prevDistance > 0) {
            const nextViewport = computePinchedViewportRange({
              xRange: activeViewportRef.current.xRange,
              yRange: activeViewportRef.current.yRange,
              plotRect: getPlotRect(element),
              prevDistance: pinchState.prevDistance,
              nextDistance: metrics.distance,
              prevMidX: pinchState.prevMidX,
              prevMidY: pinchState.prevMidY,
              nextMidX: metrics.midX,
              nextMidY: metrics.midY,
            })

            activeViewportRef.current = nextViewport
            pendingPinchViewport = nextViewport
            if (pinchFrameId === null) {
              pinchFrameId = window.requestAnimationFrame(flushPinchViewport)
            }
          }

          pinchState = {
            prevDistance: metrics.distance,
            prevMidX: metrics.midX,
            prevMidY: metrics.midY,
          }
        } else if (suppressSingleTouchUntilClear) {
          event.preventDefault()
          event.stopPropagation()
        }
      }

      const handleTouchEnd = (event: TouchEvent) => {
        if (event.touches.length < 2) {
          pinchState = null
          if (pendingPinchViewport) {
            if (pinchFrameId !== null) {
              window.cancelAnimationFrame(pinchFrameId)
            }
            flushPinchViewport()
          }
        }
        if (suppressSingleTouchUntilClear) {
          event.stopPropagation()
          if (event.touches.length === 0) {
            suppressSingleTouchUntilClear = false
          }
        }
      }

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

      element.addEventListener('touchstart', handleTouchStart, {
        capture: true,
        passive: false,
      })
      element.addEventListener('touchmove', handleTouchMove, {
        capture: true,
        passive: false,
      })
      element.addEventListener('touchend', handleTouchEnd, {
        capture: true,
        passive: false,
      })
      element.addEventListener('touchcancel', handleTouchEnd, {
        capture: true,
        passive: false,
      })

      const resizeObserver = new ResizeObserver(scheduleResize)
      resizeObserver.observe(element)

      window.addEventListener('orientationchange', handleOrientationChange)
      window.visualViewport?.addEventListener('resize', scheduleResize)

      return () => {
        cancelled = true
        if (resizeFrameId !== null) {
          window.cancelAnimationFrame(resizeFrameId)
        }
        if (orientationTimeoutId !== null) {
          window.clearTimeout(orientationTimeoutId)
        }
        if (pinchFrameId !== null) {
          window.cancelAnimationFrame(pinchFrameId)
        }
        resizeObserver.disconnect()
        window.removeEventListener('orientationchange', handleOrientationChange)
        window.visualViewport?.removeEventListener('resize', scheduleResize)
        element.removeEventListener('touchstart', handleTouchStart, {
          capture: true,
        })
        element.removeEventListener('touchmove', handleTouchMove, {
          capture: true,
        })
        element.removeEventListener('touchend', handleTouchEnd, {
          capture: true,
        })
        element.removeEventListener('touchcancel', handleTouchEnd, {
          capture: true,
        })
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
