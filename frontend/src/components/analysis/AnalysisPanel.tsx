import {
  Activity,
  AlertTriangle,
  ArrowRightLeft,
  ChevronDown,
  Compass,
  Crosshair,
  GitCommitHorizontal,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import type {
  EquationPlotState,
  GraphInterval,
  GraphMode,
  PolarInputProps,
  SamplingConfig,
  Surface3DInputProps,
  ValidatedEquation,
} from '../../types/workspace'
import { isSurface3DAnalysisStale } from '../../utils/surface3dState'
import {
  formatDiscontinuityAnalysisStatus,
  formatDiscontinuityDetail,
  formatDomainBoundary,
  formatDomainResult,
  formatImplicitSummary,
  formatInequalitySummary,
  formatNumericValue,
  formatParametricCoordinateSummary,
  formatParametricDiscontinuity,
  formatParametricDomains,
  formatParametricSamplingMetadata,
  formatPiecewiseSummary,
  formatPolarSummary,
  formatSurface3DSummary,
} from '../../utils/analysisFormat'
import { isImplicitAnalysisStale } from '../../utils/implicitState'
import { isInequalityAnalysisStale } from '../../utils/inequalityState'
import { isParametricAnalysisStale } from '../../utils/parametricState'
import { isPiecewiseAnalysisStale } from '../../utils/piecewiseState'
import { isPolarAnalysisStale } from '../../utils/polarState'
import type {
  ImplicitInputProps,
  InequalityInputProps,
  ParametricInputProps,
  PiecewiseInputProps,
} from '../equation/EquationPanel'
import { AnalysisSection } from './AnalysisSection'

interface AnalysisPanelProps {
  graphMode?: GraphMode
  hasExpression: boolean
  equations: ValidatedEquation[]
  plotStates: Record<string, EquationPlotState>
  parametric?: ParametricInputProps
  implicit?: ImplicitInputProps
  piecewise?: PiecewiseInputProps
  inequality?: InequalityInputProps
  polar?: PolarInputProps
  surface3d?: Surface3DInputProps
  interval?: GraphInterval
  isXIntervalValid?: boolean
  sampling?: SamplingConfig
}

export function AnalysisPanel({
  graphMode = 'cartesian',
  hasExpression,
  equations,
  plotStates,
  parametric,
  implicit,
  piecewise,
  inequality,
  polar,
  surface3d,
  interval,
  isXIntervalValid = true,
  sampling,
}: AnalysisPanelProps) {
  const isParametric = graphMode === 'parametric' && Boolean(parametric)
  const isImplicit = graphMode === 'implicit' && Boolean(implicit)
  const isPiecewise = graphMode === 'piecewise' && Boolean(piecewise)
  const isInequality = graphMode === 'inequality' && Boolean(inequality)
  const isPolar = graphMode === 'polar' && Boolean(polar)
  const isSurface3D = graphMode === 'surface3d' && Boolean(surface3d)
  const [isMobileExpanded, setIsMobileExpanded] = useState(false)
  const [selectedEquationId, setSelectedEquationId] = useState<string | null>(
    null,
  )

  const nonEmptyEquations = useMemo(
    () => equations.filter((eq) => eq.expression.trim().length > 0),
    [equations],
  )

  const activeEquation = useMemo(() => {
    if (nonEmptyEquations.length === 0) {
      return null
    }
    if (selectedEquationId) {
      const selected = nonEmptyEquations.find(
        (eq) => eq.id === selectedEquationId,
      )
      if (selected) {
        return selected
      }
    }
    const visiblePlotted = nonEmptyEquations.find(
      (eq) => eq.visible && plotStates[eq.id]?.status === 'success',
    )
    return visiblePlotted ?? nonEmptyEquations[0]
  }, [nonEmptyEquations, plotStates, selectedEquationId])

  const activePlotState = activeEquation
    ? plotStates[activeEquation.id]
    : undefined
  const activeTrimmed = activeEquation?.expression.trim() ?? ''

  const isStale = Boolean(
    activePlotState?.status === 'success' &&
      activePlotState.data &&
      activePlotState.plottedExpression !== activeTrimmed,
  )

  const activeData =
    activePlotState?.status === 'success' &&
    activePlotState.data &&
    !isStale
      ? activePlotState.data
      : null

  const domainSummary = useMemo(
    () => (activeData ? formatDomainResult(activeData.domain) : null),
    [activeData],
  )

  const completeness = useMemo(
    () =>
      activeData
        ? formatDiscontinuityAnalysisStatus(activeData.discontinuity_analysis)
        : null,
    [activeData],
  )

  const coordinateSummary = useMemo(() => {
    if (!activeData) {
      return null
    }
    let definedCount = 0
    let undefinedCount = 0
    let minY: number | null = null
    let maxY: number | null = null

    for (const point of activeData.coordinates) {
      if (point.y === null || !Number.isFinite(point.y)) {
        undefinedCount += 1
        continue
      }
      definedCount += 1
      if (minY === null || point.y < minY) {
        minY = point.y
      }
      if (maxY === null || point.y > maxY) {
        maxY = point.y
      }
    }

    return {
      totalPoints: activeData.total_points,
      adaptive: activeData.adaptive,
      interval: activeData.interval,
      definedCount,
      undefinedCount,
      minY,
      maxY,
    }
  }, [activeData])

  const parametricPlotState = parametric?.plotState
  const parametricXTrimmed = parametric?.xExpression.trim() ?? ''
  const parametricYTrimmed = parametric?.yExpression.trim() ?? ''
  const hasParametricExpression = Boolean(
    parametricXTrimmed && parametricYTrimmed,
  )

  const isParametricStale = useMemo(() => {
    if (!isParametric || !parametric) {
      return false
    }
    return isParametricAnalysisStale({
      plotState: parametricPlotState,
      xExpression: parametric.xExpression,
      yExpression: parametric.yExpression,
      tInterval: parametric.displayTInterval,
      isTIntervalValid: parametric.tValidation.isValid,
      sampling,
    })
  }, [isParametric, parametric, parametricPlotState, sampling])

  const activeParametricData =
    isParametric &&
    parametricPlotState?.status === 'success' &&
    parametricPlotState.data &&
    !isParametricStale
      ? parametricPlotState.data
      : null

  const parametricDomains = useMemo(
    () =>
      activeParametricData
        ? formatParametricDomains(activeParametricData.domain)
        : null,
    [activeParametricData],
  )

  const parametricCompleteness = useMemo(
    () =>
      activeParametricData
        ? formatDiscontinuityAnalysisStatus(
            activeParametricData.t_discontinuity_analysis,
          )
        : null,
    [activeParametricData],
  )

  const parametricSampling = useMemo(
    () =>
      activeParametricData
        ? formatParametricSamplingMetadata(
            activeParametricData.sampling_metadata,
          )
        : null,
    [activeParametricData],
  )

  const parametricCoordSummary = useMemo(
    () =>
      activeParametricData
        ? formatParametricCoordinateSummary(activeParametricData)
        : null,
    [activeParametricData],
  )

  const implicitPlotState = implicit?.plotState
  const hasImplicitExpression = Boolean(implicit?.expression.trim())

  const isImplicitStale = useMemo(() => {
    if (!isImplicit || !implicit) {
      return false
    }
    return isImplicitAnalysisStale({
      plotState: implicitPlotState,
      expression: implicit.expression,
      bounds: implicit.bounds,
      isXIntervalValid,
      isYIntervalValid: implicit.yValidation.isValid,
      resolution: implicit.resolution,
    })
  }, [isImplicit, implicit, implicitPlotState, isXIntervalValid])

  const activeImplicitData =
    isImplicit &&
    implicitPlotState?.status === 'success' &&
    implicitPlotState.data &&
    !isImplicitStale
      ? implicitPlotState.data
      : null

  const implicitSummary = useMemo(
    () => (activeImplicitData ? formatImplicitSummary(activeImplicitData) : null),
    [activeImplicitData],
  )

  const piecewisePlotState = piecewise?.plotState
  const hasPiecewiseInput = Boolean(
    piecewise?.branches.some(
      (b) => b.expression.trim() || b.condition.trim(),
    ),
  )

  const isPiecewiseStale = useMemo(() => {
    if (!isPiecewise || !piecewise) {
      return false
    }
    return isPiecewiseAnalysisStale({
      plotState: piecewisePlotState,
      pieces: piecewise.branches.map(({ expression, condition }) => ({
        expression,
        condition,
      })),
      interval: interval ?? { xMin: -10, xMax: 10 },
      sampling: sampling ?? { points: 500, adaptive: false },
    })
  }, [isPiecewise, piecewise, piecewisePlotState, interval, sampling])

  const activePiecewiseData =
    isPiecewise &&
    piecewisePlotState?.status === 'success' &&
    piecewisePlotState.data &&
    !isPiecewiseStale
      ? piecewisePlotState.data
      : null

  const piecewiseSummary = useMemo(
    () =>
      activePiecewiseData ? formatPiecewiseSummary(activePiecewiseData) : null,
    [activePiecewiseData],
  )

  const inequalityPlotState = inequality?.plotState
  const hasInequalityInput = Boolean(
    inequality?.conditions.some((c) => c.expression.trim()),
  )

  const isInequalityStale = useMemo(() => {
    if (!isInequality || !inequality) {
      return false
    }
    return isInequalityAnalysisStale({
      plotState: inequalityPlotState,
      expressions: inequality.conditions.map((c) => c.expression),
      bounds: inequality.bounds,
      resolution: inequality.resolution,
    })
  }, [isInequality, inequality, inequalityPlotState])

  const activeInequalityData =
    isInequality &&
    inequalityPlotState?.status === 'success' &&
    inequalityPlotState.data &&
    !isInequalityStale
      ? inequalityPlotState.data
      : null

  const inequalitySummary = useMemo(
    () =>
      activeInequalityData
        ? formatInequalitySummary(activeInequalityData)
        : null,
    [activeInequalityData],
  )

  const polarPlotState = polar?.plotState
  const hasPolarInput = Boolean(polar?.expression.trim())

  const isPolarStale = useMemo(() => {
    if (!isPolar || !polar) {
      return false
    }
    return isPolarAnalysisStale({
      plotState: polarPlotState,
      rExpression: polar.expression,
      thetaInterval: polar.displayThetaInterval,
      isThetaIntervalValid: polar.thetaValidation.isValid,
      sampling,
    })
  }, [isPolar, polar, polarPlotState, sampling])

  const activePolarData =
    isPolar &&
    polarPlotState?.status === 'success' &&
    polarPlotState.data &&
    !isPolarStale
      ? polarPlotState.data
      : null

  const polarSummary = useMemo(
    () => (activePolarData ? formatPolarSummary(activePolarData) : null),
    [activePolarData],
  )

  const surface3dPlotState = surface3d?.plotState
  const hasSurface3DInput = Boolean(surface3d?.expression.trim())

  const isSurface3DStale = useMemo(() => {
    if (!isSurface3D || !surface3d) {
      return false
    }
    return isSurface3DAnalysisStale({
      plotState: surface3dPlotState,
      expression: surface3d.expression,
      bounds: surface3d.bounds,
      isXIntervalValid: surface3d.xValidation.isValid,
      isYIntervalValid: surface3d.yValidation.isValid,
      nx: surface3d.nx,
      ny: surface3d.ny,
      isGridValid: surface3d.gridValidation.isValid,
    })
  }, [isSurface3D, surface3d, surface3dPlotState])

  const activeSurface3DData =
    isSurface3D &&
    surface3dPlotState?.status === 'success' &&
    surface3dPlotState.data &&
    !isSurface3DStale
      ? surface3dPlotState.data
      : null

  const surface3DSummary = useMemo(
    () =>
      activeSurface3DData ? formatSurface3DSummary(activeSurface3DData) : null,
    [activeSurface3DData],
  )

  const statusBadge = useMemo(() => {
    if (isSurface3D) {
      if (!hasSurface3DInput) {
        return { label: 'Waiting', variant: 'neutral' as const }
      }
      if (surface3dPlotState?.status === 'loading') {
        return { label: 'Calculating', variant: 'neutral' as const }
      }
      if (surface3dPlotState?.status === 'error') {
        return { label: 'Error', variant: 'error' as const }
      }
      if (isSurface3DStale) {
        return { label: 'Outdated', variant: 'warn' as const }
      }
      if (surface3DSummary) {
        if (!surface3DSummary.isComplete) {
          return { label: 'Partial', variant: 'warn' as const }
        }
        return { label: 'Analyzed', variant: 'ok' as const }
      }
      return { label: 'Standby', variant: 'neutral' as const }
    }
    if (isPolar) {
      if (!hasPolarInput) {
        return { label: 'Waiting', variant: 'neutral' as const }
      }
      if (polarPlotState?.status === 'loading') {
        return { label: 'Calculating', variant: 'neutral' as const }
      }
      if (polarPlotState?.status === 'error') {
        return { label: 'Error', variant: 'error' as const }
      }
      if (isPolarStale) {
        return { label: 'Outdated', variant: 'warn' as const }
      }
      if (polarSummary) {
        if (!polarSummary.isComplete) {
          return { label: 'Partial', variant: 'warn' as const }
        }
        return { label: 'Analyzed', variant: 'ok' as const }
      }
      return { label: 'Standby', variant: 'neutral' as const }
    }
    if (isPiecewise) {
      if (!hasPiecewiseInput) {
        return { label: 'Waiting', variant: 'neutral' as const }
      }
      if (piecewisePlotState?.status === 'loading') {
        return { label: 'Calculating', variant: 'neutral' as const }
      }
      if (piecewisePlotState?.status === 'error') {
        return { label: 'Error', variant: 'error' as const }
      }
      if (isPiecewiseStale) {
        return { label: 'Outdated', variant: 'warn' as const }
      }
      if (piecewiseSummary) {
        if (!piecewiseSummary.isComplete) {
          return { label: 'Partial', variant: 'warn' as const }
        }
        return { label: 'Analyzed', variant: 'ok' as const }
      }
      return { label: 'Standby', variant: 'neutral' as const }
    }
    if (isInequality) {
      if (!hasInequalityInput) {
        return { label: 'Waiting', variant: 'neutral' as const }
      }
      if (inequalityPlotState?.status === 'loading') {
        return { label: 'Calculating', variant: 'neutral' as const }
      }
      if (inequalityPlotState?.status === 'error') {
        return { label: 'Error', variant: 'error' as const }
      }
      if (isInequalityStale) {
        return { label: 'Outdated', variant: 'warn' as const }
      }
      if (inequalitySummary) {
        if (!inequalitySummary.isComplete) {
          return { label: 'Partial', variant: 'warn' as const }
        }
        return { label: 'Analyzed', variant: 'ok' as const }
      }
      return { label: 'Standby', variant: 'neutral' as const }
    }
    if (isImplicit) {
      if (!hasImplicitExpression) {
        return { label: 'Waiting', variant: 'neutral' as const }
      }
      if (implicitPlotState?.status === 'loading') {
        return { label: 'Calculating', variant: 'neutral' as const }
      }
      if (implicitPlotState?.status === 'error') {
        return { label: 'Error', variant: 'error' as const }
      }
      if (isImplicitStale) {
        return { label: 'Outdated', variant: 'warn' as const }
      }
      if (activeImplicitData) {
        if (!activeImplicitData.metadata.is_complete) {
          return { label: 'Partial', variant: 'warn' as const }
        }
        return { label: 'Analyzed', variant: 'ok' as const }
      }
      return { label: 'Standby', variant: 'neutral' as const }
    }
    if (isParametric) {
      if (!hasParametricExpression) {
        return { label: 'Waiting', variant: 'neutral' as const }
      }
      if (parametricPlotState?.status === 'loading') {
        return { label: 'Calculating', variant: 'neutral' as const }
      }
      if (parametricPlotState?.status === 'error') {
        return { label: 'Error', variant: 'error' as const }
      }
      if (isParametricStale) {
        return { label: 'Outdated', variant: 'warn' as const }
      }
      if (activeParametricData && parametricDomains) {
        if (
          (parametricCompleteness && !parametricCompleteness.isComplete) ||
          (parametricSampling && !parametricSampling.isComplete) ||
          parametricDomains.shared.isUnresolved ||
          parametricDomains.xComponent.isUnresolved ||
          parametricDomains.yComponent.isUnresolved
        ) {
          return { label: 'Partial', variant: 'warn' as const }
        }
        return { label: 'Analyzed', variant: 'ok' as const }
      }
      return { label: 'Standby', variant: 'neutral' as const }
    }
    if (!hasExpression || !activeEquation) {
      return { label: 'Waiting', variant: 'neutral' as const }
    }
    if (activePlotState?.status === 'loading') {
      return { label: 'Calculating', variant: 'neutral' as const }
    }
    if (activePlotState?.status === 'error') {
      return { label: 'Error', variant: 'error' as const }
    }
    if (isStale) {
      return { label: 'Outdated', variant: 'warn' as const }
    }
    if (activeData) {
      if (
        (completeness && !completeness.isComplete) ||
        domainSummary?.isUnresolved
      ) {
        return { label: 'Partial', variant: 'warn' as const }
      }
      return { label: 'Analyzed', variant: 'ok' as const }
    }
    return { label: 'Standby', variant: 'neutral' as const }
  }, [
    isPolar,
    hasPolarInput,
    polarPlotState?.status,
    isPolarStale,
    polarSummary,
    isSurface3D,
    hasSurface3DInput,
    surface3dPlotState?.status,
    isSurface3DStale,
    surface3DSummary,
    isPiecewise,
    hasPiecewiseInput,
    piecewisePlotState?.status,
    isPiecewiseStale,
    piecewiseSummary,
    isInequality,
    hasInequalityInput,
    inequalityPlotState?.status,
    isInequalityStale,
    inequalitySummary,
    isImplicit,
    hasImplicitExpression,
    implicitPlotState?.status,
    isImplicitStale,
    activeImplicitData,
    isParametric,
    hasParametricExpression,
    parametricPlotState?.status,
    isParametricStale,
    activeParametricData,
    parametricDomains,
    parametricCompleteness,
    parametricSampling,
    hasExpression,
    activeEquation,
    activePlotState?.status,
    isStale,
    activeData,
    completeness,
    domainSummary?.isUnresolved,
  ])

  const unavailableMessage = useMemo(() => {
    if (isSurface3D) {
      if (!hasSurface3DInput) {
        return null
      }
      if (surface3dPlotState?.status === 'loading') {
        return 'Evaluating 3D surface grid...'
      }
      if (surface3dPlotState?.status === 'error') {
        const errorText = surface3dPlotState.error ?? '3D surface evaluation failed.'
        return surface3dPlotState.data
          ? `${errorText} Showing the last successful surface.`
          : errorText
      }
      if (isSurface3DStale) {
        return '3D surface inputs changed since the last graph. Select Graph to refresh analysis.'
      }
      return null
    }
    if (isPolar) {
      if (!hasPolarInput) {
        return null
      }
      if (polarPlotState?.status === 'loading') {
        return 'Evaluating polar curve and running theta-domain analysis...'
      }
      if (polarPlotState?.status === 'error') {
        const errorText = polarPlotState.error ?? 'Polar evaluation failed.'
        return polarPlotState.data
          ? `${errorText} Showing the last successful graph.`
          : errorText
      }
      if (isPolarStale) {
        return 'Polar inputs changed since the last graph. Select Graph to refresh analysis.'
      }
      return null
    }
    if (isPiecewise) {
      if (!hasPiecewiseInput) {
        return null
      }
      if (piecewisePlotState?.status === 'loading') {
        return 'Evaluating piecewise branches and endpoint limits...'
      }
      if (piecewisePlotState?.status === 'error') {
        const errorText =
          piecewisePlotState.error ?? 'Piecewise evaluation failed.'
        return piecewisePlotState.data
          ? `${errorText} Showing the last successful graph.`
          : errorText
      }
      if (isPiecewiseStale) {
        return 'Piecewise branches or settings changed since the last graph. Select Graph to refresh analysis.'
      }
      return null
    }
    if (isInequality) {
      if (!hasInequalityInput) {
        return null
      }
      if (inequalityPlotState?.status === 'loading') {
        return 'Evaluating inequality region and boundaries...'
      }
      if (inequalityPlotState?.status === 'error') {
        const errorText =
          inequalityPlotState.error ?? 'Inequality evaluation failed.'
        return inequalityPlotState.data
          ? `${errorText} Showing the last successful graph.`
          : errorText
      }
      if (isInequalityStale) {
        return 'Inequality conditions or bounds changed since the last graph. Select Graph to refresh analysis.'
      }
      return null
    }
    if (isImplicit) {
      if (!hasImplicitExpression) {
        return null
      }
      if (implicitPlotState?.status === 'loading') {
        return 'Evaluating implicit 2D contour grid...'
      }
      if (implicitPlotState?.status === 'error') {
        const errorText =
          implicitPlotState.error ?? 'Implicit evaluation failed.'
        return implicitPlotState.data
          ? `${errorText} Showing the last successful graph.`
          : errorText
      }
      if (isImplicitStale) {
        return 'Implicit inputs changed since the last graph. Select Graph to refresh analysis.'
      }
      return null
    }
    if (isParametric) {
      if (!hasParametricExpression) {
        return null
      }
      if (parametricPlotState?.status === 'loading') {
        return 'Evaluating parametric curve and running parameter-domain analysis...'
      }
      if (parametricPlotState?.status === 'error') {
        const errorText =
          parametricPlotState.error ?? 'Parametric evaluation failed.'
        return parametricPlotState.data
          ? `${errorText} Showing the last successful graph.`
          : errorText
      }
      if (isParametricStale) {
        return 'Parametric inputs changed since the last graph. Select Graph to refresh analysis.'
      }
      return null
    }
    if (!hasExpression || !activeEquation) {
      return null
    }
    if (activePlotState?.status === 'loading') {
      return 'Evaluating equation and running symbolic analysis...'
    }
    if (activePlotState?.status === 'error') {
      return activePlotState.error ?? 'Equation evaluation failed.'
    }
    if (isStale) {
      return 'Expression changed since the last graph. Select Graph to refresh analysis.'
    }
    return null
  }, [
    isPolar,
    hasPolarInput,
    polarPlotState,
    isPolarStale,
    isSurface3D,
    hasSurface3DInput,
    surface3dPlotState,
    isSurface3DStale,
    isPiecewise,
    hasPiecewiseInput,
    piecewisePlotState,
    isPiecewiseStale,
    isInequality,
    hasInequalityInput,
    inequalityPlotState,
    isInequalityStale,
    isImplicit,
    hasImplicitExpression,
    implicitPlotState,
    isImplicitStale,
    isParametric,
    hasParametricExpression,
    parametricPlotState,
    isParametricStale,
    hasExpression,
    activeEquation,
    activePlotState,
    isStale,
  ])

  const activeErrorNotice = isSurface3D
    ? surface3dPlotState?.status === 'error'
    : isPolar
      ? polarPlotState?.status === 'error'
    : isPiecewise
      ? piecewisePlotState?.status === 'error'
      : isInequality
        ? inequalityPlotState?.status === 'error'
        : isImplicit
          ? implicitPlotState?.status === 'error'
          : isParametric
            ? parametricPlotState?.status === 'error'
            : activePlotState?.status === 'error'
  const activeWarnNotice = isSurface3D
    ? isSurface3DStale
    : isPolar
      ? isPolarStale
    : isPiecewise
      ? isPiecewiseStale
      : isInequality
        ? isInequalityStale
        : isImplicit
          ? isImplicitStale
          : isParametric
            ? isParametricStale
            : isStale

  return (
    <div className="panel-content analysis-panel">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">Results</p>
          <h1>Analysis</h1>
        </div>
        <div className="analysis-heading-actions">
          <span
            className={`analysis-state analysis-state--${statusBadge.variant}`}
          >
            {statusBadge.label}
          </span>
          <button
            type="button"
            className="mobile-analysis-toggle"
            aria-expanded={isMobileExpanded}
            aria-label={
              isMobileExpanded
                ? 'Collapse analysis sections'
                : 'Expand analysis sections'
            }
            onClick={() => setIsMobileExpanded((prev) => !prev)}
          >
            <ChevronDown
              size={16}
              className={`mobile-chevron ${isMobileExpanded ? 'mobile-chevron--open' : ''}`}
            />
          </button>
        </div>
      </div>

      {!isSurface3D && !isImplicit && !isPiecewise && !isInequality && !isPolar && !isParametric && nonEmptyEquations.length > 1 && (
        <div
          className="analysis-equation-tabs"
          role="tablist"
          aria-label="Select equation to inspect"
        >
          {nonEmptyEquations.map((eq, index) => {
            const isSelected = activeEquation?.id === eq.id
            return (
              <button
                key={eq.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                className={`analysis-eq-tab ${isSelected ? 'analysis-eq-tab--active' : ''}`}
                onClick={() => setSelectedEquationId(eq.id)}
                title={`y = ${eq.expression.trim()}`}
              >
                <span
                  className="analysis-eq-dot"
                  style={{ backgroundColor: eq.color }}
                  aria-hidden="true"
                />
                <span>Eq {index + 1}</span>
              </button>
            )
          })}
        </div>
      )}

      {unavailableMessage && (
        <div
          className={`analysis-notice ${
            activeErrorNotice
              ? 'analysis-notice--error'
              : activeWarnNotice
                ? 'analysis-notice--warn'
                : ''
          }`}
          role={activeErrorNotice ? 'alert' : 'status'}
        >
          <span>{unavailableMessage}</span>
        </div>
      )}

      <div
        className={`analysis-sections-grid ${isMobileExpanded ? '' : 'analysis-sections-grid--mobile-collapsed'}`}
      >
        {isSurface3D ? (
          <>
            <AnalysisSection
              title="Surface & Domain"
              icon={<Compass size={14} />}
              emptyLabel="3D expression, X/Y bounds, and Z range will appear after graphing."
            >
              {activeSurface3DData && surface3DSummary ? (
                <div className="analysis-card-stack">
                  <div className="analysis-value-box">
                    <span className="analysis-mono-value">
                      {surface3DSummary.expression}
                    </span>
                    {surface3DSummary.normalizedExpression !==
                      surface3DSummary.expression && (
                      <p className="analysis-subnote">
                        Normalized: {surface3DSummary.normalizedExpression}
                      </p>
                    )}
                  </div>
                  <div className="analysis-value-box">
                    <div className="analysis-list-row">
                      <span className="analysis-subnote">X domain</span>
                      <span className="analysis-mono-value">
                        {surface3DSummary.xRangeLabel}
                      </span>
                    </div>
                    <div className="analysis-list-row">
                      <span className="analysis-subnote">Y domain</span>
                      <span className="analysis-mono-value">
                        {surface3DSummary.yRangeLabel}
                      </span>
                    </div>
                    <div className="analysis-list-row">
                      <span className="analysis-subnote">Z range</span>
                      <span className="analysis-mono-value">
                        {surface3DSummary.zRangeLabel}
                      </span>
                    </div>
                  </div>
                </div>
              ) : undefined}
            </AnalysisSection>

            <AnalysisSection
              title="Grid & Sampling"
              icon={<Activity size={14} />}
              emptyLabel="Grid dimensions and sample counts will appear after graphing."
            >
              {activeSurface3DData && surface3DSummary ? (
                <div className="analysis-card-stack">
                  {!surface3DSummary.isComplete && (
                    <div className="analysis-notice analysis-notice--warn">
                      <AlertTriangle size={13} aria-hidden="true" />
                      <div>
                        <div className="analysis-notice-title">
                          {surface3DSummary.statusLabel}
                        </div>
                        {surface3DSummary.stopReasons.length > 0 && (
                          <div className="analysis-subnote">
                            {surface3DSummary.stopReasons.join(', ')}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                  <div className="analysis-value-box">
                    <div className="analysis-list-row">
                      <span className="analysis-subnote">Grid dimensions</span>
                      <span className="analysis-mono-value">
                        {surface3DSummary.gridLabel}
                      </span>
                    </div>
                    <div className="analysis-list-row">
                      <span className="analysis-subnote">Valid samples</span>
                      <span className="analysis-mono-value">
                        {surface3DSummary.finitePoints} / {surface3DSummary.totalPoints}
                      </span>
                    </div>
                    <div className="analysis-list-row">
                      <span className="analysis-subnote">Missing samples</span>
                      <span className="analysis-mono-value">
                        {surface3DSummary.nullPoints}
                      </span>
                    </div>
                  </div>
                </div>
              ) : undefined}
            </AnalysisSection>
          </>
        ) : isPolar ? (
          <>
            <AnalysisSection
              title="Polar Domain"
              icon={<Compass size={14} />}
              emptyLabel="Polar expression, θ interval, and continuous domain in θ will appear after graphing."
            >
              {activePolarData && polarSummary ? (
                <div className="analysis-card-stack">
                  <div className="analysis-value-box">
                    <span className="analysis-mono-value">
                      {polarSummary.rExpression}
                    </span>
                  </div>
                  <div
                    className={`analysis-value-box ${polarSummary.domain.isUnresolved ? 'analysis-value-box--warn' : ''}`}
                  >
                    <div className="analysis-list-row">
                      <span className="analysis-subnote">Domain in θ</span>
                      <span className="analysis-mono-value">
                        {polarSummary.domain.summary}
                      </span>
                    </div>
                    {polarSummary.domain.reason && (
                      <p className="analysis-subnote">
                        {polarSummary.domain.reason}
                      </p>
                    )}
                  </div>
                </div>
              ) : undefined}
            </AnalysisSection>

            <AnalysisSection
              title="Theta Discontinuities"
              icon={<GitCommitHorizontal size={14} />}
              emptyLabel="Polar singularities, jump/removable discontinuities, excluded boundaries, and uncertain brackets will appear here."
            >
              {activePolarData && polarSummary ? (
                <div className="analysis-card-stack">
                  {!polarSummary.completeness.isComplete && (
                    <div className="analysis-notice analysis-notice--warn">
                      <AlertTriangle size={13} aria-hidden="true" />
                      <div>
                        <div className="analysis-notice-title">
                          {polarSummary.completeness.label}
                        </div>
                        {polarSummary.completeness.reason && (
                          <div className="analysis-subnote">
                            {polarSummary.completeness.reason}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                  {polarSummary.discontinuityCount === 0 ? (
                    <div className="analysis-empty">
                      <span>
                        {polarSummary.completeness.isComplete
                          ? 'No θ discontinuities detected on this interval.'
                          : 'No θ discontinuities confirmed before analysis stopped.'}
                      </span>
                    </div>
                  ) : (
                    <ul
                      className="analysis-list"
                      aria-label="Theta discontinuities"
                    >
                      {polarSummary.discontinuities.map((item, index) => (
                        <li
                          key={`${item.thetaLabel}-${item.kind}-${index}`}
                          className="analysis-list-item analysis-list-item--stacked"
                        >
                          <div className="analysis-list-row">
                            <span className="analysis-mono-value">
                              {item.thetaLabel}
                            </span>
                            <span
                              className={`analysis-tag ${
                                item.kind === 'uncertain'
                                  ? 'analysis-tag--warn'
                                  : item.kind === 'removable'
                                    ? 'analysis-tag--muted'
                                    : 'analysis-tag--accent'
                              }`}
                            >
                              {item.kindLabel}
                            </span>
                          </div>
                          <span className="analysis-subnote">
                            Source: {item.source}
                            {item.limitLabel ? ` · ${item.limitLabel}` : ''}
                            {item.bracketLabel
                              ? ` · Bracket ${item.bracketLabel}`
                              : ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : undefined}
            </AnalysisSection>

            <AnalysisSection
              title="Sampling & Budget"
              icon={<Activity size={14} />}
              emptyLabel="Adaptive sampling, evaluation budget, and stop reasons will appear here."
            >
              {activePolarData && polarSummary ? (
                <div className="analysis-card-stack">
                  <dl className="analysis-kv-grid">
                    <div className="analysis-kv-row">
                      <dt>Method</dt>
                      <dd className="analysis-mono-value">
                        {polarSummary.sampling.methodLabel} (
                        {polarSummary.sampling.completenessLabel})
                      </dd>
                    </div>
                    <div className="analysis-kv-row">
                      <dt>Evaluations</dt>
                      <dd className="analysis-mono-value">
                        {polarSummary.sampling.evaluationsLabel}
                      </dd>
                    </div>
                    <div className="analysis-kv-row">
                      <dt>Coordinates</dt>
                      <dd className="analysis-mono-value">
                        {polarSummary.sampling.coordinatesLabel}
                      </dd>
                    </div>
                    <div className="analysis-kv-row">
                      <dt>Max depth</dt>
                      <dd className="analysis-mono-value">
                        {polarSummary.sampling.depthLabel}
                      </dd>
                    </div>
                    <div className="analysis-kv-row">
                      <dt>Budget exhausted</dt>
                      <dd className="analysis-mono-value">
                        {polarSummary.sampling.budgetExhausted ? 'Yes' : 'No'}
                      </dd>
                    </div>
                  </dl>
                  {polarSummary.sampling.stopReasons.length > 0 && (
                    <div className="analysis-notice analysis-notice--warn">
                      <AlertTriangle size={13} aria-hidden="true" />
                      <div>
                        <div className="analysis-notice-title">Stop reasons</div>
                        <div className="analysis-subnote">
                          {polarSummary.sampling.stopReasons.join(' · ')}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : undefined}
            </AnalysisSection>

            <AnalysisSection
              title="Coordinates"
              icon={<Crosshair size={14} />}
              emptyLabel="Sampled polar coordinate summary will appear after graphing."
            >
              {polarSummary ? (
                <dl className="analysis-kv-grid">
                  <div className="analysis-kv-row">
                    <dt>Samples</dt>
                    <dd className="analysis-mono-value">
                      {polarSummary.totalPoints}
                    </dd>
                  </div>
                  <div className="analysis-kv-row">
                    <dt>θ interval</dt>
                    <dd className="analysis-mono-value">
                      {polarSummary.thetaIntervalLabel}
                    </dd>
                  </div>
                  <div className="analysis-kv-row">
                    <dt>Defined / Undefined</dt>
                    <dd className="analysis-mono-value">
                      {polarSummary.definedCount} /{' '}
                      {polarSummary.undefinedCount}
                    </dd>
                  </div>
                  <div className="analysis-kv-row">
                    <dt>Sampled r range</dt>
                    <dd className="analysis-mono-value">
                      {polarSummary.rRangeLabel}
                    </dd>
                  </div>
                </dl>
              ) : undefined}
            </AnalysisSection>
          </>
        ) : isPiecewise ? (
          <>
            <AnalysisSection
              title="Piecewise Overview"
              icon={<Compass size={14} />}
              emptyLabel="Piecewise interval, point budget, and completeness will appear here."
            >
              {piecewiseSummary ? (
                <div className="analysis-card-stack">
                  {!piecewiseSummary.isComplete && (
                    <div className="analysis-notice analysis-notice--warn">
                      <AlertTriangle size={13} aria-hidden="true" />
                      <div>
                        <div className="analysis-notice-title">
                          {piecewiseSummary.statusLabel}
                        </div>
                        <div className="analysis-subnote">
                          {piecewiseSummary.statusDetail}
                        </div>
                      </div>
                    </div>
                  )}
                  <dl className="analysis-metrics">
                    <div>
                      <dt>Interval</dt>
                      <dd>{piecewiseSummary.intervalLabel}</dd>
                    </div>
                    <div>
                      <dt>Branches</dt>
                      <dd>{piecewiseSummary.pieceCount}</dd>
                    </div>
                    <div>
                      <dt>Total points</dt>
                      <dd>
                        {piecewiseSummary.totalPoints} /{' '}
                        {piecewiseSummary.maxTotalPointsLabel}
                      </dd>
                    </div>
                    <div>
                      <dt>Status</dt>
                      <dd>{piecewiseSummary.statusLabel}</dd>
                    </div>
                  </dl>
                </div>
              ) : undefined}
            </AnalysisSection>

            <AnalysisSection
              title="Branches & Endpoints"
              icon={<GitCommitHorizontal size={14} />}
              emptyLabel="Clipped intervals, open/closed endpoints, and discontinuities per branch will appear here."
            >
              {piecewiseSummary ? (
                <ul className="analysis-list" aria-label="Piecewise branches">
                  {piecewiseSummary.branches.map((branch, index) => (
                    <li
                      key={`${branch.expression}-${branch.condition}-${index}`}
                      className="analysis-list-item analysis-list-item--stacked"
                    >
                      <div className="analysis-list-row">
                        <span className="analysis-mono-value">
                          {branch.expression} ({branch.condition})
                        </span>
                        <span
                          className={`analysis-tag ${
                            branch.isComplete
                              ? 'analysis-tag--ok'
                              : 'analysis-tag--warn'
                          }`}
                        >
                          {branch.isComplete ? 'complete' : 'incomplete'}
                        </span>
                      </div>
                      <span className="analysis-subnote">
                        Clipped: {branch.clippedLabel} · {branch.pointCount}{' '}
                        pts · {branch.discontinuityCount} discontinuities
                      </span>
                      {branch.endpoints.length > 0 && (
                        <span className="analysis-subnote">
                          Endpoints:{' '}
                          {branch.endpoints
                            .map((ep) => `${ep.kindLabel} ${ep.label}`)
                            .join(', ')}
                        </span>
                      )}
                      {branch.unrepresentedEndpoints.length > 0 && (
                        <span className="analysis-subnote">
                          Omitted sample endpoints:{' '}
                          {branch.unrepresentedEndpoints
                            .map((u) => `${u.boundary} (${u.xLabel})`)
                            .join(', ')}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              ) : undefined}
            </AnalysisSection>
          </>
        ) : isInequality ? (
          <>
            <AnalysisSection
              title="Inequality Overview"
              icon={<Compass size={14} />}
              emptyLabel="Inequality type, strictness, bounds, and resolution will appear here."
            >
              {inequalitySummary ? (
                <div className="analysis-card-stack">
                  <div className="analysis-value-box">
                    <span className="analysis-mono-value">
                      {inequalitySummary.expressionsLabel}
                    </span>
                  </div>
                  <dl className="analysis-metrics">
                    <div>
                      <dt>Kind</dt>
                      <dd>{inequalitySummary.kindLabel}</dd>
                    </div>
                    <div>
                      <dt>Strictness</dt>
                      <dd>{inequalitySummary.strictnessLabel}</dd>
                    </div>
                    <div>
                      <dt>Viewing bounds</dt>
                      <dd>{inequalitySummary.boundsLabel}</dd>
                    </div>
                    <div>
                      <dt>Grid resolution</dt>
                      <dd>{inequalitySummary.resolutionLabel}</dd>
                    </div>
                    <div>
                      <dt>Region grid</dt>
                      <dd>
                        {inequalitySummary.hasRegionGrid
                          ? 'Available'
                          : 'Unavailable (not plotted)'}
                      </dd>
                    </div>
                  </dl>
                </div>
              ) : undefined}
            </AnalysisSection>

            <AnalysisSection
              title="Boundaries & Exclusions"
              icon={<GitCommitHorizontal size={14} />}
              emptyLabel="Zero-level boundaries and domain exclusions will appear here."
            >
              {inequalitySummary ? (
                <div className="analysis-card-stack">
                  <dl className="analysis-metrics">
                    <div>
                      <dt>Zero-level boundaries</dt>
                      <dd>{inequalitySummary.boundaryCount}</dd>
                    </div>
                    <div>
                      <dt>Domain exclusions</dt>
                      <dd>{inequalitySummary.exclusionCount}</dd>
                    </div>
                  </dl>
                  {inequalitySummary.exclusions.length > 0 && (
                    <ul
                      className="analysis-list"
                      aria-label="Domain exclusions"
                    >
                      {inequalitySummary.exclusions.map((ex, index) => (
                        <li
                          key={`${ex.expression}-${ex.kindLabel}-${index}`}
                          className="analysis-list-item"
                        >
                          <span className="analysis-mono-value">
                            {ex.expression} ({ex.kindLabel})
                          </span>
                          <span
                            className={`analysis-tag ${
                              ex.included
                                ? 'analysis-tag--ok'
                                : 'analysis-tag--muted'
                            }`}
                          >
                            {ex.included ? 'included' : 'excluded'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : undefined}
            </AnalysisSection>

            <AnalysisSection
              title="Computation & Budget"
              icon={<Activity size={14} />}
              emptyLabel="Evaluation counts, uncertainty, and completeness status will appear here."
            >
              {inequalitySummary ? (
                <div className="analysis-card-stack">
                  {!inequalitySummary.isComplete && (
                    <div className="analysis-notice analysis-notice--warn">
                      <AlertTriangle size={13} aria-hidden="true" />
                      <div>
                        <div className="analysis-notice-title">
                          {inequalitySummary.statusLabel}
                        </div>
                        <div className="analysis-subnote">
                          {inequalitySummary.statusDetail}
                        </div>
                      </div>
                    </div>
                  )}
                  <dl className="analysis-metrics">
                    <div>
                      <dt>Evaluations</dt>
                      <dd>{inequalitySummary.evaluationsLabel}</dd>
                    </div>
                    <div>
                      <dt>Uncertain boundaries</dt>
                      <dd>{inequalitySummary.uncertainBoundaries}</dd>
                    </div>
                    <div>
                      <dt>Uncertain exclusions</dt>
                      <dd>{inequalitySummary.uncertainDomainBoundaries}</dd>
                    </div>
                    <div>
                      <dt>Status</dt>
                      <dd>{inequalitySummary.statusLabel}</dd>
                    </div>
                  </dl>
                  {inequalitySummary.stopReasons.length > 0 && (
                    <p className="analysis-subnote">
                      Stop reasons: {inequalitySummary.stopReasons.join(', ')}
                    </p>
                  )}
                </div>
              ) : undefined}
            </AnalysisSection>
          </>
        ) : isImplicit ? (
          <>
            <AnalysisSection
              title="Implicit Equation"
              icon={<Compass size={14} />}
              emptyLabel="Normalized equation F(x, y) = 0 and viewing bounds will appear here."
            >
              {implicitSummary ? (
                <div className="analysis-card-stack">
                  <div className="analysis-value-box">
                    <span className="analysis-mono-value">
                      {implicitSummary.normalizedEquation}
                    </span>
                  </div>
                  <dl className="analysis-metrics">
                    <div>
                      <dt>Viewing bounds</dt>
                      <dd>{implicitSummary.boundsLabel}</dd>
                    </div>
                    <div>
                      <dt>Grid resolution</dt>
                      <dd>{implicitSummary.resolutionLabel}</dd>
                    </div>
                  </dl>
                </div>
              ) : undefined}
            </AnalysisSection>

            <AnalysisSection
              title="Contours & Branches"
              icon={<Crosshair size={14} />}
              emptyLabel="Polyline branch, segment, and point counts will appear here."
            >
              {implicitSummary ? (
                <dl className="analysis-metrics">
                  <div>
                    <dt>Branches</dt>
                    <dd>{implicitSummary.branchCount}</dd>
                  </div>
                  <div>
                    <dt>Total segments</dt>
                    <dd>{implicitSummary.totalSegments}</dd>
                  </div>
                  <div>
                    <dt>Total points</dt>
                    <dd>{implicitSummary.totalPoints}</dd>
                  </div>
                  <div>
                    <dt>Rejected pole edges</dt>
                    <dd>{implicitSummary.rejectedCandidates}</dd>
                  </div>
                </dl>
              ) : undefined}
            </AnalysisSection>

            <AnalysisSection
              title="Computation & Budget"
              icon={<Activity size={14} />}
              emptyLabel="Grid evaluation counts and completeness status will appear here."
            >
              {implicitSummary && activeImplicitData ? (
                <div className="analysis-card-stack">
                  {!activeImplicitData.metadata.is_complete && (
                    <div className="analysis-notice analysis-notice--warn">
                      <AlertTriangle size={13} aria-hidden="true" />
                      <div>
                        <div className="analysis-notice-title">
                          {implicitSummary.statusLabel}
                        </div>
                        <div className="analysis-subnote">
                          {implicitSummary.statusDetail}
                        </div>
                      </div>
                    </div>
                  )}
                  <dl className="analysis-metrics">
                    <div>
                      <dt>Method</dt>
                      <dd>Marching Squares</dd>
                    </div>
                    <div>
                      <dt>Evaluations</dt>
                      <dd>{implicitSummary.evaluationsLabel}</dd>
                    </div>
                    <div>
                      <dt>Status</dt>
                      <dd>{implicitSummary.statusLabel}</dd>
                    </div>
                  </dl>
                </div>
              ) : undefined}
            </AnalysisSection>
          </>
        ) : isParametric ? (
          <>
            <AnalysisSection
              title="Parameter Domains"
              icon={<Compass size={14} />}
              emptyLabel="Shared, x(t), and y(t) parameter domains will appear here."
            >
              {activeParametricData && parametricDomains ? (
                <div className="analysis-card-stack">
                  {[
                    { key: 'shared', label: 'Shared t', item: parametricDomains.shared },
                    { key: 'x', label: 'x(t)', item: parametricDomains.xComponent },
                    { key: 'y', label: 'y(t)', item: parametricDomains.yComponent },
                  ].map(({ key, label, item }) => (
                    <div key={key} className="analysis-card-stack">
                      <div
                        className={`analysis-value-box ${item.isUnresolved ? 'analysis-value-box--warn' : ''}`}
                      >
                        <div className="analysis-list-row">
                          <span className="analysis-subnote">{label}</span>
                          <span className="analysis-mono-value">{item.summary}</span>
                        </div>
                        {item.reason && (
                          <p className="analysis-subnote">{item.reason}</p>
                        )}
                      </div>
                      {item.boundaries.length > 0 && (
                        <ul
                          className="analysis-list"
                          aria-label={`${label} domain boundaries`}
                        >
                          {item.boundaries.map((boundary, index) => (
                            <li
                              key={`${key}-${boundary.label}-${index}`}
                              className="analysis-list-item"
                            >
                              <span className="analysis-mono-value">
                                {boundary.tLabel}
                              </span>
                              <span
                                className={`analysis-tag ${
                                  boundary.isUnresolved
                                    ? 'analysis-tag--warn'
                                    : boundary.inclusionLabel === 'included'
                                      ? 'analysis-tag--ok'
                                      : 'analysis-tag--muted'
                                }`}
                              >
                                {boundary.inclusionLabel}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              ) : undefined}
            </AnalysisSection>

            <AnalysisSection
              title="Parameter Discontinuities"
              icon={<GitCommitHorizontal size={14} />}
              emptyLabel="Parameter singularities, excluded boundaries, and uncertain brackets will appear here."
            >
              {activeParametricData && parametricCompleteness ? (
                <div className="analysis-card-stack">
                  {!parametricCompleteness.isComplete && (
                    <div className="analysis-notice analysis-notice--warn">
                      <AlertTriangle size={13} aria-hidden="true" />
                      <div>
                        <div className="analysis-notice-title">
                          {parametricCompleteness.label}
                        </div>
                        {parametricCompleteness.reason && (
                          <div className="analysis-subnote">
                            {parametricCompleteness.reason}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                  {activeParametricData.t_discontinuities.length === 0 ? (
                    <div className="analysis-empty">
                      <span>
                        {parametricCompleteness.isComplete
                          ? 'No parameter discontinuities detected on this interval.'
                          : 'No parameter discontinuities confirmed before search stopped.'}
                      </span>
                    </div>
                  ) : (
                    <ul
                      className="analysis-list"
                      aria-label="Parameter discontinuities"
                    >
                      {activeParametricData.t_discontinuities.map(
                        (item, index) => {
                          const formatted = formatParametricDiscontinuity(item)
                          return (
                            <li
                              key={`${item.t}-${item.component}-${item.kind}-${index}`}
                              className="analysis-list-item analysis-list-item--stacked"
                            >
                              <div className="analysis-list-row">
                                <span className="analysis-mono-value">
                                  {formatted.tLabel} ({formatted.componentLabel})
                                </span>
                                <span
                                  className={`analysis-tag ${
                                    item.kind === 'uncertain'
                                      ? 'analysis-tag--warn'
                                      : 'analysis-tag--accent'
                                  }`}
                                >
                                  {formatted.kindLabel}
                                </span>
                              </div>
                              <span className="analysis-subnote">
                                Source: {formatted.source}
                                {formatted.bracketLabel
                                  ? ` · Bracket ${formatted.bracketLabel}`
                                  : ''}
                              </span>
                            </li>
                          )
                        },
                      )}
                    </ul>
                  )}
                </div>
              ) : undefined}
            </AnalysisSection>

            <AnalysisSection
              title="Sampling & Budget"
              icon={<Activity size={14} />}
              emptyLabel="Adaptive sampling, evaluation budget, and stop reasons will appear here."
            >
              {activeParametricData && parametricSampling ? (
                <div className="analysis-card-stack">
                  <dl className="analysis-kv-grid">
                    <div className="analysis-kv-row">
                      <dt>Method</dt>
                      <dd className="analysis-mono-value">
                        {parametricSampling.methodLabel} (
                        {parametricSampling.completenessLabel})
                      </dd>
                    </div>
                    <div className="analysis-kv-row">
                      <dt>Evaluations</dt>
                      <dd className="analysis-mono-value">
                        {parametricSampling.evaluationsLabel}
                      </dd>
                    </div>
                    <div className="analysis-kv-row">
                      <dt>Coordinates</dt>
                      <dd className="analysis-mono-value">
                        {parametricSampling.coordinatesLabel}
                      </dd>
                    </div>
                    <div className="analysis-kv-row">
                      <dt>Max depth</dt>
                      <dd className="analysis-mono-value">
                        {parametricSampling.depthLabel}
                      </dd>
                    </div>
                    <div className="analysis-kv-row">
                      <dt>Budget exhausted</dt>
                      <dd className="analysis-mono-value">
                        {parametricSampling.budgetExhausted ? 'Yes' : 'No'}
                      </dd>
                    </div>
                  </dl>
                  {parametricSampling.stopReasons.length > 0 && (
                    <div className="analysis-notice analysis-notice--warn">
                      <AlertTriangle size={13} aria-hidden="true" />
                      <div>
                        <div className="analysis-notice-title">Stop reasons</div>
                        <div className="analysis-subnote">
                          {parametricSampling.stopReasons.join(' · ')}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : undefined}
            </AnalysisSection>

            <AnalysisSection
              title="Coordinates"
              icon={<Crosshair size={14} />}
              emptyLabel="Sampled parametric coordinate summary will appear after graphing."
            >
              {parametricCoordSummary ? (
                <dl className="analysis-kv-grid">
                  <div className="analysis-kv-row">
                    <dt>Samples</dt>
                    <dd className="analysis-mono-value">
                      {parametricCoordSummary.totalPoints}
                    </dd>
                  </div>
                  <div className="analysis-kv-row">
                    <dt>t interval</dt>
                    <dd className="analysis-mono-value">
                      {parametricCoordSummary.tIntervalLabel}
                    </dd>
                  </div>
                  <div className="analysis-kv-row">
                    <dt>Defined / Undefined</dt>
                    <dd className="analysis-mono-value">
                      {parametricCoordSummary.definedCount} /{' '}
                      {parametricCoordSummary.undefinedCount}
                    </dd>
                  </div>
                  <div className="analysis-kv-row">
                    <dt>Sampled x range</dt>
                    <dd className="analysis-mono-value">
                      {parametricCoordSummary.xRangeLabel}
                    </dd>
                  </div>
                  <div className="analysis-kv-row">
                    <dt>Sampled y range</dt>
                    <dd className="analysis-mono-value">
                      {parametricCoordSummary.yRangeLabel}
                    </dd>
                  </div>
                </dl>
              ) : undefined}
            </AnalysisSection>
          </>
        ) : (
          <>
        <AnalysisSection
          title="Domain"
          icon={<Compass size={14} />}
          emptyLabel="Domain intervals and boundary conditions will appear here."
        >
          {activeData && domainSummary ? (
            <div className="analysis-card-stack">
              <div
                className={`analysis-value-box ${domainSummary.isUnresolved ? 'analysis-value-box--warn' : ''}`}
              >
                <span className="analysis-mono-value">
                  {domainSummary.summary}
                </span>
                {domainSummary.reason && (
                  <p className="analysis-subnote">{domainSummary.reason}</p>
                )}
              </div>
              {activeData.domain.boundaries.length > 0 && (
                <ul className="analysis-list" aria-label="Domain boundaries">
                  {activeData.domain.boundaries.map((boundary, index) => {
                    const formatted = formatDomainBoundary(boundary)
                    return (
                      <li
                        key={`${formatted.label}-${index}`}
                        className="analysis-list-item"
                      >
                        <span className="analysis-mono-value">
                          x = {formatted.label}
                        </span>
                        <span
                          className={`analysis-tag ${
                            formatted.isUnresolved
                              ? 'analysis-tag--warn'
                              : formatted.inclusionLabel === 'included'
                                ? 'analysis-tag--ok'
                                : 'analysis-tag--muted'
                          }`}
                        >
                          {formatted.inclusionLabel}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          ) : undefined}
        </AnalysisSection>

        <AnalysisSection
          title="Discontinuities"
          icon={<GitCommitHorizontal size={14} />}
          emptyLabel="Removable, jump, and vertical asymptote details will appear here."
        >
          {activeData && completeness ? (
            <div className="analysis-card-stack">
              {!completeness.isComplete && (
                <div className="analysis-notice analysis-notice--warn">
                  <AlertTriangle size={13} aria-hidden="true" />
                  <div>
                    <div className="analysis-notice-title">
                      {completeness.label}
                    </div>
                    {completeness.reason && (
                      <div className="analysis-subnote">
                        {completeness.reason}
                      </div>
                    )}
                  </div>
                </div>
              )}
              {activeData.discontinuities.length === 0 ? (
                <div className="analysis-empty">
                  <span>
                    {completeness.isComplete
                      ? 'No discontinuities detected on this interval.'
                      : 'No discontinuities confirmed before search stopped.'}
                  </span>
                </div>
              ) : (
                <ul className="analysis-list" aria-label="Discontinuities">
                  {activeData.discontinuities.map((item, index) => {
                    const formatted = formatDiscontinuityDetail(item)
                    return (
                      <li
                        key={`${item.x}-${item.type}-${index}`}
                        className="analysis-list-item analysis-list-item--stacked"
                      >
                        <div className="analysis-list-row">
                          <span className="analysis-mono-value">
                            {formatted.xLabel}
                          </span>
                          <span
                            className={`analysis-tag ${
                              item.type === 'unknown'
                                ? 'analysis-tag--warn'
                                : 'analysis-tag--accent'
                            }`}
                          >
                            {formatted.typeLabel}
                          </span>
                        </div>
                        <span className="analysis-subnote">
                          {formatted.detail}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          ) : undefined}
        </AnalysisSection>

        <AnalysisSection
          title="Limits"
          icon={<ArrowRightLeft size={14} />}
          emptyLabel="Limit values and asymptotic behavior will appear here."
        >
          {activeData && completeness ? (
            activeData.discontinuities.length === 0 ? (
              <div className="analysis-empty">
                <span>
                  {completeness.isComplete
                    ? 'No singular or jump limit points detected on this interval.'
                    : 'Limit analysis incomplete on this interval.'}
                </span>
              </div>
            ) : (
              <ul className="analysis-list" aria-label="Limit behavior">
                {activeData.discontinuities.map((item, index) => {
                  const formatted = formatDiscontinuityDetail(item)
                  return (
                    <li
                      key={`limit-${item.x}-${item.type}-${index}`}
                      className="analysis-list-item"
                    >
                      <span className="analysis-mono-value">
                        {formatted.xLabel}
                      </span>
                      <span className="analysis-subnote">
                        {formatted.detail}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )
          ) : undefined}
        </AnalysisSection>

        <AnalysisSection
          title="Coordinates"
          icon={<Crosshair size={14} />}
          emptyLabel="Sampled coordinate summary will appear after graphing."
        >
          {coordinateSummary ? (
            <dl className="analysis-kv-grid">
              <div className="analysis-kv-row">
                <dt>Samples</dt>
                <dd className="analysis-mono-value">
                  {coordinateSummary.totalPoints} (
                  {coordinateSummary.adaptive ? 'Adaptive' : 'Uniform'})
                </dd>
              </div>
              <div className="analysis-kv-row">
                <dt>Interval</dt>
                <dd className="analysis-mono-value">
                  [{formatNumericValue(coordinateSummary.interval.x_min)},{' '}
                  {formatNumericValue(coordinateSummary.interval.x_max)}]
                </dd>
              </div>
              <div className="analysis-kv-row">
                <dt>Defined / Undefined</dt>
                <dd className="analysis-mono-value">
                  {coordinateSummary.definedCount} /{' '}
                  {coordinateSummary.undefinedCount}
                </dd>
              </div>
              <div className="analysis-kv-row">
                <dt>Sampled y range</dt>
                <dd className="analysis-mono-value">
                  {coordinateSummary.minY !== null &&
                  coordinateSummary.maxY !== null
                    ? `${formatNumericValue(coordinateSummary.minY)} to ${formatNumericValue(coordinateSummary.maxY)}`
                    : 'No finite samples'}
                </dd>
              </div>
            </dl>
          ) : undefined}
        </AnalysisSection>
          </>
        )}
      </div>
    </div>
  )
}
