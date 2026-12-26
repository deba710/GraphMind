import { useMemo, useRef, useState } from 'react'
import type {
  BackendConnectionPhase,
  GraphMode,
  GraphViewOptions,
  InequalityConditionInput,
  PiecewiseBranchInput,
  SamplingConfig,
  Surface3DRenderMode,
  ValidatedInequalityCondition,
  ValidatedPiecewiseBranch,
} from '../types/workspace'
import { validateExpressionSyntax } from '../validation/expressionValidator'
import { validateImplicitExpressionSyntax } from '../validation/implicitValidator'
import { validateSurface3DExpressionSyntax } from '../validation/surface3dValidator'
import {
  DEFAULT_SURFACE3D_NX,
  DEFAULT_SURFACE3D_NY,
  validateSurface3DGridDimensions,
} from '../utils/surface3dState'
import {
  DEFAULT_INEQUALITY_RESOLUTION,
  MAX_INEQUALITY_EXPRESSIONS,
  MAX_INEQUALITY_RESOLUTION,
  MIN_INEQUALITY_RESOLUTION,
  validateInequalityExpression,
  validateInequalityExpressions,
  validateInequalityResolution,
} from '../validation/inequalityValidator'
import {
  MAX_PIECEWISE_BRANCHES,
  validatePiecewiseBranches,
  validatePiecewiseCondition,
  validatePiecewiseExpression,
} from '../validation/piecewiseValidator'
import { useEquations } from './useEquations'
import { useGraphPlot } from './useGraphPlot'
import { useImplicitPlot } from './useImplicitPlot'
import { useInequalityPlot } from './useInequalityPlot'
import { useIntervalState } from './useIntervalState'
import { useParametricPlot } from './useParametricPlot'
import { usePiecewisePlot } from './usePiecewisePlot'
import { usePolarPlot } from './usePolarPlot'
import { useSurface3D } from './useSurface3D'

function getConnectionPhaseLabel(phase: BackendConnectionPhase): string | null {
  switch (phase) {
    case 'connecting':
      return 'Connecting to GraphMind engine...'
    case 'waking_up':
      return 'Waking up the mathematical engine. This may take a little longer on the first visit.'
    case 'processing':
      return 'Calculating your graph...'
    case 'temporary_failure':
      return 'The mathematical engine is taking longer than expected. Please try again.'
    default:
      return null
  }
}

