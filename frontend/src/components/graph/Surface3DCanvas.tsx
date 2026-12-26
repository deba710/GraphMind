import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type * as ThreeNamespace from 'three'
import type { OrbitControls as OrbitControlsType } from 'three/examples/jsm/controls/OrbitControls.js'
import type { Theme } from '../../hooks/useTheme'
import type { ExplicitSurface3DResponse } from '../../services/surface3dTypes'
import type {
  BackendConnectionPhase,
  Surface3DRenderMode,
} from '../../types/workspace'
import {
  buildExplicitSurfaceMesh,
  type ExplicitSurfaceMeshBuffers,
} from '../../utils/surface3dAdapter'
import {
  buildSurface3DVertexColors,
  buildSurface3DWireframePositions,
  computeSurface3DZScale,
  getSurface3DCameraPose,
  interpolateSurface3DCameraPose,
  type Surface3DCameraPose,
  type Surface3DCameraPreset,
} from '../../utils/surface3dRender'
import './surface3dCanvas.css'

export interface Surface3DCanvasProps {
  data: ExplicitSurface3DResponse | null
  renderMode: Surface3DRenderMode
  normalizeZScale: boolean
  theme: Theme
  isLoading?: boolean
  connectionPhase?: BackendConnectionPhase
  error?: string | null
  isStale?: boolean
  hasExpression?: boolean
  onRetry?: () => void
}

interface PreparedSurfaceGeometry {
  mesh: ExplicitSurfaceMeshBuffers
  colors: Float32Array
  wireframePositions: Float32Array
  zScale: number
  bounds: ExplicitSurface3DResponse['bounds']
}

interface ThreeSceneRuntime {
  THREE: typeof ThreeNamespace
  scene: ThreeNamespace.Scene
  camera: ThreeNamespace.PerspectiveCamera
  renderer: ThreeNamespace.WebGLRenderer
  controls: OrbitControlsType
  surfaceGroup: ThreeNamespace.Group
  surfaceMesh: ThreeNamespace.Mesh
  wireLines: ThreeNamespace.LineSegments
  wireMaterial: ThreeNamespace.LineBasicMaterial
  grid: ThreeNamespace.GridHelper
  axes: ThreeNamespace.AxesHelper
}

const PRESET_TRANSITION_MS = 420

const CAMERA_PRESET_BUTTONS: {
  preset: Surface3DCameraPreset
  label: string
  tooltip: string
}[] = [
  { preset: 'isometric', label: 'Isometric', tooltip: 'Angled 3D overview' },
  { preset: 'top', label: 'Top (XY)', tooltip: 'Look down onto XY plane' },
  { preset: 'front', label: 'Front (XZ)', tooltip: 'View along XZ plane' },
  { preset: 'side', label: 'Side (YZ)', tooltip: 'View along YZ plane' },
  { preset: 'reset', label: 'Reset', tooltip: 'Reset to Isometric view' },
]

const PRESET_LABEL_MAP: Record<Surface3DCameraPreset, string> = {
  isometric: 'Isometric',
  top: 'Top (XY)',
  front: 'Front (XZ)',
  side: 'Side (YZ)',
  reset: 'Isometric',
}

