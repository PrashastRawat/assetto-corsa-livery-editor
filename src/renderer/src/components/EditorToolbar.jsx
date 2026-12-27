// Floating toolbar over the 3D view: undo, redo, history, before,
// show mode, save, save as new.
//
// "Save" updates the current skin when EDITRace made it; otherwise it works
// like "Save as new skin…" (existing Kunos/mod skins are never overwritten).
//
// The buttons' names show when the 3D view is wide enough (a "container
// query" on <main>, see App.jsx); in a narrower window only their icons do,
// with the name as a tooltip, so the toolbar stays on one line (in the
// smallest window it takes two).

import { Contrast, Maximize2, Redo2, Undo2 } from 'lucide-react'
import HistoryMenu from './HistoryMenu.jsx'

/** A button's name next to its icon, hidden when the 3D view is narrow (HistoryMenu.jsx does the same). */
function Label({ children }) {
  return <span className="hidden @min-[66rem]:inline">{children}</span>
}

export default function EditorToolbar({ editor, canUpdate, saving, onSave, onSaveAs, onShow, onCompare }) {
  const button = 'flex items-center gap-1.5 whitespace-nowrap rounded px-2.5 py-1.5 text-sm disabled:opacity-35'
  return (
    // flex-wrap: in the smallest window even the icons don't fit on one line.
    <div className="pointer-events-auto ml-auto flex max-w-full flex-wrap items-center justify-end gap-1 rounded-md bg-zinc-950/85 p-1.5" data-testid="editor-toolbar">
      <button onClick={editor.undo} disabled={!editor.canUndo || saving} className={`${button} hover:bg-zinc-800`} title="Undo (Ctrl+Z)" aria-label="Undo">
        <Undo2 size={16} aria-hidden />
      </button>
      <button onClick={editor.redo} disabled={!editor.canRedo || saving} className={`${button} hover:bg-zinc-800`} title="Redo (Ctrl+Y)" aria-label="Redo">
        <Redo2 size={16} aria-hidden />
      </button>
      <HistoryMenu editor={editor} />
      {/* Hold to see the car as it was before your changes. */}
      <button
        onPointerDown={() => onCompare(true)}
        onPointerUp={() => onCompare(false)}
        onPointerLeave={() => onCompare(false)}
        className={`${button} select-none hover:bg-zinc-800`}
        title="Hold to see the car before your changes (or hold B)"
        aria-label="Before"
        data-testid="compare"
      >
        <Contrast size={16} aria-hidden /><Label>Before</Label>
      </button>
      <button onClick={onShow} className={`${button} hover:bg-zinc-800`} title="The car on the whole screen: light, camera angles, 4K photos" aria-label="Show car" data-testid="show-car">
        <Maximize2 size={16} aria-hidden /><Label>Show car</Label>
      </button>
      <span className="mx-1 h-5 w-px bg-zinc-700" />
      {editor.dirty && !saving && (
        <span className="flex items-center gap-1.5 whitespace-nowrap px-1 text-xs text-amber-300" title="Changes not saved yet" data-testid="unsaved">
          <span className="h-2 w-2 rounded-full bg-amber-300" /><Label>Unsaved</Label>
        </span>
      )}
      <button
        onClick={canUpdate ? onSave : onSaveAs}
        disabled={saving || (canUpdate && !editor.dirty)}
        className={`${button} bg-accent px-4 font-semibold text-ink hover:bg-accent-hot`}
        title={canUpdate ? 'Save this skin (Ctrl+S)' : 'Save as a new skin (Ctrl+S)'}
        data-testid="save"
      >
        {saving ? 'Saving…' : canUpdate ? 'Save' : 'Save as new skin…'}
      </button>
      {canUpdate && (
        <button onClick={onSaveAs} disabled={saving} className={`${button} hover:bg-zinc-800`} title="Save a copy as a new skin" data-testid="save-as">
          Save as…
        </button>
      )}
    </div>
  )
}
