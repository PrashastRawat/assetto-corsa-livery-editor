// Tests for "wrap like vinyl": laying the surface around a sticker flat.

import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { buildSurface, pieceSeeds, unfoldAround } from '../src/renderer/src/three/vinylWrap.js'

/**
 * A grid mesh: point(i, j) and normal(i, j) give each corner, for
 * i = 0..cols and j = 0..rows. Two triangles per grid square.
 */
function gridMesh(cols, rows, point, normal) {
  const positions = []
  const normals = []
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      positions.push(...point(i, j))
      normals.push(...normal(i, j))
    }
  }
  const indices = []
  const at = (i, j) => j * (cols + 1) + i
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) indices.push(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i, j + 1))
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  g.setIndex(indices)
  const mesh = new THREE.Mesh(g)
  mesh.updateMatrixWorld(true)
  return { mesh, at }
}

const identity = new THREE.Matrix4()
const v = (x, y, z) => new THREE.Vector3(x, y, z)
/** Flat x, y of grid corner (i, j) of the first mesh. */
const flatAt = (surface, coords, at, i, j) => {
  const node = surface.vertexNode[0][at(i, j)]
  return [coords[node * 2], coords[node * 2 + 1]]
}

describe('unfoldAround', () => {
  it('on a flat sheet, the flat coordinates are exactly the distances on it', () => {
    const { mesh, at } = gridMesh(10, 10, (i, j) => [i * 0.1, j * 0.1, 0], () => [0, 0, 1])
    const surface = buildSurface([mesh], identity)
    const start = { nodes: [at(5, 5), at(6, 5), at(6, 6)].map((x) => surface.vertexNode[0][x]), point: v(0.55, 0.53, 0), normal: v(0, 0, 1), right: v(1, 0, 0), up: v(0, 1, 0) }
    const coords = unfoldAround(surface, start, 2)
    const [x, y] = flatAt(surface, coords, at, 9, 2)
    expect(x).toBeCloseTo(0.9 - 0.55, 5)
    expect(y).toBeCloseTo(0.2 - 0.53, 5)
  })

  it('on a curved surface it keeps the length ALONG the curve (no stretching), unlike a projection', () => {
    // Half a cylinder, 30 cm radius, standing upright like the side of an engine cover.
    const R = 0.3
    const angle = (i) => ((i - 18) / 18) * (Math.PI / 2) // -90° .. +90°
    const { mesh, at } = gridMesh(
      36,
      12,
      (i, j) => [R * Math.sin(angle(i)), (j - 6) * 0.05, R * Math.cos(angle(i))],
      (i) => [Math.sin(angle(i)), 0, Math.cos(angle(i))]
    )
    const surface = buildSurface([mesh], identity)
    const start = { nodes: [at(18, 6), at(19, 6), at(19, 7)].map((x) => surface.vertexNode[0][x]), point: v(0, 0, R), normal: v(0, 0, 1), right: v(1, 0, 0), up: v(0, 1, 0) }
    const coords = unfoldAround(surface, start, 2)

    const [x, y] = flatAt(surface, coords, at, 30, 9) // 60° around the curve, 15 cm up
    const alongCurve = R * (Math.PI / 3) // 31.4 cm
    expect(Math.abs(x - alongCurve) / alongCurve).toBeLessThan(0.02) // within 2%
    expect(y).toBeCloseTo(0.15, 2)
    // A straight projection would only see R * sin(60°) = 26 cm: 17% too short.
    expect(Math.abs(R * Math.sin(Math.PI / 3) - alongCurve) / alongCurve).toBeGreaterThan(0.15)
  })

  it('stops at gaps between separate pieces, and at the radius', () => {
    const left = gridMesh(4, 4, (i, j) => [i * 0.1, j * 0.1, 0], () => [0, 0, 1])
    const right = gridMesh(4, 4, (i, j) => [0.45 + i * 0.1, j * 0.1, 0], () => [0, 0, 1]) // 5 cm gap
    const surface = buildSurface([left.mesh, right.mesh], identity)
    const start = { nodes: [left.at(1, 1), left.at(2, 1), left.at(2, 2)].map((x) => surface.vertexNode[0][x]), point: v(0.15, 0.13, 0), normal: v(0, 0, 1), right: v(1, 0, 0), up: v(0, 1, 0) }
    const coords = unfoldAround(surface, start, 0.25)
    const node = (meshIndex, at, i, j) => surface.vertexNode[meshIndex][at(i, j)]
    expect(Number.isNaN(coords[node(1, right.at, 0, 1) * 2])).toBe(true) // other piece: not reached
    expect(Number.isNaN(coords[node(0, left.at, 2, 2) * 2])).toBe(false) // near: reached
    expect(Number.isNaN(coords[node(0, left.at, 4, 4) * 2])).toBe(true) // 37 cm away, radius 25 cm
  })

  it('pieces that meet at the same corners count as one surface', () => {
    const a = gridMesh(2, 2, (i, j) => [i * 0.1, j * 0.1, 0], () => [0, 0, 1])
    const b = gridMesh(2, 2, (i, j) => [0.2 + i * 0.1, j * 0.1, 0], () => [0, 0, 1]) // shares a's right edge
    const surface = buildSurface([a.mesh, b.mesh], identity)
    const start = { nodes: [a.at(0, 0), a.at(1, 0), a.at(1, 1)].map((x) => surface.vertexNode[0][x]), point: v(0.05, 0.03, 0), normal: v(0, 0, 1), right: v(1, 0, 0), up: v(0, 1, 0) }
    const coords = unfoldAround(surface, start, 1)
    const far = surface.vertexNode[1][b.at(2, 2)]
    expect(coords[far * 2]).toBeCloseTo(0.4 - 0.05, 5)
  })
})

