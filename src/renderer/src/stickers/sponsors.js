// Sponsor stickers for made-up brands, drawn for EDITRace: a name in one of
// the racing fonts on a badge (slanted, oval, box, or plain with a swoosh),
// in two colours. None of these brands exist. Real logos belong to their
// companies; your own go in "My stickers".
//
// Like a text sticker, the picture remembers how it was made (its "spec":
// which sponsor and both colours), so the colours can be changed later.

import { FONTS } from './textSticker.js'

/** style: the badge behind the name. tagline: small text under it (or none). */
export const SPONSORS = [
  { id: 'veloxa', name: 'VELOXA', tagline: 'RACING FUEL', font: 'Russo One', style: 'slant' },
  { id: 'turbino', name: 'TURBINO', tagline: '', font: 'Black Ops One', style: 'box' },
  { id: 'novagrip', name: 'NOVAGRIP', tagline: 'TYRES', font: 'Bebas Neue', style: 'oval' },
  { id: 'kronoil', name: 'KRONOIL', tagline: 'MOTOR OIL', font: 'Anton', style: 'box' },
  { id: 'zephyra', name: 'ZEPHYRA', tagline: '', font: 'Orbitron', style: 'plain' },
  { id: 'gridforge', name: 'GRIDFORGE', tagline: 'BRAKES', font: 'Racing Sans One', style: 'slant' },
  { id: 'hexawatt', name: 'HEXAWATT', tagline: 'ENERGY', font: 'Russo One', style: 'oval' },
  { id: 'apexline', name: 'APEXLINE', tagline: '', font: 'Racing Sans One', style: 'plain' }
]

export const sponsorById = (id) => SPONSORS.find((s) => s.id === id) ?? null

/** A sane sponsor spec from anything (a saved project file can contain anything), or null. */
export function cleanSponsorSpec(spec) {
  if (!sponsorById(spec?.id)) return null
  const color = (value, fallback) => (/^#[0-9a-f]{6}$/i.test(value ?? '') ? value : fallback)
  return { id: spec.id, color: color(spec.color, '#ffffff'), color2: color(spec.color2, '#111111') }
}

const SIZE = 160 // pixels of the name's letters: sharp on a big sticker

/** The badge's outline, as a path on `ctx`. */
function badge(ctx, style, width, height) {
  ctx.beginPath()
  if (style === 'slant') {
    const lean = height * 0.35
    ctx.moveTo(lean, 0)
    ctx.lineTo(width, 0)
    ctx.lineTo(width - lean, height)
    ctx.lineTo(0, height)
  } else if (style === 'oval') {
    ctx.ellipse(width / 2, height / 2, width / 2 - 2, height / 2 - 2, 0, 0, Math.PI * 2)
  } else if (style === 'box') {
    ctx.roundRect(0, 0, width, height, SIZE * 0.12)
  } else {
    // plain: a swoosh under the name, thin at the start, thicker at the end
    const y = height - SIZE * 0.08
    ctx.moveTo(width * 0.08, y)
    ctx.quadraticCurveTo(width * 0.5, y + SIZE * 0.02, width * 0.94, y - SIZE * 0.2)
    ctx.quadraticCurveTo(width * 0.55, y - SIZE * 0.06, width * 0.08, y)
  }
  ctx.closePath()
}

/**
 * Draw a sponsor sticker in `color` (the name) on `color2` (the badge).
 * @returns {Promise<{name: string, mime: string, bytes: Uint8Array, sponsor: object}>}
 */
export async function renderSponsor(rawSpec) {
  const spec = cleanSponsorSpec(rawSpec)
  if (!spec) throw new Error('Unknown sponsor.')
  const sponsor = sponsorById(spec.id)
  const weight = FONTS.find((f) => f.family === sponsor.font)?.weight ?? 400
  const font = `${weight} ${SIZE}px "${sponsor.font}"`
  const small = `${weight} ${Math.round(SIZE * 0.3)}px "${sponsor.font}"`
  await document.fonts.load(font, sponsor.name) // the font file must be ready before drawing

  const measure = document.createElement('canvas').getContext('2d')
  measure.font = font
  const m = measure.measureText(sponsor.name)
  const textWidth = Math.ceil(m.actualBoundingBoxLeft + m.actualBoundingBoxRight)
  const textHeight = Math.ceil(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent)
  const tagline = sponsor.tagline ? Math.round(SIZE * 0.42) : 0
  const padX = Math.round(SIZE * ({ oval: 0.7, slant: 0.55 }[sponsor.style] ?? 0.3))
  const padY = Math.round(SIZE * (sponsor.style === 'oval' ? 0.35 : 0.22))
  const swoosh = sponsor.style === 'plain' ? Math.round(SIZE * 0.3) : 0

  const canvas = document.createElement('canvas')
  canvas.width = textWidth + padX * 2
  canvas.height = textHeight + tagline + padY * 2 + swoosh
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = spec.color2
  badge(ctx, sponsor.style, canvas.width, canvas.height)
  ctx.fill()

  ctx.fillStyle = spec.color
  ctx.font = font
  ctx.fillText(sponsor.name, padX + m.actualBoundingBoxLeft, padY + m.actualBoundingBoxAscent)
  if (sponsor.tagline) {
    ctx.font = small
    ctx.textAlign = 'center'
    ctx.fillText(sponsor.tagline, canvas.width / 2, padY + textHeight + tagline * 0.85)
  }

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  return { name: `Sponsor: ${sponsor.name}`, mime: 'image/png', bytes: new Uint8Array(await blob.arrayBuffer()), sponsor: spec }
}
