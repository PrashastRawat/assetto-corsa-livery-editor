// The History list (in the toolbar): every step of this edit, newest first.
// Click a step to go back (or forward) to how the livery was right after
// it; nothing is lost, the other steps stay in the list until you change
// something new, just like Undo and Redo.

import { History } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

export default function HistoryMenu({ editor }) {
  const [open, setOpen] = useState(false)
  const steps = editor.historySteps // [{ index, label }], oldest first
  const current = editor.historyIndex
  const box = useRef(null)

  // Close on a click anywhere outside the list, or on Esc. (Not a see-through
  // layer over the page: inside the blurred toolbar a "fixed" layer only
  // covers the toolbar itself, and would block its buttons.)
  useEffect(() => {
    if (!open) return undefined
    const outside = (event) => box.current?.contains(event.target) || setOpen(false)
    const esc = (event) => event.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', outside, true)
    window.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('keydown', esc)
    }
  }, [open])

  return (
    <div className="relative" ref={box}>
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className={`flex items-center gap-1.5 whitespace-nowrap rounded px-2.5 py-1.5 text-sm ${open ? 'bg-zinc-700 text-white' : 'hover:bg-zinc-800'}`}
        title="History: every step, click one to go back to it"
        aria-label="History"
        data-testid="history"
      >
        {/* The name hides when the 3D view is narrow, like EditorToolbar's Label. */}
        <History size={16} aria-hidden /><span className="hidden @min-[66rem]:inline">History</span>
      </button>
      {open && (
          <ol
            className="absolute right-0 top-full z-40 mt-2 max-h-80 w-64 overflow-y-auto rounded-md border border-zinc-700 bg-zinc-950 p-1 text-sm shadow-xl"
            data-testid="history-list"
          >
            {[...steps].reverse().map((step) => {
              const undone = step.index > current
              return (
                <li key={step.index}>
                  <button
                    onClick={() => editor.jumpTo(step.index)}
                    className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left hover:bg-zinc-800 ${
                      step.index === current ? 'bg-accent/15 text-zinc-100' : undone ? 'italic text-zinc-500' : 'text-zinc-300'
                    }`}
                    data-step={step.index}
                  >
                    <span className="w-6 shrink-0 text-right text-[11px] text-zinc-500">{step.index}</span>
                    <span className="min-w-0 flex-1 truncate">{step.label}</span>
                    {step.index === current && <span className="text-[11px] text-accent">now</span>}
                    {undone && <span className="text-[11px]">undone</span>}
                  </button>
                </li>
              )
            })}
          </ol>
      )}
    </div>
  )
}