describe('pieceSeeds (separate pieces under one sticker)', () => {
  it('starts a separate piece where the sticker is, so it continues across the gap', () => {
    const left = gridMesh(4, 4, (i, j) => [i * 0.1, j * 0.1, 0], () => [0, 0, 1])
    const right = gridMesh(4, 4, (i, j) => [0.45 + i * 0.1, j * 0.1, 0], () => [0, 0, 1]) // 5 cm gap
    const surface = buildSurface([left.mesh, right.mesh], identity)
    const start = { nodes: [left.at(3, 1), left.at(4, 1), left.at(4, 2)].map((x) => surface.vertexNode[0][x]), point: v(0.35, 0.15, 0), normal: v(0, 0, 1), right: v(1, 0, 0), up: v(0, 1, 0) }
    // A box 60 cm wide around the centre, reaching 5 cm into and out of the surface.
    const toBox = new THREE.Matrix4().makeBasis(v(0.6, 0, 0), v(0, 0.6, 0), v(0, 0, 0.1)).setPosition(0.35, 0.15, 0).invert()
    start.seeds = pieceSeeds(surface, start, toBox, 1).seeds
    expect(start.seeds).toHaveLength(1)
    const coords = unfoldAround(surface, start, 1)
    const far = surface.vertexNode[1][right.at(2, 1)] // at x = 0.65, y = 0.1
    expect(coords[far * 2]).toBeCloseTo(0.65 - 0.35, 5)
    expect(coords[far * 2 + 1]).toBeCloseTo(0.1 - 0.15, 5)
  })

  it('leaves out pieces facing away, or outside the sticker', () => {
    const front = gridMesh(2, 2, (i, j) => [i * 0.1, j * 0.1, 0], () => [0, 0, 1])
    const behind = gridMesh(2, 2, (i, j) => [0.25 + i * 0.1, j * 0.1, -0.02], () => [0, 0, -1]) // faces the other way
    const farAway = gridMesh(2, 2, (i, j) => [2 + i * 0.1, j * 0.1, 0], () => [0, 0, 1])
    const surface = buildSurface([front.mesh, behind.mesh, farAway.mesh], identity)
    const start = { nodes: [front.at(0, 0), front.at(1, 0), front.at(1, 1)].map((x) => surface.vertexNode[0][x]), point: v(0.1, 0.1, 0), normal: v(0, 0, 1), right: v(1, 0, 0), up: v(0, 1, 0) }
    const toBox = new THREE.Matrix4().makeBasis(v(0.6, 0, 0), v(0, 0.6, 0), v(0, 0, 0.1)).setPosition(0.1, 0.1, 0).invert()
    expect(pieceSeeds(surface, start, toBox, 1).seeds).toEqual([])
  })

  it('blocks a piece that sticks out in front of the surface, like a mirror on a door', () => {
    const door = gridMesh(4, 4, (i, j) => [i * 0.1, j * 0.1, 0], () => [0, 0, 1])
    // A "mirror": starts 1 cm off the door and rises 10 cm in front of it, right under the sticker.
    const mirror = gridMesh(2, 2, (i, j) => [0.15 + i * 0.05, 0.15 + j * 0.05, 0.01 + i * 0.045], () => [0, 0, 1])
    const surface = buildSurface([door.mesh, mirror.mesh], identity)
    const start = { nodes: [door.at(1, 1), door.at(2, 1), door.at(2, 2)].map((x) => surface.vertexNode[0][x]), point: v(0.15, 0.15, 0), normal: v(0, 0, 1), right: v(1, 0, 0), up: v(0, 1, 0) }
    // Box like a sticker's: 3 cm out of the surface, 7 cm into it (depth 10 cm, centred 2 cm inside).
    const toBox = new THREE.Matrix4().makeBasis(v(0.4, 0, 0), v(0, 0.4, 0), v(0, 0, 0.1)).setPosition(0.15, 0.15, -0.02).invert()
    const { seeds, blocked } = pieceSeeds(surface, start, toBox, 1)
    expect(seeds).toEqual([])
    expect([...blocked]).toEqual([surface.pieces[surface.vertexNode[1][0]]])
  })
})

describe('surfaces that fold back', () => {
  it('stops where the surface turns to face away (an inner face), like vinyl at a panel edge', () => {
    // A strip that runs flat, then folds around (180°) and runs back underneath itself, 1 cm lower.
    const points = []
    const normals = []
    for (let i = 0; i <= 10; i++) {
      if (i <= 5) {
        points.push([i * 0.05, 0])
        normals.push([0, 1])
      } else {
        points.push([(10 - i) * 0.05, -0.01])
        normals.push([0, -1])
      }
    }
    const { mesh, at } = gridMesh(10, 1, (i, j) => [points[i][0], points[i][1], j * 0.05], (i) => [normals[i][0], normals[i][1], 0])
    const surface = buildSurface([mesh], identity)
    const start = { nodes: [at(0, 0), at(1, 0), at(1, 1)].map((x) => surface.vertexNode[0][x]), point: v(0.02, 0, 0.02), normal: v(0, 1, 0), right: v(1, 0, 0), up: v(0, 0, -1) }
    const coords = unfoldAround(surface, start, 2)
    const node = (i) => surface.vertexNode[0][at(i, 0)]
    expect(Number.isNaN(coords[node(4) * 2])).toBe(false) // the top side: reached
    expect(Number.isNaN(coords[node(8) * 2])).toBe(true) // the underside, facing away: not reached
  })
})
