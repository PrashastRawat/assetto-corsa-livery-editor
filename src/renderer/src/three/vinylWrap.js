// "Wrap like vinyl": a sticker that bends with the car's surface, like real
// vinyl smoothed onto it, instead of being projected straight onto it.
//
// A projected sticker (decalMath.js) is like a slide projector: on a strong
// curve, such as an F1 engine cover, the picture stretches. Vinyl doesn't
// stretch, it bends. To copy that we need, for every corner of the surface
// near the sticker, "how far from the sticker's centre is this, measured
// ALONG the surface, and in which direction?" Those flat coordinates say
// which point of the picture belongs there.
//
// How (a "discrete exponential map", from Schmidt et al., 2006):
//   1. Corners at the same spot are merged into "nodes", linked to the
//      nodes they share a triangle edge with (buildSurface).
//   2. Start at the triangle under the sticker's centre and walk outwards,
//      always continuing at the nearest node not visited yet (Dijkstra's
//      shortest-path order). Each new node is laid flat next to its already
//      flat neighbours: the edge between them keeps its length and its
//      direction on the surface (unfoldAround).
// The walk follows the surface, so it crosses texture seams (unlike
// Photoshop). It can't cross a gap between separate pieces, so each other
// piece under the sticker gets its own starting point (pieceSeeds). Anything
// still not reached is projected (liveryCompositor.js).

import * as THREE from 'three'

const WELD = 1e4 // positions closer than 0.1 mm are the same point

/**
 * The surface stickers can wrap onto, prepared once per car and paint setup.
 * @param {THREE.Mesh[]} meshes
 * @param {THREE.Matrix4} toCar  world space -> car space
 * @returns {{ positions: Float32Array, normals: Float32Array, offsets: Int32Array,
 *   neighbours: Int32Array, vertexNode: Int32Array[], meshIndex: Map<THREE.Mesh, number>,
 *   boxes: THREE.Box3[] }}
 *   positions/normals: 3 numbers per node (car space); the neighbours of node i
 *   are neighbours[offsets[i] .. offsets[i+1]]; vertexNode[m][v] = node of
 *   vertex v of mesh m; boxes[m] = mesh m's bounding box (car space).
 */
export function buildSurface(meshes, toCar) {
  const nodeAt = new Map()
  const positions = []
  const normals = []
  const links = [] // per node: array of neighbour nodes
  const vertexNode = []
  const boxes = []
  const p = new THREE.Vector3()
  const n = new THREE.Vector3()

  for (const mesh of meshes) {
    const { position, normal } = mesh.geometry.attributes
    const index = mesh.geometry.index
    const toCarSpace = toCar.clone().multiply(mesh.matrixWorld)
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(toCarSpace)
    const box = new THREE.Box3()
    const map = new Int32Array(position.count)
    for (let v = 0; v < position.count; v++) {
      p.fromBufferAttribute(position, v).applyMatrix4(toCarSpace)
      box.expandByPoint(p)
      const key = `${Math.round(p.x * WELD)},${Math.round(p.y * WELD)},${Math.round(p.z * WELD)}`
      let node = nodeAt.get(key)
      if (node === undefined) {
        node = positions.length / 3
        nodeAt.set(key, node)
        positions.push(p.x, p.y, p.z)
        normals.push(0, 0, 0)
        links.push([])
      }
      if (normal) {
        n.fromBufferAttribute(normal, v).applyMatrix3(normalMatrix).normalize()
        normals[node * 3] += n.x
        normals[node * 3 + 1] += n.y
        normals[node * 3 + 2] += n.z
      }
      map[v] = node
    }
    const corners = index ? index.count : position.count
    const at = (i) => map[index ? index.getX(i) : i]
    for (let t = 0; t < corners; t += 3) {
      const tri = [at(t), at(t + 1), at(t + 2)]
      for (let k = 0; k < 3; k++) {
        const a = tri[k]
        const b = tri[(k + 1) % 3]
        if (a === b) continue
        if (!links[a].includes(b)) links[a].push(b)
        if (!links[b].includes(a)) links[b].push(a)
      }
    }
    vertexNode.push(map)
    boxes.push(box)
  }

  // Average normal per node (corners on a crease have several).
  for (let i = 0; i < normals.length; i += 3) {
    const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2])
    if (length > 1e-9) {
      normals[i] /= length
      normals[i + 1] /= length
      normals[i + 2] /= length
    }
  }

  // Neighbour lists packed into two flat arrays ("compressed rows").
  const offsets = new Int32Array(links.length + 1)
  links.forEach((list, i) => (offsets[i + 1] = offsets[i] + list.length))
  const neighbours = new Int32Array(offsets[links.length])
  links.forEach((list, i) => neighbours.set(list, offsets[i]))

  // Which separate piece each node belongs to (pieces don't share a corner).
  const pieces = new Int32Array(links.length).fill(-1)
  let pieceCount = 0
  for (let first = 0; first < links.length; first++) {
    if (pieces[first] >= 0) continue
    const stack = [first]
    pieces[first] = pieceCount
    while (stack.length > 0) {
      const node = stack.pop()
      for (let k = offsets[node]; k < offsets[node + 1]; k++) {
        const next = neighbours[k]
        if (pieces[next] < 0) {
          pieces[next] = pieceCount
          stack.push(next)
        }
      }
    }
    pieceCount++
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    offsets,
    neighbours,
    pieces,
    vertexNode,
    meshIndex: new Map(meshes.map((mesh, i) => [mesh, i])),
    boxes
  }
}

