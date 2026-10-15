// Complete looks: a whole livery in one click (body colour, rims, calipers,
// windows, stripes, numbers), like the ready-made liveries of a racing game.
// The names are made up: no real team's or sponsor's colours.
//
// A look is plain data. makeLook() turns its designs into stickers (the
// same designs as the Designs tab), lookEdit() paints the body and parts,
// and lookPreviewUrl() draws a small side view of a car in its colours.

import { normalizeHex } from '../liveryColors.js'
import { brightness, colourScheme, designById } from './designs.js'

/**
 * parts: rims / calipers / carbon get a colour; windows / lights get a darkness (0..1).
 * @type {{ id: string, name: string, body: string, accent: string, number: string, designs: string[], parts: object }[]}
 */
export const LOOKS = [
  { id: 'classic-racer', name: 'Classic racer', body: '#f4f4f5', accent: '#1d4ed8', number: '5', designs: ['racing-stripes', 'bonnet-roundel'], parts: { rims: '#d9d9d9', calipers: '#1d4ed8' } },
  { id: 'midnight', name: 'Midnight', body: '#0b0b0d', accent: '#5a5a5a', number: '', designs: ['speed-lines'], parts: { rims: '#111111', calipers: '#c8102e', windows: 0.85, lights: 0.6 } },
  { id: 'rally', name: 'Rally', body: '#f4f4f5', accent: '#f97316', number: '21', designs: ['side-stripe', 'door-numbers'], parts: { rims: '#f4f4f5', calipers: '#f97316' } },
  { id: 'retro', name: 'Retro', body: '#facc15', accent: '#111111', number: '', designs: ['centre-stripe'], parts: { rims: '#111111' } },
  { id: 'neon-street', name: 'Neon street', body: '#1c1f24', accent: '#39ff14', number: '', designs: ['speed-lines', 'bonnet-flames'], parts: { rims: '#39ff14', calipers: '#39ff14', windows: 0.7 } },
  { id: 'pastel', name: 'Pastel', body: '#bae1ff', accent: '#ffb3ba', number: '', designs: ['two-tone-roof'], parts: { rims: '#f4f4f5', calipers: '#ffb3ba' } }
]

export const lookById = (id) => LOOKS.find((look) => look.id === id) ?? null

/** The look's stickers, placed on this car. */
export async function makeLook(look, surface) {
  const items = []
  for (const id of look.designs) items.push(...(await designById(id).make({ surface, accent: look.accent, number: look.number, body: look.body })))
  return items
}

/**
 * A function that paints an edit in the look: the body, and every part the
 * car has (a part with no materials is left alone). For editor.addDesign's `extra`.
 */
export function lookEdit(look) {
  return (edit) => {
    const parts = { ...edit.parts }
    for (const [id, value] of Object.entries(look.parts)) {
      const part = parts[id]
      if (!part || part.materialIds.length === 0) continue
      parts[id] = typeof value === 'number' ? { ...part, enabled: true, darkness: value } : { ...part, enabled: true, color: value }
    }
    return { ...edit, paint: { ...edit.paint, enabled: true, color: look.body, keepTexture: false }, parts }
  }
}

/** A small side view of a car in the look's colours (front to the right), as a data: URL. */
export function lookPreviewUrl(look) {
  const a = look.accent
  const has = (id) => look.designs.includes(id)
  const top = 'M22 30 L50 28 Q62 14 78 12 L108 12 Q120 13 128 26 L148 30'
  const glass = `rgba(20,26,34,${0.45 + 0.5 * (look.parts.windows ?? 0.3)})`
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 70" width="160" height="70">',
    `<path d="M8 50 L8 38 Q10 32 22 30 L50 28 Q62 14 78 12 L108 12 Q120 13 128 26 L148 30 Q154 32 154 40 L154 50 Z" fill="${look.body}" stroke="#00000055"/>`,
    has('two-tone-roof') ? `<path d="M60 22 Q66 13 78 12 L108 12 Q118 13 123 21" fill="none" stroke="${a}" stroke-width="5"/>` : '',
    has('racing-stripes') || has('centre-stripe') ? `<path d="${top}" fill="none" stroke="${a}" stroke-width="3"/>` : '',
    `<path d="M58 27 Q66 16 78 15 L104 15 Q113 16 120 26 Z" fill="${glass}"/>`,
    has('side-stripe') ? `<rect x="12" y="38" width="138" height="3" fill="${a}"/>` : '',
    has('speed-lines') ? `<rect x="60" y="41" width="80" height="2" fill="${a}"/><rect x="40" y="44.5" width="104" height="2" fill="${a}"/><rect x="84" y="48" width="60" height="2" fill="${a}"/>` : '',
    has('chequered') ? `<path d="M16 33h4v3h-4zM24 33h4v3h-4zM20 36h4v3h-4z" fill="#111"/>` : '',
    has('bonnet-flames') ? `<polygon points="152,38 136,33 143,38 130,36 142,42" fill="${a}"/>` : '',
    has('bonnet-roundel') ? `<circle cx="140" cy="29" r="3.5" fill="#fff" stroke="${a}" stroke-width="1.5"/>` : '',
    has('door-numbers') && look.number
      ? `<rect x="80" y="31" width="18" height="12" rx="2" fill="#fff" stroke="#111"/><text x="89" y="40.5" font-family="sans-serif" font-weight="700" font-size="9" text-anchor="middle" fill="#111">${look.number}</text>`
      : '',
    ...[36, 126].map((x) => `<circle cx="${x}" cy="52" r="11" fill="#111"/><circle cx="${x}" cy="52" r="6" fill="${look.parts.rims ?? '#9ca3af'}"/>`),
    '</svg>'
  ].join('')
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

/**
 * "New colours": the same design in a new colour combination. The design
 * stickers' main colour (the one they use most, other than black and white)
 * becomes the new accent, the body colour the new body colour; black and
 * white details (number boards, numbers) stay.
 * @returns {{ body: string, accent: string,
 *   pictures: { decalId: string, kind: 'shape'|'sponsor', spec: object }[] }}
 *   pictures: the design stickers to draw again, with their new specs
 */
export function remixColours({ edit, images, random = Math.random }) {
  const designDecals = edit.decals.filter((d) => d.design)
  const counts = new Map()
  const count = (c) => {
    const hex = normalizeHex(c)
    if (hex && hex !== '#ffffff' && hex !== '#111111') counts.set(hex, (counts.get(hex) ?? 0) + 1)
  }
  for (const decal of designDecals) {
    const image = images.get(decal.imageId)
    if (image?.shape) [image.shape.color, image.shape.color2].forEach(count)
    if (image?.sponsor) count(image.sponsor.color2)
  }
  const oldAccent = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
  const oldBody = normalizeHex(edit.paint.color)
  const { body, accent } = colourScheme(random, oldBody)
  const swap = (c) => {
    const hex = normalizeHex(c)
    if (hex && hex === oldAccent) return accent
    if (hex && hex === oldBody) return body
    return c
  }
  const pictures = []
  for (const decal of designDecals) {
    const image = images.get(decal.imageId)
    if (image?.shape) {
      pictures.push({ decalId: decal.id, kind: 'shape', spec: { ...image.shape, color: swap(image.shape.color), color2: image.shape.color2 && swap(image.shape.color2) } })
    } else if (image?.sponsor) {
      const color2 = swap(image.sponsor.color2)
      pictures.push({ decalId: decal.id, kind: 'sponsor', spec: { ...image.sponsor, color2, color: brightness(color2) < 0.6 ? '#ffffff' : '#111111' } })
    }
  }
  return { body, accent, pictures }
}