export function useWorkspaceState() {
  const [graphMode, setGraphMode] = useState<GraphMode>('cartesian')
  const equationState = useEquations()
  const intervalState = useIntervalState()

  const [xExpression, setXExpression] = useState('')
  const [yExpression, setYExpression] = useState('')
  const tIntervalState = useIntervalState({
    defaultMin: '-10',
    defaultMax: '10',
    minLabel: 't min',
    maxLabel: 't max',
  })

  const xValidation = useMemo(
    () => validateExpressionSyntax(xExpression, { variable: 't' }),
    [xExpression],
  )
  const yValidation = useMemo(
    () => validateExpressionSyntax(yExpression, { variable: 't' }),
    [yExpression],
  )

  const [polarExpression, setPolarExpression] = useState('')
  const thetaIntervalState = useIntervalState({
    defaultMin: '0',
    defaultMax: String(2 * Math.PI),
    minLabel: 'theta min',
    maxLabel: 'theta max',
  })

  const polarValidation = useMemo(
    () => validateExpressionSyntax(polarExpression, { variable: 'theta' }),
    [polarExpression],
  )

  const [implicitExpression, setImplicitExpression] = useState('')
  const yIntervalState = useIntervalState({
    defaultMin: '-10',
    defaultMax: '10',
    minLabel: 'y min',
    maxLabel: 'y max',
  })
  const [implicitResolution, setImplicitResolution] = useState(150)

  const implicitValidation = useMemo(
    () => validateImplicitExpressionSyntax(implicitExpression),
    [implicitExpression],
  )

  const implicitBounds = useMemo(
    () => ({
      xMin: intervalState.displayInterval.xMin,
      xMax: intervalState.displayInterval.xMax,
      yMin: yIntervalState.displayInterval.xMin,
      yMax: yIntervalState.displayInterval.xMax,
    }),
    [
      intervalState.displayInterval.xMin,
      intervalState.displayInterval.xMax,
      yIntervalState.displayInterval.xMin,
      yIntervalState.displayInterval.xMax,
    ],
  )

  const piecewiseNextIdRef = useRef(2)
  const [rawPiecewiseBranches, setRawPiecewiseBranches] = useState<
    PiecewiseBranchInput[]
  >([
    {
      id: 'pw-1',
      expression: '',
      condition: '',
      color: '#087f83',
    },
  ])

  const piecewiseBranches = useMemo<ValidatedPiecewiseBranch[]>(
    () =>
      rawPiecewiseBranches.map((branch) => ({
        ...branch,
        expressionValidation: validatePiecewiseExpression(branch.expression),
        conditionValidation: validatePiecewiseCondition(branch.condition),
      })),
    [rawPiecewiseBranches],
  )

  const piecewiseValidation = useMemo(
    () =>
      validatePiecewiseBranches(
        rawPiecewiseBranches.map(({ expression, condition }) => ({
          expression,
          condition,
        })),
      ),
    [rawPiecewiseBranches],
  )

  const inequalityNextIdRef = useRef(2)
  const [rawInequalityConditions, setRawInequalityConditions] = useState<
    InequalityConditionInput[]
  >([{ id: 'ineq-1', expression: '' }])
  const [inequalityResolution, setInequalityResolution] = useState(
    DEFAULT_INEQUALITY_RESOLUTION,
  )

  const inequalityConditions = useMemo<ValidatedInequalityCondition[]>(
    () =>
      rawInequalityConditions.map((item) => ({
        ...item,
        validation: validateInequalityExpression(item.expression),
      })),
    [rawInequalityConditions],
  )

  const inequalityValidation = useMemo(
    () =>
      validateInequalityExpressions(
        rawInequalityConditions.map((item) => item.expression),
      ),
    [rawInequalityConditions],
  )

  const inequalityResolutionValidation = useMemo(
    () => validateInequalityResolution(inequalityResolution),
    [inequalityResolution],
  )

  const [sampling, setSampling] = useState<SamplingConfig>({
    points: 500,
    adaptive: false,
  })
  const [viewOptions, setViewOptions] = useState<GraphViewOptions>({
    showGrid: true,
    showAxes: true,
    showTicks: true,
  })
  const [isGraphExpanded, setIsGraphExpanded] = useState(false)

  const [surface3dExpression, setSurface3dExpression] = useState('')
  const surface3dXInterval = useIntervalState({
    defaultMin: '-5',
    defaultMax: '5',
    minLabel: 'x min',
    maxLabel: 'x max',
  })
  const surface3dYInterval = useIntervalState({
    defaultMin: '-5',
    defaultMax: '5',
    minLabel: 'y min',
    maxLabel: 'y max',
  })
  const [surface3dNx, setSurface3dNx] = useState(DEFAULT_SURFACE3D_NX)
  const [surface3dNy, setSurface3dNy] = useState(DEFAULT_SURFACE3D_NY)
  const [surface3dRenderMode, setSurface3dRenderMode] =
    useState<Surface3DRenderMode>('combined')
  const [surface3dNormalizeZScale, setSurface3dNormalizeZScale] = useState(true)

  const surface3dValidation = useMemo(
    () => validateSurface3DExpressionSyntax(surface3dExpression),
    [surface3dExpression],
  )
  const surface3dBounds = useMemo(
    () => ({
      xMin: surface3dXInterval.displayInterval.xMin,
      xMax: surface3dXInterval.displayInterval.xMax,
      yMin: surface3dYInterval.displayInterval.xMin,
      yMax: surface3dYInterval.displayInterval.xMax,
    }),
    [
      surface3dXInterval.displayInterval.xMin,
      surface3dXInterval.displayInterval.xMax,
      surface3dYInterval.displayInterval.xMin,
      surface3dYInterval.displayInterval.xMax,
    ],
  )
  const surface3dGridValidation = useMemo(
    () => validateSurface3DGridDimensions(surface3dNx, surface3dNy),
    [surface3dNx, surface3dNy],
  )
  const [validationNotice, setValidationNotice] = useState<string | null>(null)

  const graphPlot = useGraphPlot({
    equations: equationState.equations,
    interval: intervalState.displayInterval,
    isIntervalValid: intervalState.validation.isValid,
    sampling,
    isActive: graphMode === 'cartesian',
  })

  const parametricPlot = useParametricPlot({
    xExpression,
    yExpression,
    isXValid: xValidation.status === 'valid',
    isYValid: yValidation.status === 'valid',
    interval: tIntervalState.displayInterval,
    isIntervalValid: tIntervalState.validation.isValid,
    sampling,
    isActive: graphMode === 'parametric',
  })

  const implicitPlot = useImplicitPlot({
    expression: implicitExpression,
    isExpressionValid: implicitValidation.status === 'valid',
    bounds: implicitBounds,
    isXIntervalValid: intervalState.validation.isValid,
    isYIntervalValid: yIntervalState.validation.isValid,
    resolution: implicitResolution,
    isActive: graphMode === 'implicit',
  })

  const piecewisePlot = usePiecewisePlot({
    branches: useMemo(
      () =>
        rawPiecewiseBranches.map(({ expression, condition }) => ({
          expression,
          condition,
        })),
      [rawPiecewiseBranches],
    ),
    isBranchesValid: piecewiseValidation.isValid,
    interval: intervalState.displayInterval,
    isIntervalValid: intervalState.validation.isValid,
    sampling,
    isActive: graphMode === 'piecewise',
  })

  const inequalityPlot = useInequalityPlot({
    expressions: useMemo(
      () => rawInequalityConditions.map((item) => item.expression),
      [rawInequalityConditions],
    ),
    isExpressionsValid: inequalityValidation.isValid,
    bounds: implicitBounds,
    isXIntervalValid: intervalState.validation.isValid,
    isYIntervalValid: yIntervalState.validation.isValid,
    resolution: inequalityResolution,
    isActive: graphMode === 'inequality',
  })

  const polarPlot = usePolarPlot({
    rExpression: polarExpression,
    isExpressionValid: polarValidation.status === 'valid',
    interval: thetaIntervalState.displayInterval,
    isIntervalValid: thetaIntervalState.validation.isValid,
    sampling,
    isActive: graphMode === 'polar',
  })

  const surface3dPlot = useSurface3D({
    expression: surface3dExpression,
    isExpressionValid: surface3dValidation.status === 'valid',
    bounds: surface3dBounds,
    isXIntervalValid: surface3dXInterval.validation.isValid,
    isYIntervalValid: surface3dYInterval.validation.isValid,
    nx: surface3dNx,
    ny: surface3dNy,
    isActive: graphMode === 'surface3d',
  })

  const updateExpression = (id: string, expression: string) => {
    equationState.updateExpression(id, expression)
    setValidationNotice(null)
  }

  const updateXMin = (value: string) => {
    intervalState.updateXMinInput(value)
    setValidationNotice(null)
  }

  const updateXMax = (value: string) => {
    intervalState.updateXMaxInput(value)
    setValidationNotice(null)
  }

  const updateParametricX = (value: string) => {
    setXExpression(value)
    setValidationNotice(null)
  }

  const updateParametricY = (value: string) => {
    setYExpression(value)
    setValidationNotice(null)
  }

  const updateTMin = (value: string) => {
    tIntervalState.updateXMinInput(value)
    setValidationNotice(null)
  }

  const updateTMax = (value: string) => {
    tIntervalState.updateXMaxInput(value)
    setValidationNotice(null)
  }

  const updatePolarExpression = (value: string) => {
    setPolarExpression(value)
    setValidationNotice(null)
  }

  const updateThetaMin = (value: string) => {
    thetaIntervalState.updateXMinInput(value)
    setValidationNotice(null)
  }

  const updateThetaMax = (value: string) => {
    thetaIntervalState.updateXMaxInput(value)
    setValidationNotice(null)
  }

  const updateSurface3dExpression = (value: string) => {
    setSurface3dExpression(value)
    setValidationNotice(null)
  }

  const updateSurface3dXMin = (value: string) => {
    surface3dXInterval.updateXMinInput(value)
    setValidationNotice(null)
  }

  const updateSurface3dXMax = (value: string) => {
    surface3dXInterval.updateXMaxInput(value)
    setValidationNotice(null)
  }

  const updateSurface3dYMin = (value: string) => {
    surface3dYInterval.updateXMinInput(value)
    setValidationNotice(null)
  }

  const updateSurface3dYMax = (value: string) => {
    surface3dYInterval.updateXMaxInput(value)
    setValidationNotice(null)
  }

  const updateSurface3dNx = (value: number) => {
    setSurface3dNx(value)
    setValidationNotice(null)
  }

  const updateSurface3dNy = (value: number) => {
    setSurface3dNy(value)
    setValidationNotice(null)
  }

  const toggleSurface3dNormalizeZScale = () => {
    setSurface3dNormalizeZScale((prev) => !prev)
  }

  const updateImplicitExpression = (value: string) => {
    setImplicitExpression(value)
    setValidationNotice(null)
  }

  const updateYMin = (value: string) => {
    yIntervalState.updateXMinInput(value)
    setValidationNotice(null)
  }

  const updateYMax = (value: string) => {
    yIntervalState.updateXMaxInput(value)
    setValidationNotice(null)
  }

  const updateImplicitResolution = (value: number) => {
    const clamped = Number.isNaN(value)
      ? implicitResolution
      : Math.min(400, Math.max(2, Math.round(value)))
    setImplicitResolution(clamped)
    setValidationNotice(null)
  }

  const addPiecewiseBranch = () => {
    if (rawPiecewiseBranches.length >= MAX_PIECEWISE_BRANCHES) return
    const id = `pw-${piecewiseNextIdRef.current}`
    piecewiseNextIdRef.current += 1
    setRawPiecewiseBranches((prev) => [
      ...prev,
      { id, expression: '', condition: '', color: '#087f83' },
    ])
    setValidationNotice(null)
  }

  const updatePiecewiseBranchExpression = (id: string, expression: string) => {
    setRawPiecewiseBranches((prev) =>
      prev.map((branch) =>
        branch.id === id ? { ...branch, expression } : branch,
      ),
    )
    setValidationNotice(null)
  }

  const updatePiecewiseBranchCondition = (id: string, condition: string) => {
    setRawPiecewiseBranches((prev) =>
      prev.map((branch) =>
        branch.id === id ? { ...branch, condition } : branch,
      ),
    )
    setValidationNotice(null)
  }

  const removeOrResetPiecewiseBranch = (id: string) => {
    setRawPiecewiseBranches((prev) => {
      if (prev.length <= 1) {
        return prev.map((branch) =>
          branch.id === id
            ? { ...branch, expression: '', condition: '' }
            : branch,
        )
      }
      return prev.filter((branch) => branch.id !== id)
    })
    setValidationNotice(null)
  }

  const addInequalityCondition = () => {
    if (rawInequalityConditions.length >= MAX_INEQUALITY_EXPRESSIONS) return
    const id = `ineq-${inequalityNextIdRef.current}`
    inequalityNextIdRef.current += 1
    setRawInequalityConditions((prev) => [...prev, { id, expression: '' }])
    setValidationNotice(null)
  }

  const updateInequalityCondition = (id: string, expression: string) => {
    setRawInequalityConditions((prev) =>
      prev.map((item) => (item.id === id ? { ...item, expression } : item)),
    )
    setValidationNotice(null)
  }

  const removeOrResetInequalityCondition = (id: string) => {
    setRawInequalityConditions((prev) => {
      if (prev.length <= 1) {
        return prev.map((item) =>
          item.id === id ? { ...item, expression: '' } : item,
        )
      }
      return prev.filter((item) => item.id !== id)
    })
    setValidationNotice(null)
  }

  const updateInequalityResolution = (value: number) => {
    const clamped = Number.isNaN(value)
      ? inequalityResolution
      : Math.min(
          MAX_INEQUALITY_RESOLUTION,
          Math.max(MIN_INEQUALITY_RESOLUTION, Math.round(value)),
        )
    setInequalityResolution(clamped)
    setValidationNotice(null)
  }

  const changeGraphMode = (nextMode: GraphMode) => {
    setGraphMode(nextMode)
    setValidationNotice(null)
  }

  const updateSamplingPoints = (value: number) => {
    const clamped = Number.isNaN(value)
      ? sampling.points
      : Math.min(10000, Math.max(2, Math.round(value)))
    setSampling((prev) => ({ ...prev, points: clamped }))
  }

  const toggleAdaptiveSampling = () => {
    setSampling((prev) => ({ ...prev, adaptive: !prev.adaptive }))
  }

  const toggleViewOption = (option: keyof GraphViewOptions) => {
    setViewOptions((prev) => ({ ...prev, [option]: !prev[option] }))
  }

  const toggleGraphExpanded = () => {
    setIsGraphExpanded((prev) => !prev)
  }

  const resetWorkspace = () => {
    equationState.resetEquations()
    intervalState.resetInterval()
    graphPlot.resetPlots()

    setXExpression('')
    setYExpression('')
    tIntervalState.resetInterval()
    parametricPlot.resetPlot()

    setImplicitExpression('')
    yIntervalState.resetInterval()
    setImplicitResolution(150)
    implicitPlot.resetPlot()

    const pwId = `pw-${piecewiseNextIdRef.current}`
    piecewiseNextIdRef.current += 1
    setRawPiecewiseBranches([
      { id: pwId, expression: '', condition: '', color: '#087f83' },
    ])
    piecewisePlot.resetPlot()

    const ineqId = `ineq-${inequalityNextIdRef.current}`
    inequalityNextIdRef.current += 1
    setRawInequalityConditions([{ id: ineqId, expression: '' }])
    setInequalityResolution(DEFAULT_INEQUALITY_RESOLUTION)
    inequalityPlot.resetPlot()

    setPolarExpression('')
    thetaIntervalState.resetInterval()
    polarPlot.resetPlot()

    setSurface3dExpression('')
    surface3dXInterval.resetInterval()
    surface3dYInterval.resetInterval()
    setSurface3dNx(DEFAULT_SURFACE3D_NX)
    setSurface3dNy(DEFAULT_SURFACE3D_NY)
    setSurface3dRenderMode('combined')
    setSurface3dNormalizeZScale(true)
    surface3dPlot.resetPlot()

    setSampling({ points: 500, adaptive: false })
    setValidationNotice(null)
  }

  const triggerGraph = () => {
    if (graphMode === 'piecewise') {
      if (!intervalState.validation.isValid) {
        setValidationNotice('Fix the x interval bounds before graphing')
        return
      }
      if (!piecewiseValidation.isValid) {
        setValidationNotice(
          piecewiseValidation.formError ??
            'Fix piecewise branch expressions and conditions before graphing',
        )
        return
      }
      setValidationNotice(null)
      piecewisePlot.plotNow()
      return
    }

    if (graphMode === 'inequality') {
      if (!intervalState.validation.isValid || !yIntervalState.validation.isValid) {
        setValidationNotice('Fix the x and y viewing bounds before graphing')
        return
      }
      if (!inequalityResolutionValidation.isValid) {
        setValidationNotice(
          inequalityResolutionValidation.message ??
            'Fix inequality resolution before graphing',
        )
        return
      }
      if (!inequalityValidation.isValid) {
        setValidationNotice(
          inequalityValidation.formError ??
            'Fix inequality expressions before graphing',
        )
        return
      }
      setValidationNotice(null)
      inequalityPlot.plotNow()
      return
    }
    if (graphMode === 'implicit') {
      if (!intervalState.validation.isValid || !yIntervalState.validation.isValid) {
        setValidationNotice('Fix the x and y viewing bounds before graphing')
        return
      }
      if (implicitValidation.status === 'empty') {
        setValidationNotice('Enter an implicit equation first')
        return
      }
      if (implicitValidation.status === 'invalid') {
        setValidationNotice('Fix implicit expression syntax errors before graphing')
        return
      }
      setValidationNotice(null)
      implicitPlot.plotNow()
      return
    }

    if (graphMode === 'polar') {
      if (!thetaIntervalState.validation.isValid) {
        setValidationNotice('Fix the theta interval bounds before graphing')
        return
      }
      if (polarValidation.status === 'empty') {
        setValidationNotice('Enter a polar equation first')
        return
      }
      if (polarValidation.status === 'invalid') {
        setValidationNotice('Fix polar expression syntax errors before graphing')
        return
      }
      setValidationNotice(null)
      polarPlot.plotNow()
      return
    }

    if (graphMode === 'surface3d') {
      if (
        !surface3dXInterval.validation.isValid ||
        !surface3dYInterval.validation.isValid
      ) {
        setValidationNotice('Fix the x and y viewing bounds before graphing')
        return
      }
      if (!surface3dGridValidation.isValid) {
        setValidationNotice(
          surface3dGridValidation.productError ??
            surface3dGridValidation.nxError ??
            surface3dGridValidation.nyError ??
            'Fix 3D grid dimensions before graphing',
        )
        return
      }
      if (surface3dValidation.status === 'empty') {
        setValidationNotice('Enter a 3D surface expression first')
        return
      }
      if (surface3dValidation.status === 'invalid') {
        setValidationNotice('Fix 3D expression syntax errors before graphing')
        return
      }
      setValidationNotice(null)
      surface3dPlot.plotNow()
      return
    }

    if (graphMode === 'parametric') {
      if (!tIntervalState.validation.isValid) {
        setValidationNotice('Fix the t interval bounds before graphing')
        return
      }
      if (xValidation.status === 'empty' || yValidation.status === 'empty') {
        setValidationNotice('Enter both x(t) and y(t) expressions first')
        return
      }
      if (xValidation.status === 'invalid' || yValidation.status === 'invalid') {
        setValidationNotice('Fix parametric expression syntax errors before graphing')
        return
      }
      setValidationNotice(null)
      parametricPlot.plotNow()
      return
    }

    if (!intervalState.validation.isValid) {
      setValidationNotice('Fix the x interval bounds before graphing')
      return
    }
    if (!equationState.hasNonEmptyEquation) {
      setValidationNotice('Enter at least one equation expression first')
      return
    }
    if (equationState.hasInvalidEquation) {
      setValidationNotice('Fix expression syntax errors before graphing')
      return
    }
    if (!equationState.hasPlottableEquation) {
      setValidationNotice('Enable visibility on at least one equation')
      return
    }
    setValidationNotice(null)
    graphPlot.plotNow()
  }

  const isCartesianPlotting = useMemo(
    () =>
      Object.values(graphPlot.plotStates).some(
        (state) => state.status === 'loading',
      ),
    [graphPlot.plotStates],
  )

  const isPlotting =
    graphMode === 'piecewise'
      ? piecewisePlot.plotState.status === 'loading'
      : graphMode === 'inequality'
        ? inequalityPlot.plotState.status === 'loading'
        : graphMode === 'implicit'
          ? implicitPlot.plotState.status === 'loading'
          : graphMode === 'parametric'
            ? parametricPlot.plotState.status === 'loading'
            : graphMode === 'polar'
              ? polarPlot.plotState.status === 'loading'
              : graphMode === 'surface3d'
                ? surface3dPlot.plotState.status === 'loading'
                : isCartesianPlotting

  const plotSummary = useMemo(() => {
    let plottedVisibleCount = 0
    let errorCount = 0
    let firstError: string | null = null
    let hasRetryableError = false

    for (const eq of equationState.equations) {
      const state = graphPlot.plotStates[eq.id]
      if (!state) continue
      if (state.status === 'success' && state.data && eq.visible) {
        plottedVisibleCount += 1
      } else if (state.status === 'error' && state.error) {
        errorCount += 1
        if (state.retryable) {
          hasRetryableError = true
        }
        if (!firstError) {
          firstError = state.error
        }
      }
    }

    return {
      plottedVisibleCount,
      errorCount,
      firstError,
      hasRetryableError,
    }
  }, [equationState.equations, graphPlot.plotStates])

  const activeConnectionPhase =
    graphMode === 'piecewise'
      ? piecewisePlot.connectionPhase
      : graphMode === 'inequality'
        ? inequalityPlot.connectionPhase
        : graphMode === 'implicit'
          ? implicitPlot.connectionPhase
          : graphMode === 'parametric'
            ? parametricPlot.connectionPhase
            : graphMode === 'polar'
              ? polarPlot.connectionPhase
              : graphMode === 'surface3d'
                ? surface3dPlot.connectionPhase
                : graphPlot.connectionPhase

  const activeHasRetryableError =
    graphMode === 'piecewise'
      ? Boolean(
          piecewisePlot.plotState.status === 'error' &&
            piecewisePlot.plotState.retryable,
        )
      : graphMode === 'inequality'
        ? Boolean(
            inequalityPlot.plotState.status === 'error' &&
              inequalityPlot.plotState.retryable,
          )
        : graphMode === 'implicit'
          ? Boolean(
              implicitPlot.plotState.status === 'error' &&
                implicitPlot.plotState.retryable,
            )
          : graphMode === 'parametric'
            ? Boolean(
                parametricPlot.plotState.status === 'error' &&
                  parametricPlot.plotState.retryable,
              )
            : graphMode === 'polar'
              ? Boolean(
                  polarPlot.plotState.status === 'error' &&
                    polarPlot.plotState.retryable,
                )
              : graphMode === 'surface3d'
                ? Boolean(
                    surface3dPlot.plotState.status === 'error' &&
                      surface3dPlot.plotState.retryable,
                  )
                : plotSummary.hasRetryableError

  const statusMessage = useMemo(() => {
    if (validationNotice) return validationNotice
    if (isPlotting) {
      return (
        getConnectionPhaseLabel(activeConnectionPhase) ??
        'Calculating your graph...'
      )
    }
    if (graphMode === 'piecewise') {
      const pwState = piecewisePlot.plotState
      if (pwState.status === 'error' && pwState.error) {
        if (piecewisePlot.connectionPhase === 'temporary_failure') {
          return (
            getConnectionPhaseLabel('temporary_failure') ??
            pwState.error ??
            'Piecewise graph request failed'
          )
        }
        return pwState.error
      }
      if (pwState.status === 'success' && pwState.data) {
        return `Plotted ${pwState.data.pieces.length} piecewise branch${pwState.data.pieces.length > 1 ? 'es' : ''}`
      }
      return 'Ready'
    }
    if (graphMode === 'inequality') {
      const ineqState = inequalityPlot.plotState
      if (ineqState.status === 'error' && ineqState.error) {
        if (inequalityPlot.connectionPhase === 'temporary_failure') {
          return (
            getConnectionPhaseLabel('temporary_failure') ??
            ineqState.error ??
            'Inequality graph request failed'
          )
        }
        return ineqState.error
      }
      if (ineqState.status === 'success' && ineqState.data) {
        return 'Plotted inequality region'
      }
      return 'Ready'
    }
    if (graphMode === 'implicit') {
      const iState = implicitPlot.plotState
      if (iState.status === 'error' && iState.error) {
        if (implicitPlot.connectionPhase === 'temporary_failure') {
          return (
            getConnectionPhaseLabel('temporary_failure') ??
            iState.error ??
            'Implicit graph request failed'
          )
        }
        return iState.error
      }
      if (iState.status === 'success' && iState.data) {
        return 'Plotted implicit curve'
      }
      return 'Ready'
    }
    if (graphMode === 'polar') {
      const poState = polarPlot.plotState
      if (poState.status === 'error' && poState.error) {
        if (polarPlot.connectionPhase === 'temporary_failure') {
          return (
            getConnectionPhaseLabel('temporary_failure') ??
            poState.error ??
            'Polar graph request failed'
          )
        }
        return poState.error
      }
      if (poState.status === 'success' && poState.data) {
        return 'Plotted polar curve'
      }
      return 'Ready'
    }
    if (graphMode === 'surface3d') {
      const sState = surface3dPlot.plotState
      if (sState.status === 'error' && sState.error) {
        if (surface3dPlot.connectionPhase === 'temporary_failure') {
          return (
            getConnectionPhaseLabel('temporary_failure') ??
            sState.error ??
            '3D surface request failed'
          )
        }
        return sState.error
      }
      if (sState.status === 'success' && sState.data) {
        return 'Plotted 3D surface'
      }
      return 'Ready'
    }
    if (graphMode === 'parametric') {
      const pState = parametricPlot.plotState
      if (pState.status === 'error' && pState.error) {
        if (parametricPlot.connectionPhase === 'temporary_failure') {
          return (
            getConnectionPhaseLabel('temporary_failure') ??
            pState.error ??
            'Parametric graph request failed'
          )
        }
        return pState.error
      }
      if (pState.status === 'success' && pState.data) {
        return 'Plotted parametric curve'
      }
      return 'Ready'
    }
    if (plotSummary.errorCount > 0 && plotSummary.plottedVisibleCount === 0) {
      if (graphPlot.connectionPhase === 'temporary_failure') {
        return (
          getConnectionPhaseLabel('temporary_failure') ??
          plotSummary.firstError ??
          'Graph request failed'
        )
      }
      return plotSummary.firstError ?? 'Graph request failed'
    }
    if (plotSummary.errorCount > 0) {
      return `Plotted ${plotSummary.plottedVisibleCount} · ${plotSummary.errorCount} error`
    }
    if (plotSummary.plottedVisibleCount > 0) {
      return `Plotted ${plotSummary.plottedVisibleCount} equation${plotSummary.plottedVisibleCount > 1 ? 's' : ''}`
    }
    return 'Ready'
  }, [
    validationNotice,
    isPlotting,
    activeConnectionPhase,
    graphMode,
    piecewisePlot.plotState,
    piecewisePlot.connectionPhase,
    inequalityPlot.plotState,
    inequalityPlot.connectionPhase,
    implicitPlot.plotState,
    implicitPlot.connectionPhase,
    parametricPlot.plotState,
    parametricPlot.connectionPhase,
    polarPlot.plotState,
    polarPlot.connectionPhase,
    surface3dPlot.plotState,
    surface3dPlot.connectionPhase,
    graphPlot.connectionPhase,
    plotSummary,
  ])

  const retryPlot = () => {
    if (graphMode === 'piecewise') {
      piecewisePlot.plotNow()
      return
    }
    if (graphMode === 'inequality') {
      inequalityPlot.plotNow()
      return
    }
    if (graphMode === 'implicit') {
      implicitPlot.plotNow()
      return
    }
    if (graphMode === 'polar') {
      polarPlot.plotNow()
      return
    }
    if (graphMode === 'surface3d') {
      surface3dPlot.plotNow()
      return
    }
    if (graphMode === 'parametric') {
      parametricPlot.plotNow()
      return
    }
    graphPlot.plotNow()
  }

  return {
    graphMode,
    setGraphMode: changeGraphMode,
    equations: equationState.equations,
    lastAddedId: equationState.lastAddedId,
    hasNonEmptyEquation: equationState.hasNonEmptyEquation,
    hasInvalidEquation: equationState.hasInvalidEquation,
    intervalInputs: {
      xMinInput: intervalState.xMinInput,
      xMaxInput: intervalState.xMaxInput,
    },
    intervalValidation: intervalState.validation,
    displayInterval: intervalState.displayInterval,
    parametric: {
      xExpression,
      yExpression,
      xValidation,
      yValidation,
      tMinInput: tIntervalState.xMinInput,
      tMaxInput: tIntervalState.xMaxInput,
      tValidation: tIntervalState.validation,
      displayTInterval: tIntervalState.displayInterval,
      plotState: parametricPlot.plotState,
      connectionPhase: parametricPlot.connectionPhase,
      updateXExpression: updateParametricX,
      updateYExpression: updateParametricY,
      updateTMin,
      updateTMax,
    },
    implicit: {
      expression: implicitExpression,
      validation: implicitValidation,
      yMinInput: yIntervalState.xMinInput,
      yMaxInput: yIntervalState.xMaxInput,
      yValidation: yIntervalState.validation,
      displayYInterval: yIntervalState.displayInterval,
      bounds: implicitBounds,
      resolution: implicitResolution,
      plotState: implicitPlot.plotState,
      connectionPhase: implicitPlot.connectionPhase,
      updateExpression: updateImplicitExpression,
      updateYMin,
      updateYMax,
      updateResolution: updateImplicitResolution,
    },
    piecewise: {
      branches: piecewiseBranches,
      validation: piecewiseValidation,
      plotState: piecewisePlot.plotState,
      connectionPhase: piecewisePlot.connectionPhase,
      addBranch: addPiecewiseBranch,
      updateBranchExpression: updatePiecewiseBranchExpression,
      updateBranchCondition: updatePiecewiseBranchCondition,
      removeOrResetBranch: removeOrResetPiecewiseBranch,
    },
    inequality: {
      conditions: inequalityConditions,
      validation: inequalityValidation,
      yMinInput: yIntervalState.xMinInput,
      yMaxInput: yIntervalState.xMaxInput,
      yValidation: yIntervalState.validation,
      displayYInterval: yIntervalState.displayInterval,
      bounds: implicitBounds,
      resolution: inequalityResolution,
      resolutionValidation: inequalityResolutionValidation,
      plotState: inequalityPlot.plotState,
      connectionPhase: inequalityPlot.connectionPhase,
      addCondition: addInequalityCondition,
      updateCondition: updateInequalityCondition,
      removeOrResetCondition: removeOrResetInequalityCondition,
      updateYMin,
      updateYMax,
      updateResolution: updateInequalityResolution,
    },
    polar: {
      expression: polarExpression,
      validation: polarValidation,
      thetaMinInput: thetaIntervalState.xMinInput,
      thetaMaxInput: thetaIntervalState.xMaxInput,
      thetaValidation: thetaIntervalState.validation,
      displayThetaInterval: thetaIntervalState.displayInterval,
      plotState: polarPlot.plotState,
      connectionPhase: polarPlot.connectionPhase,
      updateExpression: updatePolarExpression,
      updateThetaMin,
      updateThetaMax,
    },
    surface3d: {
      expression: surface3dExpression,
      validation: surface3dValidation,
      xMinInput: surface3dXInterval.xMinInput,
      xMaxInput: surface3dXInterval.xMaxInput,
      xValidation: surface3dXInterval.validation,
      displayXInterval: surface3dXInterval.displayInterval,
      yMinInput: surface3dYInterval.xMinInput,
      yMaxInput: surface3dYInterval.xMaxInput,
      yValidation: surface3dYInterval.validation,
      displayYInterval: surface3dYInterval.displayInterval,
      bounds: surface3dBounds,
      nx: surface3dNx,
      ny: surface3dNy,
      gridValidation: surface3dGridValidation,
      renderMode: surface3dRenderMode,
      normalizeZScale: surface3dNormalizeZScale,
      plotState: surface3dPlot.plotState,
      connectionPhase: surface3dPlot.connectionPhase,
      updateExpression: updateSurface3dExpression,
      updateXMin: updateSurface3dXMin,
      updateXMax: updateSurface3dXMax,
      updateYMin: updateSurface3dYMin,
      updateYMax: updateSurface3dYMax,
      updateNx: updateSurface3dNx,
      updateNy: updateSurface3dNy,
      setRenderMode: setSurface3dRenderMode,
      toggleNormalizeZScale: toggleSurface3dNormalizeZScale,
    },
    sampling,
    viewOptions,
    isGraphExpanded,
    plotStates: graphPlot.plotStates,
    connectionPhase: activeConnectionPhase,
    isPlotting,
    hasRetryableError: activeHasRetryableError,
    statusMessage,
    updateExpression,
    toggleEquationVisibility: equationState.toggleVisibility,
    addEquation: equationState.addEquation,
    removeEquation: equationState.removeOrResetEquation,
    clearLastAddedId: equationState.clearLastAddedId,
    updateXMin,
    updateXMax,
    updateSamplingPoints,
    toggleAdaptiveSampling,
    toggleViewOption,
    toggleGraphExpanded,
    resetWorkspace,
    triggerGraph,
    retryPlot,
  }
}
