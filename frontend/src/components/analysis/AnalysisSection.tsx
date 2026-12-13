import type { ReactNode } from 'react'

interface AnalysisSectionProps {
  title: string
  icon?: ReactNode
  children?: ReactNode
  emptyLabel: string
}

export function AnalysisSection({
  title,
  icon,
  children,
  emptyLabel,
}: AnalysisSectionProps) {
  return (
    <section className="analysis-section">
      <div className="analysis-section-header">
        {icon && (
          <span className="analysis-section-icon" aria-hidden="true">
            {icon}
          </span>
        )}
        <h2>{title}</h2>
      </div>
      {children ?? (
        <div className="analysis-empty">
          <span>{emptyLabel}</span>
        </div>
      )}
    </section>
  )
}
