// Text and numbers as stickers: names, race numbers, "SPONSOR" lettering.
//
// The text is drawn on a canvas in a racing-style font and saved as a PNG
// picture, which then works like any other sticker. How it was made (the
// "spec") is kept with the picture, so the text can be edited later
// (StickerLibrary.jsx, "Edit text").
//
// The fonts come from the @fontsource packages: free fonts under the SIL
// Open Font Licence (notice in THIRD-PARTY-NOTICES.md), bundled with the
// app, so they work offline. Importing a package's CSS makes Vite include
// the font file and tells the page about it (@font-face).

import '@fontsource/anton/latin.css'
import '@fontsource/bebas-neue/latin.css'
import '@fontsource/black-ops-one/latin.css'
import '@fontsource/orbitron/latin-700.css'
import '@fontsource/racing-sans-one/latin.css'
import '@fontsource/russo-one/latin.css'

/** [CSS font family, weight] */
export const FONTS = [
  ['Racing Sans One', 400],
  ['Bebas Neue', 400],
  ['Russo One', 400],
  ['Anton', 400],
  ['Orbitron', 700],
  ['Black Ops One', 400]
].map(([family, weight]) => ({ family, weight }))

export const DEFAULT_TEXT = {
  text: '42',
  font: 'Racing Sans One',
  color: '#ffffff',
  outline: true,
  outlineColor: '#111111',
  italic: false
}

const FONT_SIZE = 240 // pixels: big enough to stay sharp on a large sticker
const MAX_LENGTH = 40

/**
 * A sane spec from anything (a saved project file can contain anything).
 * @returns {typeof DEFAULT_TEXT}
 */
export function cleanTextSpec(spec) {
  const color = (value, fallback) => (/^#[0-9a-f]{6}$/i.test(value ?? '') ? value : fallback)
  const font = FONTS.some((f) => f.family === spec?.font) ? spec.font : DEFAULT_TEXT.font
  return {
    text: String(spec?.text ?? DEFAULT_TEXT.text).slice(0, MAX_LENGTH),
    font,
    color: color(spec?.color, DEFAULT_TEXT.color),
    outline: spec?.outline !== false,
    outlineColor: color(spec?.outlineColor, DEFAULT_TEXT.outlineColor),
    italic: Boolean(spec?.italic)
  }
}

/** The CSS "font" string for a spec, at `size` pixels. */
function cssFont(spec, size) {
  const { weight } = FONTS.find((f) => f.family === spec.font)
  return `${spec.italic ? 'italic ' : ''}${weight} ${size}px "${spec.font}"`
}

/**
 * Draw the text and return it as a sticker picture.
 * @returns {Promise<{name: string, mime: string, bytes: Uint8Array, text: object}>}
 */
export async function renderTextSticker(rawSpec) {
  const spec = cleanTextSpec(rawSpec)
  const text = spec.text.trim() || ' '
  const font = cssFont(spec, FONT_SIZE)
  await document.fonts.load(font, text) // make sure the font file is ready before drawing

  const outline = spec.outline ? Math.round(FONT_SIZE * 0.07) : 0
  const measure = document.createElement('canvas').getContext('2d')
  measure.font = font
  const metrics = measure.measureText(text)
  const pad = outline + Math.round(FONT_SIZE * 0.08)
  const width = Math.ceil(metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight) + pad * 2
  const height = Math.ceil(metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent) + pad * 2

  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, width)
  canvas.height = Math.max(1, height)
  const ctx = canvas.getContext('2d')
  ctx.font = font
  ctx.lineJoin = 'round'
  const x = pad + metrics.actualBoundingBoxLeft
  const y = pad + metrics.actualBoundingBoxAscent
  if (outline) {
    // The outline is drawn first and twice as wide: half of it is covered by the letters.
    ctx.strokeStyle = spec.outlineColor
    ctx.lineWidth = outline * 2
    ctx.strokeText(text, x, y)
  }
  ctx.fillStyle = spec.color
  ctx.fillText(text, x, y)

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  return { name: `Text: ${text}`, mime: 'image/png', bytes: new Uint8Array(await blob.arrayBuffer()), text: spec }
}
