// One colour control, used everywhere a colour is chosen (body, parts,
// stickers, text, shapes):
//   - the colour picker itself,
//   - "Pick from car": click any spot on the car to take its exact colour,
//   - "Your car": every colour the livery already uses (liveryColors.js),
//   - a few basic colours.
// The palette and the picking come from ColorContext, provided by App.

import { createContext, useContext } from 'react'

/** { palette: string[], pickFromCar: () => Promise<string|null>, picking: boolean } */
export const ColorContext = createContext({ palette: [], pickFromCar: null, picking: false })

const BASICS = ['#ffffff', '#111111', '#c8102e', '#1d4ed8', '#facc15', '#15803d', '#f97316', '#a855f7']

function Swatches({ title, colors, value, onChange }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {title && <span className="mr-0.5 text-[11px] text-zinc-500">{title}</span>}
      {colors.map((color) => (
        <button
          key={color}
          type="button"
          onClick={() => onChange(color)}
          title={color.toUpperCase()}
          aria-label={`Use colour ${color}`}
          data-swatch={color}
          className={`h-5 w-5 rounded-full border ${value?.toLowerCase() === color ? 'border-white ring-2 ring-rose-500' : 'border-zinc-600'}`}
          style={{ backgroundColor: color }}
        />
      ))}
    </div>
  )
}

export default function ColorField({ label, value, onChange, testId }) {
  const { palette, pickFromCar } = useContext(ColorContext)

  async function pick() {
    const color = await pickFromCar?.()
    if (color) onChange(color)
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        {label && <span className="w-16 shrink-0 text-xs text-zinc-400">{label}</span>}
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-7 w-10 shrink-0 cursor-pointer rounded border border-zinc-700 bg-transparent"
          aria-label={label ?? 'Colour'}
          data-testid={testId}
        />
        <code className="text-xs text-zinc-400">{value.toUpperCase()}</code>
        {pickFromCar && (
          <button
            type="button"
            onClick={pick}
            className="ml-auto shrink-0 rounded border border-zinc-700 px-2 py-0.5 text-xs hover:bg-zinc-800"
            title="Click a spot on the car to take its exact colour"
            data-testid={testId ? `${testId}-pick` : undefined}
          >
            ⌖ Pick from car
          </button>
        )}
      </div>
      {palette.length > 0 && <Swatches title="Your car" colors={palette} value={value} onChange={onChange} />}
      <Swatches colors={BASICS} value={value} onChange={onChange} />
    </div>
  )
}
