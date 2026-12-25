// The "Paint" tab: pick a part of the car (body, rims, calipers, carbon),
// then its colour, finish, and which materials belong to it. Like the paint
// shop of a racing game: one part at a time, and painting the rims never
// touches the tyres or the body.

import { Crosshair } from 'lucide-react'
import { useContext, useState } from 'react'
import { FINISHES } from '../three/finishes.js'
import { layerOf, PARTS } from '../three/paintParts.js'
import ColorField, { ColorContext } from './ColorField.jsx'

const LAYERS = [{ id: 'body', label: 'Body' }, ...PARTS]
const labelOf = (id) => LAYERS.find((layer) => layer.id === id)?.label ?? id

function Heading({ children }) {
  return <h3 className="text-sm font-semibold text-zinc-100">{children}</h3>
}

function FinishPicker({ value, onChange, supported }) {
  return (
    <section>
      <Heading>Finish</Heading>
      <div className="mt-2 grid grid-cols-4 gap-1 rounded-md bg-zinc-950 p-1" role="radiogroup" aria-label="Finish">
        {Object.entries(FINISHES).map(([key, { label }]) => (
          <button
            key={key}
            role="radio"
            aria-checked={value === key}
            onClick={() => onChange(key)}
            data-finish={key}
            className={`rounded px-1 py-1 text-xs ${value === key ? 'bg-accent text-ink' : 'text-zinc-300 hover:bg-zinc-800'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {!supported && value !== 'original' && (
        <p className="mt-2 text-xs text-amber-200">
          These materials have no finish texture, so the finish shows here but can’t be saved in the skin.
        </p>
      )}
    </section>
  )
}

/**
 * Every material of the car, ticked if it's in `layer`. A material belongs
 * to one layer at most; the tag says where the others are.
 */
function MaterialList({ title, layer, materials, edit, onToggle, open, hint }) {
  const [filter, setFilter] = useState('')
  const ids = layer === 'body' ? edit.bodyIds : edit.parts[layer].materialIds
  const shown = filter ? materials.filter((m) => m.name.toLowerCase().includes(filter.toLowerCase())) : materials
  return (
    <details open={open} data-testid="material-list">
      <summary className="cursor-pointer text-sm text-zinc-300">
        {title} ({ids.length} of {materials.length} selected)
      </summary>
      {hint && <p className="mt-1 text-xs text-zinc-500">{hint}</p>}
      {materials.length > 12 && (
        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Find a material…"
          className="mt-2 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs"
        />
      )}
      <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto pr-1">
        {shown.map((m) => {
          const owner = layerOf(edit, m.id)
          return (
            <li key={m.id}>
              <label className="flex items-start gap-2 text-xs" title={`Shader: ${m.shader}`}>
                <input type="checkbox" className="mt-0.5" checked={ids.includes(m.id)} onChange={() => onToggle(layer, m.id)} data-material={m.name} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-zinc-200">{m.name}</span>
                  <span className="block truncate text-zinc-500">
                    {m.meshCount} mesh{m.meshCount === 1 ? '' : 'es'}
                    {m.diffuseTexture ? ` · ${m.diffuseTexture}` : ' · no texture'}
                  </span>
                </span>
                {owner && owner !== layer && (
                  <span className="shrink-0 rounded bg-zinc-800 px-1 text-[11px] text-zinc-400">{labelOf(owner)}</span>
                )}
              </label>
            </li>
          )
        })}
      </ul>
    </details>
  )
}

function BodyPanel({ editor, materials }) {
  const { paint, finish, bodyIds } = editor.edit
  const setColor = (color) => editor.setPaint({ ...paint, color, enabled: true })
  const supported = materials.some((m) => bodyIds.includes(m.id) && m.hasFinishTexture)
  return (
    <>
      <section className="space-y-3">
        <Heading>Body colour</Heading>
        {/* onChange fires continuously while you drag in the colour picker,
            so the car updates live (and it's one undo step). */}
        <ColorField label="Colour" value={paint.color} onChange={setColor} testId="body-color" />
        <label className="flex items-center gap-2 text-sm text-zinc-300">
          <input type="checkbox" checked={paint.keepTexture} onChange={(e) => editor.setPaint({ ...paint, keepTexture: e.target.checked })} />
          Keep livery texture (tint it)
        </label>
        <button
          onClick={() => editor.setPaint({ ...paint, enabled: false })}
          disabled={!paint.enabled}
          className="w-full rounded border border-zinc-700 px-3 py-1.5 text-sm hover:bg-zinc-800 disabled:opacity-40"
        >
          Show original paint
        </button>
      </section>

      <FinishPicker value={finish} onChange={editor.setFinish} supported={supported} />

      <section>
        {bodyIds.length === 0 && (
          <p className="mb-2 rounded bg-amber-500/10 px-2 py-1.5 text-xs text-amber-200">
            No paint material was recognised on this car. Tick the body materials below.
          </p>
        )}
        <MaterialList
          title="Paint materials"
          layer="body"
          materials={materials}
          edit={editor.edit}
          onToggle={editor.toggleLayerMaterial}
          open={bodyIds.length === 0}
          hint="Colour and finish go on these materials. Stickers can also go on other parts that use the same livery image, like carbon panels (never on wheels)."
        />
      </section>
    </>
  )
}

function PartPanel({ editor, materials, part }) {
  const settings = editor.edit.parts[part.id]
  const name = part.label.toLowerCase()
  const count = settings.materialIds.length
  const set = (changes, kind) => editor.setPart(part.id, changes, kind ? `${kind}:${part.id}` : undefined)
  const supported = materials.some((m) => settings.materialIds.includes(m.id) && m.hasFinishTexture)
  const { pickFromCar, picking } = useContext(ColorContext)
  /** Click a part on the car: it joins (or, clicked again, leaves) this part. */
  async function pickPart() {
    const id = await pickFromCar?.('material')
    if (id != null) editor.toggleLayerMaterial(part.id, id)
  }
  return (
    <>
      <section className="space-y-3" data-testid="part-panel">
        <Heading>{part.label} colour</Heading>
        {count === 0 ? (
          <p className="rounded bg-amber-500/10 px-2 py-1.5 text-xs text-amber-200" data-testid="part-missing">
            No {name} were recognised on this car. Tick their materials below.
          </p>
        ) : (
          <p className="text-xs text-zinc-500">
            Paints only the {name} ({count} material{count === 1 ? '' : 's'}), never the tyres or the body.
          </p>
        )}
        <ColorField label="Colour" value={settings.color} onChange={(color) => set({ color, enabled: true }, 'part-color')} testId="part-color" />
        {'darkness' in settings ? (
          <label className="block text-xs text-zinc-400">
            <span className="flex justify-between">
              <span>Darkness</span>
              <span className="text-zinc-200">{Math.round(settings.darkness * 100)} %</span>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(settings.darkness * 100)}
              onChange={(e) => set({ darkness: Number(e.target.value) / 100, enabled: true }, 'part-darkness')}
              className="mt-1 w-full accent-accent"
              data-testid="part-darkness"
            />
            <span className="text-zinc-500">
              {part.id === 'lights' ? '0 % is the original cover, 100 % is fully smoked.' : '0 % is clear glass, 100 % is blacked out.'}
            </span>
          </label>
        ) : (
        <label className="flex items-start gap-2 text-sm text-zinc-300">
          <input type="checkbox" className="mt-1" checked={settings.keepTexture} onChange={(e) => set({ keepTexture: e.target.checked })} data-testid="part-keep" />
          <span>
            Keep details
            <span className="block text-xs text-zinc-500">
              {settings.keepTexture ? 'The original’s light and shade stay: spokes, edges, shadows.' : 'One flat colour everywhere.'}
            </span>
          </span>
        </label>
        )}
        <button
          onClick={() => set({ enabled: false, finish: 'original' })}
          disabled={!settings.enabled && settings.finish === 'original'}
          className="w-full rounded border border-zinc-700 px-3 py-1.5 text-sm hover:bg-zinc-800 disabled:opacity-40"
          data-testid="part-original"
        >
          Original {name}
        </button>
      </section>

      {!('darkness' in settings) && <FinishPicker value={settings.finish} onChange={(finish) => set({ finish })} supported={supported} />}

      <button
        onClick={pickPart}
        className={`flex w-full items-center justify-center gap-2 rounded px-3 py-1.5 text-sm ${picking ? 'bg-accent text-ink' : 'bg-zinc-800 hover:bg-zinc-700'}`}
        data-testid="pick-part"
      >
        <Crosshair size={16} aria-hidden />
        {picking ? 'Click a part on the car… (Esc to cancel)' : 'Click a part on the car'}
      </button>
      <p className="-mt-3 text-[11px] text-zinc-500">
        Gives that whole 3D part this colour. Parts that share one material change together. Click it again to take it out.
      </p>

      <section>
        <MaterialList
          title={`${part.label} materials`}
          layer={part.id}
          materials={materials}
          edit={editor.edit}
          onToggle={editor.toggleLayerMaterial}
          open={count === 0}
          hint={`Ticking a material moves it here from wherever it was (a material has one colour). Wheels and brakes never get stickers.`}
        />
      </section>
    </>
  )
}

export default function PaintPanel({ editor, materials, onFocusPart }) {
  const [layer, setLayer] = useState('body')
  const { edit } = editor
  // A small dot in each button: that part's colour, if it's painted.
  const dotOf = (id) => (id === 'body' ? (edit.paint.enabled ? edit.paint.color : null) : edit.parts[id].enabled ? edit.parts[id].color : null)
  const part = PARTS.find((p) => p.id === layer)

  return (
    <div className="space-y-5 p-4" data-testid="paint-panel">
      <div className="grid grid-cols-3 gap-1 rounded-md bg-zinc-950 p-1" role="tablist" aria-label="Part of the car">
        {LAYERS.map(({ id, label }) => (
          <button
            key={id}
            role="tab"
            aria-selected={layer === id}
            onClick={() => {
              setLayer(id)
              onFocusPart?.(id) // the camera glides to that part
            }}
            data-layer={id}
            className={`flex items-center justify-center gap-1 rounded px-1 py-2 text-xs ${
              layer === id ? 'bg-accent text-ink' : 'text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            {dotOf(id) && <span className="h-2 w-2 shrink-0 rounded-full border border-white/40" style={{ backgroundColor: dotOf(id) }} />}
            {label}
          </button>
        ))}
      </div>
      {part ? <PartPanel key={part.id} editor={editor} materials={materials} part={part} /> : <BodyPanel editor={editor} materials={materials} />}
    </div>
  )
}
