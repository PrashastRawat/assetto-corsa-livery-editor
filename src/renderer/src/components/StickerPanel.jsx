// The "Stickers" tab: add stickers (from the library or a file), list them
// as layers, and adjust the selected one (size, rotation, colours, opacity,
// mirror to the other side, keep it on one panel, flip, edit its text).

import { useRef, useState } from 'react'
import { designById } from '../stickers/designs.js'
import { shapeById, shapeImage } from '../stickers/shapes.js'
import { renderSponsor, sponsorById } from '../stickers/sponsors.js'
import { renderTextSticker } from '../stickers/textSticker.js'
import ColorField from './ColorField.jsx'
import StickerLibrary from './StickerLibrary.jsx'

function Slider({ label, value, min, max, step, unit, onChange, testId }) {
  return (
    <label className="block text-xs text-zinc-400">
      <span className="flex justify-between">
        <span>{label}</span>
        <span className="text-zinc-200">
          {value}
          {unit}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1 w-full accent-rose-500"
        data-testid={testId}
      />
    </label>
  )
}

// How a sticker is put on the car (decalMath.js, `fit`).
const FITS = [
  ['wrap', 'Wrap like vinyl'],
  ['project', 'Project onto body']
]

/** A checkbox with a short explanation underneath. */
function Option({ label, checked, onChange, hint, testId, indent = false }) {
  return (
    <div className={indent ? 'pl-6' : ''}>
      <label className="flex items-center gap-2 text-sm text-zinc-200">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} data-testid={testId} />
        {label}
      </label>
      {hint && <p className="pl-6 text-xs text-zinc-500">{hint}</p>}
    </div>
  )
}

/**
 * Recolour a shape or text sticker: its picture is drawn again in the new
 * colours. Drawing takes a moment, so quick changes (dragging in the colour
 * picker) are gathered: the picture is redrawn 150 ms after the last one.
 * Until then `shown` holds the colours being chosen.
 * @returns {{ shown: object|null, redraw: (spec: object) => void }}
 */
function useRedraw(editor, decal, image, onError) {
  const [draft, setDraft] = useState(null) // { imageId, spec }
  const timer = useRef(null)
  const latestRun = useRef(0)
  // (No clean-up when another sticker is selected: a waiting redraw still
  // finishes, it only needs `editor`, which outlives this panel.)

  function redraw(spec) {
    const run = ++latestRun.current
    const decalId = decal.id
    setDraft({ imageId: image.id, spec })
    clearTimeout(timer.current)
    timer.current = setTimeout(async () => {
      try {
        const picked = image.shape
          ? shapeImage(shapeById(spec.id), spec)
          : image.sponsor
            ? await renderSponsor(spec)
            : await renderTextSticker(spec)
        if (run !== latestRun.current) return // a newer colour is on its way
        await editor.replaceStickerImage(decalId, picked, `recolour:${decalId}`)
      } catch (err) {
        onError(err.message)
      }
    }, 150)
  }

  // The draft only counts for the picture it was made from.
  return { shown: draft?.imageId === image?.id ? draft.spec : null, redraw }
}

/** The colours of the selected sticker: a shape's two colours, a text's
 * fill and outline, or a colour wash for any other picture. */
