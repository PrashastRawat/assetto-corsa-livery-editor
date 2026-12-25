// Tests for cutting stickers: the piece that's left must not move on the car.

import { describe, expect, it } from 'vitest'
import { cutBox, cutPlacement } from '../src/renderer/src/stickers/cut.js'
import { decalBasis } from '../src/renderer/src/three/decalMath.js'

const triangle = [{ x: 0.5, y: 0.2 }, { x: 0.9, y: 0.6 }, { x: 0.5, y: 0.6 }]
const decal = { x: 0, y: 1, z: 0, nx: 0, ny: 0, nz: 1, rotation: 0, width: 2, aspect: 0.5, flip: false }

describe('cutBox', () => {
  it('trims to the line when the inside is kept, and never past the picture', () => {
    expect(cutBox(triangle, true).w).toBeCloseTo(0.4)
    expect(cutBox([{ x: -1, y: 0 }, { x: 2, y: 0 }, { x: 0, y: 1 }], true)).toEqual({ x: 0, y: 0, w: 1, h: 1 })
  })
  it('a hole leaves the picture as big as it was', () => {
    expect(cutBox(triangle, false)).toEqual({ x: 0, y: 0, w: 1, h: 1 })
  })
})

describe('cutPlacement', () => {
  /** Where a corner of the picture (0..1 across and down) is on the car. */
  const onCar = (d, x, y) => {
    const { center, r, u, width, height } = decalBasis(d)
    return center.addScaledVector(r, (x - 0.5) * width * (d.flip ? -1 : 1)).addScaledVector(u, (0.5 - y) * height)
  }
  it.each([false, true])('keeps the piece in place and the same size (flipped: %s)', (flip) => {
    const before = { ...decal, flip, rotation: 30 }
    const box = cutBox(triangle, true)
    const { size, dx, dy } = cutPlacement(before, box)
    const { center, r, u } = decalBasis(before)
    const moved = center.addScaledVector(r, dx).addScaledVector(u, dy)
    const after = { ...before, ...size, x: moved.x, y: moved.y, z: moved.z }
    expect(onCar(after, 0, 0).distanceTo(onCar(before, box.x, box.y))).toBeCloseTo(0, 6)
    expect(onCar(after, 1, 1).distanceTo(onCar(before, box.x + box.w, box.y + box.h))).toBeCloseTo(0, 6)
  })
})
