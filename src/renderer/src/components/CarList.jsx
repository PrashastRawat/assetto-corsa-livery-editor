// Left sidebar: a search box and the list of installed cars.

import { useMemo, useState } from 'react'

const folders = (n) => (n === 1 ? '1 folder' : `${n} folders`)

export default function CarList({ cars, status, hiddenWithoutModel, unreachable = 0, selectedCarId, onSelect }) {
  const [query, setQuery] = useState('')

  // Re-filter only when the list or the search text changes (useMemo caches it).
  const visibleCars = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return cars
    return cars.filter((car) =>
      `${car.name} ${car.brand} ${car.id}`.toLowerCase().includes(q)
    )
  }, [cars, query])

  return (
    <aside className="flex w-72 shrink-0 flex-col border-r border-zinc-800 bg-zinc-950/60">
      <div className="border-b border-zinc-800 p-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Search ${cars.length} cars…`}
          className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-sm outline-none placeholder:text-zinc-500 focus:border-rose-500"
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto" data-testid="car-list">
        {status === 'loading' && <p className="p-4 text-sm text-zinc-400">Reading cars…</p>}
        {status === 'error' && <p className="p-4 text-sm text-zinc-400">The car list couldn’t be read.</p>}

        {status === 'ready' && visibleCars.length === 0 && (
          <p className="p-4 text-sm text-zinc-400">No cars match “{query}”.</p>
        )}

        <ul>
          {visibleCars.map((car) => {
            const selected = car.id === selectedCarId
            return (
              <li key={car.id}>
                <button
                  onClick={() => onSelect(car.id)}
                  data-car-id={car.id}
                  className={`block w-full border-l-2 px-3 py-2 text-left ${
                    selected
                      ? 'border-rose-500 bg-zinc-800/80'
                      : 'border-transparent hover:bg-zinc-900'
                  }`}
                >
                  <span className="block truncate text-sm">{car.name}</span>
                  <span className="block truncate text-xs text-zinc-500">
                    {car.brand ? `${car.brand} · ` : ''}
                    {car.id}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>

      {status === 'ready' && (hiddenWithoutModel > 0 || unreachable > 0) && (
        <div className="space-y-1 border-t border-zinc-800 px-3 py-2 text-xs" data-testid="car-list-notes">
          {unreachable > 0 && (
            <p
              className="text-amber-200"
              title="These car folders are junctions (links) to a folder that can't be reached right now, for example on an external drive that isn't plugged in. Connect it, then click Change… and pick the same folder to read the cars again."
            >
              {folders(unreachable)} on a drive that isn’t connected {unreachable === 1 ? 'is' : 'are'} hidden.
            </p>
          )}
          {hiddenWithoutModel > 0 && (
            <p
              className="text-zinc-500"
              title="These folders contain no .kn5 model (for example DLC placeholders Steam installs for cars you don't own)."
            >
              {folders(hiddenWithoutModel)} without a 3D model {hiddenWithoutModel === 1 ? 'is' : 'are'} hidden.
            </p>
          )}
        </div>
      )}
    </aside>
  )
}
