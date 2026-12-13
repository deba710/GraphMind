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
        equations={workspace.equations}
        interval={workspace.interval}
        sampling={workspace.sampling}
        viewOptions={workspace.viewOptions}
        isIntervalValid={workspace.isIntervalValid}
        hasExpression={workspace.hasExpression}
        isGraphExpanded={workspace.isGraphExpanded}
        statusMessage={workspace.statusMessage}
        onChangeExpression={workspace.updateExpression}
        onToggleVisibility={workspace.toggleEquationVisibility}
        onAddEquation={workspace.addEquation}
        onRemoveEquation={workspace.removeEquation}
        onUpdateInterval={workspace.updateInterval}
        onUpdateSamplingPoints={workspace.updateSamplingPoints}
        onToggleAdaptiveSampling={workspace.toggleAdaptiveSampling}
        onResetWorkspace={workspace.resetWorkspace}
        onGraphAction={workspace.triggerGraphPlaceholder}
        onToggleExpand={workspace.toggleGraphExpanded}
      />
    </div>
  )
}

export default App
