// Where the car stands: a small picture for each place (three/places.js), and
// dots for a plain room in one colour. In show mode they are all on screen
// (`open`); while editing they're behind one button, out of the way.
//
// `popover` and `popoverTarget` are HTML's own way to open a panel: the browser
// closes it on Esc or on a click next to it. The "anchor" styles tie the panel
// to its button.

import { ChevronUp } from 'lucide-react'
import { COLOURS, PLACES } from '../three/places.js'

export default function PlacePicker({ background, onBackground, open = false }) {
  const radio = (key) => ({ role: 'radio', 'aria-checked': background === key, 'data-background': key, onClick: () => onBackground(key) })
  const choices = (
    <div className={open ? 'flex' : 'grid grid-cols-3'} role="radiogroup" aria-label="Place">
      {Object.entries(PLACES).map(([key, { label, small }]) => (
        <button key={key} {...radio(key)} className={`rounded p-1 text-left text-xs ${background === key ? 'bg-accent font-semibold text-ink' : 'text-zinc-200 hover:bg-zinc-800'}`}>
          <img src={small} alt="" className="h-14 w-25 rounded-sm object-cover" />
          <span className="mt-0.5 block px-0.5">{label}</span>
        </button>
      ))}
      <div className="p-1 text-xs text-zinc-200">
        <div className="grid h-14 w-25 grid-cols-3 place-items-center">
          {COLOURS.map(([color, label]) => (
            <button
              key={color}
              {...radio(color)}
              title={label}
              aria-label={label}
              className={`h-6 w-6 rounded-full border ${background === color ? 'border-zinc-950 ring-2 ring-accent' : 'border-zinc-600 hover:border-zinc-300'}`}
              style={{ backgroundColor: color }}
            />
          ))}
        </div>
        <span className="mt-0.5 block px-0.5">Plain room</span>
      </div>
    </div>
  )
  if (open) return <div className="pointer-events-auto rounded-md bg-zinc-950/85 p-1">{choices}</div>

  const place = PLACES[background]
  return (
    <>
      <button
        popoverTarget="places"
        className="pointer-events-auto flex items-center gap-2 whitespace-nowrap rounded-md bg-zinc-950/85 p-1.5 pr-3 text-sm text-zinc-200 [anchor-name:--places] hover:bg-zinc-800"
        title="Change the place around the car"
        data-testid="places"
      >
        {place ? <img src={place.small} alt="" className="h-7 w-12 rounded-sm object-cover" /> : <span className="h-7 w-12 rounded-sm border border-zinc-600" style={{ backgroundColor: background }} />}
        {place?.label ?? 'Plain room'}
        <ChevronUp size={16} aria-hidden />
      </button>
      <div id="places" popover="auto" className="pointer-events-auto inset-auto m-0 mb-2 rounded-md border border-zinc-700 bg-zinc-950 p-1.5 shadow-xl [position-anchor:--places] [position-area:top_span-left]">
        {choices}
      </div>
    </>
  )
}