/** A tiny "always give me the smallest" list (binary heap) for the walk. */
class MinHeap {
  constructor() {
    this.keys = []
    this.values = []
  }
  get size() {
    return this.keys.length
  }
  push(key, value) {
    const { keys, values } = this
    let i = keys.length
    keys.push(key)
    values.push(value)
    while (i > 0) {
      const up = (i - 1) >> 1
      if (keys[up] <= key) break
      keys[i] = keys[up]
      values[i] = values[up]
      i = up
    }
    keys[i] = key
    values[i] = value
  }
  pop() {
    const { keys, values } = this
    const top = [keys[0], values[0]]
    const lastKey = keys.pop()
    const lastValue = values.pop()
    if (keys.length > 0) {
      let i = 0
      for (;;) {
        let child = 2 * i + 1
        if (child >= keys.length) break
        if (child + 1 < keys.length && keys[child + 1] < keys[child]) child++
        if (keys[child] >= lastKey) break
        keys[i] = keys[child]
        values[i] = values[child]
        i = child
      }
      keys[i] = lastKey
      values[i] = lastValue
    }
    return top
  }
}

/**
 * Lay the surface around a sticker's centre flat, like smoothing vinyl onto it.
 * @param {ReturnType<typeof buildSurface>} surface
 * @param {object} start
 * @param {number[]} start.nodes        the corners of the triangle under the centre
 * @param {THREE.Vector3} start.point   the centre (car space)
 * @param {THREE.Vector3} start.normal  the sticker's facing direction
 * @param {THREE.Vector3} start.right   the sticker's right and up directions,
 * @param {THREE.Vector3} start.up      which become the flat x and y axes
 * @param {{node: number, x: number, y: number}[]} [start.seeds]
 *   extra starting points on OTHER pieces (see pieceSeeds): each is unrolled
 *   from there, starting at flat position (x, y)
 * @param {number} radius  how far to walk along the surface (metres)
 * @returns {Float32Array} 2 numbers per node: flat x, y in metres (NaN = not reached)
 */
