// A custom hook for one car's skins: the list, which one is selected, and
// the selected skin's files (loaded from disk through main).
//
// Returns { skins, status, selectedSkinId, selectSkin, skinData, pending, error, reload }.
//   status:   'idle' | 'loading' | 'ready' | 'error'   (the list)
//   skinData: { skinId, textures, project } for the selected skin, or null
//   pending:  true while the selected skin's files aren't loaded yet; the 3D
//             view waits instead of showing the car without its skin
//   reload(selectId): read everything again (after saving) and select `selectId`
//
// For skins made by EDITRace, `textures` holds the CLEAN textures from
// editrace\base\ in place of the painted ones, and `project` holds the
// layers, so editing continues exactly where it was left.

import { useCallback, useEffect, useState } from 'react'

/** The skin's textures, with the project's clean base versions swapped in. */
function editableTextures(textures, project) {
  if (!project) return textures
  const base = new Map(project.base.map((t) => [t.name.toLowerCase(), t]))
  return [
    ...textures.filter((t) => !base.has(t.name.toLowerCase())),
    ...project.base
  ]
}

export function useSkins(carId) {
  const [skins, setSkins] = useState([])
  const [status, setStatus] = useState('idle')
  const [selectedSkinId, setSelectedSkinId] = useState(null)
  const [skinData, setSkinData] = useState(null)
  const [error, setError] = useState(null)
  const [reloadCount, setReloadCount] = useState(0) // +1 = read the list and the selected skin again

  // A different car: forget the previous car's skin straight away.
  useEffect(() => {
    setSelectedSkinId(null)
    setSkinData(null)
    setError(null)
  }, [carId])

  // Read the list of skins.
  useEffect(() => {
    if (!carId) {
      setSkins([])
      setStatus('idle')
      return
    }
    let cancelled = false
    setStatus('loading')
    window.editrace.listSkins(carId).then((res) => {
      if (cancelled) return
      const list = res.ok ? res.data : []
      setSkins(list)
      setStatus(res.ok ? 'ready' : 'error')
      if (!res.ok) setError(res.error.message)
      // Keep the current choice if it still exists; otherwise the first skin
      // (that's the one the game shows by default).
      setSelectedSkinId((current) => (list.some((s) => s.id === current) ? current : (list[0]?.id ?? null)))
    })
    return () => {
      cancelled = true
    }
  }, [carId, reloadCount])

  // Load the selected skin's files. The previous skin stays until the new one
  // has arrived (and pending tells the UI a new one is on its way).
  useEffect(() => {
    if (!carId || !selectedSkinId) {
      setSkinData(null)
      return
    }
    let cancelled = false
    window.editrace.loadSkin(carId, selectedSkinId).then((res) => {
      if (cancelled) return
      if (res.ok) {
        const { skinId, textures, project } = res.data
        setSkinData({ skinId, textures: editableTextures(textures, project), project })
        setError(null)
      } else {
        setError(res.error.message)
        setSkinData({ skinId: selectedSkinId, textures: [], project: null }) // show the car anyway
      }
    })
    return () => {
      cancelled = true
    }
  }, [carId, selectedSkinId, reloadCount])

  // The skin to show is selected straight away, not when the list arrives:
  // otherwise the previously selected skin is loaded again first (and briefly
  // shown), and the wish would linger for the next car.
  const reload = useCallback((selectId = null) => {
    if (selectId) setSelectedSkinId(selectId)
    setReloadCount((n) => n + 1)
  }, [])

  const pending = status === 'loading' || (selectedSkinId !== null && skinData?.skinId !== selectedSkinId)

  return { skins, status, selectedSkinId, selectSkin: setSelectedSkinId, skinData, pending, error, reload }
}
