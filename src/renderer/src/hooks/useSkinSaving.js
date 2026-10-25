// Saving a skin, step by step:
//   1. the 3D view's compositor hands over the painted textures (and the
//      clean originals, for re-editing later)            -> exportSkin
//      plus originals of textures no longer painted
//   2. a livery.png icon in the body colour              -> makeLiveryIcon
//      and a preview.jpg photo for the game's menu        -> viewRef.capture
//   3. the editable layers                               -> buildProject
//   4. main writes the skin folder                       -> window.editrace.saveSkin
//
// mode 'new'    creates a new skin folder (based on the selected skin)
// mode 'update' rewrites the selected skin; only for skins EDITRace made

import { useCallback, useState } from 'react'
import { version as appVersion } from '../../../../package.json'
import { buildProject } from '../skinProject.js'
import { makeLiveryIcon } from '../three/textureImage.js'

export function useSkinSaving({ car, loaded, skin, editor, liveryRef, viewRef }) {
  const [saving, setSaving] = useState(false)

  /** @returns {Promise<{skinId: string, path: string, warnings: string[]}>} throws on failure */
  const save = useCallback(
    async ({ mode, name }) => {
      const livery = liveryRef.current
      if (!livery || !loaded) throw new Error('The car isn’t ready yet.')
      const current = skin.skins.find((s) => s.id === skin.selectedSkinId) ?? null
      const { edit, images } = editor

      setSaving(true)
      editor.clearPreview() // a design only being tried on is not saved
      try {
        const { files, bases, warnings } = await livery.exportSkin({
          model: loaded.model,
          skinFiles: skin.skinData?.textures ?? null,
          edit
        })
        // A texture this skin's project painted before (say the rims) but
        // not any more: write its clean original back, or the old paint
        // would stay in the skin folder.
        for (const base of skin.skinData?.project?.base ?? []) {
          if (files.some((f) => f.name.toLowerCase() === base.name.toLowerCase())) continue
          files.push({ name: base.name, bytes: base.bytes })
          bases.push({ name: base.name, bytes: base.bytes })
        }
        const icon = edit.paint.enabled ? await makeLiveryIcon(edit.paint.color) : null
        // The picture the game shows in its skin list: the car from the front ¾, like Kunos' previews.
        const preview = viewRef?.current
          ? await viewRef.current.capture({ width: 1022, height: 575, type: 'image/jpeg', angle: 'front34' })
          : null
        // The skin this livery started from (kept across updates).
        const baseSkinId = mode === 'update' ? (skin.skinData?.project?.data?.baseSkinId ?? null) : (current?.id ?? null)
        const project = buildProject({
          carId: car.id,
          edit,
          materials: loaded.model.materials,
          images,
          bases,
          baseSkinId,
          appVersion
        })

        const res = await window.editrace.saveSkin(car.id, {
          mode,
          name,
          skinId: current?.id, // 'update': the skin to rewrite
          baseSkinId: current?.id ?? null, // 'new': copy its other files (driver suit, plates...)
          textures: files,
          icon,
          preview,
          project
        })
        if (!res.ok) throw new Error(res.error.message)
        return { ...res.data, warnings }
      } finally {
        setSaving(false)
      }
    },
    [car, loaded, skin, editor, liveryRef, viewRef]
  )

  return { saving, save }
}
