export type DomainStatus = 'success' | 'unresolved'

export interface DomainResult {
  status: DomainStatus
  equation: string
  domain: unknown
  boundaries: unknown[]
  reason?: string
}

export interface DiscontinuityResult {
  x: number
  type: 'vertical_asymptote' | 'removable' | 'jump_discontinuity' | 'unknown'
  limit_value?: number
  missing_point?: [number, number]
}

export interface UnifiedAnalysisResult {
  equation: string
  interval: {
    x_min: number
    x_max: number
  }
  domain: DomainResult
  discontinuities: DiscontinuityResult[]
}
