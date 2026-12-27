// The strip across the top: app name, the button that shows the car list, the
// tour, and the button to choose another AC folder.

import { CarFront, CircleHelp, FolderOpen } from 'lucide-react'
// The version comes straight from package.json (Vite can import JSON files).
import { version } from '../../../../package.json'

export default function TopBar({ acFolder, onChooseFolder, onHelp, listOpen, onToggleList }) {
  const button = 'flex shrink-0 items-center gap-1.5 rounded px-2.5 py-1.5 text-sm text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100'
  return (
    <header className="flex h-12 shrink-0 items-center gap-4 border-b border-zinc-800 bg-zinc-950 px-4">
      <span className="font-wide text-lg leading-none" title={`Version ${version}`}>
        EDIT<span className="text-accent">RACE</span>
      </span>
      {onToggleList && (
        <button onClick={onToggleList} aria-pressed={listOpen} className={`${button} ${listOpen ? 'bg-zinc-800 text-zinc-100' : ''}`} data-testid="toggle-cars">
          <CarFront size={17} aria-hidden />
          Cars
        </button>
      )}
      <div className="ml-auto flex min-w-0 items-center gap-1">
        {onHelp && (
          <button onClick={onHelp} className={button} title="Show the guided tour again" data-testid="help">
            <CircleHelp size={16} aria-hidden />
            Tour
          </button>
        )}
        <button onClick={onChooseFolder} className={button} title={`Assetto Corsa is read from ${acFolder}. Click to choose another folder.`} data-testid="change-folder">
          <FolderOpen size={16} aria-hidden />
          Game folder…
        </button>
      </div>
    </header>
  )
}
