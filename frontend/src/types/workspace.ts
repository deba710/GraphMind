export interface EquationItem {
  id: string
  expression: string
  color: string
  visible: boolean
}

export interface GraphInterval {
  xMin: number
  xMax: number
}

export interface SamplingConfig {
  points: number
  adaptive: boolean
}

export interface GraphViewOptions {
  showGrid: boolean
  showAxes: boolean
  showTicks: boolean
}
