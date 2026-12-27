// Tests for the places the car can stand in (src/renderer/src/three/places.js).

import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { CENTRE, COLOURS, PLACES, placeOf, placeWalls } from '../src/renderer/src/three/places.js'

const all = [...Object.keys(PLACES), ...COLOURS.map(([hex]) => hex)]

/** The first thing you see from the photo's camera, looking in `direction`. */
function look(place, direction) {
  const [hit] = new THREE.Raycaster(new THREE.Vector3(...CENTRE), new THREE.Vector3(...direction).normalize()).intersectObject(placeWalls(place, null))
  return hit?.distance
}

describe('places', () => {
  it.each(all)('%s has all its pictures', (background) => {
    const place = placeOf(background)
    for (const picture of [place.picture, place.floor, place.scan, place.bumps]) expect(picture).toBeTruthy()
    if (PLACES[background]) expect(place.small).toBeTruthy()
    if (place.beyond) expect(place.beyond.picture).toBeTruthy()
  })

  it.each(all)('%s has walls on every side of the car', (background) => {
    const place = placeOf(background)
    // An open door shows the place outside, which has its own walls: skip that direction.
    for (const direction of [[1, 0, 0], [-1, 0, 0], [0, 0, -1], ...(place.beyond ? [] : [[0, 0, 1]])]) {
      expect(look(place, direction)).toBeGreaterThan(2) // and none of them inside the car
    }
  })

  it('draws only the sides the photo could see', () => {
    // A room (seen from inside: 6 sides) and a box to the right of the camera, below its height (2 sides).
    const place = { ...placeOf('#ffffff'), walls: [[[-5, 0, -5], [5, 3, 5]], [[2, 0, -1], [3, 1, 1]]] }
    expect(placeWalls(place, null).geometry.attributes.position.count / 6).toBe(6 + 2)
    expect(look(place, [1, 0, 0])).toBeCloseTo(5) // over the box, to the wall
    expect(look(place, [1, -0.2, 0])).toBeCloseTo(Math.hypot(2, 0.4)) // the side of the box
  })
})
