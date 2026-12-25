// Cutting a sticker's picture along a line the user drew (CutDialog.jsx).
// The line is a list of points { x, y } from 0 to 1 across and down the picture.

import { decodeStickerImage } from '../three/stickerTexture.js'

/** The part of the picture that's left after a cut, as fractions: { x, y, w, h }. */
export function cutBox(points, keepInside) {
  if (!keepInside) return { x: 0, y: 0, w: 1, h: 1 } // a hole: the picture stays as big as it was
  const clamp = (v) => Math.min(1, Math.max(0, v))
  const xs = points.map((p) => clamp(p.x))
  const ys = points.map((p) => clamp(p.y))
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

/**
 * What changes on the sticker so the piece that's left doesn't move or grow
 * on the car: its size, and how far (metres) its centre shifts along its own
 * right (dx) and up (dy).
 */
export function cutPlacement(decal, box) {
  const height = decal.width * decal.aspect
  return {
    size: { width: decal.width * box.w, aspect: (decal.aspect * box.h) / box.w },
    dx: (box.x + box.w / 2 - 0.5) * decal.width * (decal.flip ? -1 : 1),
    dy: (0.5 - box.y - box.h / 2) * height
  }
}

/**
 * Cut the picture. Everything outside the line goes, or everything inside it.
 * @returns {Promise<{ picked: { name: string, mime: string, bytes: Uint8Array }, box: object }>}
 */
export async function cutPicture(image, points, keepInside) {
  const bitmap = await decodeStickerImage(image)
  const { width, height } = bitmap
  const box = cutBox(points, keepInside)
  // Whole pixels, and the box to match, so nothing shifts by half a pixel.
  const left = Math.floor(box.x * width)
  const top = Math.floor(box.y * height)
  const w = Math.max(1, Math.ceil((box.x + box.w) * width) - left)
  const h = Math.max(1, Math.ceil((box.y + box.h) * height) - top)
  const canvas = new OffscreenCanvas(w, h)
  const g = canvas.getContext('2d')
  g.translate(-left, -top)
  g.drawImage(bitmap, 0, 0)
  bitmap.close()
  g.globalCompositeOperation = keepInside ? 'destination-in' : 'destination-out'
  g.beginPath()
  points.forEach((p) => g.lineTo(p.x * width, p.y * height))
  g.closePath()
  g.fill()
  const blob = await canvas.convertToBlob({ type: 'image/png' })
  return {
    picked: { name: image.name, mime: 'image/png', bytes: new Uint8Array(await blob.arrayBuffer()) },
    box: { x: left / width, y: top / height, w: w / width, h: h / height }
  }
}
