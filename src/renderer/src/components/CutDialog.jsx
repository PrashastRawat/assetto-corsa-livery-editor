// "Cut": scissors for a sticker. Draw around a part of its picture, then keep
// that part or cut it out. Drag to draw freely, or click corner by corner for
// straight lines. The cutting itself is in stickers/cut.js.

import { Lasso, SquareDashed, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { cutBox, cutPicture } from '../stickers/cut.js'
import Notice from './Notice.jsx'

const TOOLS = [
  ['free', 'Draw', Lasso],
  ['box', 'Box', SquareDashed]
]

function Choice({ options, value, onChange, name }) {
  return (
    <div className="flex gap-1 rounded-md bg-zinc-950 p-1" role="radiogroup" aria-label={name}>
      {options.map(([key, label, Icon]) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          onClick={() => onChange(key)}
          data-cut={key}
          className={`flex items-center gap-1.5 rounded px-3 py-1.5 text-sm ${value === key ? 'bg-accent text-ink' : 'text-zinc-300 hover:bg-zinc-800'}`}
        >
          {Icon && <Icon size={15} aria-hidden />}
          {label}
        </button>
      ))}
    </div>
  )
}

export default function CutDialog({ image, onCut, onClose }) {
  const [tool, setTool] = useState('free')
  const [keep, setKeep] = useState('inside')
  const [points, setPoints] = useState([]) // 0..1 across and down the picture
  const [closed, setClosed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const box = useRef(null)
  const picture = useRef(null)
  const drag = useRef(null) // { from, fresh, moved } while the mouse button is down

  useEffect(() => box.current.focus(), [])

  const startAgain = () => {
    setPoints([])
    setClosed(false)
  }

  /** The mouse on the picture, 0..1; the edge counts when it's outside. */
  function pointAt(event) {
    const rect = picture.current.getBoundingClientRect()
    const clamp = (v) => Math.min(1, Math.max(0, v))
    return { x: clamp((event.clientX - rect.left) / rect.width), y: clamp((event.clientY - rect.top) / rect.height) }
  }
  const pixelsBetween = (a, b) => {
    const rect = picture.current.getBoundingClientRect()
    return Math.hypot((a.x - b.x) * rect.width, (a.y - b.y) * rect.height)
  }

  function onPointerDown(event) {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const p = pointAt(event)
    const fresh = tool === 'box' || closed || points.length === 0
    // A click on the first corner closes a line made of clicks.
    if (!fresh && points.length > 2 && pixelsBetween(p, points[0]) < 12) return setClosed(true)
    drag.current = { from: p, last: p, fresh, moved: false }
    setClosed(false)
    setPoints(fresh ? [p] : [...points, p])
  }

  function onPointerMove(event) {
    const d = drag.current
    if (!d) return
    const p = pointAt(event)
    if (pixelsBetween(p, d.last) < 3) return
    d.moved = true
    d.last = p
    if (tool === 'box') setPoints([d.from, { x: p.x, y: d.from.y }, p, { x: d.from.x, y: p.y }])
    else setPoints((list) => [...list, p])
  }

  function onPointerUp() {
    const d = drag.current
    drag.current = null
    if (d?.fresh && d.moved) setClosed(true) // drawn in one go: letting go closes the line
    else if (d && tool === 'box') startAgain() // just a click
  }

  const area = cutBox(points, true)
  const ready = closed && points.length > 2 && area.w > 0.005 && area.h > 0.005

  async function cut() {
    setBusy(true)
    setError(null)
    try {
      await onCut(await cutPicture(image, points, keep === 'inside'))
      onClose()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  const line = points.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')
  const shade = `M0,0H100V100H0Z M${line.replaceAll(' ', ' L')}Z`
  return (
    <div
      ref={box}
      tabIndex={-1}
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/70 p-6 outline-none"
      role="dialog"
      aria-modal="true"
      aria-label="Cut sticker"
      data-testid="cut-dialog"
      onKeyDown={(e) => {
        e.stopPropagation() // not for the editor's shortcuts
        if (e.key === 'Escape') points.length ? startAgain() : onClose()
        if (e.key === 'Enter' && !closed && points.length > 2) {
          e.preventDefault()
          setClosed(true)
        }
      }}
    >
      <div className="flex max-h-full w-[60rem] max-w-full flex-col rounded-lg border border-zinc-700 bg-zinc-900 shadow-2xl">
        <header className="flex flex-wrap items-center gap-3 border-b border-zinc-800 px-4 py-3">
          <h2 className="font-wide mr-2 text-lg">Cut sticker</h2>
          <Choice name="How to draw" options={TOOLS} value={tool} onChange={(next) => (setTool(next), startAgain())} />
          <Choice name="What stays" options={[['inside', 'Keep inside'], ['outside', 'Cut it out']]} value={keep} onChange={setKeep} />
          <button onClick={onClose} className="ml-auto rounded p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100" aria-label="Close">
            <X size={18} />
          </button>
        </header>

        <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-zinc-950 p-6">
          <div
            className="relative cursor-crosshair touch-none select-none bg-[repeating-conic-gradient(#2b2f33_0_25%,#1c1f22_0_50%)] bg-[length:20px_20px]"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            data-testid="cut-area"
          >
            {/* At least 45vh tall or 32rem wide, so a tiny logo is still easy to cut. */}
            <img ref={picture} src={image.url} alt="" draggable={false} className="block max-h-[58vh] max-w-full object-fill [min-height:min(45vh,16rem)]" />
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
              {closed && <path d={keep === 'inside' ? shade : `M${line.replaceAll(' ', ' L')}Z`} fillRule="evenodd" fill="#0b0c0d" fillOpacity="0.78" />}
              {points.length > 0 && (
                <>
                  <polyline points={closed ? `${line} ${points[0].x * 100},${points[0].y * 100}` : line} fill="none" stroke="#0b0c0d" strokeWidth="4" vectorEffect="non-scaling-stroke" />
                  <polyline points={closed ? `${line} ${points[0].x * 100},${points[0].y * 100}` : line} fill="none" stroke="#dfff2e" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                </>
              )}
            </svg>
            {points.length > 0 && !closed && (
              <span
                className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink bg-accent"
                style={{ left: `${points[0].x * 100}%`, top: `${points[0].y * 100}%` }}
              />
            )}
          </div>
        </div>

        {error && (
          <div className="px-4 pt-3">
            <Notice kind="error" title="Couldn’t cut the picture">{error}</Notice>
          </div>
        )}
        <footer className="flex items-center gap-2 border-t border-zinc-800 px-4 py-3">
          <p className="mr-auto text-xs text-zinc-400">
            {tool === 'box'
              ? 'Drag a box.'
              : closed
                ? 'Draw again to replace the line.'
                : points.length > 0
                  ? 'Click the next corner. Click the first one (or press Enter) to close the line.'
                  : 'Drag to draw around a part, or click corner by corner for straight lines.'}
            {(image.text || image.shape || image.sponsor) && ' Once cut, it’s a plain picture: undo to edit its text or colours again.'}
          </p>
          <button onClick={startAgain} disabled={points.length === 0 || busy} className="rounded border border-zinc-700 px-3 py-1.5 text-sm hover:bg-zinc-800 disabled:opacity-40">
            Start again
          </button>
          <button onClick={cut} disabled={!ready || busy} className="rounded bg-accent px-5 py-1.5 text-sm font-semibold text-ink hover:bg-accent-hot disabled:opacity-40" data-testid="cut-confirm">
            {busy ? 'Cutting…' : 'Cut'}
          </button>
        </footer>
      </div>
    </div>
  )
}
