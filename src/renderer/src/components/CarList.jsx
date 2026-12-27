// Left sidebar: a search box and the list of installed cars, each with a
// small picture and a ★ to keep it in Favourites (and on the start screen).

import { Star } from 'lucide-react'
import { memo, useMemo, useState } from 'react'
import CarThumb from './CarThumb.jsx'

const folders = (n) => (n === 1 ? '1 folder' : `${n} folders`)

export default memo(function CarList({
  cars,
  status,
  hiddenWithoutModel,
  unreachable = 0,
  selectedCarId,
  onSelect,
  favourites = [],
  onToggleFavourite
}) {
  const [query, setQuery] = useState('')
  const [onlyFavourites, setOnlyFavourites] = useState(false)

  // Re-filter only when the list or the search text changes (useMemo caches it).
  const visibleCars = useMemo(() => {
    const q = query.trim().toLowerCase()
    return cars.filter(
      (car) =>
        (!onlyFavourites || favourites.includes(car.id)) &&
        (!q || `${car.name} ${car.brand} ${car.id}`.toLowerCase().includes(q))
    )
  }, [cars, query, onlyFavourites, favourites])

  return (
    <aside className="flex w-72 shrink-0 flex-col border-r border-zinc-800 bg-zinc-900">
      <div className="flex gap-2 border-b border-zinc-800 p-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Search ${cars.length} cars…`}
          className="min-w-0 flex-1 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-sm outline-none placeholder:text-zinc-500 focus:border-accent"
        />
        <button
          onClick={() => setOnlyFavourites((on) => !on)}
          aria-pressed={onlyFavourites}
          title={onlyFavourites ? 'Show all cars' : 'Show only your favourite cars'}
          data-testid="only-favourites"
          className={`flex shrink-0 items-center gap-1 rounded-md border px-2.5 text-sm ${
            onlyFavourites ? 'border-amber-400 bg-amber-400/10 text-amber-300' : 'border-zinc-700 text-zinc-400 hover:text-zinc-100'
          }`}
        >
          <Star size={14} className="fill-current" aria-hidden /> {favourites.length}
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto" data-testid="car-list">
        {status === 'loading' && <p className="p-4 text-sm text-zinc-400">Reading cars…</p>}
        {status === 'error' && <p className="p-4 text-sm text-zinc-400">The car list couldn’t be read.</p>}

        {status === 'ready' && visibleCars.length === 0 && (
          <p className="p-4 text-sm text-zinc-400">
            {onlyFavourites && favourites.length === 0
              ? 'No favourites yet. Click the ★ next to a car to add it.'
              : `No ${onlyFavourites ? 'favourite ' : ''}cars match “${query}”.`}
          </p>
        )}

        <ul>
          {visibleCars.map((car) => {
            const selected = car.id === selectedCarId
            const favourite = favourites.includes(car.id)
            return (
              <li key={car.id} className="group relative">
                <button
                  onClick={() => onSelect(car.id)}
                  data-car-id={car.id}
                  className={`flex w-full items-center gap-3 py-2 pl-3 pr-9 text-left ${
                    selected
                      ? 'bg-zinc-700'
                      : 'hover:bg-zinc-800'
                  }`}
                >
                  <CarThumb carId={car.id} label={car.brand || car.name} className="h-10 w-[4.5rem] shrink-0 rounded" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm">{car.name}</span>
                    <span className="block truncate text-xs text-zinc-400">
                      {car.brand ? `${car.brand} · ` : ''}
                      {car.id}
                    </span>
                  </span>
                </button>
                <button
                  onClick={() => onToggleFavourite(car.id)}
                  aria-pressed={favourite}
                  aria-label={favourite ? `Remove ${car.name} from favourites` : `Add ${car.name} to favourites`}
                  title={favourite ? 'Remove from favourites' : 'Add to favourites'}
                  data-favourite={car.id}
                  className={`absolute right-2 top-1/2 -translate-y-1/2 rounded px-1.5 py-0.5 text-base ${
                    favourite ? 'text-amber-400' : 'text-zinc-600 opacity-0 hover:text-zinc-200 focus-visible:opacity-100 group-hover:opacity-100'
                  }`}
                >
                  <Star size={16} className={favourite ? 'fill-current' : ''} />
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
              title="These car folders are junctions (links) to a folder that can't be reached right now, for example on an external drive that isn't plugged in. Connect it, then click Game folder… and pick the same folder to read the cars again."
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
})
