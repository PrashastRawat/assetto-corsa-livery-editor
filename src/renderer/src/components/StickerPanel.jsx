// The "Stickers" tab: add pictures, list them as layers, and adjust the
// selected one (size, rotation, opacity, mirror to the other side, keep it
// on one panel, flip).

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

export default function StickerPanel({ editor, onError }) {
  const { decals } = editor.edit
  const selected = decals.find((d) => d.id === editor.selectedDecalId)
  const placingImage = editor.placingImageId ? editor.images.get(editor.placingImageId) : null
  const update = (changes, kind) => editor.updateSticker(selected.id, changes, `${kind}:${selected.id}`)

  async function add() {
    try {
      await editor.addSticker()
    } catch (err) {
      onError(err.message)
    }
  }

  return (
    <div className="space-y-4 p-4" data-testid="sticker-panel">
      <button
        onClick={add}
        className="w-full rounded bg-rose-600 px-3 py-2 text-sm font-medium text-white hover:bg-rose-500"
        data-testid="add-sticker"
      >
        + Add sticker…
      </button>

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
          Any picture can be a sticker: logos, numbers, photos. Stickers go on the paint and are saved into the skin.
        </p>
      )}

      {decals.length > 0 && (
        <ul className="space-y-1" data-testid="sticker-list">
          {/* Listed top layer first, like most editors. */}
          {[...decals].reverse().map((decal) => {
            const image = editor.images.get(decal.imageId)
            const isSelected = decal.id === editor.selectedDecalId
            return (
              <li key={decal.id}>
                <button
                  onClick={() => editor.selectSticker(decal.id)}
                  data-sticker-id={decal.id}
                  className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left ${
                    isSelected ? 'bg-zinc-800 ring-1 ring-rose-500' : 'hover:bg-zinc-900'
                  }`}
                >
                  {image ? (
                    <img src={image.url} alt="" className="h-8 w-8 shrink-0 rounded bg-zinc-700 object-contain" />
                  ) : (
                    <span className="h-8 w-8 shrink-0 rounded bg-zinc-700" />
                  )}
                  <span className="min-w-0 flex-1 truncate text-sm">{decal.name}</span>
                  {decal.mirror && <span className="text-xs text-zinc-500" title="On both sides">⇋</span>}
                </button>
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
