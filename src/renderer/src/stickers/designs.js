// Ready-made designs, like the wraps of a racing game: one click places
// several stickers on the car for you (racing stripes, door numbers...).
//
// Each design measures the car (`surface.box`) and finds the paint with rays
// shot from outside (`surface.probe`, see three/carSurface.js). It returns
// ordinary stickers, so once added they can be moved, recoloured or deleted
// like any other. Directions are CAR space: X across, Y up, Z forward.

import { shapeById, shapeImage } from './shapes.js'
import { renderSponsor } from './sponsors.js'
import { renderTextSticker } from './textSticker.js'

const clamp = (value, low, high) => Math.min(high, Math.max(low, value))
const middle = (box, axis) => (box.min[axis] + box.max[axis]) / 2
const size = (box, axis) => box.max[axis] - box.min[axis]

/** Where a hit is, as sticker fields. */
const at = (hit) => ({ x: hit.point.x, y: hit.point.y, z: hit.point.z, nx: hit.normal.x, ny: hit.normal.y, nz: hit.normal.z })

/** The paint on the car's right side (+X) at height y, position z. A mirrored twin covers the left. */
const sideHit = ({ box, probe }, y, z) => probe([box.max.x + 1, y, z], [-1, 0, 0])

/** The paint seen from straight above, at position z along the car. */
const topHit = ({ box, probe }, z) => probe([0, box.max.y + 1, z], [0, -1, 0])

/**
 * A sticker lying on top of the car at position z (`across` x `along` metres), projected
 * straight down from the highest paint under it. A sticker's box reaches only 3 cm above
 * its centre (decalMath.js), so centring it on one hit of a sloping or vented bonnet cut
 * off everything higher; and the bonnet's tilted normal could turn the picture upside down.
 */
function onTop(surface, z, across, along) {
  let y = -Infinity
  for (let i = 0; i <= 4; i++) {
    for (let j = 0; j <= 4; j++) {
      const hit = surface.probe([(i / 4 - 0.5) * across, surface.box.max.y + 1, z + (j / 4 - 0.5) * along], [0, -1, 0])
      if (hit) y = Math.max(y, hit.point.y)
    }
  }
  return { x: 0, y, z, nx: 0, ny: 1, nz: 0, fit: 'project' }
}

const numberPicture = (number, font = 'Racing Sans One') => renderTextSticker({ text: number, font, color: '#111111', outline: false })

/**
 * The designs. make({ surface, accent, number, font, body }) returns the stickers
 * (font: the numbers' font, one of textSticker.js FONTS; body: the car's
 * colour if it's painted, for designs that must stand out):
 * { picked (the picture), x, y, z, nx, ny, nz, and any other sticker setting }.
 * An empty list means the design found no good spot on this car.
 */
export const DESIGNS = [
  {
    id: 'racing-stripes',
    name: 'Racing stripes',
    hint: 'Two stripes from nose to tail',
    preview: 'twin-stripes',
    async make({ surface, accent }) {
      const { box } = surface
      const width = clamp(size(box, 'x') * 0.26, 0.3, 0.6)
      // One sticker, projected straight down from above the whole car, lands
      // on everything facing up: bonnet, roof, boot, even a rear wing.
      return [{
        picked: shapeImage(shapeById('twin-stripes'), { color: accent }),
        x: 0, y: box.max.y, z: middle(box, 'z'), nx: 0, ny: 1, nz: 0,
        width, aspect: (size(box, 'z') * 1.02) / width, fit: 'project'
      }]
    }
  },
  {
    id: 'side-stripe',
    name: 'Side stripe',
    hint: 'A long stripe along both sides',
    preview: 'stripe',
    async make({ surface, accent }) {
      const { box } = surface
      const y = box.min.y + size(box, 'y') * 0.42
      const hit = sideHit(surface, y, middle(box, 'z'))
      if (!hit) return []
      const width = size(box, 'z') * 0.92
      return [{
        picked: shapeImage(shapeById('stripe'), { color: accent }),
        x: hit.point.x, y, z: middle(box, 'z'), nx: 1, ny: 0, nz: 0,
        width, aspect: 0.1 / width, fit: 'project', mirror: true, mirrorFlip: true
      }]
    }
  },
  {
    id: 'door-numbers',
    name: 'Door numbers',
    hint: 'A number board on both doors',
    preview: 'number-board',
    async make({ surface, number, font }) {
      const { box } = surface
      const hit = sideHit(surface, box.min.y + size(box, 'y') * 0.45, middle(box, 'z') + size(box, 'z') * 0.06)
      if (!hit) return []
      const width = clamp(size(box, 'z') * 0.13, 0.35, 0.65)
      const both = { mirror: true, fit: 'wrap' } // the twin reads the right way round
      const board = { picked: shapeImage(shapeById('number-board'), { color: '#111111', color2: '#ffffff' }), ...at(hit), width, ...both }
      if (!number.trim()) return [board]
      return [board, { picked: await numberPicture(number, font), ...at(hit), width: width * 0.55, ...both }]
    }
  },
  {
    id: 'bonnet-roundel',
    name: 'Bonnet roundel',
    hint: 'A number in a roundel on the bonnet',
    preview: 'roundel',
    async make({ surface, accent, number, font }) {
      const { box } = surface
      const z = box.max.z - size(box, 'z') * 0.17
      const hit = topHit(surface, z)
      if (!hit || hit.normal.y < 0.5) return [] // no bonnet facing up there
      const width = clamp(size(box, 'x') * 0.3, 0.35, 0.6)
      // rotation 180: the number reads the right way up from in front of the car.
      const place = { ...onTop(surface, z, width, width), rotation: 180 }
      const roundel = { picked: shapeImage(shapeById('roundel'), { color: accent, color2: '#ffffff' }), ...place, width }
      if (!number.trim()) return [roundel]
      return [roundel, { picked: await numberPicture(number, font), ...place, width: width * 0.5 }]
    }
  }
]

