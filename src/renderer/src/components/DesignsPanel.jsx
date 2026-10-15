// The "Designs" tab: ready-made looks, one click each, like the wraps of a
// racing game:
//   - Surprise me, and complete looks (stickers/looks.js): a whole livery;
//   - single designs (stickers/designs.js): stripes, numbers, flames...;
//   - "On your car": the designs on the car, to hide or remove as a group.
// They add ordinary stickers, so all of it can be changed afterwards in the
// Stickers tab, and one Ctrl+Z takes a whole design away again.

import { useState } from 'react'
import { DESIGNS, designById, surprise } from '../stickers/designs.js'
import { LOOKS, lookEdit, lookPreviewUrl, makeLook, remixColours } from '../stickers/looks.js'
import { shapeById, shapeImage, shapePreviewUrl } from '../stickers/shapes.js'
import { renderSponsor } from '../stickers/sponsors.js'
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

  const body = editor.edit.paint.enabled ? editor.edit.paint.color : null
  const addDesign = (design) => run(design.name, design.id, async (surface) => ({ items: await design.make({ surface, accent, number, body }) }))

  // A whole livery: the stickers, and (in the same undo step) the body and
  // parts painted by lookEdit. Tag 'look': a new look replaces the last one.
  const surpriseMe = () =>
    run('Surprise me', 'look', async (surface) => {
      const result = await surprise({ surface })
      setAccent(result.accent)
      setNumber(result.number)
      return { items: result.items, extra: lookEdit(result) }
    })

  /** "New colours": same stickers, same places, a new colour combination (one undo step). */
  async function newColours() {
    if (busy) return
    setBusy('New colours')
    setNote(null)
    try {
      const { body, accent, pictures } = remixColours({ edit: editor.edit, images: editor.images })
      const list = []
      for (const { decalId, kind, spec } of pictures) {
        list.push({ decalId, picked: kind === 'shape' ? shapeImage(shapeById(spec.id), spec) : await renderSponsor(spec) })
      }
      await editor.recolourStickers(list, (e) => ({
        ...e,
        paint: { ...e.paint, enabled: true, color: body },
        parts: Object.fromEntries(
          Object.entries(e.parts).map(([id, part]) => [id, part.enabled && (id === 'rims' || id === 'calipers') ? { ...part, color: accent } : part])
        )
      }))
      setAccent(accent)
      setNote({ kind: 'ok', text: `New colours: ${body.toUpperCase()} with ${accent.toUpperCase()}. Press again for another combination; Ctrl+Z goes back.` })
    } catch (err) {
      setNote({ kind: 'error', text: err.message })
    } finally {
      setBusy(null)
    }
  }

  const applyLook = (look) =>
    run(look.name, 'look', async (surface) => {
      setAccent(look.accent) // designs added next match the look
      if (look.number) setNumber(look.number)
      return { items: await makeLook(look, surface), extra: lookEdit(look) }
    })

  // The designs on the car now, as groups: { tag, name, count, hidden }.
  const groups = []
  for (const decal of editor.edit.decals) {
    if (!decal.design) continue
    let group = groups.find((g) => g.tag === decal.design)
    if (!group) {
      const name = decal.design === 'look' || decal.design === 'surprise' ? 'Complete look' : (designById(decal.design)?.name ?? decal.design)
      group = { tag: decal.design, name, count: 0, hidden: true }
      groups.push(group)
    }
    group.count += 1
    group.hidden = group.hidden && Boolean(decal.hidden)
  }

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
      <button
        onClick={newColours}
        disabled={Boolean(busy)}
        className="w-full rounded-md border border-zinc-700 px-3 py-2 text-sm text-zinc-100 hover:bg-zinc-800 disabled:opacity-50"
        data-testid="new-colours"
        title="Keep your design, try a new colour combination"
      >
        🎨 New colours, same design
      </button>

      <section className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Complete looks</h3>
        <div className="grid grid-cols-2 gap-2">
          {LOOKS.map((look) => (
            <button
              key={look.id}
              onClick={() => applyLook(look)}
              disabled={Boolean(busy)}
              className="rounded-md border border-zinc-800 bg-zinc-900 p-1.5 text-center hover:border-rose-500 disabled:opacity-50"
              data-look={look.id}
            >
              <img src={lookPreviewUrl(look)} alt="" className="h-12 w-full object-contain" />
              <span className="text-sm text-zinc-100">{look.name}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Or add a design</h3>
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

      {groups.length > 0 && (
        <section className="space-y-1" data-testid="design-groups">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-400">On your car</h3>
          {groups.map((group) => (
            <div key={group.tag} className="flex items-center gap-2 rounded bg-zinc-900 px-2 py-1 text-sm" data-group={group.tag}>
              <span className={`min-w-0 flex-1 truncate ${group.hidden ? 'text-zinc-500 line-through' : 'text-zinc-200'}`}>
                {group.name} <span className="text-xs text-zinc-500">· {group.count} sticker{group.count === 1 ? '' : 's'}</span>
              </span>
              <button
                onClick={() => editor.updateDesign(group.tag, { hidden: !group.hidden })}
                className="rounded px-1.5 hover:bg-zinc-800"
                title={group.hidden ? 'Show this design' : 'Hide this design'}
                data-testid="group-hide"
              >
                {group.hidden ? '◌' : '👁'}
              </button>
              <button
                onClick={() => editor.removeDesign(group.tag)}
                className="rounded px-1.5 text-red-300 hover:bg-red-500/10"
                title="Remove this design (Ctrl+Z brings it back)"
                data-testid="group-remove"
              >
                🗑
              </button>
            </div>
          ))}
        </section>
      )}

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
