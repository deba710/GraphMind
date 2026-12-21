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
  GraphMode,
  SamplingConfig,
  ValidatedEquation,
} from '../../types/workspace'
import {
  formatDiscontinuityAnalysisStatus,
  formatDiscontinuityDetail,
  formatDomainBoundary,
  formatDomainResult,
  formatImplicitSummary,
  formatNumericValue,
  formatParametricCoordinateSummary,
  formatParametricDiscontinuity,
  formatParametricDomains,
  formatParametricSamplingMetadata,
} from '../../utils/analysisFormat'
import { isImplicitAnalysisStale } from '../../utils/implicitState'
import { isParametricAnalysisStale } from '../../utils/parametricState'
import type {
  ImplicitInputProps,
  ParametricInputProps,
} from '../equation/EquationPanel'
import { AnalysisSection } from './AnalysisSection'

interface AnalysisPanelProps {
  graphMode?: GraphMode
  hasExpression: boolean
  equations: ValidatedEquation[]
  plotStates: Record<string, EquationPlotState>
  parametric?: ParametricInputProps
  implicit?: ImplicitInputProps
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
  isXIntervalValid = true,
  sampling,
}: AnalysisPanelProps) {
  const isParametric = graphMode === 'parametric' && Boolean(parametric)
  const isImplicit = graphMode === 'implicit' && Boolean(implicit)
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

  const statusBadge = useMemo(() => {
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

  const activeErrorNotice = isImplicit
    ? implicitPlotState?.status === 'error'
    : isParametric
      ? parametricPlotState?.status === 'error'
      : activePlotState?.status === 'error'
  const activeWarnNotice = isImplicit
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

      {!isImplicit && !isParametric && nonEmptyEquations.length > 1 && (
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
        {isImplicit ? (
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
