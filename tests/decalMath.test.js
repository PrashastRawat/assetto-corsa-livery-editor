// Tests for sticker geometry: the sticker's box, and the mirrored twin.

import { describe, expect, it } from 'vitest'
import {
  decalBasis,
  decalInverseMatrix,
  expandMirrors,
  isOnDecal,
  mirrorDecal,
  rotationFor
} from '../src/renderer/src/three/decalMath.js'

// A sticker on the car's RIGHT door. In kn5 space the right side is -X
// (the right wheels sit at x = -0.7), so the surface faces -X.
const rightDoor = {
  id: 'a', imageId: 'img',
  x: -0.8, y: 0.6, z: 0.2,
  nx: -1, ny: 0, nz: 0,
  rotation: 0, width: 0.4, aspect: 0.5, opacity: 1, mirror: true, flip: false
}

/** "Right" for someone standing outside, facing the surface (looking along -n). */
function viewerRight(n) {
  const forward = n.clone().negate()
  return forward.cross({ x: 0, y: 1, z: 0, isVector3: true }).normalize()
}

describe('decalBasis', () => {
  it('faces out of the surface, with the picture upright', () => {
    const { n, u, r, width, height } = decalBasis(rightDoor)
    expect(n.toArray()).toEqual([-1, 0, 0])
    expect(u.toArray().map((v) => +v.toFixed(6))).toEqual([0, 1, 0])
    expect(r.toArray().map((v) => +v.toFixed(6))).toEqual(viewerRight(n).toArray().map((v) => +v.toFixed(6)))
    expect([width, height]).toEqual([0.4, 0.2])
  })

  it('on a roof, the top of the picture points to the front of the car', () => {
    const { u } = decalBasis({ ...rightDoor, x: 0, y: 1.4, nx: 0, ny: 1, nz: 0 })
    expect(u.toArray().map((v) => +v.toFixed(6))).toEqual([0, 0, 1])
  })
})

describe('rotationFor', () => {
  it('turns the sticker so its "up" matches the wanted direction', () => {
    const bonnet = { ...rightDoor, x: 0, y: 1, z: 1.2, nx: 0, ny: 1, nz: 0 }
    const towardsLeftSide = { x: 1, y: 0, z: 0 }
    const rotation = rotationFor({ x: bonnet.nx, y: bonnet.ny, z: bonnet.nz }, towardsLeftSide)
    const { u } = decalBasis({ ...bonnet, rotation })
    expect(u.x).toBeCloseTo(1)
    expect(u.z).toBeCloseTo(0)
  })

  it('carries "up" over an edge: from the side onto the bonnet it keeps pointing the same way', () => {
    const side = { ...rightDoor, nx: -1, ny: 0, nz: 0, rotation: 0 } // up = world up
    const upOnSide = decalBasis(side).u
    // Slightly tilted bonnet surface: up should become "away from the edge", not flip.
    const bonnetNormal = { x: -0.3, y: 0.95, z: 0 }
    const { u } = decalBasis({ ...side, nx: bonnetNormal.x, ny: bonnetNormal.y, nz: 0, rotation: rotationFor(bonnetNormal, upOnSide) })
    expect(u.dot(upOnSide)).toBeGreaterThan(0.2) // still roughly the same way, not upside down
  })
})

describe('mirrorDecal', () => {
  it('puts the twin on the other side of the car', () => {
    const twin = mirrorDecal(rightDoor)
    expect([twin.x, twin.nx]).toEqual([0.8, 1])
  })

  it('keeps text readable on both sides (not back-to-front)', () => {
    const twin = decalBasis(mirrorDecal(rightDoor))
    expect(twin.r.toArray().map((v) => +v.toFixed(6))).toEqual(viewerRight(twin.n).toArray().map((v) => +v.toFixed(6)))
  })

  it('mirrors rotation too, so a tilted sticker leans the same way seen from the front', () => {
    const tilted = { ...rightDoor, rotation: 30 }
    const original = decalBasis(tilted).u
    const twin = decalBasis(mirrorDecal(tilted)).u
    expect(twin.x).toBeCloseTo(-original.x)
    expect(twin.y).toBeCloseTo(original.y)
    expect(twin.z).toBeCloseTo(original.z)
  })

  it('mirrorFlip makes the twin a true mirror image: its picture is flipped, the original is not', () => {
    expect(mirrorDecal(rightDoor).flip).toBe(false)
    expect(mirrorDecal({ ...rightDoor, mirrorFlip: true }).flip).toBe(true)
    // An already flipped picture flips back on the twin.
    expect(mirrorDecal({ ...rightDoor, flip: true, mirrorFlip: true }).flip).toBe(false)
    expect(expandMirrors([{ ...rightDoor, mirrorFlip: true }]).map((d) => d.flip)).toEqual([false, true])
  })

  it('with mirrorFlip, an arrow pointing to the front points to the front on both sides', () => {
    const front = { x: 0, y: 0, z: 1 } // +Z is the front of the car
    // The picture's "right" (where an arrow drawn pointing right points), with flip applied.
    const arrow = (d) => decalBasis(d).r.multiplyScalar(d.flip ? -1 : 1)
    const original = { ...rightDoor, mirrorFlip: true }
    expect(arrow(original).dot(front)).toBeCloseTo(1)
    expect(arrow(mirrorDecal(original)).dot(front)).toBeCloseTo(1)
    // Without it (readable text), the twin's arrow points backwards.
    expect(arrow(mirrorDecal(rightDoor)).dot(front)).toBeCloseTo(-1)
  })

  it('expandMirrors adds a twin only for mirrored stickers', () => {
    expect(expandMirrors([rightDoor, { ...rightDoor, id: 'b', mirror: false }]).map((d) => d.twinOf ?? d.id)).toEqual(['a', 'a', 'b'])
  })
})

describe('the sticker box', () => {
  it('maps the centre to the middle of the picture and the right edge to x = 0.5', () => {
    const inverse = decalInverseMatrix(rightDoor)
    const { center, r } = decalBasis(rightDoor)
    const middle = center.clone().applyMatrix4(inverse)
    expect([middle.x, middle.y].map((v) => +v.toFixed(6))).toEqual([0, 0])
    expect(center.clone().addScaledVector(r, 0.2).applyMatrix4(inverse).x).toBeCloseTo(0.5)
  })

  it('reaches into the body, but not out to parts in front of it (like a mirror)', () => {
    const { center, n } = decalBasis(rightDoor)
    const behind = center.clone().addScaledVector(n, -0.15) // body curving away
    const inFront = center.clone().addScaledVector(n, 0.12) // a side mirror
    expect(isOnDecal(rightDoor, behind)).toBe(true)
    expect(isOnDecal(rightDoor, inFront)).toBe(false)
  })

  it('flip mirrors the picture inside the box', () => {
    const { center, r } = decalBasis(rightDoor)
    const point = center.clone().addScaledVector(r, 0.2)
    expect(point.clone().applyMatrix4(decalInverseMatrix({ ...rightDoor, flip: true })).x).toBeCloseTo(-0.5)
  })

  it('isOnDecal: inside near the centre, outside far away', () => {
    expect(isOnDecal(rightDoor, { x: -0.8, y: 0.62, z: 0.25 })).toBe(true)
    expect(isOnDecal(rightDoor, { x: -0.8, y: 0.6, z: 1.5 })).toBe(false)
  })
})