function StickerColors({ editor, decal, image, update, onError }) {
  const { shown, redraw } = useRedraw(editor, decal, image, onError)

  if (image?.shape && shapeById(image.shape.id)) {
    const spec = shown ?? image.shape
    const shape = shapeById(spec.id)
    return (
      <div className="space-y-2" data-testid="shape-colors">
        <ColorField label="Colour" value={spec.color} onChange={(color) => redraw({ ...spec, color })} testId="sticker-color" />
        <Option
          label={`${shape.secondLabel} colour`}
          checked={Boolean(spec.color2)}
          onChange={(on) => redraw({ ...spec, color2: on ? '#111111' : null })}
          testId="sticker-second"
        />
        {spec.color2 && (
          <ColorField label={shape.secondLabel} value={spec.color2} onChange={(color2) => redraw({ ...spec, color2 })} testId="sticker-color2" />
        )}
      </div>
    )
  }

  if (image?.sponsor && sponsorById(image.sponsor.id)) {
    const spec = shown ?? image.sponsor
    return (
      <div className="space-y-2" data-testid="sponsor-colors">
        <ColorField label="Name" value={spec.color} onChange={(color) => redraw({ ...spec, color })} testId="sticker-color" />
        <ColorField label="Badge" value={spec.color2} onChange={(color2) => redraw({ ...spec, color2 })} testId="sticker-color2" />
      </div>
    )
  }

  if (image?.text) {
    const spec = shown ?? image.text
    return (
      <div className="space-y-2" data-testid="text-colors">
        <ColorField label="Text" value={spec.color} onChange={(color) => redraw({ ...spec, color })} testId="sticker-color" />
        <Option label="Outline" checked={spec.outline} onChange={(outline) => redraw({ ...spec, outline })} testId="sticker-second" />
        {spec.outline && (
          <ColorField
            label="Outline"
            value={spec.outlineColor}
            onChange={(outlineColor) => redraw({ ...spec, outlineColor })}
            testId="sticker-color2"
          />
        )}
      </div>
    )
  }

  // Any other picture (a flag, your own file): its colours can only be washed over.
  const tint = decal.tint ?? '#ffffff'
  return (
    <div className="space-y-1">
      <ColorField label="Colour" value={tint} onChange={(color) => update({ tint: color }, 'tint')} testId="sticker-tint" />
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-zinc-500">The picture’s white parts become exactly this colour.</p>
        <button
          onClick={() => update({ tint: '#ffffff' })}
          disabled={tint === '#ffffff'}
          className="shrink-0 rounded border border-zinc-700 px-2 py-0.5 text-xs hover:bg-zinc-800 disabled:opacity-40"
        >
          Original colours
        </button>
      </div>
    </div>
  )
}

/**
 * A layer's name. Double-click to rename it (Enter or clicking away keeps
 * the new name, Esc cancels). Stickers from a design show its name too.
 */
function LayerName({ decal, onRename }) {
  const [draft, setDraft] = useState(null) // the name being typed, or null
  const design = decal.design === 'look' || decal.design === 'surprise' ? 'Complete look' : designById(decal.design)?.name
  if (draft !== null) {
    const done = (keep) => {
      if (keep && draft.trim()) onRename(draft.trim().slice(0, 60))
      setDraft(null)
    }
    return (
      <input
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => done(true)}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') done(true)
          if (e.key === 'Escape') done(false)
        }}
        onClick={(e) => e.stopPropagation()}
        className="min-w-0 flex-1 rounded border border-zinc-600 bg-zinc-900 px-1 text-sm"
        data-testid="layer-rename"
      />
    )
  }
  return (
    <span
      className={`min-w-0 flex-1 truncate text-sm ${decal.hidden ? 'text-zinc-500 line-through' : ''}`}
      onDoubleClick={(e) => {
        e.stopPropagation()
        setDraft(decal.name)
      }}
      title="Double-click to rename"
    >
      {decal.name}
      {design && <span className="ml-1.5 text-[10px] text-zinc-500">{design}</span>}
    </span>
  )
}

/** A small on/off button in a layer row (hide, lock). */
function LayerToggle({ on, onClick, title, testId, children }) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={on}
      data-testid={testId}
      className={`h-7 w-7 shrink-0 rounded text-sm hover:bg-zinc-800 ${on ? 'opacity-100' : 'opacity-50'}`}
    >
      {children}
    </button>
  )
}

