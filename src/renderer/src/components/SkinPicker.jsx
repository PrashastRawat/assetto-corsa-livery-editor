// Right panel, top: the car's skins, each with its livery icon. The skin
// being loaded shows "Loading…"; skins made by EDITRace get a badge.

import { useEffect, useMemo } from 'react'

export default function SkinPicker({ skins, status, selectedSkinId, loadingSkinId, onSelect, error, problems }) {
  // Icons arrive as bytes; the page can only show them through a URL. A
  // "blob URL" points at bytes in memory. We free them when the list changes.
  const iconUrls = useMemo(
    () =>
      new Map(
        skins
          .filter((s) => s.icon)
          .map((s) => [s.id, URL.createObjectURL(new Blob([s.icon], { type: 'image/png' }))])
      ),
    [skins]
  )
  useEffect(() => () => iconUrls.forEach((url) => URL.revokeObjectURL(url)), [iconUrls])

  return (
    <section className="border-b border-zinc-800 p-4" data-testid="skin-picker">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-400">
        Skin {skins.length > 0 && <span className="font-normal normal-case text-zinc-500">({skins.length})</span>}
      </h2>

      {status === 'loading' && <p className="mt-2 text-sm text-zinc-400">Reading skins…</p>}
      {status === 'ready' && skins.length === 0 && (
        <p className="mt-2 text-sm text-zinc-400">This car has no skins yet. You can save one below.</p>
      )}
      {error && <p className="mt-2 rounded bg-red-500/10 px-2 py-1 text-xs text-red-200">{error}</p>}

      <ul className="mt-2 max-h-52 space-y-0.5 overflow-y-auto pr-1">
        {skins.map((skin) => {
          const selected = skin.id === selectedSkinId
          const detail = [skin.number && skin.number !== '0' ? `#${skin.number}` : '', skin.driver]
            .filter(Boolean)
            .join(' · ')
          return (
            <li key={skin.id}>
              <button
                onClick={() => onSelect(skin.id)}
                data-skin-id={skin.id}
                className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left ${
                  selected ? 'bg-zinc-800 ring-1 ring-rose-500' : 'hover:bg-zinc-900'
                }`}
              >
                {iconUrls.has(skin.id) ? (
                  <img src={iconUrls.get(skin.id)} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover" />
                ) : (
                  <span className="h-7 w-7 shrink-0 rounded-full bg-zinc-700" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{skin.name}</span>
                  <span className="block truncate text-xs text-zinc-500">{detail || skin.id}</span>
                </span>
                {skin.id === loadingSkinId && (
                  <span className="shrink-0 animate-pulse text-[10px] text-zinc-400" data-testid="skin-loading">Loading…</span>
                )}
                {skin.editable && (
                  <span className="shrink-0 rounded bg-rose-500/15 px-1.5 text-[10px] font-medium text-rose-300" title="Made with EDITRace: open it to keep editing">
                    EDITRace
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ul>

      {problems.length > 0 && (
        <p className="mt-2 text-xs text-amber-200" title={problems.map((p) => `${p.texture}: ${p.reason}`).join('\n')}>
          {problems.length} texture{problems.length === 1 ? '' : 's'} of this skin can’t be shown.
        </p>
      )}
    </section>
  )
}