export function unfoldAround(surface, start, radius) {
  const { positions: P, normals: N, offsets, neighbours } = surface
  const count = P.length / 3
  const coords = new Float32Array(count * 2).fill(NaN)
  // Float64 on purpose: distances are compared with the exact numbers pushed
  // onto the heap, and 32-bit rounding would make nodes look "already beaten".
  const distance = new Float64Array(count).fill(Infinity)
  const parent = new Int32Array(count).fill(-1)
  const done = new Uint8Array(count)
  const frames = new Float32Array(count * 6) // right (3) and up (3) carried along to each node
  const heap = new MinHeap()

  const START = -2 // a corner of the triangle under the centre
  const SEED = -3 // the starting point of another piece
  const seedAt = new Map((start.seeds ?? []).map((seed) => [seed.node, seed]))
  for (const node of [...new Set(start.nodes), ...seedAt.keys()]) {
    const d = Math.hypot(P[node * 3] - start.point.x, P[node * 3 + 1] - start.point.y, P[node * 3 + 2] - start.point.z)
    if (d >= distance[node]) continue
    distance[node] = d
    parent[node] = seedAt.has(node) && !start.nodes.includes(node) ? SEED : START
    heap.push(d, node)
  }

  const e = new THREE.Vector3()
  const nf = new THREE.Vector3()
  const nq = new THREE.Vector3()
  const r = new THREE.Vector3()
  const u = new THREE.Vector3()
  const normalOf = (node, out) => {
    out.set(N[node * 3], N[node * 3 + 1], N[node * 3 + 2])
    if (out.lengthSq() < 0.5) out.copy(start.normal) // no usable normal stored
    return out
  }
  /** Keep a direction's length but lay it into the plane with normal n. */
  const flatten = (vector, n) => {
    const length = vector.length()
    vector.addScaledVector(n, -vector.dot(n))
    const flat = vector.length()
    return flat > 1e-12 ? vector.multiplyScalar(length / flat) : null
  }
  /** Carry a right/up pair over onto the plane with normal n (no twisting). */
  const carry = (fromR, fromU, n, node) => {
    u.copy(fromU).addScaledVector(n, -fromU.dot(n))
    if (u.lengthSq() < 1e-12) u.crossVectors(n, fromR) // folded more than 90°: rebuild from right
    u.normalize()
    r.crossVectors(u, n) // same rule as decalBasis: right = up x normal
    frames.set([r.x, r.y, r.z, u.x, u.y, u.z], node * 6)
  }

  while (heap.size > 0) {
    const [d, q] = heap.pop()
    if (done[q] || d > distance[q]) continue
    done[q] = 1
    normalOf(q, nq)

    if (parent[q] === START) {
      // A corner of the starting triangle: straight from the centre.
      e.set(P[q * 3] - start.point.x, P[q * 3 + 1] - start.point.y, P[q * 3 + 2] - start.point.z)
      const flat = flatten(e, start.normal) ?? e.set(0, 0, 0)
      coords[q * 2] = flat.dot(start.right)
      coords[q * 2 + 1] = flat.dot(start.up)
      carry(start.right, start.up, nq, q)
    } else if (parent[q] === SEED) {
      // Where another piece begins: start it where the sticker is there.
      const seed = seedAt.get(q)
      coords[q * 2] = seed.x
      coords[q * 2 + 1] = seed.y
      carry(start.right, start.up, nq, q)
    } else {
      // Where each already-flat neighbour says this node goes. The walk's own
      // route (the parent) is trusted; other neighbours are averaged in only
      // if they agree with it. Where the surface folds back or the walk meets
      // itself around a hole (a wheel arch), two routes can disagree, and
      // blending them would smear the picture.
      const p = parent[q]
      const estimate = (f) => {
        e.set(P[q * 3] - P[f * 3], P[q * 3 + 1] - P[f * 3 + 1], P[q * 3 + 2] - P[f * 3 + 2])
        const length = e.length()
        const flat = flatten(e, normalOf(f, nf))
        if (!flat) return null
        return {
          x: coords[f * 2] + flat.x * frames[f * 6] + flat.y * frames[f * 6 + 1] + flat.z * frames[f * 6 + 2],
          y: coords[f * 2 + 1] + flat.x * frames[f * 6 + 3] + flat.y * frames[f * 6 + 4] + flat.z * frames[f * 6 + 5],
          length
        }
      }
      const fromParent = Number.isNaN(coords[p * 2]) ? null : estimate(p)
      if (!fromParent) continue
      let x = 0
      let y = 0
      let weights = 0
      for (let k = offsets[q]; k < offsets[q + 1]; k++) {
        const f = neighbours[k]
        if (!done[f] || f === q || Number.isNaN(coords[f * 2])) continue
        const guess = f === p ? fromParent : estimate(f)
        if (!guess) continue
        const disagreement = Math.hypot(guess.x - fromParent.x, guess.y - fromParent.y)
        if (disagreement > 0.25 * (guess.length + fromParent.length) + 0.002) continue
        const w = 1 / (guess.length + 1e-6)
        x += guess.x * w
        y += guess.y * w
        weights += w
      }
      coords[q * 2] = x / weights // the parent always agrees with itself, so weights > 0
      coords[q * 2 + 1] = y / weights
      carry(
        r.set(frames[p * 6], frames[p * 6 + 1], frames[p * 6 + 2]).clone(),
        u.set(frames[p * 6 + 3], frames[p * 6 + 4], frames[p * 6 + 5]).clone(),
        nq,
        q
      )
    }

    for (let k = offsets[q]; k < offsets[q + 1]; k++) {
      const w = neighbours[k]
      if (done[w]) continue
      // Vinyl bends round an edge, but never onto a surface facing away from
      // the sticker (more than 90°): that's an inner face or the far side.
      const facing = N[w * 3] * start.normal.x + N[w * 3 + 1] * start.normal.y + N[w * 3 + 2] * start.normal.z
      if (facing < -0.05 && N[w * 3] * N[w * 3] + N[w * 3 + 1] * N[w * 3 + 1] + N[w * 3 + 2] * N[w * 3 + 2] > 0.5) continue
      const next = d + Math.hypot(P[w * 3] - P[q * 3], P[w * 3 + 1] - P[q * 3 + 1], P[w * 3 + 2] - P[q * 3 + 2])
      if (next < distance[w] && next <= radius) {
        distance[w] = next
        parent[w] = q
        heap.push(next, w)
      }
    }
  }
  return coords
}

