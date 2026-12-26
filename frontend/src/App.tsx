import { AppHeader } from './components/layout/AppHeader'
import { Workspace } from './components/layout/Workspace'
import { useTheme } from './hooks/useTheme'
import { useWorkspaceState } from './hooks/useWorkspaceState'

function App() {
  const { theme, toggleTheme } = useTheme()
  const workspace = useWorkspaceState()

  return (
    <div className="app-shell">
      <AppHeader
        theme={theme}
        onToggleTheme={toggleTheme}
        viewOptions={workspace.viewOptions}
        onToggleViewOption={workspace.toggleViewOption}
      />
      <Workspace
        theme={theme}
        graphMode={workspace.graphMode}
        onChangeGraphMode={workspace.setGraphMode}
        equations={workspace.equations}
        plotStates={workspace.plotStates}
        connectionPhase={workspace.connectionPhase}
        isPlotting={workspace.isPlotting}
        hasRetryableError={workspace.hasRetryableError}
        lastAddedId={workspace.lastAddedId}
        intervalInputs={workspace.intervalInputs}
        intervalValidation={workspace.intervalValidation}
        displayInterval={workspace.displayInterval}
        parametric={{
          xExpression: workspace.parametric.xExpression,
          yExpression: workspace.parametric.yExpression,
          xValidation: workspace.parametric.xValidation,
          yValidation: workspace.parametric.yValidation,
          tMinInput: workspace.parametric.tMinInput,
          tMaxInput: workspace.parametric.tMaxInput,
          tValidation: workspace.parametric.tValidation,
          displayTInterval: workspace.parametric.displayTInterval,
          plotState: workspace.parametric.plotState,
          onChangeXExpression: workspace.parametric.updateXExpression,
          onChangeYExpression: workspace.parametric.updateYExpression,
          onUpdateTMin: workspace.parametric.updateTMin,
          onUpdateTMax: workspace.parametric.updateTMax,
        }}
        implicit={{
          expression: workspace.implicit.expression,
          validation: workspace.implicit.validation,
          yMinInput: workspace.implicit.yMinInput,
          yMaxInput: workspace.implicit.yMaxInput,
          yValidation: workspace.implicit.yValidation,
          displayYInterval: workspace.implicit.displayYInterval,
          bounds: workspace.implicit.bounds,
          resolution: workspace.implicit.resolution,
          plotState: workspace.implicit.plotState,
          onChangeExpression: workspace.implicit.updateExpression,
          onUpdateYMin: workspace.implicit.updateYMin,
          onUpdateYMax: workspace.implicit.updateYMax,
          onUpdateResolution: workspace.implicit.updateResolution,
        }}
        piecewise={{
          branches: workspace.piecewise.branches,
          validation: workspace.piecewise.validation,
          plotState: workspace.piecewise.plotState,
          onAddBranch: workspace.piecewise.addBranch,
          onChangeExpression: workspace.piecewise.updateBranchExpression,
          onChangeCondition: workspace.piecewise.updateBranchCondition,
          onRemoveOrResetBranch: workspace.piecewise.removeOrResetBranch,
        }}
        inequality={{
          conditions: workspace.inequality.conditions,
          validation: workspace.inequality.validation,
          yMinInput: workspace.inequality.yMinInput,
          yMaxInput: workspace.inequality.yMaxInput,
          yValidation: workspace.inequality.yValidation,
          displayYInterval: workspace.inequality.displayYInterval,
          bounds: workspace.inequality.bounds,
          resolution: workspace.inequality.resolution,
          resolutionValidation: workspace.inequality.resolutionValidation,
          plotState: workspace.inequality.plotState,
          onAddCondition: workspace.inequality.addCondition,
          onChangeCondition: workspace.inequality.updateCondition,
          onRemoveOrResetCondition: workspace.inequality.removeOrResetCondition,
          onUpdateYMin: workspace.inequality.updateYMin,
          onUpdateYMax: workspace.inequality.updateYMax,
          onUpdateResolution: workspace.inequality.updateResolution,
        }}
        polar={{
          expression: workspace.polar.expression,
          validation: workspace.polar.validation,
          thetaMinInput: workspace.polar.thetaMinInput,
          thetaMaxInput: workspace.polar.thetaMaxInput,
          thetaValidation: workspace.polar.thetaValidation,
          displayThetaInterval: workspace.polar.displayThetaInterval,
          plotState: workspace.polar.plotState,
          onChangeExpression: workspace.polar.updateExpression,
          onUpdateThetaMin: workspace.polar.updateThetaMin,
          onUpdateThetaMax: workspace.polar.updateThetaMax,
        }}
        surface3d={{
          expression: workspace.surface3d.expression,
          validation: workspace.surface3d.validation,
          xMinInput: workspace.surface3d.xMinInput,
          xMaxInput: workspace.surface3d.xMaxInput,
          xValidation: workspace.surface3d.xValidation,
          displayXInterval: workspace.surface3d.displayXInterval,
          yMinInput: workspace.surface3d.yMinInput,
          yMaxInput: workspace.surface3d.yMaxInput,
          yValidation: workspace.surface3d.yValidation,
          displayYInterval: workspace.surface3d.displayYInterval,
          bounds: workspace.surface3d.bounds,
          nx: workspace.surface3d.nx,
          ny: workspace.surface3d.ny,
          gridValidation: workspace.surface3d.gridValidation,
          renderMode: workspace.surface3d.renderMode,
          normalizeZScale: workspace.surface3d.normalizeZScale,
          plotState: workspace.surface3d.plotState,
          onChangeExpression: workspace.surface3d.updateExpression,
          onUpdateXMin: workspace.surface3d.updateXMin,
          onUpdateXMax: workspace.surface3d.updateXMax,
          onUpdateYMin: workspace.surface3d.updateYMin,
          onUpdateYMax: workspace.surface3d.updateYMax,
          onUpdateNx: workspace.surface3d.updateNx,
          onUpdateNy: workspace.surface3d.updateNy,
          onChangeRenderMode: workspace.surface3d.setRenderMode,
          onToggleNormalizeZScale: workspace.surface3d.toggleNormalizeZScale,
        }}
        sampling={workspace.sampling}
        viewOptions={workspace.viewOptions}
        hasNonEmptyEquation={workspace.hasNonEmptyEquation}
        hasInvalidEquation={workspace.hasInvalidEquation}
        isGraphExpanded={workspace.isGraphExpanded}
        statusMessage={workspace.statusMessage}
        onAutoFocusHandled={workspace.clearLastAddedId}
        onChangeExpression={workspace.updateExpression}
        onToggleVisibility={workspace.toggleEquationVisibility}
        onAddEquation={workspace.addEquation}
        onRemoveOrResetEquation={workspace.removeEquation}
        onUpdateXMin={workspace.updateXMin}
        onUpdateXMax={workspace.updateXMax}
        onUpdateSamplingPoints={workspace.updateSamplingPoints}
        onToggleAdaptiveSampling={workspace.toggleAdaptiveSampling}
        onResetWorkspace={workspace.resetWorkspace}
        onGraphAction={workspace.triggerGraph}
        onRetryPlot={workspace.retryPlot}
        onToggleExpand={workspace.toggleGraphExpanded}
      />
    </div>
  )
}

export default App
