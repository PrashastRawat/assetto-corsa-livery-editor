// Photo mode: a bar over the 3D view with camera angles, backgrounds and
// "Save photo (4K)". The photo itself is made by three/photo.js.

import { ANGLES } from '../three/photo.js'

export const BACKGROUNDS = [
  ['#16181d', 'Dark studio'],
  ['#e5e7eb', 'Light studio'],
  ['#ffffff', 'White'],
  ['#000000', 'Black'],
  ['#1e3a5f', 'Night blue']
]

export default function PhotoPanel({ background, onBackground, onAngle, onSave, onCard, saving, onClose }) {
  const button = 'rounded px-2.5 py-1 text-xs hover:bg-zinc-800'
  return (
    <div className="pointer-events-auto flex flex-wrap items-center gap-3 rounded-md bg-zinc-950/85 px-3 py-2 backdrop-blur" data-testid="photo-panel">
      <div className="flex items-center gap-1">
        <span className="mr-1 text-xs text-zinc-400">Angle</span>
        {Object.entries(ANGLES).map(([name, { label }]) => (
          <button key={name} onClick={() => onAngle(name)} className={button} data-angle={name}>
            {label}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-1.5">
        <span className="mr-1 text-xs text-zinc-400">Background</span>
        {BACKGROUNDS.map(([color, label]) => (
          <button
            key={color}
            onClick={() => onBackground(color)}
            title={label}
            aria-label={label}
            className={`h-5 w-5 rounded-full border ${background === color ? 'border-white ring-2 ring-rose-500' : 'border-zinc-600'}`}
            style={{ backgroundColor: color }}
            data-background={color}
          />
        ))}
      </div>
      <button
        onClick={onSave}
        disabled={saving}
        className="rounded bg-rose-600 px-3 py-1 text-sm font-medium text-white hover:bg-rose-500 disabled:opacity-40"
        data-testid="photo-save"
      >
        {saving ? 'Saving…' : 'Save photo (4K)…'}
      </button>
      <button
        onClick={onCard}
        disabled={saving}
        className="rounded border border-zinc-600 px-3 py-1 text-sm text-zinc-100 hover:bg-zinc-800 disabled:opacity-40"
        title="A picture to share: the car, its name and its colours"
        data-testid="photo-card"
      >
        🪪 Livery card…
      </button>
      <button onClick={onClose} className={button} data-testid="photo-close">
        Done
      </button>
    </div>
  )
}