DESIGNS.push(
  {
    id: 'two-tone-roof',
    name: 'Two-tone roof',
    hint: 'The roof in your colour',
    preview: 'rounded',
    async make({ surface, accent }) {
      const { box } = surface
      // Look down at 41 spots from the nose to the tail; the roof is the
      // highest run of spots that face up.
      const steps = 40
      const step = size(box, 'z') / steps
      const tops = []
      for (let i = 0; i <= steps; i++) {
        const hit = topHit(surface, box.min.z + i * step)
        tops.push(hit && hit.normal.y > 0.8 ? hit.point : null)
      }
      const found = tops.filter(Boolean)
      if (found.length === 0) return []
      const highest = Math.max(...found.map((p) => p.y))
      let first = tops.findIndex((p) => p && p.y === highest)
      let last = first
      const onRoof = (p) => p && p.y > highest - 0.06
      while (first > 0 && onRoof(tops[first - 1])) first--
      while (last < steps && onRoof(tops[last + 1])) last++
      const length = (last - first + 1) * step
      if (length < 0.4) return [] // no real roof (an open car)
      const width = size(box, 'x')
      // Projected straight down, only as long as the roof: the sides curve
      // away, so the colour stops where the roof bends down.
      return [{
        picked: shapeImage(shapeById('square'), { color: accent }),
        x: 0, y: highest, z: box.min.z + ((first + last) / 2) * step, nx: 0, ny: 1, nz: 0,
        width, aspect: length / width, fit: 'project'
      }]
    }
  },
  {
    id: 'bonnet-flames',
    name: 'Bonnet flames',
    hint: 'Hot-rod flames over the bonnet',
    preview: 'flames',
    async make({ surface, accent }) {
      const { box } = surface
      const z = box.max.z - size(box, 'z') * 0.2
      const hit = topHit(surface, z)
      if (!hit || hit.normal.y < 0.5) return []
      const width = size(box, 'x') * 0.85
      // rotation 180: the flames start at the front and lick backwards. 0.4: the flames picture is 300 x 120.
      return [{ picked: shapeImage(shapeById('flames'), { color: accent }), ...onTop(surface, z, width, width * 0.4), width, rotation: 180 }]
    }
  },
  {
    id: 'chequered',
    name: 'Chequered',
    hint: 'A chequered flag on the rear sides',
    preview: 'chequered',
    async make({ surface }) {
      const { box } = surface
      const hit = sideHit(surface, box.min.y + size(box, 'y') * 0.36, box.min.z + size(box, 'z') * 0.18) // below the windows
      if (!hit) return []
      return [{
        picked: shapeImage(shapeById('chequered'), { color: '#111111', color2: '#ffffff' }),
        ...at(hit), width: clamp(size(box, 'z') * 0.22, 0.4, 0.9), mirror: true, mirrorFlip: true
      }]
    }
  }
)

DESIGNS.push(
  {
    id: 'centre-stripe',
    name: 'Centre stripe',
    hint: 'One wide stripe from nose to tail',
    preview: 'stripe',
    async make({ surface, accent }) {
      const { box } = surface
      const width = clamp(size(box, 'x') * 0.3, 0.35, 0.65)
      return [{
        picked: shapeImage(shapeById('square'), { color: accent }),
        x: 0, y: box.max.y, z: middle(box, 'z'), nx: 0, ny: 1, nz: 0,
        width, aspect: (size(box, 'z') * 1.02) / width, fit: 'project'
      }]
    }
  },
  {
    id: 'speed-lines',
    name: 'Speed lines',
    hint: 'Lines along the lower sides',
    preview: 'speed-lines',
    async make({ surface, accent }) {
      const { box } = surface
      const y = box.min.y + size(box, 'y') * 0.3
      const hit = sideHit(surface, y, middle(box, 'z'))
      if (!hit) return []
      const width = size(box, 'z') * 0.5
      return [{
        picked: shapeImage(shapeById('speed-lines'), { color: accent }),
        x: hit.point.x, y, z: middle(box, 'z'), nx: 1, ny: 0, nz: 0,
        width, aspect: 0.22 / width, fit: 'project', mirror: true, mirrorFlip: true
      }]
    }
  },
  {
    id: 'roof-number',
    name: 'Roof number',
    hint: 'A big number on the roof, for the TV helicopter',
    preview: 'number-board',
    async make({ surface, number, font }) {
      const { box } = surface
      const hit = topHit(surface, middle(box, 'z'))
      if (!hit || hit.normal.y < 0.8) return []
      const width = clamp(size(box, 'x') * 0.45, 0.4, 0.8)
      const board = { picked: shapeImage(shapeById('number-board'), { color: '#111111', color2: '#ffffff' }), ...at(hit), width }
      if (!number.trim()) return [board]
      return [board, { picked: await numberPicture(number, font), ...at(hit), width: width * 0.55 }]
    }
  }
)

