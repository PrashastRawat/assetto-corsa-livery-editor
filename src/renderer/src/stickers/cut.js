// Cutting a sticker along a line the user drew on it, on the car
// (viewer/StickerTool.jsx). The line is a list of points { x, y } from 0 to 1
// across and down the picture.
//
// The cut picture keeps its full size, with see-through parts where something
// was cut away. So the sticker's place and size don't change, and what's left
// stays exactly where it was. `trim` (decalMath.js) remembers which part is left.

import { decodeStickerImage } from '../three/stickerTexture.js'

/**
 * The part of the picture that's left: { x, y, w, h }, 0..1. Null if the line misses the sticker.
 * @param {object} [trim]  what was left after an earlier cut
 */
export function trimAfterCut(points, keepInside, trim = { x: 0, y: 0, w: 1, h: 1 }) {
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const left = Math.max(trim.x, Math.min(...xs))
  const top = Math.max(trim.y, Math.min(...ys))
  const w = Math.min(trim.x + trim.w, Math.max(...xs)) - left
  const h = Math.min(trim.y + trim.h, Math.max(...ys)) - top
  if (!(w > 0.004 && h > 0.004)) return null
  return keepInside ? { x: left, y: top, w, h } : trim // a hole: the sticker stays as big as it was
}

/**
 * Cut the picture. Everything outside the line goes, or everything inside it.
 * @returns {Promise<{ name: string, mime: string, bytes: Uint8Array }>}
 */
export async function cutPicture(image, points, keepInside) {
  const bitmap = await decodeStickerImage(image)
  const { width, height } = bitmap
  const canvas = new OffscreenCanvas(width, height)
  const g = canvas.getContext('2d')
  g.drawImage(bitmap, 0, 0)
  bitmap.close()
  g.globalCompositeOperation = keepInside ? 'destination-in' : 'destination-out'
  g.beginPath()
  points.forEach((p) => g.lineTo(p.x * width, p.y * height))
  g.closePath()
  g.fill()
  const blob = await canvas.convertToBlob({ type: 'image/png' })
  return { name: image.name, mime: 'image/png', bytes: new Uint8Array(await blob.arrayBuffer()) }
}
