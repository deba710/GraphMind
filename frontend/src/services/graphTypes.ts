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

export interface PiecewiseBranchPayload {
  expression: string
  condition: string
}

export interface PiecewiseRequestPayload {
  pieces: PiecewiseBranchPayload[]
  x_min: number
  x_max: number
  samples: number
  adaptive: boolean
}

export interface PiecewiseClippedInterval {
  start: number
  end: number
  left_included: boolean
  right_included: boolean
}

export interface PiecewiseEndpointMarker {
  x: number
  y: number
  included: boolean
  kind: 'open' | 'closed'
}

export interface PiecewiseUnrepresentedEndpoint {
  boundary: 'start' | 'end' | 'point'
  x: number
}

export interface PiecewiseBranchResult {
  expression: string
  condition: string
  clipped_interval: PiecewiseClippedInterval | null
  coordinates: GraphCoordinatePoint[]
  endpoints: PiecewiseEndpointMarker[]
  unrepresented_endpoints?: PiecewiseUnrepresentedEndpoint[]
  discontinuities: DiscontinuityResult[]
  is_complete: boolean
}

export interface PiecewiseMetadata {
  is_complete: boolean
  piece_count: number
  point_budget_exhausted: boolean
  max_total_points: number
}

export interface PiecewiseResponsePayload {
  success: boolean
  interval: {
    x_min: number
    x_max: number
  }
  pieces: PiecewiseBranchResult[]
  total_points: number
  metadata: PiecewiseMetadata
}

export interface InequalityRequestPayload {
  expressions: string[]
  x_min: number
  x_max: number
  y_min: number
  y_max: number
  resolution: number
}

export interface InequalityRegionGrid {
  x: number[]
  y: number[]
  mask: number[][]
}

export interface InequalityBoundary {
  expression: string
  boundary_kind: 'zero_level'
  strict: boolean
  included: boolean
  polylines: [number, number][][]
}

export interface InequalityDomainExclusion {
  expression: string
  boundary_kind: 'domain_exclusion'
  kind: 'pole' | 'domain_boundary' | 'removable_singularity'
  included: boolean
  strict: boolean
  polylines: [number, number][][]
}

export interface InequalityExplicitBranch {
  coordinates: GraphCoordinatePoint[]
  strict: boolean
  shade_direction: 'above' | 'below'
}

export interface InequalityMetadata {
  is_complete: boolean
  budget_exhausted: boolean
  evaluations_used: number
  max_evaluations: number
  rejected_candidates: number
  uncertain_boundaries: number
  uncertain_domain_boundaries: number
  stop_reasons: string[]
}

export interface InequalityResponsePayload {
  success: boolean
  expressions: string[]
  kind: 'explicit_1d' | 'implicit_2d' | 'compound'
  bounds: {
    x_min: number
    x_max: number
    y_min: number
    y_max: number
  }
  resolution: number
  strict: boolean | null
  region_grid: InequalityRegionGrid | null
  boundaries: InequalityBoundary[]
  domain_exclusions: InequalityDomainExclusion[]
  explicit_branches: InequalityExplicitBranch[] | null
  metadata: InequalityMetadata
}

export interface PolarRequestPayload {
  r_expression: string
  theta_min: number
  theta_max: number
  samples: number
  adaptive: boolean
}

export interface PolarCoordinatePoint {
  theta: number
  r: number | null
  x: number | null
  y: number | null
}

export type PolarDiscontinuityKind =
  | 'singularity'
  | 'jump_discontinuity'
  | 'removable'
  | 'excluded_boundary'
  | 'uncertain'

export interface PolarDiscontinuity {
  theta: number
  kind: PolarDiscontinuityKind
  source: string
  limit_value?: number
  bracket?: [number, number]
}

export type PolarDiscontinuityAnalysisMetadata = DiscontinuityAnalysisMetadata

export type PolarSamplingMetadata = ParametricSamplingMetadata

export interface PolarResponsePayload {
  success: boolean
  r_expression: string
  adaptive: boolean
  total_points: number
  coordinates: PolarCoordinatePoint[]
  interval: {
    theta_min: number
    theta_max: number
  }
  domain: DomainResult
  theta_discontinuities: PolarDiscontinuity[]
  theta_discontinuity_analysis: PolarDiscontinuityAnalysisMetadata
  sampling_metadata: PolarSamplingMetadata
}
