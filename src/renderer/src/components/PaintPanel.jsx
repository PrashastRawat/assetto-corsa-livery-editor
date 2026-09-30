// Right panel, top: the body colour picker and the list of "paint" materials.

const SWATCHES = ['#c8102e', '#f4f4f5', '#18181b', '#1d4ed8', '#facc15', '#15803d', '#f97316', '#71717a']

export default function PaintPanel({ materials, bodyMaterialIds, onToggleBodyMaterial, paint, onPaintChange }) {
  const setColor = (color) => onPaintChange({ ...paint, color, enabled: true })

  return (
    <section className="border-b border-zinc-800 p-4" data-testid="paint-panel">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-400">Body colour</h2>

      <div className="mt-3 flex items-center gap-3">
        {/* The browser's own colour picker. onChange fires continuously while
            you drag, so the car updates live. */}
        <input
          type="color"
          value={paint.color}
          onChange={(e) => setColor(e.target.value)}
          className="h-10 w-14 cursor-pointer rounded border border-zinc-700 bg-transparent"
          aria-label="Body colour"
          data-testid="body-color"
        />
        <code className="text-sm text-zinc-300">{paint.color.toUpperCase()}</code>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {SWATCHES.map((c) => (
          <button
            key={c}
            onClick={() => setColor(c)}
            title={c}
            aria-label={`Use colour ${c}`}
            className={`h-6 w-6 rounded-full border ${
              paint.enabled && paint.color === c ? 'border-white ring-2 ring-rose-500' : 'border-zinc-600'
            }`}
            style={{ backgroundColor: c }}
          />
        ))}
      </div>

      <label className="mt-4 flex items-center gap-2 text-sm text-zinc-300">
        <input
          type="checkbox"
          checked={paint.keepTexture}
          onChange={(e) => onPaintChange({ ...paint, keepTexture: e.target.checked })}
        />
        Keep livery texture (tint it)
      </label>

      <button
        onClick={() => onPaintChange({ ...paint, enabled: false })}
        disabled={!paint.enabled}
        className="mt-3 w-full rounded border border-zinc-700 px-3 py-1.5 text-sm hover:bg-zinc-800 disabled:opacity-40"
      >
        Show original paint
      </button>

      {bodyMaterialIds.size === 0 && (
        <p className="mt-3 rounded bg-amber-500/10 px-2 py-1.5 text-xs text-amber-200">
          No paint material was recognised on this car. Tick the body materials below.
        </p>
      )}

      <details className="mt-4" open={bodyMaterialIds.size === 0}>
        <summary className="cursor-pointer text-sm text-zinc-300">
          Paint materials ({bodyMaterialIds.size} of {materials.length} selected)
        </summary>
        <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto pr-1">
          {materials.map((m) => (
            <li key={m.id}>
              <label className="flex items-start gap-2 text-xs" title={`Shader: ${m.shader}`}>
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={bodyMaterialIds.has(m.id)}
                  onChange={() => onToggleBodyMaterial(m.id)}
                />
                <span className="min-w-0">
                  <span className="block truncate text-zinc-200">{m.name}</span>
                  <span className="block truncate text-zinc-500">
                    {m.meshCount} mesh{m.meshCount === 1 ? '' : 'es'}
                    {m.diffuseTexture ? ` · ${m.diffuseTexture}` : ''}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </details>
    </section>
  )
}
