// "Panels": the separate pieces a car's 3D model is built from.
//
// kn5 files don't say "this is the door". But modellers build the body from
// separate pieces (door, bonnet, bumper...), and two pieces never share a
// point: there's a gap between them. So a panel = every triangle you can
// reach from a triangle by walking over shared corners.
//
// One catch: where a surface has a sharp crease or a texture seam, the model
// stores the same corner twice (with a different normal or UV). Corners at
// exactly the same position are therefore treated as one ("welded"),
// otherwise a door would fall apart into dozens of pieces along its creases.
//
// Every vertex gets a panel number in a "partId" attribute (1, 2, 3...;
// unique within one car), which the livery compositor's sticker shader uses
// to cut a sticker off at the edges of its panel.

import * as THREE from 'three'

const WELD = 1e5 // positions are compared rounded to 0.01 mm

/**
 * Panel number of each vertex of one geometry, counted from 0.
 * @returns {{ parts: Uint32Array, count: number }}
 */
export function findParts(geometry) {
  const position = geometry.attributes.position
  const n = position.count
  const parent = new Int32Array(n)
  for (let i = 0; i < n; i++) parent[i] = i
  const find = (a) => {
    while (parent[a] !== a) a = parent[a] = parent[parent[a]] // "path halving" keeps chains short
    return a
  }
  const union = (a, b) => {
    a = find(a)
    b = find(b)
    if (a !== b) parent[a] = b
  }

  // 1. Weld corners that sit at the same spot.
  const firstAt = new Map()
  for (let v = 0; v < n; v++) {
    const key = `${Math.round(position.getX(v) * WELD)},${Math.round(position.getY(v) * WELD)},${Math.round(position.getZ(v) * WELD)}`
    const first = firstAt.get(key)
    if (first === undefined) firstAt.set(key, v)
    else union(v, first)
  }
  // 2. The three corners of a triangle belong together.
  const index = geometry.index
  const triangleCorners = index ? index.count : n
  for (let t = 0; t < triangleCorners; t += 3) {
    const a = index ? index.getX(t) : t
    const b = index ? index.getX(t + 1) : t + 1
    const c = index ? index.getX(t + 2) : t + 2
    union(a, b)
    union(a, c)
  }

  // 3. Number the groups 0, 1, 2...
  const parts = new Uint32Array(n)
  const numberOf = new Map()
  for (let v = 0; v < n; v++) {
    const root = find(v)
    if (!numberOf.has(root)) numberOf.set(root, numberOf.size)
    parts[v] = numberOf.get(root)
  }
  return { parts, count: numberOf.size }
}

/**
 * Give every vertex of these meshes a "partId" attribute, unique within
 * the car (built). Meshes that already have one are left alone, so the
 * numbers never change while the car is open.
 * @param {{ partCount?: number }} built  from buildCarObject; keeps the counter
 * @param {THREE.Mesh[]} meshes
 */
export function labelParts(built, meshes) {
  built.partCount ??= 0
  for (const mesh of meshes) {
    const geometry = mesh.geometry
    if (geometry.attributes.partId) continue
    const { parts, count } = findParts(geometry)
    const ids = new Float32Array(parts.length)
    const first = built.partCount + 1 // 0 is kept for "no panel"
    for (let i = 0; i < parts.length; i++) ids[i] = first + parts[i]
    built.partCount += count
    geometry.setAttribute('partId', new THREE.BufferAttribute(ids, 1))
  }
}

/** The panel number at a ray hit (from THREE.Raycaster), or 0 if unknown. */
export function partAtHit(hit) {
  const partId = hit?.object.geometry.attributes.partId
  return partId && hit.face ? partId.getX(hit.face.a) : 0
}
