// The garage's lights: a ceiling of glowing hexagons, like a car detailing
// studio, and light tubes along the side walls.
//
// They do two jobs. You see them in the room (GarageScene.jsx), and the paint
// REFLECTS them: StudioEnvironment.jsx photographs lightRoom() from where the
// car stands and uses that picture for every reflection. That is why the
// hexagons show up in the bonnet.
//
// Colours are "HDR": numbers above 1 are brighter than white on screen, as a
// real lamp is. They matter for the reflections.

import * as THREE from 'three'

export const GARAGE_HALF = 11 // half the room's width and depth (metres)
export const GARAGE_HEIGHT = 4.8

/** The lighting moods: hexagons, left and right tubes, and how strongly each shines. */
export const MOODS = {
  studio: { label: 'Hex studio', hex: '#ffffff', left: '#dfe9ff', right: '#fff1de', hexPower: 15, sidePower: 2.2, fill: 0.16 },
  neon: { label: 'Neon night', hex: '#9db4ff', left: '#ff1f8f', right: '#00d5ff', hexPower: 8, sidePower: 5.5, fill: 0.1 },
  sunset: { label: 'Golden hour', hex: '#ffc58a', left: '#ff6a1f', right: '#8d6bff', hexPower: 11, sidePower: 4.5, fill: 0.12 }
}

const glow = (hex, power) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(power) })

/** The edges of a honeycomb of hexagons (side `s`), each edge once: [x, z, angle]. */
export function honeycombEdges(columns, rows, s) {
  const edges = new Map()
  const width = Math.sqrt(3) * s
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const cx = (column + (row % 2) / 2 - columns / 2 + 0.25) * width
      const cz = (row - (rows - 1) / 2) * 1.5 * s
      for (let k = 0; k < 6; k++) {
        const middle = (k * Math.PI) / 3 // the middle of an edge lies in this direction
        const x = cx + (Math.cos(middle) * width) / 2
        const z = cz + (Math.sin(middle) * width) / 2
        // Neighbouring hexagons share an edge: same spot, same key.
        edges.set(`${Math.round(x * 100)},${Math.round(z * 100)}`, [x, z, middle])
      }
    }
  }
  return [...edges.values()]
}

/** The lamps as you see them in the room. One-sided, so a camera above the ceiling looks through. */
export function garageLamps(mood) {
  const lamps = new THREE.Group()
  const side = 0.86
  const edges = honeycombEdges(5, 8, side)
  const strip = new THREE.PlaneGeometry(0.055, side * 0.93)
  const hexagons = new THREE.InstancedMesh(strip, glow(mood.hex, mood.hexPower), edges.length)
  const faceDown = new THREE.Matrix4().makeRotationX(Math.PI / 2)
  edges.forEach(([x, z, angle], i) => {
    hexagons.setMatrixAt(i, new THREE.Matrix4().makeRotationY(-angle).multiply(faceDown).setPosition(x, GARAGE_HEIGHT - 0.12, z))
  })
  hexagons.frustumCulled = false
  lamps.add(hexagons)

  const tube = new THREE.PlaneGeometry(GARAGE_HALF * 1.7, 0.07)
  for (const [x, color] of [[-1, mood.left], [1, mood.right]]) {
    const material = glow(color, mood.sidePower * 1.6)
    for (const y of [0.55, 3.1]) {
      const mesh = new THREE.Mesh(tube, material)
      mesh.position.set(x * (GARAGE_HALF - 0.05), y, 0)
      mesh.rotation.y = (-x * Math.PI) / 2
      lamps.add(mesh)
    }
  }
  return lamps
}

/** The room the paint reflects: the lamps, dark walls, and a big soft light on each side that draws the car's shape. */
export function lightRoom(mood) {
  const scene = new THREE.Scene()
  scene.add(garageLamps(mood))
  const walls = new THREE.Mesh(
    new THREE.BoxGeometry(GARAGE_HALF * 2, GARAGE_HEIGHT * 2, GARAGE_HALF * 2),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(mood.fill, mood.fill, mood.fill * 1.08), side: THREE.BackSide })
  )
  scene.add(walls)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(GARAGE_HALF * 2, GARAGE_HALF * 2), glow('#ffffff', mood.fill * 0.35))
  floor.rotation.x = -Math.PI / 2
  scene.add(floor)
  const softbox = new THREE.PlaneGeometry(10, 1.1)
  for (const [x, color] of [[-1, mood.left], [1, mood.right]]) {
    const mesh = new THREE.Mesh(softbox, glow(color, mood.sidePower))
    mesh.position.set(x * 6.5, 2.7, 0)
    mesh.lookAt(0, 0.8, 0)
    scene.add(mesh)
  }
  return scene
}

/** Free the GPU memory of everything in `root`. */
export function disposeTree(root) {
  root.traverse((o) => {
    o.geometry?.dispose()
    o.material?.map?.dispose()
    o.material?.dispose()
    if (o.isInstancedMesh) o.dispose()
  })
}
