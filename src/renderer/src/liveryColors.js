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
  }
  recent.forEach(add)
  return colors.slice(0, 16)
}
