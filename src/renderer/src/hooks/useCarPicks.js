// The cars you starred (favourites) and the ones you opened last (recent),
// remembered between runs in localStorage (a small store the browser part
// of Electron keeps on disk for this app).

import { useCallback, useState } from 'react'

const FAVOURITES = 'editrace.favouriteCars'
const RECENT = 'editrace.recentCars'
export const MAX_RECENT = 8

/** The list with `id` added, or taken out if it was there. */
export const toggled = (list, id) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id])

/** `id` moved to the front, without repeats, at most MAX_RECENT long. */
export const withRecent = (list, id) => [id, ...list.filter((x) => x !== id)].slice(0, MAX_RECENT)

function read(key) {
  try {
    const list = JSON.parse(localStorage.getItem(key))
    return Array.isArray(list) ? list.filter((id) => typeof id === 'string') : []
  } catch {
    return [] // missing or damaged: start empty
  }
}

export function useCarPicks() {
  const [favourites, setFavourites] = useState(() => read(FAVOURITES))
  const [recent, setRecent] = useState(() => read(RECENT))

  const toggleFavourite = useCallback((id) => {
    setFavourites((list) => {
      const next = toggled(list, id)
      localStorage.setItem(FAVOURITES, JSON.stringify(next))
      return next
    })
  }, [])

  const addRecent = useCallback((id) => {
    setRecent((list) => {
      const next = withRecent(list, id)
      localStorage.setItem(RECENT, JSON.stringify(next))
      return next
    })
  }, [])

  return { favourites, recent, toggleFavourite, addRecent }
}