/**
 * Cars are often built from separate pieces that don't share corners (a
 * sidepod top and bottom, a door and the front wing). The walk can't cross
 * from one to the next, so every other piece the sticker covers gets its own
 * starting point: its corner closest to the sticker's centre, among the
 * corners inside the sticker's box (`toBox`, decalInverseMatrix) that face
 * roughly the same way. It starts where the projected sticker would be
 * there, so neighbouring pieces line up across the gap, and from there the
 * piece is unrolled like the rest.
 *
 * Pieces that STICK OUT of the surface under the sticker (mostly further in
 * front of it than the box reaches, like a side mirror on a door) are
 * "blocked" instead: real vinyl on the door doesn't go onto the mirror, so
 * they get no sticker at all, not even the projected fallback.
 * @param {ReturnType<typeof buildSurface>} surface
 * @param {object} start       as for unfoldAround
 * @param {THREE.Matrix4} toBox car space -> the sticker's box (inside = all within ±0.5)
 * @param {number} radius
 * @returns {{ seeds: {node: number, x: number, y: number}[], blocked: Set<number> }}
 *   blocked: the piece numbers to keep clean
 */
export function pieceSeeds(surface, start, toBox, radius) {
  const { positions: P, normals: N, pieces } = surface
  const own = new Set(start.nodes.map((node) => pieces[node]))
  const best = new Map() // piece -> { node, distance }
  const inFront = new Map() // piece -> [corners under the sticker sticking out, all corners under it]
  const p = new THREE.Vector3()
  const inBox = new THREE.Vector3()
  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i]
    if (own.has(piece)) continue
    p.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])
    const d = p.distanceTo(start.point)
    if (d > radius) continue
    inBox.copy(p).applyMatrix4(toBox)
    const underSticker = Math.abs(inBox.x) <= 0.6 && Math.abs(inBox.y) <= 0.6
    if (underSticker) {
      const count = inFront.get(piece) ?? [0, 0]
      if (inBox.z > 0.5) count[0]++ // rises out in front of the surface
      count[1]++
      inFront.set(piece, count)
    }
    if (d >= (best.get(piece)?.distance ?? Infinity)) continue
    const facing = N[i * 3] * start.normal.x + N[i * 3 + 1] * start.normal.y + N[i * 3 + 2] * start.normal.z
    if (facing < 0.5) continue // faces away: the inside or the other side
    if (!underSticker || Math.abs(inBox.z) > 0.5) continue
    best.set(piece, { node: i, distance: d })
  }
  // Blocked: pieces that MOSTLY stick out (a mirror). A body panel that only
  // rises a little past a crease is wrapped like the rest.
  const blocked = new Set([...inFront].filter(([, [out, all]]) => out > all / 2).map(([piece]) => piece))
  const seeds = [...best.entries()]
    .filter(([piece]) => !blocked.has(piece))
    .map(([, { node }]) => {
      p.set(P[node * 3], P[node * 3 + 1], P[node * 3 + 2]).sub(start.point)
      return { node, x: p.dot(start.right), y: p.dot(start.up) } // where the projected sticker is
    })
  return { seeds, blocked }
}

/**
 * How far along the surface to unroll around a sticker (metres). Further
 * than the picture itself reaches: everywhere the projected fallback could
 * also reach on this surface (it reaches up to ~1.33x the half-diagonal
 * along a curve before its angle limit stops it) must be covered by the
 * wrap, or the sticker would show twice there.
 */
export function wrapRadius(width, height) {
  return 0.5 * Math.hypot(width, height) * 1.5 + 0.05
}
