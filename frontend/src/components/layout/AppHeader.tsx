import { Moon, Settings, Sun } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Theme } from '../../hooks/useTheme'
import type { GraphViewOptions } from '../../types/workspace'

interface AppHeaderProps {
  theme: Theme
  onToggleTheme: () => void
  viewOptions: GraphViewOptions
  onToggleViewOption: (option: keyof GraphViewOptions) => void
}

export function AppHeader({
  theme,
  onToggleTheme,
  viewOptions,
  onToggleViewOption,
}: AppHeaderProps) {
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const settingsRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isSettingsOpen) return

    const handlePointerDown = (event: MouseEvent) => {
      if (
        settingsRef.current &&
        !settingsRef.current.contains(event.target as Node)
      ) {
        setIsSettingsOpen(false)
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsSettingsOpen(false)
      }
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isSettingsOpen])

  return (
    <header className="app-header">
      <div className="brand" aria-label="GraphMind">
        <div className="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="M4 17.5 9.2 12l3.4 3.2L20 6.5" />
            <circle cx="4" cy="17.5" r="1.4" />
            <circle cx="9.2" cy="12" r="1.4" />
            <circle cx="12.6" cy="15.2" r="1.4" />
            <circle cx="20" cy="6.5" r="1.4" />
          </svg>
        </div>
        <div className="brand-copy">
          <span className="brand-name">GraphMind</span>
          <span className="brand-subtitle">Mathematical Workspace</span>
        </div>
      </div>

      <div className="header-actions">
        <button
          className="theme-toggle"
          type="button"
          aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
          onClick={onToggleTheme}
        >
          {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
          <span>{theme === 'light' ? 'Dark' : 'Light'}</span>
        </button>

        <div className="settings-anchor" ref={settingsRef}>
          <button
            className="icon-button"
            type="button"
            aria-label="Workspace settings"
            aria-expanded={isSettingsOpen}
            aria-haspopup="dialog"
            onClick={() => setIsSettingsOpen((prev) => !prev)}
          >
            <Settings size={17} />
          </button>

          {isSettingsOpen && (
            <div
              className="settings-popover"
              role="dialog"
              aria-label="Workspace display preferences"
            >
              <p className="eyebrow">Canvas display</p>
              <label className="settings-option">
                <span>Grid lines</span>
                <input
                  type="checkbox"
                  checked={viewOptions.showGrid}
                  onChange={() => onToggleViewOption('showGrid')}
                />
              </label>
              <label className="settings-option">
                <span>Coordinate axes</span>
                <input
                  type="checkbox"
                  checked={viewOptions.showAxes}
                  onChange={() => onToggleViewOption('showAxes')}
                />
              </label>
              <label className="settings-option">
                <span>Axis tick labels</span>
                <input
                  type="checkbox"
                  checked={viewOptions.showTicks}
                  onChange={() => onToggleViewOption('showTicks')}
                />
              </label>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
