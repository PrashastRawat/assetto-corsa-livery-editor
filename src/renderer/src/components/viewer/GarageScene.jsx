// The room around the car: a dark detailing studio with a ceiling of light
// hexagons (three/garageLights.js) and a polished floor that mirrors the car
// (three/garageFloor.js).
//
// The walls' light is painted into their picture instead of being calculated,
// so they cost almost nothing to draw. Everything is made in code: no image
// files and no real brand logos.

import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { disposeTree, GARAGE_HALF, GARAGE_HEIGHT, garageLamps, MOODS } from '../../three/garageLights.js'
import { garageFloor } from '../../three/garageFloor.js'

/** One wall: dark panels, lighter towards the ceiling, with the glow of its tubes (if it has any). */
function wallTexture(mood, tubeColor) {
  const canvas = document.createElement('canvas')
  const [w, h] = [(canvas.width = 2048), (canvas.height = 448)]
  const g = canvas.getContext('2d')
  const fade = (stops) => {
    const gradient = g.createLinearGradient(0, 0, 0, h)
    stops.forEach(([at, color]) => gradient.addColorStop(at, color))
    g.fillStyle = gradient
    g.fillRect(0, 0, w, h)
  }
  fade([[0, '#34363b'], [0.35, '#1d1e22'], [1, '#101114']])
  g.globalCompositeOperation = 'multiply'
  fade([[0, mood.hex], [1, '#ffffff']])
  g.globalCompositeOperation = 'source-over'
  for (let x = 0; x < w; x += w / 9) {
    g.fillStyle = 'rgba(0,0,0,0.55)'
    g.fillRect(x, 0, 5, h)
    g.fillStyle = 'rgba(255,255,255,0.05)'
    g.fillRect(x + 5, 0, 2, h)
  }
  if (tubeColor) {
    g.globalCompositeOperation = 'lighter'
    const { r, g: green, b } = new THREE.Color(tubeColor).convertLinearToSRGB()
    const rgba = (alpha) => `rgba(${Math.round(r * 255)},${Math.round(green * 255)},${Math.round(b * 255)},${alpha})`
    const strength = Math.min(1, mood.sidePower / 5)
    for (const y of [0.55, 3.1]) {
      const at = 1 - y / GARAGE_HEIGHT
      fade([[Math.max(0, at - 0.3), rgba(0)], [at - 0.06 > 0 ? at - 0.06 : 0, rgba(0.22 * strength)], [at, rgba(0.75 * strength)], [Math.min(1, at + 0.06), rgba(0.22 * strength)], [Math.min(1, at + 0.3), rgba(0)]])
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

function buildRoom(mood) {
  const room = new THREE.Group()
  room.add(garageFloor(mood), garageLamps(mood))
  const geometry = new THREE.PlaneGeometry(GARAGE_HALF * 2, GARAGE_HEIGHT)
  const walls = [
    { x: 0, z: -GARAGE_HALF, turn: 0 },
    { x: 0, z: GARAGE_HALF, turn: Math.PI },
    { x: -GARAGE_HALF, z: 0, turn: Math.PI / 2, tubes: mood.left },
    { x: GARAGE_HALF, z: 0, turn: -Math.PI / 2, tubes: mood.right }
  ]
  for (const { x, z, turn, tubes } of walls) {
    const wall = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: wallTexture(mood, tubes) }))
    wall.position.set(x, GARAGE_HEIGHT / 2, z)
    wall.rotation.y = turn
    room.add(wall)
  }
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(GARAGE_HALF * 2, GARAGE_HALF * 2), new THREE.MeshBasicMaterial({ color: '#0d0e10' }))
  ceiling.rotation.x = Math.PI / 2
  ceiling.position.y = GARAGE_HEIGHT
  room.add(ceiling)
  return room
}

export default function GarageScene({ mood }) {
  const room = useMemo(() => buildRoom(MOODS[mood]), [mood])
  useEffect(
    () => () => {
      room.children[0].dispose() // the floor's mirror picture
      disposeTree(room)
    },
    [room]
  )
  return (
    <>
      <color attach="background" args={['#08090a']} />
      <primitive object={room} />
    </>
  )
}
