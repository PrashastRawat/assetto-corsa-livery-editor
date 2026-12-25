// The lighting around the car: the garage in three moods
// (three/garageLights.js), or a plain colour. Always at the bottom of the 3D
// view, because light changes how every colour looks.

import { MOODS } from '../three/garageLights.js'

const PLAIN = [
  ['#16181d', 'Dark studio'],
  ['#e5e7eb', 'Light studio'],
  ['#ffffff', 'White'],
  ['#000000', 'Black'],
  ['#1e3a5f', 'Night blue']
]

export default function LightSwitch({ background, onBackground }) {
  return (
    <div className="pointer-events-auto flex items-center gap-1 rounded-md bg-zinc-950/85 p-1" role="radiogroup" aria-label="Lighting">
      {Object.entries(MOODS).map(([key, mood]) => (
        <button
          key={key}
          role="radio"
          aria-checked={background === key}
          onClick={() => onBackground(key)}
          data-background={key}
          title={mood.label}
          className={`flex items-center gap-2 whitespace-nowrap rounded px-2.5 py-1.5 text-sm ${background === key ? 'bg-zinc-700 text-zinc-100' : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100'}`}
        >
          <span className="flex h-3.5 overflow-hidden rounded-sm" aria-hidden>
            {[mood.left, mood.hex, mood.right].map((color, i) => (
              <span key={i} className="w-1.5" style={{ backgroundColor: color }} />
            ))}
          </span>
          <span className="hidden @min-[52rem]:inline">{mood.label}</span>
        </button>
      ))}
      <span className="mx-1 h-5 w-px bg-zinc-700" />
      {PLAIN.map(([color, label]) => (
        <button
          key={color}
          role="radio"
          aria-checked={background === color}
          onClick={() => onBackground(color)}
          title={label}
          aria-label={label}
          data-background={color}
          className={`mx-0.5 h-5 w-5 rounded-full border ${background === color ? 'border-zinc-950 ring-2 ring-accent' : 'border-zinc-600'}`}
          style={{ backgroundColor: color }}
        />
      ))}
    </div>
  )
}
