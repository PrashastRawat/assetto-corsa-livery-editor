// The bar over the 3D view while cutting a sticker on the car: what to do
// now and, once the line is closed, what to keep. The line itself is drawn in
// viewer/StickerTool.jsx, the cutting is in stickers/cut.js.

import { Scissors, X } from 'lucide-react'

/** `plainAfter`: the sticker is a text or shape, which can't be edited as one once it's cut. */
export default function CutBar({ ready, busy, plainAfter, onCut, onAgain, onCancel }) {
  const button = 'whitespace-nowrap rounded px-3.5 py-2 text-sm font-semibold disabled:opacity-40'
  return (
    <div className="pointer-events-auto flex items-center gap-2 rounded-lg bg-zinc-950/95 p-2 shadow-lg" data-testid="cut-bar">
      <Scissors size={18} className="ml-2 shrink-0 text-accent" aria-hidden />
      {ready ? (
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => onCut(true)} disabled={busy} className={`${button} bg-accent text-ink hover:bg-accent-hot`} data-testid="cut-keep">
            {busy ? 'Cutting…' : 'Keep the inside'}
          </button>
          <button onClick={() => onCut(false)} disabled={busy} className={`${button} bg-zinc-700 text-zinc-100 hover:bg-zinc-600`} data-testid="cut-hole">
            Remove the inside
          </button>
          <button onClick={onAgain} disabled={busy} className={`${button} text-zinc-300 hover:bg-zinc-800`} data-testid="cut-again">
            Draw again
          </button>
          {plainAfter && <p className="basis-full px-1 text-xs text-zinc-300">After the cut it’s a plain picture: its text and colours can’t be edited any more. Undo brings them back.</p>}
        </div>
      ) : (
        <p className="min-w-0 max-w-xl px-1 text-sm text-zinc-100" role="status">
          Draw on the sticker, around the part you want. For straight cuts, click corner by corner and finish on the first dot.
        </p>
      )}
      <button onClick={onCancel} className="shrink-0 rounded p-2 text-zinc-300 hover:bg-zinc-800" aria-label="Cancel cutting" title="Cancel (Esc)" data-testid="cut-cancel">
        <X size={18} />
      </button>
    </div>
  )
}
