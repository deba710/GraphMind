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
        equations={workspace.equations}
        plotStates={workspace.plotStates}
        isPlotting={workspace.isPlotting}
        lastAddedId={workspace.lastAddedId}
        intervalInputs={workspace.intervalInputs}
        intervalValidation={workspace.intervalValidation}
        displayInterval={workspace.displayInterval}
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
        onToggleExpand={workspace.toggleGraphExpanded}
      />
    </div>
  )
}

export default App
