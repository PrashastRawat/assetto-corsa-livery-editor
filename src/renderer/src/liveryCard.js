// A "livery card": a picture to share, like the cards racing games show
// for a finished design. The car (a photo of the 3D view), and under it a
// band with the livery's name, the car's name, its colours as dots, and
// "Made with EDITRace". Drawn on a canvas, saved as a PNG.

import { FONTS } from './stickers/textSticker.js'

const BAND = 120 // pixels of the name band under the photo

/**
 * @param {object} args
 * @param {Uint8Array} args.photo    the car, e.g. 1600 x 900 (viewRef.capture)
 * @param {string} args.title        the livery's name
 * @param {string} args.subtitle     the car's name
 * @param {string[]} args.colors     the livery's colours (the first is the accent line)
 * @returns {Promise<Uint8Array>} the card as PNG bytes
 */
export async function makeLiveryCard({ photo, title, subtitle, colors }) {
  const picture = await createImageBitmap(new Blob([photo]))
  // Its size is read before close(): a closed picture says it's 0 x 0.
  const { width, height: top } = picture
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = top + BAND
  const ctx = canvas.getContext('2d')

  ctx.drawImage(picture, 0, 0)
  picture.close() // frees its memory

  // The band: dark, with a thin line in the livery's first colour on top.
  ctx.fillStyle = '#0b0d12'
  ctx.fillRect(0, top, width, BAND)
  ctx.fillStyle = colors[0] ?? '#e11d48'
  ctx.fillRect(0, top, width, 6)

  const font = FONTS.find((f) => f.family === 'Russo One') ?? FONTS[0]
  const big = `${font.weight} 46px "${font.family}"`
  await document.fonts.load(big, title)
  ctx.fillStyle = '#ffffff'
  ctx.font = big
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(title.slice(0, 40), 40, top + 62)
  ctx.fillStyle = '#a1a1aa'
  ctx.font = '24px "Segoe UI", system-ui, sans-serif'
  ctx.fillText(subtitle.slice(0, 60), 40, top + 98)

  // The colours as dots, right-aligned, then the signature under them.
  const dots = colors.slice(0, 6)
  dots.forEach((color, i) => {
    const x = width - 40 - 22 - (dots.length - 1 - i) * 56
    ctx.beginPath()
    ctx.arc(x, top + 52, 20, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
    ctx.lineWidth = 3
    ctx.strokeStyle = '#ffffff55'
    ctx.stroke()
  })
  ctx.fillStyle = '#71717a'
  ctx.font = '18px "Segoe UI", system-ui, sans-serif'
  ctx.textAlign = 'right'
  ctx.fillText('Made with EDITRace', width - 40, top + 102)

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  return new Uint8Array(await blob.arrayBuffer())
}
