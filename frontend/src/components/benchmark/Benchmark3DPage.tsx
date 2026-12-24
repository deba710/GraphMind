import { useMemo, useState } from 'react'
import {
  buildParaboloidDataset,
  type CameraPreset,
  type SurfaceRenderMode,
} from '../../utils/surface3dBenchmark'
import {
  PlotlySurface3DCard,
  type RendererMetrics,
} from './PlotlySurface3DCard'
import { ThreeSurface3DCard } from './ThreeSurface3DCard'

const INITIAL_METRICS: RendererMetrics = {
  initialRenderMs: null,
  fps: null,
  resizeCount: 0,
  disposed: false,
}

const RENDER_MODE_OPTIONS: {
  mode: SurfaceRenderMode
  label: string
  tooltip: string
}[] = [
  {
    mode: 'solid',
    label: 'Solid',
    tooltip: 'Show smooth shaded surface only',
  },
  {
    mode: 'wireframe',
    label: 'Wireframe',
    tooltip: 'Show 81×81 mathematical grid mesh only',
  },
  {
    mode: 'combined',
    label: 'Solid + Wireframe',
    tooltip: 'Show shaded surface overlaid with grid lines',
  },
]

const CAMERA_PRESET_OPTIONS: {
  preset: CameraPreset
  label: string
  tooltip: string
}[] = [
  {
    preset: 'isometric',
    label: 'Isometric',
    tooltip: 'Angled 3D overview of the paraboloid surface',
  },
  {
    preset: 'top',
    label: 'Top (XY)',
    tooltip: 'Look straight down onto the XY domain plane',
  },
  {
    preset: 'front',
    label: 'Front (XZ)',
    tooltip: 'View from the front along the XZ plane',
  },
  {
    preset: 'side',
    label: 'Side (YZ)',
    tooltip: 'View from the right side along the YZ plane',
  },
  {
    preset: 'reset',
    label: 'Reset',
    tooltip: 'Smoothly return to the default Isometric view',
  },
]

const PRESET_LABEL_MAP: Record<CameraPreset, string> = {
  isometric: 'Isometric',
  top: 'Top (XY)',
  front: 'Front (XZ)',
  side: 'Side (YZ)',
  reset: 'Isometric',
}

