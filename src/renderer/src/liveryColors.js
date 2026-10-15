// "Your car's colours": every colour the livery uses, so the same purple can
// be picked again for a sticker, a number's outline, the rims...
//
// Collected from the edit itself (body paint, coloured parts, sticker
// colours, text and shape colours) plus colours picked from the car.

const HEX = /^#[0-9a-f]{6}$/i

/** "#ABCDEF" -> "#abcdef"; anything that isn't a 6-digit colour -> null. */
export function normalizeHex(value) {
  return typeof value === 'string' && HEX.test(value) ? value.toLowerCase() : null
}

/**
 * @param {object} args
 * @param {object} args.edit             the livery being edited (useLiveryEditor)
 * @param {Map<string, object>} args.images  sticker pictures (with their text/shape settings)
 * @param {string[]} [args.recent]       colours picked from the car, newest first
 * @returns {string[]} up to 16 colours, most important first, no duplicates
 */
export function liveryColors({ edit, images, recent = [] }) {
  const colors = []
  const add = (value) => {
    const hex = normalizeHex(value)
    if (hex && !colors.includes(hex)) colors.push(hex)
  }
  if (edit.paint?.enabled) add(edit.paint.color)
  for (const part of Object.values(edit.parts ?? {})) if (part.enabled) add(part.color)
  for (const decal of edit.decals ?? []) {
    if (normalizeHex(decal.tint) !== '#ffffff') add(decal.tint) // white = "own colours", not a choice
    const image = images.get(decal.imageId)
    if (image?.text) {
      add(image.text.color)
      if (image.text.outline) add(image.text.outlineColor)
    }
    if (image?.shape) {
      add(image.shape.color)
      add(image.shape.color2)
    }
    if (image?.sponsor) {
      add(image.sponsor.color)
      add(image.sponsor.color2)
    }
  }
  recent.forEach(add)
  return colors.slice(0, 16)
}

// ------------------------------------------------- the "More colours" panel --

/**
 * Colour as hue (0-360 degrees around the colour wheel), saturation (0 grey
 * to 1 full colour) and value/brightness (0 black to 1 bright). People think
 * in these three more easily than in red, green and blue.
 */
export function hexToHsv(hex) {
  const n = parseInt(normalizeHex(hex)?.slice(1) ?? '000000', 16)
  const r = ((n >> 16) & 255) / 255
  const g = ((n >> 8) & 255) / 255
  const b = (n & 255) / 255
  const max = Math.max(r, g, b)
  const d = max - Math.min(r, g, b)
  let h = 0
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h = (h * 60 + 360) % 360
  }
  return { h, s: max > 0 ? d / max : 0, v: max }
}

/** The other way round: { h, s, v } to "#rrggbb". */
export function hsvToHex({ h, s, v }) {
  const hue = ((h % 360) + 360) % 360
  const c = v * s
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1))
  const m = v - c
  const [r, g, b] =
    hue < 60 ? [c, x, 0] : hue < 120 ? [x, c, 0] : hue < 180 ? [0, c, x] : hue < 240 ? [0, x, c] : hue < 300 ? [x, 0, c] : [c, 0, x]
  return `#${[r, g, b].map((k) => Math.round((k + m) * 255).toString(16).padStart(2, '0')).join('')}`
}

/** Ready-made palettes, like a paint shop's colour cards. */
export const COLOUR_PRESETS = [
  { name: 'Racing', colors: ['#d40000', '#ff2800', '#0a3d91', '#003399', '#00594f', '#f5c400', '#ff6f00', '#f2f2f2'] },
  { name: 'Neon', colors: ['#39ff14', '#00fff7', '#ff00e5', '#fffb00', '#ff5e00', '#7d00ff', '#00a2ff', '#ff0055'] },
  { name: 'Pastel', colors: ['#ffb3ba', '#ffdfba', '#ffffba', '#baffc9', '#bae1ff', '#d7baff', '#f1cbff', '#c9f7f5'] },
  { name: 'Dark', colors: ['#0b0b0d', '#1c1f24', '#2e3238', '#3a2a1e', '#1b2a3a', '#2b1b2e', '#123524', '#5a5a5a'] }
]

/**
 * Colours that go with `hex`, by turning around the colour wheel: the
 * opposite colour (180 degrees), two neighbours (30 degrees either way) and
 * a "triad" (120 degrees either way). A grey goes with anything, so it gets
 * a few classics instead.
 */
export function matchingColours(hex) {
  const { h, s, v } = hexToHsv(hex)
  if (s < 0.12) return ['#ffffff', '#111111', '#c0c0c0', '#c8102e', '#1d4ed8']
  const saturation = Math.max(s, 0.55)
  const value = Math.max(v, 0.45)
  return [180, 30, -30, 120, -120].map((turn) => hsvToHex({ h: h + turn, s: saturation, v: value }))
}
