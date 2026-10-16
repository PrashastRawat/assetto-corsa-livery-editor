// The right-hand side: the skin list, then four tabs.
//   Paint     body and parts (rims...): colour, finish, materials (PaintPanel)
//   Designs   ready-made looks, one click each   (DesignsPanel)
//   Stickers  add / adjust stickers             (StickerPanel)
//   Model     facts about the kn5 file          (ModelInfo)

import { useEffect, useState } from 'react'
import DesignsPanel from './DesignsPanel.jsx'
import ModelInfo from './ModelInfo.jsx'
import PaintPanel from './PaintPanel.jsx'
import SkinPicker from './SkinPicker.jsx'
import StickerPanel from './StickerPanel.jsx'

const TABS = [
  ['paint', 'Paint'],
  ['designs', 'Designs'],
  ['stickers', 'Stickers'],
  ['model', 'Model']
]

export default function EditorSidebar({ skin, loadingSkinId, skinProblems, onSelectSkin, editor, materials, loaded, built, onError, onFocusPart }) {
  const [tab, setTab] = useState('paint')

  // Picking a sticker (on the car or while placing one) opens its tab.
  useEffect(() => {
    if (editor.selectedDecalId || editor.placingImageId) setTab('stickers')
  }, [editor.selectedDecalId, editor.placingImageId])

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l border-zinc-800 bg-zinc-950/60" data-testid="editor-sidebar">
      <SkinPicker
        skins={skin.skins}
        status={skin.status}
        selectedSkinId={skin.selectedSkinId}
        loadingSkinId={loadingSkinId}
        onSelect={onSelectSkin}
        error={skin.error}
        problems={skinProblems}
      />

      <div role="tablist" className="flex shrink-0 border-b border-zinc-800 px-2">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            data-tab={key}
            className={`flex-1 border-b-2 px-2 py-2 text-sm ${
              tab === key ? 'border-rose-500 text-zinc-100' : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {label}
            {key === 'stickers' && editor.edit.decals.length > 0 && (
              <span className="ml-1 text-xs text-zinc-500">{editor.edit.decals.length}</span>
            )}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'paint' && <PaintPanel editor={editor} materials={materials} onFocusPart={onFocusPart} />}
        {tab === 'designs' && <DesignsPanel editor={editor} built={built} />}
        {tab === 'stickers' && <StickerPanel editor={editor} onError={onError} />}
        {tab === 'model' && <ModelInfo loaded={loaded} built={built} skinFiles={skin.skinData?.textures} />}
      </div>
    </aside>
  )
}
