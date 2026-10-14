// Ready-made designs, like the wraps of a racing game: one click places
// several stickers on the car for you (racing stripes, door numbers...).
//
// Each design measures the car (`surface.box`) and finds the paint with rays
// shot from outside (`surface.probe`, see three/carSurface.js). It returns
// ordinary stickers, so once added they can be moved, recoloured or deleted
// like any other. Directions are CAR space: X across, Y up, Z forward.

import { shapeById, shapeImage } from './shapes.js'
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

const numberPicture = (number) => renderTextSticker({ text: number, font: 'Racing Sans One', color: '#111111', outline: false })

/**
 * The designs. make({ surface, accent, number }) returns the stickers:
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
    async make({ surface, number }) {
      const { box } = surface
      const hit = sideHit(surface, box.min.y + size(box, 'y') * 0.45, middle(box, 'z') + size(box, 'z') * 0.06)
      if (!hit) return []
      const width = clamp(size(box, 'z') * 0.13, 0.35, 0.65)
      const both = { mirror: true, fit: 'wrap' } // the twin reads the right way round
      const board = { picked: shapeImage(shapeById('number-board'), { color: '#111111', color2: '#ffffff' }), ...at(hit), width, ...both }
      if (!number.trim()) return [board]
      return [board, { picked: await numberPicture(number), ...at(hit), width: width * 0.55, ...both }]
    }
  },
  {
    id: 'bonnet-roundel',
    name: 'Bonnet roundel',
    hint: 'A number in a roundel on the bonnet',
    preview: 'roundel',
    async make({ surface, accent, number }) {
      const { box } = surface
      const hit = topHit(surface, box.max.z - size(box, 'z') * 0.17)
      if (!hit || hit.normal.y < 0.5) return [] // no bonnet facing up there
      const width = clamp(size(box, 'x') * 0.3, 0.35, 0.6)
      // rotation 180: the number reads the right way up from in front of the car.
      const roundel = { picked: shapeImage(shapeById('roundel'), { color: accent, color2: '#ffffff' }), ...at(hit), width, rotation: 180 }
      if (!number.trim()) return [roundel]
      return [roundel, { picked: await numberPicture(number), ...at(hit), width: width * 0.5, rotation: 180 }]
    }
  }
]

export const designById = (id) => DESIGNS.find((d) => d.id === id) ?? null

// Body colours for "Surprise me", and what makes a good accent on them.
const BODY_COLOURS = ['#c8102e', '#1d4ed8', '#111111', '#f4f4f5', '#facc15', '#15803d', '#f97316', '#7e22ce', '#0ea5e9', '#e11d48']

/** Brightness of a colour, 0 (black) to 1 (white). */
function brightness(hex) {
  const n = parseInt(hex.slice(1), 16)
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
}

/**
 * "Surprise me": a random body colour, an accent that stands out on it, and
 * one or two random designs. `random` can be replaced for testing.
 * @returns {Promise<{ body: string, accent: string, number: string, designs: string[], items: object[] }>}
 */
export async function surprise({ surface, random = Math.random }) {
  const pick = (list) => list[Math.floor(random() * list.length)]
  const body = pick(BODY_COLOURS)
  const accents = BODY_COLOURS.filter((c) => Math.abs(brightness(c) - brightness(body)) > 0.35)
  const accent = pick(accents.length ? accents : ['#ffffff'])
  const number = String(1 + Math.floor(random() * 99))
  const designs = [pick(['racing-stripes', 'side-stripe']), pick(['door-numbers', 'bonnet-roundel', null])].filter(Boolean)
  const items = []
  for (const id of designs) items.push(...(await designById(id).make({ surface, accent, number })))
  return { body, accent, number, designs, items }
}