export default function StickerPanel({ editor, onError }) {
  const { decals } = editor.edit
  const selected = decals.find((d) => d.id === editor.selectedDecalId)
  const placingImage = editor.placingImageId ? editor.images.get(editor.placingImageId) : null
  const selectedImage = selected ? editor.images.get(selected.imageId) : null
  const update = (changes, kind) => editor.updateSticker(selected.id, changes, `${kind}:${selected.id}`)
  // The library window: null (closed), { mode: 'add' } or { mode: 'edit', decalId, text }.
  const [library, setLibrary] = useState(null)

  /** A picture chosen in the library: place a new sticker, or replace the edited one's. */
  async function libraryPick(picked) {
    if (library.mode === 'edit') await editor.replaceStickerImage(library.decalId, picked)
    else await editor.addStickerImage(picked)
    setLibrary(null)
  }

  /** "From a file on your PC...": the file dialog, as before the library existed. */
  async function addFromFile() {
    setLibrary(null)
    try {
      await editor.addSticker()
    } catch (err) {
      onError(err.message)
    }
  }

  return (
    <div className="space-y-4 p-4" data-testid="sticker-panel">
      <button
        onClick={() => setLibrary({ mode: 'add' })}
        className="w-full rounded bg-rose-600 px-3 py-2 text-sm font-medium text-white hover:bg-rose-500"
        data-testid="add-sticker"
      >
        + Add sticker…
      </button>
      {library && (
        <StickerLibrary
          editText={library.mode === 'edit' ? library.text : null}
          onPick={libraryPick}
          onPickFile={addFromFile}
          onClose={() => setLibrary(null)}
        />
      )}

      {placingImage && (
        <div className="rounded border border-rose-500/50 bg-rose-500/10 p-2 text-xs text-rose-100" data-testid="placing-hint">
          Click on the car’s paint to place <strong>{placingImage.name}</strong>.{' '}
          <button onClick={editor.cancelPlacing} className="underline">
            Cancel
          </button>
        </div>
      )}

      {decals.length === 0 && !placingImage && (
        <p className="text-xs text-zinc-500">
          Shapes, text, numbers, flags, or any picture of your own. Stickers go on the paint and are saved into the skin.
        </p>
      )}

      {decals.length > 0 && (
        <ul className="space-y-1" data-testid="sticker-list">
          {/* Listed top layer first, like most editors. */}
          {[...decals].reverse().map((decal) => {
            const image = editor.images.get(decal.imageId)
            const isSelected = decal.id === editor.selectedDecalId
            return (
              <li key={decal.id} className="flex items-center gap-1">
                <button
                  onClick={() => editor.selectSticker(decal.id)}
                  data-sticker-id={decal.id}
                  className={`flex min-w-0 flex-1 items-center gap-2 rounded px-2 py-1 text-left ${
                    isSelected ? 'bg-zinc-800 ring-1 ring-rose-500' : 'hover:bg-zinc-900'
                  }`}
                >
                  {image ? (
                    <img src={image.url} alt="" className="h-8 w-8 shrink-0 rounded bg-zinc-700 object-contain" />
                  ) : (
                    <span className="h-8 w-8 shrink-0 rounded bg-zinc-700" />
                  )}
                  <LayerName decal={decal} onRename={(name) => editor.updateSticker(decal.id, { name })} />
                  {decal.mirror && <span className="text-xs text-zinc-500" title="On both sides">⇋</span>}
                </button>
                <LayerToggle
                  on={!decal.hidden}
                  onClick={() => editor.updateSticker(decal.id, { hidden: !decal.hidden })}
                  title={decal.hidden ? 'Show this sticker' : 'Hide this sticker'}
                  testId="layer-hide"
                >
                  {decal.hidden ? '◌' : '👁'}
                </LayerToggle>
                <LayerToggle
                  on={decal.locked}
                  onClick={() => editor.updateSticker(decal.id, { locked: !decal.locked })}
                  title={decal.locked ? 'Unlock: can be moved again' : 'Lock: can’t be moved by accident'}
                  testId="layer-lock"
                >
                  {decal.locked ? '🔒' : '🔓'}
                </LayerToggle>
              </li>
            )
          })}
        </ul>
      )}

      {selected && (
        <section className="space-y-3 rounded-md border border-zinc-800 p-3" data-testid="sticker-settings">
          <p className="text-xs text-zinc-500">
            Drag the sticker on the car to move it. Shift + wheel: size, Alt + wheel: rotate.
          </p>
          <Slider
            label="Size"
            value={Math.round(selected.width * 100)}
            min={2}
            max={400}
            step={1}
            unit=" cm"
            onChange={(cm) => update({ width: cm / 100 }, 'size')}
            testId="sticker-size"
          />
          <Slider
            label="Stretch"
            value={Math.round(selected.aspect * 100) / 100}
            min={0.1}
            max={4}
            step={0.01}
            unit="×"
            onChange={(aspect) => update({ aspect }, 'stretch')}
          />
          <Slider
            label="Rotation"
            value={Math.round(selected.rotation)}
            min={-180}
            max={180}
            step={1}
            unit="°"
            onChange={(rotation) => update({ rotation }, 'rotate')}
          />
          <Slider
            label="Opacity"
            value={Math.round(selected.opacity * 100)}
            min={0}
            max={100}
            step={1}
            unit="%"
            onChange={(percent) => update({ opacity: percent / 100 }, 'opacity')}
          />

          <StickerColors key={selected.id} editor={editor} decal={selected} image={selectedImage} update={update} onError={onError} />
          {selectedImage?.text && (
            <button
              onClick={() => setLibrary({ mode: 'edit', decalId: selected.id, text: selectedImage.text })}
              className="w-full rounded border border-zinc-700 px-3 py-1.5 text-sm hover:bg-zinc-800"
              data-testid="edit-text"
            >
              Edit text…
            </button>
          )}

          <div>
            <p className="text-xs text-zinc-400">Fit on the car</p>
            <div className="mt-1 grid grid-cols-2 gap-1 rounded-md bg-zinc-900 p-1" role="radiogroup" aria-label="Fit on the car">
              {FITS.map(([key, label]) => (
                <button
                  key={key}
                  role="radio"
                  aria-checked={(selected.fit ?? 'project') === key}
                  onClick={() => update({ fit: key })}
                  data-fit={key}
                  className={`rounded px-1 py-1 text-xs ${
                    (selected.fit ?? 'project') === key ? 'bg-rose-600 text-white' : 'text-zinc-300 hover:bg-zinc-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              {selected.fit === 'wrap'
                ? 'Bends with the surface like real vinyl, so it doesn’t stretch on curves like an engine cover. Across gaps between parts it continues as a projection.'
                : 'Projected straight onto the body, like a slide projector: crosses gaps between parts, but stretches on strong curves.'}
            </p>
          </div>
          <Option
            label="Mirror to other side"
            checked={selected.mirror}
            onChange={(mirror) => update({ mirror })}
            hint={selected.mirror ? 'A twin follows on the other side of the car.' : 'Only on this side of the car.'}
            testId="sticker-mirror"
          />
          {selected.mirror && (
            <Option
              label="Flip picture on the other side"
              checked={Boolean(selected.mirrorFlip)}
              onChange={(mirrorFlip) => update({ mirrorFlip })}
              hint={
                selected.mirrorFlip
                  ? 'The twin is a mirror image: arrows and stripes point the same way on both sides.'
                  : 'The twin reads the right way round, like text. Tick this for arrows and stripes.'
              }
              testId="sticker-mirror-flip"
              indent
            />
          )}
          <Option
            label="Only on this panel"
            checked={Boolean(selected.panelOnly)}
            onChange={(panelOnly) => update({ panelOnly })}
            hint={
              selected.panelOnly
                ? 'Cut off at the edges of the panel under its centre (door, bonnet, bumper…).'
                : 'Can run over onto neighbouring panels.'
            }
            testId="sticker-panel-only"
          />
          <Option label="Flip picture" checked={selected.flip} onChange={(flip) => update({ flip })} />

          <div className="grid grid-cols-4 gap-1 pt-1 text-xs">
            <button onClick={() => editor.moveStickerLayer(selected.id, 1)} className="rounded border border-zinc-700 py-1 hover:bg-zinc-800" title="Bring forward">
              ↑ Up
            </button>
            <button onClick={() => editor.moveStickerLayer(selected.id, -1)} className="rounded border border-zinc-700 py-1 hover:bg-zinc-800" title="Send backward">
              ↓ Down
            </button>
            <button onClick={() => editor.duplicateSticker(selected.id)} className="rounded border border-zinc-700 py-1 hover:bg-zinc-800" title="Duplicate (Ctrl+D)">
              Copy
            </button>
            <button
              onClick={() => editor.removeSticker(selected.id)}
              className="rounded border border-red-500/50 py-1 text-red-300 hover:bg-red-500/10"
              title="Delete (Del)"
              data-testid="sticker-delete"
            >
              Delete
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
