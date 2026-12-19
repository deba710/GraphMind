export type DomainStatus = 'success' | 'unresolved'

export interface DomainBoundary {
  value: number | string
  included: boolean | null
  status?: 'unresolved'
}

export interface DomainResult {
  status: DomainStatus
  equation: string
  domain: unknown
  boundaries: DomainBoundary[]
  reason?: string
}

export interface DiscontinuityResult {
  x: number
  type: 'vertical_asymptote' | 'removable' | 'jump_discontinuity' | 'unknown'
  limit_value?: number
  missing_point?: [number, number]
}

export type DiscontinuityAnalysisStatus = 'complete' | 'truncated' | 'failed'

export interface DiscontinuityAnalysisMetadata {
  status: DiscontinuityAnalysisStatus
  is_complete: boolean
  truncated: boolean
  failed: boolean
  max_candidates: number
  reason?: string | null
}

export interface UnifiedAnalysisResult {
  equation: string
  interval: {
    x_min: number
    x_max: number
  }
  domain: DomainResult
  discontinuities: DiscontinuityResult[]
  discontinuity_analysis?: DiscontinuityAnalysisMetadata
}
