// The "Designs" tab: ready-made looks, one click each, like the wraps of a
// racing game. They add ordinary stickers (stickers/designs.js), so all of
// it can be changed afterwards in the Stickers tab, and one Ctrl+Z takes a
// whole design away again.

import { useState } from 'react'
import { DESIGNS, surprise } from '../stickers/designs.js'
import { shapeById, shapePreviewUrl } from '../stickers/shapes.js'
import { carSurface } from '../three/carSurface.js'
import ColorField from './ColorField.jsx'

export default function DesignsPanel({ editor, built }) {
  const [accent, setAccent] = useState('#ffffff')
  const [number, setNumber] = useState('7')
  const [busy, setBusy] = useState(null) // the design being added
  const [note, setNote] = useState(null) // { kind: 'ok' | 'error', text }

  /** Measure the car, make the stickers, add them as one undo step. */
  async function run(label, tag, make) {
    if (!built || busy) return
    setBusy(label)
    setNote(null)
    try {
      const surface = carSurface(built, editor.edit)
      if (surface.empty) throw new Error('No paint was found on this car. Tick its paint materials in the Paint tab first.')
      const { items, extra } = await make(surface)
      if (items.length === 0) throw new Error(`“${label}” found no good spot on this car.`)
      const count = await editor.addDesign(items, extra, tag)
      setNote({ kind: 'ok', text: `${label}: ${count} sticker${count === 1 ? '' : 's'}. Click it again to swap it (e.g. in another colour); Ctrl+Z takes it away.` })
    } catch (err) {
      setNote({ kind: 'error', text: err.message })
    } finally {
      setBusy(null)
    }
  }

  const addDesign = (design) => run(design.name, design.id, async (surface) => ({ items: await design.make({ surface, accent, number }) }))

  const surpriseMe = () =>
    run('Surprise me', 'surprise', async (surface) => {
      const result = await surprise({ surface })
      setAccent(result.accent)
      setNumber(result.number)
      // The same undo step also paints the body, and the rims and calipers if the car has them.
      const extra = (e) => ({
        ...e,
        paint: { ...e.paint, enabled: true, color: result.body, keepTexture: false },
        parts: {
          ...e.parts,
          rims: e.parts.rims.materialIds.length ? { ...e.parts.rims, enabled: true, color: result.accent } : e.parts.rims,
          calipers: e.parts.calipers.materialIds.length ? { ...e.parts.calipers, enabled: true, color: result.accent } : e.parts.calipers
        }
      })
      return { items: result.items, extra }
    })

  return (
    <div className="space-y-4 p-4" data-testid="designs-panel">
      <button
        onClick={surpriseMe}
        disabled={Boolean(busy)}
        className="w-full rounded-md bg-gradient-to-r from-rose-600 to-orange-500 px-3 py-3 text-base font-semibold text-white shadow hover:brightness-110 disabled:opacity-50"
        data-testid="surprise"
      >
        🎲 Surprise me
      </button>
      <p className="-mt-2 text-xs text-zinc-500">A random paint job: body colour, accent colour, and one or two designs. Press again for another one.</p>

      <section className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Or pick a design</h3>
        <ColorField label="Colour" value={accent} onChange={setAccent} testId="design-color" />
        <label className="flex items-center gap-2 text-xs text-zinc-400">
          <span className="w-16 shrink-0">Number</span>
          <input
            value={number}
            onChange={(e) => setNumber(e.target.value.slice(0, 3))}
            className="w-20 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-sm text-zinc-100"
            data-testid="design-number"
          />
        </label>
        <div className="grid grid-cols-2 gap-2">
          {DESIGNS.map((design) => (
            <button
              key={design.id}
              onClick={() => addDesign(design)}
              disabled={Boolean(busy)}
              className="flex flex-col items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 p-2 text-center hover:border-rose-500 disabled:opacity-50"
              data-design={design.id}
              title={design.hint}
            >
              <img src={shapePreviewUrl(shapeById(design.preview), { color: accent, color2: '#111111' })} alt="" className="h-12 w-full object-contain" />
              <span className="text-sm text-zinc-100">{design.name}</span>
              <span className="text-[11px] leading-tight text-zinc-500">{design.hint}</span>
            </button>
          ))}
        </div>
      </section>

      {busy && <p className="text-xs text-zinc-400">Adding {busy}…</p>}
      {note && (
        <p
          className={`rounded px-2 py-1.5 text-xs ${note.kind === 'ok' ? 'bg-emerald-500/10 text-emerald-200' : 'bg-amber-500/10 text-amber-200'}`}
          data-testid="design-note"
        >
          {note.text}
        </p>
      )}
    </div>
  )
}
