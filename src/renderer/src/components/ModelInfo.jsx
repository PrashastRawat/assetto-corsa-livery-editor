// Right panel, bottom: facts about the loaded kn5 file, any problems found,
// and the node tree.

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

export default function ModelInfo({ loaded, built }) {
  const { model } = loaded
  return (
    <section className="p-4 text-xs" data-testid="model-info">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-400">Model</h2>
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

      {built?.textureProblems.length > 0 && (
        <details className="mt-4 rounded bg-amber-500/10 px-2 py-1.5 text-amber-100">
          <summary className="cursor-pointer">
            {built.textureProblems.length} texture{built.textureProblems.length === 1 ? '' : 's'} can’t be shown
          </summary>
          <ul className="mt-1 space-y-0.5 text-amber-200/80">
            {built.textureProblems.map((p) => (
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
            <li key={w}>⚠ {w}</li>
          ))}
        </ul>
      )}

      <details className="mt-4">
        <summary className="cursor-pointer text-sm text-zinc-300">Node tree</summary>
        <div className="mt-2 max-h-80 overflow-auto">
          <NodeTree root={model.root} />
        </div>
      </details>
    </section>
  )
}
