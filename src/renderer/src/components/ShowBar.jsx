// Show mode: the car fills the whole screen and turns slowly. This is all
// that's on top of it: its name, the places, camera angles and photos. It fades
// away when the mouse rests, so only the car is left.

import { Camera, IdCard, Pause, RotateCw, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ANGLES } from '../three/photo.js'
import PlacePicker from './PlacePicker.jsx'

const REST = 3000 // ms without mouse or keys before the bar fades

export default function ShowBar({ carName, skinName, background, onBackground, spin, onSpin, onAngle, onPhoto, onCard, saving, onClose }) {
  const [awake, setAwake] = useState(true)
  useEffect(() => {
    let timer = 0
    const wake = () => {
      setAwake(true)
      clearTimeout(timer)
      timer = setTimeout(() => setAwake(false), REST)
    }
    wake()
    const events = ['pointermove', 'pointerdown', 'keydown', 'wheel']
    events.forEach((name) => window.addEventListener(name, wake, true))
    return () => {
      clearTimeout(timer)
      events.forEach((name) => window.removeEventListener(name, wake, true))
    }
  }, [])
  useEffect(() => {
    document.body.style.cursor = awake ? '' : 'none'
    return () => {
      document.body.style.cursor = ''
    }
  }, [awake])

  const button = 'flex items-center gap-2 whitespace-nowrap rounded px-3 py-2 text-sm text-zinc-200 hover:bg-zinc-800 disabled:opacity-40'
  return (
    <div className={`pointer-events-none absolute inset-0 z-20 transition-opacity duration-700 has-[:focus-visible]:opacity-100 ${awake || saving ? '' : 'opacity-0'}`} data-testid="show-bar">
      <button onClick={onClose} className={`${button} pointer-events-auto absolute right-6 top-6 bg-zinc-950/85`} data-testid="show-close">
        <X size={17} aria-hidden /> Back to editing <kbd className="font-sans text-xs text-zinc-400">Esc</kbd>
      </button>
      <div className="absolute inset-x-6 bottom-6 flex flex-col items-start gap-4">
        <div className="rounded-lg bg-zinc-950/70 px-4 py-2">
          <h2 className="font-wide text-4xl leading-tight text-zinc-100">{carName}</h2>
          {skinName && <p className="text-base text-zinc-300">{skinName}</p>}
        </div>
        <div className="flex w-full flex-wrap items-end gap-2">
          <PlacePicker background={background} onBackground={onBackground} open />
          <div className="pointer-events-auto flex items-center rounded-md bg-zinc-950/85 p-1" role="group" aria-label="Camera angle">
            <button onClick={onSpin} aria-pressed={spin} className={button} data-testid="spin">
              {spin ? <Pause size={16} aria-hidden /> : <RotateCw size={16} aria-hidden />} {spin ? 'Stop turning' : 'Turn'}
            </button>
            {Object.entries(ANGLES).map(([name, { label }]) => (
              <button key={name} onClick={() => onAngle(name)} className={button} data-angle={name}>
                {label}
              </button>
            ))}
          </div>
          <div className="pointer-events-auto ml-auto flex items-center gap-1 rounded-md bg-zinc-950/85 p-1">
            <button onClick={onCard} disabled={saving} className={button} title="A picture to share: the car, its name and its colours" data-testid="photo-card">
              <IdCard size={16} aria-hidden /> Livery card…
            </button>
            <button onClick={onPhoto} disabled={saving} className={`${button} bg-accent font-semibold !text-ink hover:!bg-accent-hot`} data-testid="photo-save">
              <Camera size={16} aria-hidden /> {saving ? 'Saving…' : 'Save 4K photo…'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
