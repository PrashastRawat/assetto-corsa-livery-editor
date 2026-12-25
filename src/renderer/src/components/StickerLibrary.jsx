// The sticker library: a window with ready-made stickers.
//   Shapes          recolourable stripes, stars, number boards... (stickers/shapes.js)
//   Text & numbers  type it, pick a racing font (stickers/textSticker.js)
//   Flags           271 country flags (stickers/flags.js)
//   My stickers     your own pictures in Documents\EDITRace\Stickers (main/stickerLibrary.js)
// plus "From a file on your PC..." for a one-off picture.
//
// Choosing something calls onPick({ name, mime, bytes, tint?, text? }); the
// parent then starts placing it on the car. With `editText` set, the window
// opens on the Text tab to change an existing text sticker.

import { X } from 'lucide-react'
import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { SHAPES, shapeImage, shapePreviewUrl } from '../stickers/shapes.js'
import { renderSponsor, SPONSORS } from '../stickers/sponsors.js'
import ColorField, { ColorContext } from './ColorField.jsx'
import { DEFAULT_TEXT, FONTS, cleanTextSpec, renderTextSticker } from '../stickers/textSticker.js'
import Notice from './Notice.jsx'

const TABS = [
  ['shapes', 'Shapes'],
  ['text', 'Text & numbers'],
  ['flags', 'Flags'],
  ['sponsors', 'Sponsors'],
  ['mine', 'My stickers']
]

/** A blob: URL for some bytes, freed when they change or the component goes away. */
function useBlobUrl(bytes, mime) {
  const url = useMemo(() => (bytes ? URL.createObjectURL(new Blob([bytes], { type: mime })) : null), [bytes, mime])
  useEffect(() => () => url && URL.revokeObjectURL(url), [url])
  return url
}

// ------------------------------------------------------------------ Shapes --

