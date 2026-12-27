// Below the skins, closed until you open it: which model file is shown, facts
// about it, any problems found, and the node tree.

import NodeTree from './NodeTree.jsx'

function Row({ label, value }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="text-zinc-500">{label}</dt>
      <dd className="text-right text-zinc-200">{value}</dd>
    </div>
  )
}

const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`
const n = (x) => x.toLocaleString()

export default function ModelInfo({ loaded, built, skinFiles, car, kn5File, onKn5 }) {
  const { model } = loaded
  // A texture missing from the kn5 is fine if the selected skin provides it
  // (many cars keep their livery textures only in the skin folders).
  const fromSkin = new Set((skinFiles ?? []).map((f) => f.name.toLowerCase()))
  const problems = (built?.textureProblems ?? []).filter((p) => !fromSkin.has(p.texture.toLowerCase()))
  return (
    <details className="border-t border-zinc-800 p-4 text-xs" data-testid="model-info">
      <summary className="cursor-pointer text-sm text-zinc-400 hover:text-zinc-100">Car file details</summary>
      {car.kn5Files.length > 1 && (
        <label className="mt-3 block text-zinc-400">
          Model file to show
          <select
            value={kn5File ?? ''}
            onChange={(e) => onKn5(e.target.value)}
            className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-sm text-zinc-200"
            data-testid="kn5-select"
          >
            {car.kn5Files.map((f) => (
              <option key={f.file} value={f.file}>
                {f.file} ({mb(f.sizeBytes)}){f.file === car.defaultKn5 ? ' – main model' : ''}
              </option>
            ))}
          </select>
        </label>
      )}
      <dl className="mt-3 space-y-1">
        <Row label="File" value={loaded.kn5File} />
        <Row label="Size" value={mb(loaded.fileSizeBytes)} />
        <Row label="kn5 version" value={model.version} />
        <Row label="Parsed in" value={`${loaded.parseMs} ms`} />
        <Row label="Textures" value={n(model.textures.length)} />
        <Row label="Materials" value={n(model.materials.length)} />
        {built && (
          <>
            <Row label="Meshes (shown)" value={`${n(built.stats.meshes)} (${n(built.stats.visibleMeshes)})`} />
            <Row label="Triangles" value={n(built.stats.triangles)} />
          </>
        )}
      </dl>

      {problems.length > 0 && (
        <details className="mt-4 rounded bg-amber-500/10 px-2 py-1.5 text-amber-100">
          <summary className="cursor-pointer">
            {problems.length} texture{problems.length === 1 ? '' : 's'} can’t be shown
          </summary>
          <ul className="mt-1 space-y-0.5 text-amber-200/80">
            {problems.map((p) => (
              <li key={p.texture}>
                {p.texture}: {p.reason}
              </li>
            ))}
          </ul>
        </details>
      )}

      {model.warnings.length > 0 && (
        <ul className="mt-4 space-y-1 text-amber-200">
          {model.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}

      <details className="mt-4">
        <summary className="cursor-pointer text-sm text-zinc-300">Node tree</summary>
        <div className="mt-2 max-h-80 overflow-auto">
          <NodeTree root={model.root} />
        </div>
      </details>
    </details>
  )
}
