// Tests for fitting stickers to panels (stickerPlacement.js), on a flat "car": two separate sheets side by side.

import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { decalBasis, visiblePart } from '../src/renderer/src/three/decalMath.js'
import { labelParts } from '../src/renderer/src/three/carParts.js'
import { aroundPiece, fillPanel, outlineOnSurface, slideOnSurface, speedUpRays } from '../src/renderer/src/three/stickerPlacement.js'

/** Door: x 0..1, y 0..0.5. Wing: x 1.1..2.1. Both face +Z. */
function car() {
  const corners = (x) => [x, 0, 0, x + 1, 0, 0, x + 1, 0.5, 0, x, 0.5, 0]
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([...corners(0), ...corners(1.1)], 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(Array(8).fill([0, 0, 1]).flat(), 3))
  geometry.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7])
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial())
  const object = new THREE.Group()
  object.add(mesh)
  object.position.set(5, 1, 0) // car space is not world space
  object.updateMatrixWorld(true)
  const built = { object }
  labelParts(built, [mesh])
  speedUpRays([mesh])
  return { built, meshes: [mesh] }
}
const decal = { x: 0.2, y: 0.1, z: 0, nx: 0, ny: 0, nz: 1, rotation: 0, width: 0.1, aspect: 0.5 }

describe('fillPanel', () => {
  it('covers the panel under the sticker, and only that one', () => {
    const { built, meshes } = car()
    const filled = fillPanel(built, meshes, decal)
    expect(filled.x).toBeCloseTo(0.5)
    expect(filled.y).toBeCloseTo(0.25)
    expect(filled.panelOnly).toBe(true)
    expect(filled.width).toBeGreaterThan(1)
    expect(filled.width).toBeLessThan(1.1)
  })
  it('a tall picture still covers the panel: the longer side decides', () => {
    const { built, meshes } = car()
    expect(fillPanel(built, meshes, { ...decal, aspect: 0.1 }).width).toBeGreaterThanOrEqual(5)
  })
  it('says so when there is no panel there', () => {
    const { built, meshes } = car()
    expect(fillPanel(built, meshes, { ...decal, y: 3 })).toBeNull()
  })
})

describe('slideOnSurface and outlineOnSurface', () => {
  it('moves along the paint', () => {
    const { built, meshes } = car()
    const moved = slideOnSurface(built, meshes, { ...decal, z: 0.05 }, 0.3, 0.1)
    expect([moved.x, moved.y, moved.z].map((n) => +n.toFixed(4))).toEqual([0.5, 0.2, 0])
  })
  it('lays the edge on the paint, also when the sticker floats above it', () => {
    const { built, meshes } = car()
    const points = outlineOnSurface(built, meshes, { ...decal, z: 0.03 })
    expect(points).toHaveLength(40)
    for (const p of points) expect(p.z).toBeCloseTo(0.004, 5)
  })
})

describe('aroundPiece', () => {
  const middle = (d) => {
    const { center, r, u } = decalBasis(d)
    const { dx, dy } = visiblePart(d)
    return center.addScaledVector(r, dx).addScaledVector(u, dy)
  }
  it.each([{ width: 0.2 }, { rotation: 75 }, { aspect: 1.5 }, { flip: true }])('a cut piece stays in place while it changes: %o', (changes) => {
    const { built, meshes } = car()
    const cut = { ...decal, x: 0.5, y: 0.25, rotation: 20, trim: { x: 0.6, y: 0.1, w: 0.3, h: 0.4 } }
    const after = { ...cut, ...aroundPiece(built, meshes, cut, changes) }
    expect(middle(after).distanceTo(middle(cut))).toBeLessThan(1e-4)
    expect(after).toMatchObject(Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, typeof v === 'number' ? expect.closeTo(v, 3) : v])))
  })
})
