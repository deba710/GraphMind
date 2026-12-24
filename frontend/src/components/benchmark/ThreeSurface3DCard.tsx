import { useEffect, useRef, useState } from 'react'
import {
  type CameraPose,
  type CameraPreset,
  type ExplicitSurfaceDataset,
  getCameraPresetPose,
  interpolateCameraPose,
  type SurfaceRenderMode,
} from '../../utils/surface3dBenchmark'
import type { RendererMetrics } from './PlotlySurface3DCard'

interface ThreeSurface3DCardProps {
  dataset: ExplicitSurfaceDataset
  renderMode: SurfaceRenderMode
  cameraPreset: { preset: CameraPreset; seq: number }
  onMetricsChange: (metrics: RendererMetrics) => void
  onHoverPoint?: (point: { x: number; y: number; z: number } | null) => void
  onCameraInteract?: () => void
}

const PRESET_TRANSITION_MS = 420

export function ThreeSurface3DCard({
  dataset,
  renderMode,
  cameraPreset,
  onMetricsChange,
  onHoverPoint,
  onCameraInteract,
}: ThreeSurface3DCardProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [hoverPoint, setHoverPoint] = useState<{
    x: number
    y: number
    z: number
  } | null>(null)

  const metricsRef = useRef<RendererMetrics>({
    initialRenderMs: null,
    fps: null,
    resizeCount: 0,
    disposed: false,
  })
  const onMetricsRef = useRef(onMetricsChange)
  const onHoverRef = useRef(onHoverPoint)
  const onCameraInteractRef = useRef(onCameraInteract)

  useEffect(() => {
    onMetricsRef.current = onMetricsChange
  }, [onMetricsChange])

  useEffect(() => {
    onHoverRef.current = onHoverPoint
  }, [onHoverPoint])

  useEffect(() => {
    onCameraInteractRef.current = onCameraInteract
  }, [onCameraInteract])

  const applyPresetRef = useRef<((preset: CameraPreset) => void) | null>(null)
  const setModeRef = useRef<((mode: SurfaceRenderMode) => void) | null>(null)

  useEffect(() => {
    setModeRef.current?.(renderMode)
  }, [renderMode])

  useEffect(() => {
    if (cameraPreset.seq > 0) {
      applyPresetRef.current?.(cameraPreset.preset)
    }
  }, [cameraPreset])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    let disposed = false
    let rafId = 0
    let observer: ResizeObserver | null = null
    let cleanupScene: (() => void) | null = null

    const emitMetrics = (partial: Partial<RendererMetrics>) => {
      metricsRef.current = { ...metricsRef.current, ...partial }
      onMetricsRef.current(metricsRef.current)
    }

    async function initThree() {
      if (!container) return
      const start = performance.now()

      try {
        const [THREE, controlsMod] = await Promise.all([
          import('three'),
          import('three/examples/jsm/controls/OrbitControls.js'),
        ])
        if (disposed) return

        const { OrbitControls } = controlsMod

        const width = Math.max(container.clientWidth, 320)
        const height = Math.max(container.clientHeight, 320)

        const scene = new THREE.Scene()
        scene.background = new THREE.Color('#0a1019')

        // Z-up mathematical coordinate system
        const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 500)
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
        controls.minDistance = 4
        controls.maxDistance = 180

        // Normalize Z display scale so z in [0, 32] frames gracefully with x, y in [-4, 4]
        const zScale = 0.25
        const scaledDataset = {
          xMin: dataset.xMin,
          xMax: dataset.xMax,
          yMin: dataset.yMin,
          yMax: dataset.yMax,
          zMin: dataset.zMin * zScale,
          zMax: dataset.zMax * zScale,
        }

        let activeTransition: {
          from: CameraPose
          to: CameraPose
          startTime: number
          durationMs: number
        } | null = null

        const handleControlsStart = () => {
          activeTransition = null
          onCameraInteractRef.current?.()
        }
        controls.addEventListener('start', handleControlsStart)

        const applyPreset = (preset: CameraPreset, animate = true) => {
          const toPose = getCameraPresetPose(preset, scaledDataset)
          if (!animate) {
            activeTransition = null
            camera.position.set(...toPose.position)
            controls.target.set(...toPose.target)
            controls.update()
            return
          }

          activeTransition = {
            from: {
              position: [camera.position.x, camera.position.y, camera.position.z],
              target: [controls.target.x, controls.target.y, controls.target.z],
            },
            to: toPose,
            startTime: performance.now(),
            durationMs: PRESET_TRANSITION_MS,
          }
        }
        applyPresetRef.current = (preset) => applyPreset(preset, true)
        applyPreset('isometric', false)

        // Lighting: ambient + key + cool fill + rim
        const ambient = new THREE.AmbientLight('#b8d4e8', 0.55)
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

        // Subtle base XY grid at z = 0
        const grid = new THREE.GridHelper(10, 10, '#2a3c54', '#162233')
        grid.rotation.x = Math.PI / 2
        scene.add(grid)

        const axes = new THREE.AxesHelper(5.2)
        scene.add(axes)

        // Surface BufferGeometry
        const surfaceGroup = new THREE.Group()
        surfaceGroup.scale.set(1, 1, zScale)
        scene.add(surfaceGroup)

        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute(
          'position',
          new THREE.BufferAttribute(dataset.positions, 3),
        )
        geometry.setAttribute(
          'normal',
          new THREE.BufferAttribute(dataset.normals, 3),
        )
        geometry.setAttribute(
          'color',
          new THREE.BufferAttribute(dataset.colors, 3),
        )
        geometry.setIndex(new THREE.BufferAttribute(dataset.indices, 1))

        const solidMaterial = new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.34,
          metalness: 0.08,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: 1,
          polygonOffsetUnits: 1,
        })

        const surfaceMesh = new THREE.Mesh(geometry, solidMaterial)
        surfaceGroup.add(surfaceMesh)

        const wireGeometry = new THREE.BufferGeometry()
        wireGeometry.setAttribute(
          'position',
          new THREE.BufferAttribute(dataset.wireframePositions, 3),
        )
        const wireMaterial = new THREE.LineBasicMaterial({
          color: '#7dd3fc',
          transparent: true,
          opacity: 0.32,
        })
        const wireLines = new THREE.LineSegments(wireGeometry, wireMaterial)
        surfaceGroup.add(wireLines)

        const applyMode = (mode: SurfaceRenderMode) => {
          surfaceMesh.visible = mode !== 'wireframe'
          wireLines.visible = mode !== 'solid'
          wireMaterial.opacity = mode === 'wireframe' ? 0.78 : 0.3
        }
        setModeRef.current = applyMode
        applyMode(renderMode)

        // Raycaster for coordinate inspection
        const raycaster = new THREE.Raycaster()
        const pointer = new THREE.Vector2()

        const handlePointerMove = (event: PointerEvent) => {
          const rect = renderer.domElement.getBoundingClientRect()
          pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
          pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
          raycaster.setFromCamera(pointer, camera)
          const hits = raycaster.intersectObject(surfaceMesh, false)
          if (hits.length > 0) {
            const pt = hits[0].point
            const info = {
              x: Math.round(pt.x * 1000) / 1000,
              y: Math.round(pt.y * 1000) / 1000,
              z: Math.round((pt.z / zScale) * 1000) / 1000,
            }
            setHoverPoint(info)
            onHoverRef.current?.(info)
          } else {
            setHoverPoint(null)
            onHoverRef.current?.(null)
          }
        }

        const handlePointerLeave = () => {
          setHoverPoint(null)
          onHoverRef.current?.(null)
        }

        renderer.domElement.addEventListener('pointermove', handlePointerMove)
        renderer.domElement.addEventListener('pointerleave', handlePointerLeave)

        // Initial render + timing
        renderer.render(scene, camera)
        const elapsedMs = Math.round((performance.now() - start) * 100) / 100
        emitMetrics({ initialRenderMs: elapsedMs, disposed: false })

        // Resize observer
        observer = new ResizeObserver(() => {
          if (disposed || !container) return
          const w = Math.max(container.clientWidth, 1)
          const h = Math.max(container.clientHeight, 1)
          camera.aspect = w / h
          camera.updateProjectionMatrix()
          renderer.setSize(w, h)
          emitMetrics({ resizeCount: metricsRef.current.resizeCount + 1 })
        })
        observer.observe(container)

        // Animation & FPS loop
        let frameCount = 0
        let lastFpsSample = performance.now()
        const animate = (now: number) => {
          if (disposed) return

          if (activeTransition) {
            const elapsed = now - activeTransition.startTime
            const progress = Math.min(1, elapsed / activeTransition.durationMs)
            const pose = interpolateCameraPose(
              activeTransition.from,
              activeTransition.to,
              progress,
            )
            camera.position.set(...pose.position)
            controls.target.set(...pose.target)
            if (progress >= 1) {
              activeTransition = null
            }
          }

          controls.update()
          renderer.render(scene, camera)

          frameCount += 1
          const fpsElapsed = now - lastFpsSample
          if (fpsElapsed >= 500) {
            emitMetrics({ fps: Math.round((frameCount * 1000) / fpsElapsed) })
            frameCount = 0
            lastFpsSample = now
          }
          rafId = window.requestAnimationFrame(animate)
        }
        rafId = window.requestAnimationFrame(animate)

        cleanupScene = () => {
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
          geometry.dispose()
          wireGeometry.dispose()
          solidMaterial.dispose()
          wireMaterial.dispose()
          grid.dispose()
          axes.dispose()
          renderer.dispose()
          if (renderer.domElement.parentNode === container) {
            container.removeChild(renderer.domElement)
          }
        }
      } catch (err) {
        if (!disposed) {
          setError(
            err instanceof Error ? err.message : 'Failed to initialize Three.js.',
          )
        }
      }
    }

    void initThree()

    return () => {
      disposed = true
      if (rafId) window.cancelAnimationFrame(rafId)
      if (observer) observer.disconnect()
      cleanupScene?.()
      emitMetrics({ disposed: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataset])

  return (
    <div className="benchmark-canvas-shell">
      {error ? (
        <div className="benchmark-error">{error}</div>
      ) : (
        <>
          <div
            ref={containerRef}
            className="benchmark-canvas-mount"
            aria-label="Three.js 3D surface benchmark"
          />
          <div className="benchmark-hud-pill" aria-live="polite">
            {hoverPoint
              ? `x: ${hoverPoint.x.toFixed(3)} · y: ${hoverPoint.y.toFixed(3)} · z: ${hoverPoint.z.toFixed(3)}`
              : 'Hover surface to inspect (x, y, z)'}
          </div>
        </>
      )}
    </div>
  )
}
