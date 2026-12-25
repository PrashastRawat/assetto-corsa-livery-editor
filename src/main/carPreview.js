// A small picture of a car for the car list and the start screen.
//
// Cars have no picture of their own, but their skins do: each skin folder
// usually has a preview.jpg (the game's showroom photo). We use the one of
// the first skin that has it, the car's default look, shrunk by Windows (the
// same thumbnails Explorer shows), so the list stays light even with 300 cars.

import { nativeImage } from 'electron'
import { join } from 'node:path'
import { carsFolder } from './acFolder.js'
import { listFolder } from './folderEntries.js'
import { assertPlainName } from './safeName.js'

const SIZE = { width: 640, height: 360 }
const PICTURES = ['preview.jpg', 'preview.png']
const cache = new Map() // "<AC folder>|<car id>" -> JPEG bytes, or null for "no picture"

async function makePreview(acRoot, carId) {
  const skinsDir = join(carsFolder(acRoot), carId, 'skins')
  let entries
  try {
    entries = await listFolder(skinsDir)
  } catch {
    return null // no skins folder
  }
  const skins = entries
    .filter((e) => e.kind === 'folder')
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true }))
  for (const skin of skins.slice(0, 5)) {
    for (const file of PICTURES) {
      try {
        const image = await nativeImage.createThumbnailFromPath(join(skinsDir, skin, file), SIZE)
        if (!image.isEmpty()) return new Uint8Array(image.toJPEG(80))
      } catch {
        // missing or not a picture: try the next one
      }
    }
  }
  return null
}

/** JPEG bytes of a small picture of the car, or null if none of its skins has one. */
export async function carPreview(acRoot, carId) {
  assertPlainName(carId, 'car id')
  const key = `${acRoot}|${carId}`
  if (!cache.has(key)) cache.set(key, await makePreview(acRoot, carId))
  return cache.get(key)
}
