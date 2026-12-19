import {
  AlertTriangle,
  ArrowRightLeft,
  ChevronDown,
  Compass,
  Crosshair,
  GitCommitHorizontal,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import type { EquationPlotState, ValidatedEquation } from '../../types/workspace'
import {
  formatDiscontinuityAnalysisStatus,
  formatDiscontinuityDetail,
  formatDomainBoundary,
  formatDomainResult,
  formatNumericValue,
} from '../../utils/analysisFormat'
import { AnalysisSection } from './AnalysisSection'

interface AnalysisPanelProps {
  hasExpression: boolean
  equations: ValidatedEquation[]
  plotStates: Record<string, EquationPlotState>
}

export function AnalysisPanel({
  hasExpression,
  equations,
  plotStates,
}: AnalysisPanelProps) {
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

  const statusBadge = useMemo(() => {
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
    hasExpression,
    activeEquation,
    activePlotState?.status,
    isStale,
    activeData,
    completeness,
    domainSummary?.isUnresolved,
  ])

  const unavailableMessage = useMemo(() => {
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
  }, [hasExpression, activeEquation, activePlotState, isStale])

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

      {nonEmptyEquations.length > 1 && (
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
            activePlotState?.status === 'error'
              ? 'analysis-notice--error'
              : isStale
                ? 'analysis-notice--warn'
                : ''
          }`}
          role={activePlotState?.status === 'error' ? 'alert' : 'status'}
        >
          <span>{unavailableMessage}</span>
        </div>
      )}

      <div
        className={`analysis-sections-grid ${isMobileExpanded ? '' : 'analysis-sections-grid--mobile-collapsed'}`}
      >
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
      </div>
    </div>
  )
}
