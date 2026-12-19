export type DomainStatus = 'success' | 'unresolved'

export type DomainEndpointValue = number | string

export interface DomainBoundary {
  value: DomainEndpointValue
  included: boolean | null
  status?: 'unresolved'
}

export interface AllRealsDomainSet {
  type: 'all_reals'
}

export interface EmptyDomainSet {
  type: 'empty'
}

export interface IntervalDomainSet {
  type: 'interval'
  start: DomainEndpointValue
  end: DomainEndpointValue
  left_included: boolean
  right_included: boolean
}

export interface UnionDomainSet {
  type: 'union'
  components: SerializedDomainSet[]
}

export interface FiniteSetDomainSet {
  type: 'finite_set'
  values: DomainEndpointValue[]
}

export interface ComplementDomainSet {
  type: 'complement'
  base: SerializedDomainSet
  excluded: SerializedDomainSet
}

export interface IntegerLatticeDomainSet {
  type: 'integer_lattice'
  offset: string
  step: string
}

export type SerializedDomainSet =
  | AllRealsDomainSet
  | EmptyDomainSet
  | IntervalDomainSet
  | UnionDomainSet
  | FiniteSetDomainSet
  | ComplementDomainSet
  | IntegerLatticeDomainSet

export interface DomainSuccessResult {
  status: 'success'
  equation: string
  domain: SerializedDomainSet
  boundaries: DomainBoundary[]
}

export interface DomainUnresolvedResult {
  status: 'unresolved'
  equation: string
  domain: null
  boundaries: DomainBoundary[]
  reason: string
}

export type DomainResult = DomainSuccessResult | DomainUnresolvedResult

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
