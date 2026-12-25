// The "Designs" tab: ready-made looks, one click each, like the wraps of a
// racing game:
//   - Surprise me, and complete looks (stickers/looks.js): a whole livery;
//   - single designs (stickers/designs.js): stripes, numbers, flames...;
//   - "On your car": the designs on the car, to hide or remove as a group;
//   - "Try it on": hovering a look or design shows it on the car for a
//     moment (editor.previewDesign); clicking keeps it;
//   - My looks: the car's look saved under a name, for any other car.
// They add ordinary stickers, so all of it can be changed afterwards in the
// Stickers tab, and one Ctrl+Z takes a whole design away again.

import { Dices, Eye, EyeOff, Palette, Star, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { DESIGNS, designById, surprise } from '../stickers/designs.js'
import { captureLook, loadMyLooks, LOOKS, lookEdit, lookPreviewUrl, makeLook, remixColours, saveMyLooks } from '../stickers/looks.js'
import { shapeById, shapeImage, shapePreviewUrl } from '../stickers/shapes.js'
import { renderSponsor } from '../stickers/sponsors.js'
import { FONTS } from '../stickers/textSticker.js'
import { carSurface } from '../three/carSurface.js'
import ColorField from './ColorField.jsx'

export default function DesignsPanel({ editor, built }) {
  const [accent, setAccent] = useState('#ffffff')
  const [number, setNumber] = useState('7')
  const [font, setFont] = useState(FONTS[0].family) // the numbers' font
  const [busy, setBusy] = useState(null) // the design being added
  const [note, setNote] = useState(null) // { kind: 'ok' | 'error', text }
  const [myLooks, setMyLooks] = useState(loadMyLooks)
  const [saveName, setSaveName] = useState(null) // the name being typed for "Save this look", or null

  /**
   * Measure the car, make the stickers, add them as one undo step. If this
   * very thing is being tried on (previewKey), it's simply kept.
   */
  async function run(label, tag, make, previewKey = null) {
    if (!built || busy) return
    clearTimeout(hover.current.timer)
    hover.current.key = null
    if (previewKey && editor.previewKey === previewKey) {
      const count = editor.commitPreview()
      setNote({ kind: 'ok', text: `${label}: ${count} sticker${count === 1 ? '' : 's'}. Click it again to swap it (e.g. in another colour); Ctrl+Z takes it away.` })
      return
    }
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

  // -- try it on: hover for a quarter of a second ---------------------------
  const hover = useRef({ key: null, timer: null, leave: null })
  function tryOn(key, tag, make) {
    clearTimeout(hover.current.timer)
    clearTimeout(hover.current.leave)
    hover.current.key = key
    hover.current.timer = setTimeout(async () => {
      if (!built || busy || editor.previewKey === key) return
      try {
        const surface = carSurface(built, editor.edit)
        if (surface.empty) return
        const { items, extra } = await make(surface)
        if (hover.current.key !== key || items.length === 0) return
        await editor.previewDesign(key, items, extra, tag)
        if (hover.current.key !== key) editor.clearPreview() // the mouse left while it was being made
      } catch {
        // a preview is only a preview: nothing to report
      }
    }, 250)
  }
  // Leaving a button takes the preview off, unless the mouse enters another
  // button straight away (then its preview simply replaces this one).
  function endTryOn() {
    clearTimeout(hover.current.timer)
    hover.current.key = null
    clearTimeout(hover.current.leave)
    hover.current.leave = setTimeout(() => {
      if (!hover.current.key) editor.clearPreview()
    }, 120)
  }
  // Leaving the tab: nothing stays "tried on", not even one still being made
  // (it sees the key is gone and takes itself off when it arrives).
  const clearPreview = editor.clearPreview
  useEffect(() => () => {
    clearTimeout(hover.current.timer)
    clearTimeout(hover.current.leave)
    hover.current.key = null
    clearPreview()
  }, [clearPreview])

  const body = editor.edit.paint.enabled ? editor.edit.paint.color : null
  const makeDesign = (design) => async (surface) => ({
    items: (await design.make({ surface, accent, number, font, body })).map((item) => ({ ...item, from: design.id }))
  })
  const designKey = (design) => `design:${design.id}:${accent}:${number}:${font}`
  const addDesign = (design) => run(design.name, design.id, makeDesign(design), designKey(design))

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

  const makeLookItems = (look) => async (surface) => ({ items: await makeLook(look, surface), extra: lookEdit(look) })
  const applyLook = (look) => {
    setAccent(look.accent) // designs added next match the look
    if (look.number) setNumber(look.number)
    return run(look.name, 'look', makeLookItems(look), `look:${look.id}`)
  }

  // -- My looks ---------------------------------------------------------------
  function saveLook() {
    const look = captureLook({ edit: editor.edit, images: editor.images, name: saveName })
    const next = [look, ...myLooks].slice(0, 24)
    setMyLooks(next)
    saveMyLooks(next)
    setSaveName(null)
    setNote({ kind: 'ok', text: `“${look.name}” saved. It's in Complete looks on every car.` })
  }
  function deleteLook(id) {
    const next = myLooks.filter((look) => look.id !== id)
    setMyLooks(next)
    saveMyLooks(next)
  }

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
        className="flex w-full items-center justify-center gap-2 rounded-md bg-accent px-3 py-3 text-base font-semibold text-ink shadow hover:brightness-110 disabled:opacity-50"
        data-testid="surprise"
      >
        <Dices size={20} aria-hidden /> Surprise me
      </button>
      <p className="-mt-2 text-xs text-zinc-500">A random paint job: body colour, accent colour, and one or two designs. Press again for another one.</p>
      <button
        onClick={newColours}
        disabled={Boolean(busy)}
        className="flex w-full items-center justify-center gap-2 rounded-md border border-zinc-700 px-3 py-2 text-sm text-zinc-100 hover:bg-zinc-800 disabled:opacity-50"
        data-testid="new-colours"
        title="Keep your design, try a new colour combination"
      >
        <Palette size={16} aria-hidden /> New colours, same design
      </button>

      <p className="text-xs text-zinc-400">
        Hover over a look or design to <strong className="font-semibold text-zinc-200">try it on</strong>; click to keep it.
      </p>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-zinc-100">Complete looks</h3>
        <div className="grid grid-cols-2 gap-2">
          {[...myLooks, ...LOOKS].map((look) => (
            <div key={look.id} className="relative">
              <button
                onClick={() => applyLook(look)}
                onMouseEnter={() => tryOn(`look:${look.id}`, 'look', makeLookItems(look))}
                onMouseLeave={endTryOn}
                disabled={Boolean(busy)}
                className={`w-full rounded-md border bg-zinc-900 p-1.5 text-center hover:border-accent disabled:opacity-50 ${
                  editor.previewKey === `look:${look.id}` ? 'border-accent' : 'border-zinc-800'
                }`}
                data-look={look.id}
              >
                <img src={lookPreviewUrl(look)} alt="" className="h-12 w-full object-contain" />
                <span className="block truncate text-sm text-zinc-100">
                  {look.mine && <Star size={12} className="mr-1 inline fill-current text-accent" aria-label="Your look" />}
                  {look.name}
                </span>
              </button>
              {look.mine && (
                <button
                  onClick={() => deleteLook(look.id)}
                  className="absolute right-1 top-1 rounded bg-zinc-950/80 px-1 text-xs text-zinc-400 hover:text-red-300"
                  title="Delete this saved look"
                  data-testid="delete-look"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          ))}
        </div>
        {saveName === null ? (
          <button
            onClick={() => setSaveName(`My look ${myLooks.length + 1}`)}
            className="w-full rounded border border-dashed border-zinc-700 px-3 py-1.5 text-sm text-zinc-300 hover:bg-zinc-900"
            data-testid="save-look"
          >
            Save this car's look
          </button>
        ) : (
          <div className="flex gap-1">
            <input
              autoFocus
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation()
                if (e.key === 'Enter') saveLook()
                if (e.key === 'Escape') setSaveName(null)
              }}
              className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-sm"
              data-testid="look-name"
            />
            <button onClick={saveLook} className="rounded bg-accent px-2 text-sm text-ink hover:bg-accent-hot" data-testid="look-save">
              Save
            </button>
            <button onClick={() => setSaveName(null)} className="rounded px-2 text-sm text-zinc-400 hover:bg-zinc-800">
              Cancel
            </button>
          </div>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-zinc-100">Or add a design</h3>
        <ColorField label="Colour" value={accent} onChange={setAccent} testId="design-color" />
        <label className="flex items-center gap-2 text-xs text-zinc-400">
          <span className="w-16 shrink-0">Number</span>
          <input
            value={number}
            onChange={(e) => setNumber(e.target.value.slice(0, 3))}
            className="w-20 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-sm text-zinc-100"
            data-testid="design-number"
          />
          <select
            value={font}
            onChange={(e) => setFont(e.target.value)}
            aria-label="Number font"
            title="The font of the numbers"
            className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-sm text-zinc-100"
            style={{ fontFamily: `"${font}"` }}
            data-testid="design-font"
          >
            {FONTS.map((f) => (
              <option key={f.family} value={f.family} style={{ fontFamily: `"${f.family}"`, fontWeight: f.weight }}>
                {f.family}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-2">
          {DESIGNS.map((design) => (
            <button
              key={design.id}
              onClick={() => addDesign(design)}
              onMouseEnter={() => tryOn(designKey(design), design.id, makeDesign(design))}
              onMouseLeave={endTryOn}
              disabled={Boolean(busy)}
              className={`flex flex-col items-center gap-1 rounded-md border bg-zinc-900 p-2 text-center hover:border-accent disabled:opacity-50 ${
                editor.previewKey === designKey(design) ? 'border-accent' : 'border-zinc-800'
              }`}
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
          <h3 className="text-sm font-semibold text-zinc-100">On your car</h3>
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
                {group.hidden ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
              <button
                onClick={() => editor.removeDesign(group.tag)}
                className="rounded px-1.5 text-red-300 hover:bg-red-500/10"
                title="Remove this design (Ctrl+Z brings it back)"
                data-testid="group-remove"
              >
                <Trash2 size={15} />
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
