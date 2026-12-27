// Tests for cutting stickers on the car: which part is left, and that it stays put.

import { describe, expect, it } from 'vitest'
import { trimAfterCut } from '../src/renderer/src/stickers/cut.js'
import { decalBasis, isOnDecal, visiblePart } from '../src/renderer/src/three/decalMath.js'

const triangle = [{ x: 0.5, y: 0.2 }, { x: 0.9, y: 0.6 }, { x: 0.5, y: 0.6 }]
const decal = { x: 0, y: 1, z: 0, nx: 0, ny: 0, nz: 1, rotation: 0, width: 2, aspect: 0.5, flip: false }

describe('trimAfterCut', () => {
  it('trims to the line when the inside is kept, and never past the picture', () => {
    expect(trimAfterCut(triangle, true).w).toBeCloseTo(0.4)
    expect(trimAfterCut([{ x: -1, y: 0 }, { x: 2, y: 0 }, { x: 0, y: 1 }], true)).toEqual({ x: 0, y: 0, w: 1, h: 1 })
  })
  it('a hole leaves the sticker as big as it was, also after an earlier cut', () => {
    const earlier = { x: 0.4, y: 0.1, w: 0.5, h: 0.6 }
    expect(trimAfterCut(triangle, false)).toEqual({ x: 0, y: 0, w: 1, h: 1 })
    expect(trimAfterCut(triangle, false, earlier)).toEqual(earlier)
  })
  it('is null when the line misses what is left', () => {
    expect(trimAfterCut(triangle, true, { x: 0, y: 0, w: 0.3, h: 1 })).toBeNull()
    expect(trimAfterCut([{ x: 2, y: 2 }, { x: 3, y: 2 }, { x: 3, y: 3 }], false)).toBeNull()
  })
})

describe('a cut sticker', () => {
  it.each([false, true])('only counts as hit on the part that is left (flipped: %s)', (flip) => {
    const cut = { ...decal, flip, rotation: 30, trim: trimAfterCut(triangle, true) }
    const { center, r, u } = decalBasis(cut)
    const { dx, dy } = visiblePart(cut)
    expect(dx).toBeCloseTo(flip ? -0.4 : 0.4)
    expect(dy).toBeCloseTo(0.1)
    expect(isOnDecal(cut, center.clone().addScaledVector(r, dx).addScaledVector(u, dy))).toBe(true)
    expect(isOnDecal(cut, center.clone().addScaledVector(r, -dx).addScaledVector(u, dy))).toBe(false)
  })
})
