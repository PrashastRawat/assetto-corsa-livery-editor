// Floating toolbar over the 3D view: undo, redo, photo mode, save, save as new.
//
// "Save" updates the current skin when EDITRace made it; otherwise it works
// like "Save as new skin…" (existing Kunos/mod skins are never overwritten).

import HistoryMenu from './HistoryMenu.jsx'

export default function EditorToolbar({ editor, canUpdate, saving, onSave, onSaveAs, onPhoto, onCompare, spin, onSpin }) {
  const button = 'rounded px-2.5 py-1 text-sm disabled:opacity-35'
  return (
    <div className="pointer-events-auto flex items-center gap-1 rounded-md bg-zinc-950/80 p-1 backdrop-blur" data-testid="editor-toolbar">
      <button onClick={editor.undo} disabled={!editor.canUndo || saving} className={`${button} hover:bg-zinc-800`} title="Undo (Ctrl+Z)">
        ↶ Undo
      </button>
      <button onClick={editor.redo} disabled={!editor.canRedo || saving} className={`${button} hover:bg-zinc-800`} title="Redo (Ctrl+Y)">
        ↷ Redo
      </button>
      <HistoryMenu editor={editor} />
      {/* Hold to see the car as it was before your changes. */}
      <button
        onPointerDown={() => onCompare(true)}
        onPointerUp={() => onCompare(false)}
        onPointerLeave={() => onCompare(false)}
        className={`${button} select-none hover:bg-zinc-800`}
        title="Hold to see the car before your changes (or hold B)"
        data-testid="compare"
      >
        ◐ Before
      </button>
      <button
        onClick={onSpin}
        aria-pressed={spin}
        className={`${button} ${spin ? 'bg-zinc-700 text-white' : 'hover:bg-zinc-800'}`}
        title="Showroom: the car turns slowly (click again to stop)"
        data-testid="spin"
      >
        ⟳ Spin
      </button>
      <button onClick={onPhoto} className={`${button} hover:bg-zinc-800`} title="Camera angles, backgrounds and a 4K photo" data-testid="photo-mode">
        📷 Photo
      </button>
      <span className="mx-1 h-5 w-px bg-zinc-700" />
      {editor.dirty && !saving && (
        <span className="px-1 text-xs text-amber-300" title="Changes not saved yet" data-testid="unsaved">
          ● Unsaved
        </span>
      )}
      <button
        onClick={canUpdate ? onSave : onSaveAs}
        disabled={saving || (canUpdate && !editor.dirty)}
        className={`${button} bg-rose-600 font-medium text-white hover:bg-rose-500`}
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
