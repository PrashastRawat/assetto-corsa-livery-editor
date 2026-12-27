// Tests for measuring the car (carSurface.js), on a "car" made of a block with an antenna.

import * as THREE from 'three'
import { expect, it } from 'vitest'
import { carSurface } from '../src/renderer/src/three/carSurface.js'

/** A block of 2 x 1.2 x 4 metres standing 0.2 above the ground; with an antenna, 0.5 taller. */
function car(antenna) {
  const material = Object.assign(new THREE.MeshBasicMaterial(), { userData: { diffuseName: 'body.dds' } })
  const object = new THREE.Group()
  const add = (geometry, y) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.y = y
    mesh.userData.materialId = 0
    object.add(mesh)
  }
  add(new THREE.BoxGeometry(2, 1.2, 4), 0.8)
  if (antenna) add(new THREE.BoxGeometry(0.01, 0.5, 0.01), 1.65)
  return { object, materials: [material] }
}
const edit = { bodyIds: [0], parts: {} }

it.each([false, true])('the top is the roof, also with an antenna on it (%s)', (antenna) => {
  const { box } = carSurface(car(antenna), edit)
  expect(box.min.y).toBeCloseTo(0.2)
  expect(box.max.y).toBeCloseTo(1.4)
  expect(box.max.z - box.min.z).toBeCloseTo(4)
})

it('says so when nothing on the car can carry stickers', () => {
  expect(carSurface(car(false), { bodyIds: [], parts: {} }).empty).toBe(true)
})
