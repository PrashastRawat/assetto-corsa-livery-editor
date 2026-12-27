// The guided tour: a few steps that each light up one part of the screen
// with a short explanation. It starts by itself the first time a car is on
// screen, and "Tour" in the top bar plays it again.
//
// The spotlight is one box over the part being explained, with a huge
// shadow around it that darkens everything else. Nothing here catches the
// mouse except the explanation card, so the app stays usable.

import { useCallback, useEffect, useLayoutEffect, useState } from 'react'

const STEPS = [
  {
    target: '[data-testid=car-canvas]',
    title: 'Your car',
    text: 'Drag to turn around it, scroll to zoom. Hold B to see it as it was before your changes.'
  },
  {
    target: '[data-tab="paint"]',
    title: 'Paint',
    text: 'Pick a part (body, rims, calipers, windows, lights) and its colour. The camera flies to the part.'
  },
  {
    target: '[data-tab="designs"]',
    title: 'Designs',
    text: 'Whole liveries in one click. Hover over one to try it on, click to keep it. Surprise me makes a random one.'
  },
  {
    target: '[data-tab="stickers"]',
    title: 'Stickers',
    text: 'Shapes, numbers, sponsors, flags or your own pictures. Drag them on the car, pull the dots to resize or turn them, and cut them right on the car.'
  },
  {
    target: '[data-testid=editor-toolbar]',
    title: 'Toolbar',
    text: 'Undo, compare with before, and Show car: the whole screen, with light and photos. Save turns your livery into a skin you can pick in Assetto Corsa.'
  }
]

export const TOUR_SEEN = 'editrace.tourSeen'

export default function Tour({ onClose }) {
  // Only the steps whose part is on screen right now.
  const [steps] = useState(() => STEPS.filter((step) => document.querySelector(step.target)))
  const [index, setIndex] = useState(0)
  const [rect, setRect] = useState(null)
  const step = steps[index]

  const finish = useCallback(() => {
    try {
      localStorage.setItem(TOUR_SEEN, '1')
    } catch {
      // no storage: the tour may simply show again next time
    }
    onClose()
  }, [onClose])

  // Where the part is (again after the window is resized).
  useLayoutEffect(() => {
    if (!step) return undefined
    const measure = () => setRect(document.querySelector(step.target)?.getBoundingClientRect() ?? null)
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [step])

  // Keys: Enter or → next, ← back, Esc ends the tour.
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') finish()
      else if (event.key === 'Enter' || event.key === 'ArrowRight') index + 1 < steps.length ? setIndex(index + 1) : finish()
      else if (event.key === 'ArrowLeft') setIndex(Math.max(0, index - 1))
      else return
      event.preventDefault()
      event.stopPropagation()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [index, steps.length, finish])

  useEffect(() => {
    if (steps.length === 0) finish()
  }, [steps.length, finish])

  if (!step || !rect) return null
  // The card goes beside the part: on its left if the part is on the right half.
  const onRight = rect.left + rect.width / 2 > window.innerWidth / 2
  const cardLeft = onRight ? Math.max(16, rect.left - 336) : Math.min(window.innerWidth - 336, rect.right + 16)
  const cardTop = Math.min(window.innerHeight - 220, Math.max(16, rect.top + Math.min(rect.height, 200) / 2 - 60))

  return (
    <div className="pointer-events-none fixed inset-0 z-50" data-testid="tour">
      <div
        className="absolute rounded-lg ring-2 ring-accent transition-all duration-300"
        style={{ left: rect.left - 6, top: rect.top - 6, width: rect.width + 12, height: rect.height + 12, boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.55)' }}
      />
      <div
        className="pointer-events-auto absolute w-80 rounded-lg border border-zinc-700 bg-zinc-900 p-4 shadow-2xl transition-all duration-300"
        style={{ left: cardLeft, top: cardTop }}
        data-testid="tour-card"
      >
        <p className="text-xs text-zinc-500">
          {index + 1} / {steps.length}
        </p>
        <h3 className="mt-1 text-base font-semibold text-zinc-100">{step.title}</h3>
        <p className="mt-1 text-sm text-zinc-300">{step.text}</p>
        <div className="mt-4 flex items-center gap-2">
          <button onClick={finish} className="text-xs text-zinc-500 hover:text-zinc-300" data-testid="tour-skip">
            Skip tour
          </button>
          <div className="ml-auto flex gap-2">
            {index > 0 && (
              <button onClick={() => setIndex(index - 1)} className="rounded border border-zinc-700 px-3 py-1 text-sm hover:bg-zinc-800">
                Back
              </button>
            )}
            <button
              onClick={() => (index + 1 < steps.length ? setIndex(index + 1) : finish())}
              className="rounded bg-accent px-3 py-1 text-sm font-medium text-ink hover:bg-accent-hot"
              data-testid="tour-next"
            >
              {index + 1 < steps.length ? 'Next' : 'Done'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