export function Benchmark3DPage() {
  const dataset = useMemo(() => buildParaboloidDataset(81), [])
  const [renderMode, setRenderMode] = useState<SurfaceRenderMode>('combined')
  const [cameraPreset, setCameraPreset] = useState<{
    preset: CameraPreset
    seq: number
  }>({ preset: 'isometric', seq: 0 })
  const [activePreset, setActivePreset] = useState<CameraPreset | null>(
    'isometric',
  )
  const [showHint, setShowHint] = useState(true)
  const [plotlyMetrics, setPlotlyMetrics] =
    useState<RendererMetrics>(INITIAL_METRICS)
  const [threeMetrics, setThreeMetrics] =
    useState<RendererMetrics>(INITIAL_METRICS)

  const triggerPreset = (preset: CameraPreset) => {
    setCameraPreset((prev) => ({ preset, seq: prev.seq + 1 }))
    setActivePreset(preset === 'reset' ? 'isometric' : preset)
  }

  return (
    <div className="benchmark-shell">
      <header className="benchmark-header">
        <div>
          <p className="benchmark-eyebrow">GraphMind F10.2 · 3D Renderer Benchmark</p>
          <h1>
            Paraboloid Surface: <code>{dataset.equationLabel}</code>
          </h1>
          <p className="benchmark-subtitle">
            Domain x, y ∈ [{dataset.xMin}, {dataset.xMax}] ·{' '}
            {dataset.resolution}×{dataset.resolution} grid ·{' '}
            {dataset.vertexCount.toLocaleString()} vertices ·{' '}
            {dataset.triangleCount.toLocaleString()} triangles · Z-up
          </p>
        </div>

        <div className="benchmark-controls">
          <div className="benchmark-control-group" role="group" aria-label="Render mode">
            {RENDER_MODE_OPTIONS.map(({ mode, label, tooltip }) => (
              <button
                key={mode}
                type="button"
                className={`benchmark-btn ${renderMode === mode ? 'benchmark-btn--active' : ''}`}
                aria-pressed={renderMode === mode}
                title={tooltip}
                onClick={() => setRenderMode(mode)}
              >
                {label}
              </button>
            ))}
          </div>

          <div
            className="benchmark-control-group"
            role="group"
            aria-label="Three.js camera presets"
          >
            {CAMERA_PRESET_OPTIONS.map(({ preset, label, tooltip }) => {
              const isActive = preset !== 'reset' && activePreset === preset
              return (
                <button
                  key={preset}
                  type="button"
                  className={`benchmark-btn ${isActive ? 'benchmark-btn--active' : ''}`}
                  aria-pressed={preset === 'reset' ? undefined : isActive}
                  title={tooltip}
                  onClick={() => triggerPreset(preset)}
                >
                  {label}
                </button>
              )
            })}
          </div>
        </div>
      </header>

      <div className="benchmark-toolbar-row">
        <div className="benchmark-legend" aria-label="3D navigation controls">
          <span className="benchmark-legend-item">
            <strong>Rotate:</strong> Left-drag
          </span>
          <span className="benchmark-legend-item">
            <strong>Pan:</strong> Right-drag / Shift+drag
          </span>
          <span className="benchmark-legend-item">
            <strong>Zoom:</strong> Scroll / Pinch
          </span>
          <span className="benchmark-legend-item">
            <strong>Inspect:</strong> Hover surface
          </span>
        </div>

        {showHint ? (
          <div className="benchmark-hint" role="note">
            <span>
              Tip: Drag either 3D viewport to orbit freely, or use the Three.js
              camera presets above for smooth viewpoint transitions.
            </span>
            <button
              type="button"
              className="benchmark-hint-dismiss"
              aria-label="Dismiss interaction hint"
              onClick={() => setShowHint(false)}
            >
              ×
            </button>
          </div>
        ) : null}
      </div>

      <main className="benchmark-grid">
        <section className="benchmark-card" aria-labelledby="plotly-heading">
          <div className="benchmark-card-header">
            <div>
              <h2 id="plotly-heading">Plotly 3D Surface</h2>
              <p>plotly.js-dist-min · Built-in scene camera &amp; contours</p>
            </div>
            <span className="benchmark-badge">
              {plotlyMetrics.initialRenderMs !== null
                ? `${plotlyMetrics.initialRenderMs} ms init`
                : 'Loading...'}
            </span>
          </div>
          <PlotlySurface3DCard
            dataset={dataset}
            renderMode={renderMode}
            onMetricsChange={setPlotlyMetrics}
          />
        </section>

        <section className="benchmark-card" aria-labelledby="three-heading">
          <div className="benchmark-card-header">
            <div>
              <h2 id="three-heading">Three.js WebGLRenderer</h2>
              <p>BufferGeometry · OrbitControls damping · Raycaster inspect</p>
            </div>
            <div className="benchmark-card-badges">
              <span className="benchmark-badge" aria-live="polite">
                View: {activePreset ? PRESET_LABEL_MAP[activePreset] : 'Custom'}
              </span>
              <span className="benchmark-badge benchmark-badge--accent">
                {threeMetrics.initialRenderMs !== null
                  ? `${threeMetrics.initialRenderMs} ms init`
                  : 'Loading...'}
              </span>
            </div>
          </div>
          <ThreeSurface3DCard
            dataset={dataset}
            renderMode={renderMode}
            cameraPreset={cameraPreset}
            onMetricsChange={setThreeMetrics}
            onCameraInteract={() => setActivePreset(null)}
          />
        </section>
      </main>

      <section className="benchmark-metrics-panel" aria-labelledby="metrics-heading">
        <h2 id="metrics-heading">Measured Benchmark Comparison</h2>
        <div className="benchmark-table-wrap">
          <table className="benchmark-table">
            <thead>
              <tr>
                <th>Metric</th>
                <th>Plotly 3D</th>
                <th>Three.js</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Initial render time</td>
                <td>
                  {plotlyMetrics.initialRenderMs !== null
                    ? `${plotlyMetrics.initialRenderMs} ms`
                    : '—'}
                </td>
                <td>
                  {threeMetrics.initialRenderMs !== null
                    ? `${threeMetrics.initialRenderMs} ms`
                    : '—'}
                </td>
              </tr>
              <tr>
                <td>Sample grid / vertices</td>
                <td>
                  {dataset.resolution}×{dataset.resolution} (
                  {dataset.vertexCount.toLocaleString()})
                </td>
                <td>
                  {dataset.resolution}×{dataset.resolution} (
                  {dataset.vertexCount.toLocaleString()} /{' '}
                  {dataset.triangleCount.toLocaleString()} tris)
                </td>
              </tr>
              <tr>
                <td>Live frame rate</td>
                <td>{plotlyMetrics.fps !== null ? `${plotlyMetrics.fps} FPS` : '—'}</td>
                <td>{threeMetrics.fps !== null ? `${threeMetrics.fps} FPS` : '—'}</td>
              </tr>
              <tr>
                <td>Resize events</td>
                <td>{plotlyMetrics.resizeCount}</td>
                <td>{threeMetrics.resizeCount}</td>
              </tr>
              <tr>
                <td>Cleanup / disposal</td>
                <td>Plotly.purge() on unmount</td>
                <td>BufferGeometry, Material, Controls &amp; Renderer.dispose()</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
