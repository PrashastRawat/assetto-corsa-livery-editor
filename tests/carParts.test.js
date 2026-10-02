// Tests for finding a car's panels (separate pieces of the 3D model).

import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { findParts, labelParts, partAtHit } from '../src/renderer/src/three/carParts.js'

/** A flat square of two triangles at x..x+1, with its own 4 corners. */
function square(x) {
  return [x, 0, 0, x + 1, 0, 0, x + 1, 1, 0, x, 1, 0]
}

function geometry(positions, indices) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setIndex(indices)
  return g
}

// Two squares side by side WITH A GAP (like a door and a fender): two panels.
const twoPanels = geometry([...square(0), ...square(1.01)], [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7])

// Two squares that TOUCH along an edge, but store the shared corners twice
// (like a crease or texture seam): still one panel.
const seam = geometry([...square(0), ...square(1)], [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7])

describe('findParts', () => {
  it('separate pieces are separate panels', () => {
    const { parts, count } = findParts(twoPanels)
    expect(count).toBe(2)
    expect([...parts]).toEqual([0, 0, 0, 0, 1, 1, 1, 1])
  })

  it('corners at the same spot are joined, so a seam does not split a panel', () => {
    expect(findParts(seam).count).toBe(1)
  })
})

describe('labelParts', () => {
  it('numbers panels from 1, unique across all meshes of the car, and only once', () => {
    const built = {}
    const a = new THREE.Mesh(twoPanels.clone())
    const b = new THREE.Mesh(seam.clone())
    labelParts(built, [a, b])
    expect([...a.geometry.attributes.partId.array]).toEqual([1, 1, 1, 1, 2, 2, 2, 2])
    expect(new Set(b.geometry.attributes.partId.array)).toEqual(new Set([3]))

    const before = a.geometry.attributes.partId
    labelParts(built, [a, b]) // again: nothing changes
    expect(a.geometry.attributes.partId).toBe(before)
    expect(built.partCount).toBe(3)
  })

  it('a ray hit tells which panel it landed on', () => {
    const mesh = new THREE.Mesh(twoPanels.clone(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
    labelParts({}, [mesh])
    const raycaster = new THREE.Raycaster(new THREE.Vector3(1.5, 0.5, 1), new THREE.Vector3(0, 0, -1))
    expect(partAtHit(raycaster.intersectObject(mesh)[0])).toBe(2)
    expect(partAtHit(undefined)).toBe(0)
  })
})
