import {
  ArrowRightLeft,
  ChevronDown,
  Compass,
  Crosshair,
  GitCommitHorizontal,
} from 'lucide-react'
import { useState } from 'react'
import { AnalysisSection } from './AnalysisSection'

interface AnalysisPanelProps {
  hasExpression: boolean
}

export function AnalysisPanel({ hasExpression }: AnalysisPanelProps) {
  const [isMobileExpanded, setIsMobileExpanded] = useState(false)

  return (
    <div className="panel-content analysis-panel">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">Results</p>
          <h1>Analysis</h1>
        </div>
        <div className="analysis-heading-actions">
          <span className="analysis-state">
            {hasExpression ? 'Standby' : 'Waiting'}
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

      <div
        className={`analysis-sections-grid ${isMobileExpanded ? '' : 'analysis-sections-grid--mobile-collapsed'}`}
      >
        <AnalysisSection
          title="Domain"
          icon={<Compass size={14} />}
          emptyLabel="Domain intervals and boundary conditions will appear here."
        />
        <AnalysisSection
          title="Discontinuities"
          icon={<GitCommitHorizontal size={14} />}
          emptyLabel="Removable, jump, and vertical asymptote details will appear here."
        />
        <AnalysisSection
          title="Limits"
          icon={<ArrowRightLeft size={14} />}
          emptyLabel="Left-hand, right-hand, and asymptotic limits will appear here."
        />
        <AnalysisSection
          title="Coordinates"
          icon={<Crosshair size={14} />}
          emptyLabel="Sampled coordinate summary will appear after graphing."
        />
      </div>
    </div>
  )
}
