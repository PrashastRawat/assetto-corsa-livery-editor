// One colour control, used everywhere a colour is chosen (body, parts,
// stickers, text, shapes, designs):
//   - the colour picker itself,
//   - "Pick from car": click any spot on the car to take its exact colour,
//   - "Your car": every colour the livery already uses (liveryColors.js),
//   - a few basic colours,
//   - "More colours": hue / saturation / brightness bars and preset palettes,
//     like the paint shop of a racing game.
// The palette and the picking come from ColorContext, provided by App.

import { ChevronDown, ChevronUp, Pipette } from 'lucide-react'
import { createContext, useContext, useEffect, useState } from 'react'
import { COLOUR_PRESETS, hexToHsv, hsvToHex, matchingColours } from '../liveryColors.js'

/** { palette: string[], pickFromCar: () => Promise<string|null>, picking: boolean } */
export const ColorContext = createContext({ palette: [], pickFromCar: null, picking: false })

const BASICS = ['#ffffff', '#111111', '#c8102e', '#1d4ed8', '#facc15', '#15803d', '#f97316', '#a855f7']

function Swatches({ title, colors, value, onChange }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {title && <span className="mr-0.5 w-14 text-[11px] text-zinc-500">{title}</span>}
      {colors.map((color) => (
        <button
          key={color}
          type="button"
          onClick={() => onChange(color)}
          title={color.toUpperCase()}
          aria-label={`Use colour ${color}`}
          data-swatch={color}
          className={`h-5 w-5 rounded-full border ${value?.toLowerCase() === color ? 'border-white ring-2 ring-accent' : 'border-zinc-600'}`}
          style={{ backgroundColor: color }}
        />
      ))}
    </div>
  )
}

/** A colour bar: a slider whose track shows the colours it goes through (style: .color-bar in index.css). */
function Bar({ label, value, max, background, onChange, testId }) {
  return (
    <label className="flex items-center gap-2 text-[11px] text-zinc-500">
      <span className="w-14 shrink-0">{label}</span>
      <input
        type="range"
        min={0}
        max={max}
        value={Math.round(value)}
        onChange={(e) => onChange(Number(e.target.value))}
        className="color-bar min-w-0 flex-1"
        style={{ background }}
        data-testid={testId}
      />
    </label>
  )
}

/** Hue, saturation and brightness bars, plus the preset palettes. */
function MoreColours({ value, onChange, testId }) {
  const hsv = hexToHsv(value)
  // A grey has no hue of its own: remember the last one, so the bar doesn't jump.
  const [hue, setHue] = useState(hsv.h)
  useEffect(() => {
    if (hsv.s > 0.02 && hsv.v > 0.02) setHue(hsv.h)
  }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  const set = (changes) => onChange(hsvToHex({ h: hue, s: hsv.s, v: hsv.v, ...changes }))
  const rainbow = [0, 60, 120, 180, 240, 300, 360].map((h) => hsvToHex({ h, s: 1, v: 1 })).join(', ')
  const id = (name) => (testId ? `${testId}-${name}` : undefined)

  return (
    <div className="space-y-1.5 rounded-md bg-zinc-900 p-2" data-testid={id('more-panel')}>
      <Bar
        label="Hue"
        value={hue}
        max={359}
        background={`linear-gradient(to right, ${rainbow})`}
        onChange={(h) => {
          setHue(h)
          onChange(hsvToHex({ h, s: hsv.s || 1, v: hsv.v || 1 })) // a grey becomes colourful when you pick a hue
        }}
        testId={id('hue')}
      />
      <Bar
        label="Saturation"
        value={hsv.s * 100}
        max={100}
        background={`linear-gradient(to right, ${hsvToHex({ h: hue, s: 0, v: hsv.v })}, ${hsvToHex({ h: hue, s: 1, v: hsv.v })})`}
        onChange={(s) => set({ s: s / 100 })}
        testId={id('saturation')}
      />
      <Bar
        label="Brightness"
        value={hsv.v * 100}
        max={100}
        background={`linear-gradient(to right, #000000, ${hsvToHex({ h: hue, s: hsv.s, v: 1 })})`}
        onChange={(v) => set({ v: v / 100 })}
        testId={id('brightness')}
      />
      <div>
        <p className="mb-0.5 text-[11px] text-zinc-500">Goes with this colour</p>
        <Swatches colors={matchingColours(value)} value={value} onChange={onChange} />
      </div>
      {COLOUR_PRESETS.map(({ name, colors }) => (
        <div key={name}>
          <p className="mb-0.5 text-[11px] text-zinc-500">{name}</p>
          <Swatches colors={colors} value={value} onChange={onChange} />
        </div>
      ))}
    </div>
  )
}

export default function ColorField({ label, value, onChange, testId }) {
  const { palette, pickFromCar } = useContext(ColorContext)
  const [more, setMore] = useState(false)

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
            className="ml-auto flex shrink-0 items-center gap-1.5 rounded border border-zinc-700 px-2 py-1 text-xs hover:bg-zinc-800"
            title="Click a spot on the car to take its exact colour"
            data-testid={testId ? `${testId}-pick` : undefined}
          >
            <Pipette size={13} aria-hidden /> Pick from car
          </button>
        )}
      </div>
      {palette.length > 0 && <Swatches title="Your car" colors={palette} value={value} onChange={onChange} />}
      <div className="flex items-center gap-1.5">
        <Swatches colors={BASICS} value={value} onChange={onChange} />
        <button
          type="button"
          onClick={() => setMore(!more)}
          className="ml-auto flex shrink-0 items-center gap-0.5 text-xs text-zinc-400 hover:text-zinc-200"
          aria-expanded={more}
          data-testid={testId ? `${testId}-more` : undefined}
        >
          {more ? <ChevronUp size={14} aria-hidden /> : <ChevronDown size={14} aria-hidden />}
          {more ? 'Fewer' : 'More'}
        </button>
      </div>
      {more && <MoreColours value={value} onChange={onChange} testId={testId} />}
    </div>
  )
}