DESIGNS.push({
  id: 'sponsor-pack',
  name: 'Sponsor pack',
  hint: 'Made-up sponsors on the doors, sides and bonnet',
  preview: 'rounded',
  async make({ surface, accent, body = null }) {
    const { box } = surface
    // The badge must stand out from the body (white badges on a white car vanish).
    let badge = accent
    if (body && Math.abs(brightness(badge) - brightness(body)) < 0.25) badge = brightness(body) > 0.5 ? '#111111' : '#ffffff'
    // White names on a dark badge, black on a light one.
    const colors = { color: brightness(badge) < 0.6 ? '#ffffff' : '#111111', color2: badge }
    const items = []
    const door = sideHit(surface, box.min.y + size(box, 'y') * 0.3, middle(box, 'z') + size(box, 'z') * 0.05)
    if (door) items.push({ picked: await renderSponsor({ id: 'veloxa', ...colors }), ...at(door), width: clamp(size(box, 'z') * 0.16, 0.35, 0.7), mirror: true })
    const rear = sideHit(surface, box.min.y + size(box, 'y') * 0.42, box.min.z + size(box, 'z') * 0.2)
    if (rear) items.push({ picked: await renderSponsor({ id: 'novagrip', ...colors }), ...at(rear), width: clamp(size(box, 'z') * 0.1, 0.25, 0.45), mirror: true })
    const z = box.max.z - size(box, 'z') * 0.12
    const bonnet = topHit(surface, z)
    if (bonnet && bonnet.normal.y > 0.5) {
      const width = clamp(size(box, 'x') * 0.3, 0.3, 0.55)
      items.push({ picked: await renderSponsor({ id: 'kronoil', ...colors }), ...onTop(surface, z, width, width), width, rotation: 180 })
    }
    return items
  }
})

/**
 * The stickers after adding a design: stickers from an earlier copy of the
 * same design (same `tag`) are taken out first, so clicking a design again,
 * say in another colour, swaps it instead of piling a second one on top.
 */
export function withDesign(decals, tag, added) {
  return [...(tag ? decals.filter((d) => d.design !== tag) : decals), ...added]
}

export const designById = (id) => DESIGNS.find((d) => d.id === id) ?? null

// Body colours for "Surprise me", and what makes a good accent on them.
export const BODY_COLOURS = ['#c8102e', '#1d4ed8', '#111111', '#f4f4f5', '#facc15', '#15803d', '#f97316', '#7e22ce', '#0ea5e9', '#e11d48']

/** Brightness of a colour, 0 (black) to 1 (white). */
export function brightness(hex) {
  const n = parseInt(hex.slice(1), 16)
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
}

/**
 * "Surprise me": a random body colour, an accent that stands out on it (also
 * for the rims and calipers), and one or two random designs. `random` can be
 * replaced for testing.
 * @returns {Promise<{ body: string, accent: string, number: string, designs: string[], parts: object, items: object[] }>}
 */
export async function surprise({ surface, random = Math.random }) {
  const pick = (list) => list[Math.floor(random() * list.length)]
  const { body, accent } = colourScheme(random)
  const number = String(1 + Math.floor(random() * 99))
  const designs = [
    pick(['racing-stripes', 'side-stripe', 'two-tone-roof', 'centre-stripe', 'speed-lines']),
    pick(['door-numbers', 'bonnet-roundel', 'bonnet-flames', 'chequered', 'roof-number', 'sponsor-pack', null])
  ].filter(Boolean)
  const items = []
  for (const id of designs) items.push(...(await designById(id).make({ surface, accent, number })).map((item) => ({ ...item, from: id })))
  // Shaped like a complete look (looks.js), so it's applied the same way.
  return { body, accent, number, designs, parts: { rims: accent, calipers: accent }, items }
}

/**
 * A random body colour (not `avoid`, the current one) and an accent whose
 * brightness differs enough to stand out on it.
 */
export function colourScheme(random = Math.random, avoid = null) {
  const pick = (list) => list[Math.floor(random() * list.length)]
  const bodies = BODY_COLOURS.filter((c) => c !== avoid)
  const body = pick(bodies.length ? bodies : BODY_COLOURS)
  const accents = BODY_COLOURS.filter((c) => Math.abs(brightness(c) - brightness(body)) > 0.35)
  return { body, accent: pick(accents.length ? accents : ['#ffffff']) }
}
