// The middle of the window before a car is open: the cars you opened last
// and your favourites as big pictures, one click to open. The first time,
// when there are none yet, a few cars to start with, and "Random car".

import { Dices } from 'lucide-react'
import { useMemo } from 'react'
import CarThumb from './CarThumb.jsx'

function CarCard({ car, big, onSelect }) {
  return (
    <button
      onClick={() => onSelect(car.id)}
      data-start-car={car.id}
      className={`group relative overflow-hidden rounded-lg bg-zinc-900 text-left ${big ? 'col-span-2 row-span-2' : ''}`}
    >
      <CarThumb carId={car.id} label={car.brand || car.name} className="aspect-video h-full w-full transition duration-500 ease-out group-hover:scale-105" />
      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent px-4 pb-3 pt-10">
        <span className={`block truncate text-zinc-100 ${big ? 'font-wide text-2xl' : 'text-sm font-semibold'}`}>{car.name}</span>
        <span className="block truncate text-xs text-zinc-300">{car.brand || car.id}</span>
      </span>
    </button>
  )
}

function Row({ title, cars, onSelect }) {
  if (cars.length === 0) return null
  return (
    <section className="space-y-3">
      <h2 className="text-base font-semibold text-zinc-100">{title}</h2>
      <div className="grid grid-cols-2 gap-3 @min-[52rem]:grid-cols-4">
        {cars.map((car, i) => (
          <CarCard key={car.id} car={car} big={i === 0 && cars.length >= 5} onSelect={onSelect} />
        ))}
      </div>
    </section>
  )
}

const shuffled = (list) => {
  const copy = [...list]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

export default function StartScreen({ cars, recent, favourites, onSelect }) {
  const byId = useMemo(() => new Map(cars.map((car) => [car.id, car])), [cars])
  const pick = (ids) => ids.map((id) => byId.get(id)).filter(Boolean)
  const recentCars = pick(recent)
  const favouriteCars = pick(favourites)
  // Shuffled once per car list, not on every redraw.
  const ideas = useMemo(() => shuffled(cars).slice(0, 5), [cars])

  if (cars.length === 0) {
    return <div className="flex h-full items-center justify-center text-zinc-500">Pick a car on the left.</div>
  }

  const randomCar = () => onSelect(cars[Math.floor(Math.random() * cars.length)].id)

  return (
    <div className="h-full overflow-y-auto" data-testid="start-screen">
      <div className="mx-auto max-w-7xl space-y-10 p-10">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-wide text-4xl">
              {recentCars.length ? 'Welcome back' : 'Which car shall we paint?'}
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              Click a car to open it, or search all {cars.length} on the left. Click the star in the list to keep a car here.
            </p>
          </div>
          <button
            onClick={randomCar}
            data-testid="random-car"
            className="flex items-center gap-2 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-ink shadow hover:brightness-110"
          >
            <Dices size={18} aria-hidden /> Random car
          </button>
        </header>

        <Row title="Opened lately" cars={recentCars} onSelect={onSelect} />
        <Row title="Favourites" cars={favouriteCars} onSelect={onSelect} />
        {recentCars.length === 0 && favouriteCars.length === 0 && <Row title="A few to start with" cars={ideas} onSelect={onSelect} />}
      </div>
    </div>
  )
}
