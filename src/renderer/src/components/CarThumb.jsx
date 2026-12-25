// A car's picture (CarList, StartScreen). It is asked for only when it
// scrolls into view, and kept for the rest of the session, so a list of
// 300 cars stays smooth. Cars without a picture show their brand's initials.

import { useEffect, useRef, useState } from 'react'

// shortcut: kept by car id only, so after switching to another Assetto Corsa
// folder a car with the same id shows the old picture until EDITRace restarts.
const urls = new Map() // car id -> Promise of an object URL, or null

function previewUrl(carId) {
  if (!urls.has(carId)) {
    urls.set(
      carId,
      window.editrace
        .carPreview(carId)
        .then((res) => (res.ok && res.data ? URL.createObjectURL(new Blob([res.data], { type: 'image/jpeg' })) : null))
    )
  }
  return urls.get(carId)
}

const initials = (text) =>
  text
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('')

export default function CarThumb({ carId, label = '', className = '' }) {
  const box = useRef(null)
  const [url, setUrl] = useState(undefined) // undefined = not asked yet, null = no picture

  useEffect(() => {
    let cancelled = false
    setUrl(undefined)
    // rootMargin: start a little before the picture scrolls into view.
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        observer.disconnect()
        previewUrl(carId).then((u) => !cancelled && setUrl(u))
      },
      { rootMargin: '200px' }
    )
    observer.observe(box.current)
    return () => {
      cancelled = true
      observer.disconnect()
    }
  }, [carId])

  return (
    <div ref={box} className={`flex items-center justify-center overflow-hidden bg-gradient-to-br from-zinc-800 to-zinc-900 ${className}`}>
      {url ? (
        <img src={url} alt="" className="h-full w-full object-cover" draggable={false} />
      ) : (
        url === null && <span className="text-xs font-semibold text-zinc-500">{initials(label)}</span>
      )}
    </div>
  )
}