function ShapesTab({ onPick }) {
  const [color, setColor] = useState('#c8102e')
  const [color2, setColor2] = useState('#111111')
  const [second, setSecond] = useState(false) // use a second colour (background part or outline)
  const colors = { color, color2: second ? color2 : null }
  return (
    <div className="space-y-3">
      <ColorField label="Colour" value={color} onChange={setColor} testId="shape-color" />
      <label className="flex items-center gap-2 text-sm text-zinc-300">
        <input type="checkbox" checked={second} onChange={(e) => setSecond(e.target.checked)} data-testid="shape-second" />
        Second colour <span className="text-xs text-zinc-500">(the background of a board or roundel, or an outline)</span>
      </label>
      {second && <ColorField label="Second" value={color2} onChange={setColor2} testId="shape-color2" />}
      <p className="text-xs text-zinc-500">Both colours can be changed later in the sticker's settings.</p>
      <div className="grid grid-cols-5 gap-2">
        {SHAPES.map((shape) => (
          <button
            key={shape.id}
            onClick={() => onPick(async () => shapeImage(shape, colors))}
            title={shape.name}
            data-shape={shape.id}
            className="flex flex-col items-center gap-1 rounded-md border border-zinc-800 bg-zinc-800/60 p-2 hover:border-accent"
          >
            <img src={shapePreviewUrl(shape, colors)} alt="" className="h-14 w-full object-contain" />
            <span className="w-full truncate text-center text-[11px] text-zinc-400">{shape.name}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

// -------------------------------------------------------------------- Text --

function TextTab({ editText, onPick }) {
  const [spec, setSpec] = useState(() => cleanTextSpec(editText ?? DEFAULT_TEXT))
  const [preview, setPreview] = useState(null)
  const set = (changes) => setSpec((s) => ({ ...s, ...changes }))

  // A live preview, redrawn a moment after you stop typing.
  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(() => {
      renderTextSticker(spec).then((picked) => !cancelled && setPreview(picked))
    }, 120)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [spec])
  const previewUrl = useBlobUrl(preview?.bytes, 'image/png')

  return (
    <div className="space-y-3">
      <input
        autoFocus
        value={spec.text}
        onChange={(e) => set({ text: e.target.value })}
        maxLength={40}
        placeholder="Name, number, sponsor..."
        className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-lg outline-none focus:border-accent"
        data-testid="text-input"
      />
      <div className="grid grid-cols-3 gap-2">
        {FONTS.map((font) => (
          <button
            key={font.family}
            onClick={() => set({ font: font.family })}
            data-font={font.family}
            className={`rounded-md border px-2 py-1.5 text-left ${spec.font === font.family ? 'border-accent bg-zinc-800' : 'border-zinc-800 hover:border-zinc-600'}`}
          >
            <span className="block truncate text-xl leading-tight" style={{ fontFamily: `"${font.family}"`, fontWeight: font.weight }}>
              {spec.text.trim() || '42'}
            </span>
            <span className="block truncate text-[11px] text-zinc-500">{font.family}</span>
          </button>
        ))}
      </div>
      <ColorField label="Text" value={spec.color} onChange={(color) => set({ color })} testId="text-color" />
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-sm text-zinc-300">
          <input type="checkbox" checked={spec.outline} onChange={(e) => set({ outline: e.target.checked })} />
          Outline
        </label>
        <label className="flex items-center gap-2 text-sm text-zinc-300">
          <input type="checkbox" checked={spec.italic} onChange={(e) => set({ italic: e.target.checked })} />
          Slanted
        </label>
      </div>
      {spec.outline && <ColorField label="Outline" value={spec.outlineColor} onChange={(outlineColor) => set({ outlineColor })} testId="text-outline-color" />}
      <div className="flex h-24 items-center justify-center rounded-md bg-[repeating-conic-gradient(#3f3f46_0_25%,#27272a_0_50%)] bg-[length:16px_16px] p-2">
        {previewUrl && <img src={previewUrl} alt="Preview" className="max-h-full max-w-full object-contain" />}
      </div>
      <button
        onClick={() => onPick(() => renderTextSticker(spec))}
        disabled={!spec.text.trim()}
        className="w-full rounded bg-accent px-3 py-2 text-sm font-medium text-ink hover:bg-accent-hot disabled:opacity-40"
        data-testid="text-add"
      >
        {editText ? 'Update text' : 'Add text sticker'}
      </button>
    </div>
  )
}

// ------------------------------------------------------------------- Flags --

function FlagsTab({ onPick }) {
  const [flags, setFlags] = useState(null)
  const [query, setQuery] = useState('')
  // The flags are only loaded when this tab is opened (2 MB of drawings).
  useEffect(() => {
    let cancelled = false
    import('../stickers/flags.js').then((module) => !cancelled && setFlags(module))
    return () => {
      cancelled = true
    }
  }, [])
  const shown = useMemo(
    () => (flags ? flags.FLAGS.filter((f) => f.name.toLowerCase().includes(query.trim().toLowerCase())) : []),
    [flags, query]
  )
  if (!flags) return <p className="text-sm text-zinc-400">Loading flags...</p>
  return (
    <div className="space-y-3">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={`Search ${flags.FLAGS.length} flags...`}
        className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-sm outline-none focus:border-accent"
        data-testid="flag-search"
      />
      <div className="grid grid-cols-5 gap-2">
        {shown.map((flag) => (
          <button
            key={flag.code}
            onClick={() => onPick(async () => flags.flagImage(flag))}
            title={flag.name}
            data-flag={flag.code}
            className="flex flex-col items-center gap-1 rounded-md border border-zinc-800 p-1.5 hover:border-accent"
          >
            <img src={flag.previewUrl} alt="" loading="lazy" className="aspect-[4/3] w-full rounded-sm object-cover" />
            <span className="w-full truncate text-center text-[11px] text-zinc-400">{flag.name}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

// -------------------------------------------------------------- My stickers --

function MineItem({ item, onPick }) {
  const url = useBlobUrl(item.thumb, item.thumbMime)
  return (
    <button
      onClick={() => onPick(async () => {
        const res = await window.editrace.readMySticker(item.name)
        if (!res.ok) throw new Error(res.error.message)
        return res.data
      })}
      title={item.name}
      data-mine={item.name}
      className="flex flex-col items-center gap-1 rounded-md border border-zinc-800 p-1.5 hover:border-accent"
    >
      {url ? (
        <img src={url} alt="" className="h-16 w-full object-contain" />
      ) : (
        <span className="flex h-16 w-full items-center justify-center text-[11px] text-zinc-500">No preview</span>
      )}
      <span className="w-full truncate text-center text-[11px] text-zinc-400">{item.name}</span>
    </button>
  )
}

// ---------------------------------------------------------------- Sponsors --

/** Made-up sponsors (sponsors.js), drawn in the two chosen colours. */
function SponsorsTab({ onPick }) {
  const [color, setColor] = useState('#ffffff')
  const [color2, setColor2] = useState('#c8102e')
  const [previews, setPreviews] = useState({}) // sponsor id -> blob: URL of its picture
  // Draw the previews again 150 ms after the colours stop changing.
  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(async () => {
      const next = {}
      for (const sponsor of SPONSORS) {
        const picked = await renderSponsor({ id: sponsor.id, color, color2 })
        next[sponsor.id] = URL.createObjectURL(new Blob([picked.bytes], { type: picked.mime }))
      }
      if (cancelled) Object.values(next).forEach((url) => URL.revokeObjectURL(url))
      else setPreviews(next)
    }, 150)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [color, color2])
  // Free the old previews when new ones arrive (and when the tab closes).
  useEffect(() => () => Object.values(previews).forEach((url) => URL.revokeObjectURL(url)), [previews])

  return (
    <div className="space-y-3">
      <ColorField label="Name" value={color} onChange={setColor} testId="sponsor-color" />
      <ColorField label="Badge" value={color2} onChange={setColor2} testId="sponsor-color2" />
      <p className="text-xs text-zinc-500">
        Made-up brands, drawn for EDITRace. Real logos belong to their companies: put your own in “My stickers”.
      </p>
      <div className="grid grid-cols-4 gap-2">
        {SPONSORS.map((sponsor) => (
          <button
            key={sponsor.id}
            onClick={() => onPick(async () => renderSponsor({ id: sponsor.id, color, color2 }))}
            className="flex h-20 items-center justify-center rounded border border-zinc-800 bg-zinc-900 p-2 hover:border-accent"
            title={sponsor.name}
            data-sponsor={sponsor.id}
          >
            {previews[sponsor.id] ? (
              <img src={previews[sponsor.id]} alt={sponsor.name} className="max-h-full max-w-full object-contain" />
            ) : (
              <span className="text-xs text-zinc-500">{sponsor.name}</span>
            )}
          </button>
        ))}
      </div>
    </div>
  )
}

function MineTab({ onPick, onError }) {
  const [library, setLibrary] = useState(null)
  const load = (request) =>
    request.then((res) => (res.ok ? setLibrary(res.data) : onError(res.error.message)))
  useEffect(() => {
    load(window.editrace.listMyStickers())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const openFolder = async () => {
    const res = await window.editrace.openMyStickersFolder()
    if (!res.ok) onError(res.error.message)
  }
  return (
    <div className="space-y-3">
      <p className="text-xs text-zinc-400">
        Your own pictures: team logos, sponsors, anime art... Put them in{' '}
        <code className="text-zinc-300">{library?.folder ?? 'Documents\\EDITRace\\Stickers'}</code> and they show up here.
      </p>
      <div className="flex gap-2">
        <button onClick={() => load(window.editrace.addMyStickers())} className="rounded border border-zinc-700 px-3 py-1.5 text-sm hover:bg-zinc-800" data-testid="mine-add">
          Add pictures...
        </button>
        <button onClick={openFolder} className="rounded border border-zinc-700 px-3 py-1.5 text-sm hover:bg-zinc-800">
          Open folder
        </button>
        <button onClick={() => load(window.editrace.listMyStickers())} className="rounded border border-zinc-700 px-3 py-1.5 text-sm hover:bg-zinc-800">
          Refresh
        </button>
      </div>
      {library && library.items.length === 0 && <p className="text-sm text-zinc-500">No pictures here yet.</p>}
      <div className="grid grid-cols-5 gap-2">
        {library?.items.map((item) => <MineItem key={item.name} item={item} onPick={onPick} />)}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ window --

export default function StickerLibrary({ editText = null, onPick, onPickFile, onClose }) {
  // While "Pick from car" is waiting for a click, this window steps aside
  // (stays open, keeps what you typed) so the whole car can be clicked.
  const { picking } = useContext(ColorContext)
  const [tab, setTab] = useState(editText ? 'text' : 'shapes')
  const [busy, setBusy] = useState(false)
  // Focus starts on the "Add sticker" button outside this window, so its keys (Esc)
  // would never reach here; move focus in, unless a text box already took it.
  // Again after "Pick from car", which hid this window and so lost the focus.
  const box = useRef(null)
  useEffect(() => {
    if (!picking && !box.current.contains(document.activeElement)) box.current.focus()
  }, [picking])
  const [error, setError] = useState(null)

  /** Make the picture (may take a moment), hand it over; errors stay in the window. */
  const pick = async (makePicture) => {
    setBusy(true)
    setError(null)
    try {
      await onPick(await makePicture())
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      ref={box}
      tabIndex={-1}
      className={`fixed inset-0 z-30 flex items-center justify-center bg-black/60 p-6 outline-none ${picking ? 'hidden' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Sticker library"
      onKeyDown={(e) => {
        // Keys typed here are for this window, not the editor's shortcuts.
        e.stopPropagation()
        if (e.key === 'Escape') onClose()
      }}
    >
      <div className="flex max-h-full w-[44rem] max-w-full flex-col rounded-lg border border-zinc-700 bg-zinc-900 shadow-2xl" data-testid="sticker-library">
        <header className="flex items-center gap-3 border-b border-zinc-800 px-4 py-3">
          <h2 className="text-lg font-semibold">{editText ? 'Edit text' : 'Add a sticker'}</h2>
          {busy && <span className="animate-pulse text-xs text-zinc-400">Preparing...</span>}
          <button onClick={onClose} className="ml-auto rounded px-2 py-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100" aria-label="Close" data-testid="library-close">
            <X size={18} />
          </button>
        </header>
        {!editText && (
          <div role="tablist" className="flex border-b border-zinc-800 px-2">
            {TABS.map(([key, label]) => (
              <button
                key={key}
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                data-library-tab={key}
                className={`border-b-2 px-3 py-2 text-sm ${tab === key ? 'border-accent text-zinc-100' : 'border-transparent text-zinc-400 hover:text-zinc-200'}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {error && (
            <div className="mb-3">
              <Notice kind="error" title="Couldn’t use that" onClose={() => setError(null)}>{error}</Notice>
            </div>
          )}
          {tab === 'shapes' && <ShapesTab onPick={pick} />}
          {tab === 'text' && <TextTab editText={editText} onPick={pick} />}
          {tab === 'flags' && <FlagsTab onPick={pick} />}
          {tab === 'sponsors' && <SponsorsTab onPick={pick} />}
          {tab === 'mine' && <MineTab onPick={pick} onError={setError} />}
        </div>
        {!editText && (
          <footer className="border-t border-zinc-800 px-4 py-3">
            <button onClick={onPickFile} className="rounded border border-zinc-700 px-3 py-1.5 text-sm hover:bg-zinc-800" data-testid="library-file">
              From a file on your PC...
            </button>
          </footer>
        )}
      </div>
    </div>
  )
}
