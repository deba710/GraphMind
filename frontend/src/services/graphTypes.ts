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
