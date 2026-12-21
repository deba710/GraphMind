import type {
  DiscontinuityAnalysisMetadata,
  DiscontinuityResult,
  DomainResult,
} from '../types/analysis'

export interface GraphCoordinatePoint {
  x: number
  y: number | null
}

export interface GraphRequestPayload {
  equation: string
  x_min: number
  x_max: number
  samples: number
  adaptive: boolean
}

export interface GraphResponsePayload {
  success: boolean
  equation: string
  adaptive: boolean
  total_points: number
  coordinates: GraphCoordinatePoint[]
  interval: {
    x_min: number
    x_max: number
  }
  domain: DomainResult
  discontinuities: DiscontinuityResult[]
  discontinuity_analysis?: DiscontinuityAnalysisMetadata
}

export interface ParametricCoordinatePoint {
  t: number
  x: number | null
  y: number | null
}

export interface ParametricRequestPayload {
  x_expression: string
  y_expression: string
  t_min: number
  t_max: number
  samples: number
  adaptive: boolean
}

export interface ParametricDomainResult {
  x_component_domain: DomainResult
  y_component_domain: DomainResult
  shared_parameter_domain: DomainResult
}

export interface ParametricDiscontinuity {
  t: number
  component: 'x' | 'y' | 'both'
  kind: 'singularity' | 'excluded_boundary' | 'uncertain'
  source: string
  bracket?: [number, number]
}

export interface ParametricSamplingMetadata {
  sampling_method: 'adaptive' | 'uniform'
  evaluations_used: number
  max_evaluations: number
  max_depth_reached: number
  max_depth: number
  coordinate_count: number
  max_coordinates: number
  is_complete: boolean
  budget_exhausted: boolean
  evaluation_budget_exhausted: boolean
  coordinate_budget_exhausted: boolean
  depth_limit_reached: boolean
  stop_reasons: string[]
}

export interface ParametricResponsePayload {
  success: boolean
  x_expression: string
  y_expression: string
  adaptive: boolean
  total_points: number
  coordinates: ParametricCoordinatePoint[]
  interval: {
    t_min: number
    t_max: number
  }
  domain: ParametricDomainResult
  t_discontinuities: ParametricDiscontinuity[]
  t_discontinuity_analysis: DiscontinuityAnalysisMetadata
  sampling_metadata: ParametricSamplingMetadata
}

export interface ImplicitRequestPayload {
  expression: string
  x_min: number
  x_max: number
  y_min: number
  y_max: number
  resolution: number
}

export interface ImplicitMetadata {
  method: 'marching_squares' | string
  grid_evaluations: number
  refinement_evaluations: number
  evaluations_used: number
  max_evaluations: number
  max_refinement_evaluations: number
  max_segments: number
  max_points: number
  max_resolution: number
  is_complete: boolean
  budget_exhausted: boolean
  rejected_candidates: number
  stop_reasons: string[]
}

export interface ImplicitResponsePayload {
  success: boolean
  expression: string
  normalized_equation: string
  bounds: {
    x_min: number
    x_max: number
    y_min: number
    y_max: number
  }
  resolution: number
  polylines: [number, number][][]
  total_segments: number
  total_points: number
  metadata: ImplicitMetadata
}
