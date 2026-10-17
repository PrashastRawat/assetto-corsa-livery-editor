// The strip across the top: app name, version, current AC folder, "Change…" button.

// The version comes straight from package.json (Vite can import JSON files).
import { version } from '../../../../package.json'

export default function TopBar({ acFolder, onChooseFolder, onHelp }) {
  return (
    <header className="flex h-11 shrink-0 items-center gap-4 border-b border-zinc-800 bg-zinc-950 px-4">
      <span className="font-semibold tracking-tight">
        EDIT<span className="text-rose-500">Race</span>
      </span>
      <span className="text-xs text-zinc-600">v{version}</span>
      <div className="ml-auto flex min-w-0 items-center gap-2 text-xs text-zinc-400">
        {onHelp && (
          <button
            onClick={onHelp}
            className="shrink-0 rounded-full border border-zinc-700 px-2 py-0.5 text-zinc-200 hover:bg-zinc-800"
            title="Show the guided tour again"
            data-testid="help"
          >
            ? Tour
          </button>
        )}
        <span className="truncate" title={acFolder}>
          {acFolder}
        </span>
        <button
          onClick={onChooseFolder}
          className="shrink-0 rounded border border-zinc-700 px-2 py-1 text-zinc-200 hover:bg-zinc-800"
        >
          Change…
        </button>
      </div>
    </header>
  )
}
