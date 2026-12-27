// The right-hand side: a rail of tabs next to the 3D view, and the chosen tab.
//   Skins     the car's skins to start from      (SkinPicker), and below them,
//             closed, facts about the car's files (ModelInfo)
//   Paint     body and parts (rims...): colour, finish, materials (PaintPanel)
//   Designs   ready-made looks, one click each   (DesignsPanel)
//   Stickers  add / adjust stickers             (StickerPanel)

import { PaintBucket, Shapes, Sticker, SwatchBook } from 'lucide-react'
import { useEffect, useState } from 'react'
import DesignsPanel from './DesignsPanel.jsx'
import ModelInfo from './ModelInfo.jsx'
import PaintPanel from './PaintPanel.jsx'
import SkinPicker from './SkinPicker.jsx'
import StickerPanel from './StickerPanel.jsx'

const TABS = [
  ['skins', 'Skins', SwatchBook],
  ['paint', 'Paint', PaintBucket],
  ['designs', 'Designs', Shapes],
  ['stickers', 'Stickers', Sticker]
]

/** The sidebar's place, kept free while a car loads so the 3D view doesn't jump. */
export const SIDEBAR = 'w-[25.5rem] shrink-0 border-l border-zinc-800 bg-zinc-900'

/** `hidden`: in show mode. It stays in the page, so the same tab is open afterwards. */
export default function EditorSidebar({ hidden, skin, loadingSkinId, skinProblems, onSelectSkin, editor, materials, loaded, built, view, onError, onFocusPart, onCut, car, kn5File, onKn5 }) {
  const [tab, setTab] = useState('skins')
  const stickers = editor.edit.decals.filter((d) => !d.brush).length

  // Picking a sticker (on the car or while placing one) opens its tab.
  useEffect(() => {
    if (editor.selectedDecalId || editor.placingImageId) setTab('stickers')
  }, [editor.selectedDecalId, editor.placingImageId])

  return (
    <aside hidden={hidden} className={`flex ${SIDEBAR}`} data-testid="editor-sidebar">
      <div role="tablist" aria-orientation="vertical" className="flex w-[4.75rem] shrink-0 flex-col bg-zinc-950">
        {TABS.map(([key, label, Icon]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            data-tab={key}
            className={`relative flex h-[4.25rem] flex-col items-center justify-center gap-1.5 text-xs focus-visible:-outline-offset-2 ${
              tab === key ? 'bg-accent font-semibold text-ink' : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100'
            }`}
          >
            <Icon size={21} strokeWidth={1.75} aria-hidden />
            {label}
            {key === 'stickers' && stickers > 0 && (
              <span className={`absolute right-2 top-1.5 min-w-4 rounded-sm px-1 text-xs leading-4 ${tab === key ? 'bg-ink text-accent' : 'bg-zinc-700 text-zinc-100'}`}>{stickers}</span>
            )}
          </button>
        ))}
      </div>

      <div className="min-w-0 flex-1 overflow-y-auto">
        {tab === 'skins' && (
          <>
          <SkinPicker
            skins={skin.skins}
            status={skin.status}
            selectedSkinId={skin.selectedSkinId}
            loadingSkinId={loadingSkinId}
            onSelect={onSelectSkin}
            error={skin.error}
            problems={skinProblems}
          />
          <ModelInfo loaded={loaded} built={built} skinFiles={skin.skinData?.textures} car={car} kn5File={kn5File} onKn5={onKn5} />
          </>
        )}
        {tab === 'paint' && <PaintPanel editor={editor} materials={materials} onFocusPart={onFocusPart} />}
        {tab === 'designs' && <DesignsPanel editor={editor} built={built} />}
        {tab === 'stickers' && <StickerPanel editor={editor} view={view} onError={onError} onCut={onCut} />}
      </div>
    </aside>
  )
}