export function Surface3DCanvas({
  data,
  renderMode,
  normalizeZScale,
  theme,
  isLoading = false,
  connectionPhase = 'idle',
  error = null,
  isStale = false,
  hasExpression = false,
  onRetry,
}: Surface3DCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const runtimeRef = useRef<ThreeSceneRuntime | null>(null)
  const zScaleRef = useRef(1)
  const hasFramedInitialRef = useRef(false)
  const activeTransitionRef = useRef<{
    from: Surface3DCameraPose
    to: Surface3DCameraPose
    startTime: number
    durationMs: number
  } | null>(null)

  const [webglError, setWebglError] = useState<string | null>(null)
  const [sceneReady, setSceneReady] = useState(false)
  const [activePreset, setActivePreset] =
    useState<Surface3DCameraPreset | null>('isometric')
  const [hoverPoint, setHoverPoint] = useState<{
    x: number
    y: number
    z: number
  } | null>(null)

  const prepared = useMemo<{
    geometry: PreparedSurfaceGeometry | null
    error: string | null
  }>(() => {
    if (!data) {
      return { geometry: null, error: null }
    }
    try {
      const mesh = buildExplicitSurfaceMesh(data)
      const colors = buildSurface3DVertexColors(data)
      const wireframePositions = buildSurface3DWireframePositions(data)
      const zScale = computeSurface3DZScale(data.bounds, normalizeZScale)
      return {
        geometry: {
          mesh,
          colors,
          wireframePositions,
          zScale,
          bounds: data.bounds,
        },
        error: null,
      }
    } catch (err) {
      return {
        geometry: null,
        error:
          err instanceof Error
            ? err.message
            : 'Invalid 3D surface geometry payload.',
      }
    }
  }, [data, normalizeZScale])

  const applyCameraPreset = useCallback(
    (preset: Surface3DCameraPreset, animate = true) => {
      const runtime = runtimeRef.current
      if (!runtime) return

      const bounds = prepared.geometry?.bounds ?? {
        x_min: -5,
        x_max: 5,
        y_min: -5,
        y_max: 5,
        z_min: 0,
        z_max: 10,
      }
      const targetPose = getSurface3DCameraPose(
        preset,
        bounds,
        zScaleRef.current,
      )

      if (!animate) {
        activeTransitionRef.current = null
        runtime.camera.position.set(...targetPose.position)
        runtime.controls.target.set(...targetPose.target)
        runtime.controls.update()
        return
      }

      activeTransitionRef.current = {
        from: {
          position: [
            runtime.camera.position.x,
            runtime.camera.position.y,
            runtime.camera.position.z,
          ],
          target: [
            runtime.controls.target.x,
            runtime.controls.target.y,
            runtime.controls.target.z,
          ],
        },
        to: targetPose,
        startTime: performance.now(),
        durationMs: PRESET_TRANSITION_MS,
      }
    },
    [prepared.geometry],
  )

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    let disposed = false
    let rafId = 0
    let observer: ResizeObserver | null = null
    let cleanupRuntime: (() => void) | null = null

    async function initScene() {
      if (!container) return
      try {
        const [THREE, controlsMod] = await Promise.all([
          import('three'),
          import('three/examples/jsm/controls/OrbitControls.js'),
        ])
        if (disposed) return

        const { OrbitControls } = controlsMod
        const width = Math.max(container.clientWidth, 320)
        const height = Math.max(container.clientHeight, 300)

        const scene = new THREE.Scene()
        scene.background = new THREE.Color('#0a1019')

        // Z-up right-handed mathematical coordinate system
        const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 1000)
        camera.up.set(0, 0, 1)

        const renderer = new THREE.WebGLRenderer({
          antialias: true,
          powerPreference: 'high-performance',
        })
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
        renderer.setSize(width, height)
        container.innerHTML = ''
        container.appendChild(renderer.domElement)

        const controls = new OrbitControls(camera, renderer.domElement)
        controls.enableDamping = true
        controls.dampingFactor = 0.14
        controls.rotateSpeed = 0.85
        controls.zoomSpeed = 0.95
        controls.panSpeed = 0.85
        controls.screenSpacePanning = true
        controls.maxPolarAngle = Math.PI * 0.96
        controls.minDistance = 2
        controls.maxDistance = 400

        const ambient = new THREE.AmbientLight('#b8d4e8', 0.58)
        scene.add(ambient)

        const keyLight = new THREE.DirectionalLight('#ffffff', 1.25)
        keyLight.position.set(14, -12, 22)
        scene.add(keyLight)

        const fillLight = new THREE.DirectionalLight('#38bdf8', 0.45)
        fillLight.position.set(-14, 10, 8)
        scene.add(fillLight)

        const rimLight = new THREE.DirectionalLight('#67e8f9', 0.35)
        rimLight.position.set(0, 16, -6)
        scene.add(rimLight)

        const grid = new THREE.GridHelper(12, 12, '#2a3c54', '#162233')
        grid.rotation.x = Math.PI / 2
        scene.add(grid)

        const axes = new THREE.AxesHelper(6)
        scene.add(axes)

        const surfaceGroup = new THREE.Group()
        scene.add(surfaceGroup)

        const solidGeometry = new THREE.BufferGeometry()
        const solidMaterial = new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.34,
          metalness: 0.08,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: 1,
          polygonOffsetUnits: 1,
        })
        const surfaceMesh = new THREE.Mesh(solidGeometry, solidMaterial)
        surfaceGroup.add(surfaceMesh)

        const wireGeometry = new THREE.BufferGeometry()
        const wireMaterial = new THREE.LineBasicMaterial({
          color: '#7dd3fc',
          transparent: true,
          opacity: 0.32,
        })
        const wireLines = new THREE.LineSegments(wireGeometry, wireMaterial)
        surfaceGroup.add(wireLines)

        const runtime: ThreeSceneRuntime = {
          THREE,
          scene,
          camera,
          renderer,
          controls,
          surfaceGroup,
          surfaceMesh,
          wireLines,
          wireMaterial,
          grid,
          axes,
        }
        runtimeRef.current = runtime

        const initialPose = getSurface3DCameraPose(
          'isometric',
          {
            x_min: -5,
            x_max: 5,
            y_min: -5,
            y_max: 5,
            z_min: 0,
            z_max: 10,
          },
          1,
        )
        camera.position.set(...initialPose.position)
        controls.target.set(...initialPose.target)
        controls.update()

        const handleControlsStart = () => {
          activeTransitionRef.current = null
          setActivePreset(null)
        }
        controls.addEventListener('start', handleControlsStart)

        const raycaster = new THREE.Raycaster()
        const pointer = new THREE.Vector2()

        const handlePointerMove = (event: PointerEvent) => {
          if (!surfaceMesh.visible) {
            setHoverPoint(null)
            return
          }
          const rect = renderer.domElement.getBoundingClientRect()
          if (rect.width <= 0 || rect.height <= 0) return
          pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
          pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
          raycaster.setFromCamera(pointer, camera)
          const hits = raycaster.intersectObject(surfaceMesh, false)
          if (hits.length > 0) {
            const pt = hits[0].point
            const scale = zScaleRef.current || 1
            setHoverPoint({
              x: Math.round(pt.x * 1000) / 1000,
              y: Math.round(pt.y * 1000) / 1000,
              z: Math.round((pt.z / scale) * 1000) / 1000,
            })
          } else {
            setHoverPoint(null)
          }
        }

        const handlePointerLeave = () => {
          setHoverPoint(null)
        }

        renderer.domElement.addEventListener('pointermove', handlePointerMove)
        renderer.domElement.addEventListener('pointerleave', handlePointerLeave)

        observer = new ResizeObserver(() => {
          if (disposed || !container) return
          const w = Math.max(container.clientWidth, 1)
          const h = Math.max(container.clientHeight, 1)
          camera.aspect = w / h
          camera.updateProjectionMatrix()
          renderer.setSize(w, h)
        })
        observer.observe(container)

        const animate = (now: number) => {
          if (disposed) return
          const transition = activeTransitionRef.current
          if (transition) {
            const progress = Math.min(
              1,
              (now - transition.startTime) / transition.durationMs,
            )
            const pose = interpolateSurface3DCameraPose(
              transition.from,
              transition.to,
              progress,
            )
            camera.position.set(...pose.position)
            controls.target.set(...pose.target)
            if (progress >= 1) {
              activeTransitionRef.current = null
            }
          }
          controls.update()
          renderer.render(scene, camera)
          rafId = window.requestAnimationFrame(animate)
        }
        rafId = window.requestAnimationFrame(animate)

        setSceneReady(true)

        cleanupRuntime = () => {
          controls.removeEventListener('start', handleControlsStart)
          renderer.domElement.removeEventListener(
            'pointermove',
            handlePointerMove,
          )
          renderer.domElement.removeEventListener(
            'pointerleave',
            handlePointerLeave,
          )
          controls.dispose()
          surfaceMesh.geometry.dispose()
          wireLines.geometry.dispose()
          solidMaterial.dispose()
          wireMaterial.dispose()
          grid.dispose()
          axes.dispose()
          renderer.dispose()
          if (renderer.domElement.parentNode === container) {
            container.removeChild(renderer.domElement)
          }
          runtimeRef.current = null
        }
      } catch (err) {
        if (!disposed) {
          setWebglError(
            err instanceof Error
              ? err.message
              : 'Failed to initialize Three.js 3D renderer.',
          )
        }
      }
    }

    void initScene()

    return () => {
      disposed = true
      setSceneReady(false)
      if (rafId) window.cancelAnimationFrame(rafId)
      if (observer) observer.disconnect()
      cleanupRuntime?.()
    }
  }, [])

  // Incremental geometry & Z-scale updates without recreating WebGLRenderer
  useEffect(() => {
    const runtime = runtimeRef.current
    if (!sceneReady || !runtime) return

    const { THREE, surfaceMesh, wireLines, surfaceGroup } = runtime

    if (!prepared.geometry) {
      const emptySolid = new THREE.BufferGeometry()
      const oldSolid = surfaceMesh.geometry
      surfaceMesh.geometry = emptySolid
      oldSolid.dispose()

      const emptyWire = new THREE.BufferGeometry()
      const oldWire = wireLines.geometry
      wireLines.geometry = emptyWire
      oldWire.dispose()

      hasFramedInitialRef.current = false
      return
    }

    const { mesh, colors, wireframePositions, zScale, bounds } = prepared.geometry

    const nextSolid = new THREE.BufferGeometry()
    nextSolid.setAttribute(
      'position',
      new THREE.BufferAttribute(mesh.positions, 3),
    )
    nextSolid.setAttribute('normal', new THREE.BufferAttribute(mesh.normals, 3))
    nextSolid.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    nextSolid.setIndex(new THREE.BufferAttribute(mesh.indices, 1))
    nextSolid.computeBoundingSphere()

    const prevSolid = surfaceMesh.geometry
    surfaceMesh.geometry = nextSolid
    prevSolid.dispose()

    const nextWire = new THREE.BufferGeometry()
    nextWire.setAttribute(
      'position',
      new THREE.BufferAttribute(wireframePositions, 3),
    )
    nextWire.computeBoundingSphere()

    const prevWire = wireLines.geometry
    wireLines.geometry = nextWire
    prevWire.dispose()

    zScaleRef.current = zScale
    surfaceGroup.scale.set(1, 1, zScale)

    if (!hasFramedInitialRef.current) {
      hasFramedInitialRef.current = true
      const pose = getSurface3DCameraPose('isometric', bounds, zScale)
      activeTransitionRef.current = null
      runtime.camera.position.set(...pose.position)
      runtime.controls.target.set(...pose.target)
      runtime.controls.update()
      setActivePreset('isometric')
    }
  }, [sceneReady, prepared.geometry])

  // Render mode updates without geometry rebuild
  useEffect(() => {
    const runtime = runtimeRef.current
    if (!sceneReady || !runtime) return
    runtime.surfaceMesh.visible = renderMode !== 'wireframe'
    runtime.wireLines.visible = renderMode !== 'solid'
    runtime.wireMaterial.opacity = renderMode === 'wireframe' ? 0.8 : 0.3
  }, [sceneReady, renderMode])

  // Theme updates
  useEffect(() => {
    const runtime = runtimeRef.current
    if (!sceneReady || !runtime) return
    runtime.scene.background = new runtime.THREE.Color(
      theme === 'light' ? '#f8fafc' : '#0a1019',
    )
  }, [sceneReady, theme])

  const displayError = webglError ?? prepared.error ?? error
  const isAllNullSurface =
    Boolean(prepared.geometry) && prepared.geometry?.mesh.triangleCount === 0

  return (
    <div className="surface3d-shell">
      <div className="surface3d-toolbar">
        <div
          className="surface3d-preset-group"
          role="group"
          aria-label="3D camera presets"
        >
          {CAMERA_PRESET_BUTTONS.map(({ preset, label, tooltip }) => {
            const isCurrent = preset !== 'reset' && activePreset === preset
            return (
              <button
                key={preset}
                type="button"
                className={`surface3d-preset-btn ${isCurrent ? 'surface3d-preset-btn--active' : ''}`}
                aria-pressed={preset === 'reset' ? undefined : isCurrent}
                title={tooltip}
                disabled={Boolean(webglError)}
                onClick={() => {
                  const next = preset === 'reset' ? 'isometric' : preset
                  setActivePreset(next)
                  applyCameraPreset(preset, true)
                }}
              >
                {label}
              </button>
            )
          })}
        </div>

        <div className="surface3d-meta-pills">
          <span className="surface3d-view-pill" aria-live="polite">
            View: {activePreset ? PRESET_LABEL_MAP[activePreset] : 'Custom'}
          </span>
          {isStale && (
            <span className="surface3d-view-pill surface3d-view-pill--stale">
              Outdated preview
            </span>
          )}
        </div>
      </div>

      <div className="surface3d-viewport">
        <div
          ref={containerRef}
          className="surface3d-mount"
          aria-label="Three.js 3D surface plot"
        />

        {prepared.geometry && !isAllNullSurface && !displayError && (
          <>
            <div className="surface3d-hud-pill" aria-live="polite">
              {hoverPoint
                ? `x: ${hoverPoint.x.toFixed(3)} · y: ${hoverPoint.y.toFixed(3)} · z: ${hoverPoint.z.toFixed(3)}`
                : 'Hover surface to inspect (x, y, z)'}
            </div>
            <div className="surface3d-legend-pill">
              Drag: Rotate · Right-drag: Pan · Scroll: Zoom
            </div>
          </>
        )}

        {displayError && !prepared.geometry && (
          <div
            className={`surface3d-overlay ${theme === 'light' ? 'surface3d-overlay--light' : ''}`}
            role="alert"
          >
            <h3>Unable to render 3D surface</h3>
            <p>{displayError}</p>
            {onRetry && (
              <button
                type="button"
                className="surface3d-preset-btn surface3d-preset-btn--active"
                onClick={onRetry}
              >
                Retry
              </button>
            )}
          </div>
        )}

        {isAllNullSurface && !displayError && (
          <div
            className={`surface3d-overlay ${theme === 'light' ? 'surface3d-overlay--light' : ''}`}
          >
            <h3>No real-valued surface in this domain</h3>
            <p>
              All sampled points in the selected X/Y bounds are undefined or
              outside the supported range.
            </p>
          </div>
        )}

        {!prepared.geometry && !displayError && (
          <div
            className={`surface3d-overlay ${theme === 'light' ? 'surface3d-overlay--light' : ''}`}
          >
            <h3>
              {isLoading
                ? connectionPhase === 'waking_up'
                  ? 'Waking up the mathematical engine'
                  : connectionPhase === 'connecting'
                    ? 'Connecting to GraphMind engine'
                    : 'Calculating 3D surface'
                : hasExpression
                  ? 'Ready to graph 3D surface'
                  : 'Enter a 3D surface z = f(x, y)'}
            </h3>
            <p>
              {isLoading
                ? 'Evaluating the surface grid on the backend engine.'
                : 'Use x and y variables (e.g. z = x^2 + y^2) and select Graph.'}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}

export default Surface3DCanvas
