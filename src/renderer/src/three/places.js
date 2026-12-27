// The places the car can stand in: a raw garage, a street in Tokyo, a Formula 1
// garage, or a plain room in one colour.
//
// Each place was built and lit in Blender (a 3D program that follows every ray
// of light, too slow to do while you edit) and photographed all around from
// where the car stands. Here we only put that photo back on simple walls, like
// a slide projector standing where the camera stood. So a place looks real,
// moves right when you turn the car, and costs the graphics card almost nothing.
// The paint reflects the same photo (viewer/PlaceScene.jsx).

import * as THREE from 'three'
import garageWalls from '../assets/places/garage-walls.json'
import pitWalls from '../assets/places/pit-walls.json'
import tokyoWalls from '../assets/places/tokyo-walls.json'

// Every picture in assets/places: its path -> the address the app loads it from.
const files = import.meta.glob('../assets/places/*.{avif,jpg}', { query: '?url', import: 'default', eager: true })
const file = (name) => files[`../assets/places/${name}`]

/** Where the photos were taken from: the middle of the car. */
export const CENTRE = [0, 1.1, 0]

/** What the red, green and blue of a photo become: themselves, `k` times as bright. */
const brightness = (k) => [[k, 0, 0], [0, k, 0], [0, 0, k]]

/** The raw garage, once per mood: the same room, lit and photographed again. */
const garage = (mood, place) => ({
  picture: file(`garage-${mood}.avif`),
  floor: file(`garage-${mood}-floor.avif`),
  small: file(`garage-${mood}-small.avif`),
  area: [18, 19],
  walls: garageWalls,
  polish: [0.04, 0.45, 0.012],
  grain: 1,
  wet: 1,
  ...place
})

/**
 * label    its name
 * picture  the photo all around, `small` the one on the button
 * floor    the photo from above, `area` metres wide and deep, around `middle`
 * walls    boxes [lowest corner, highest corner] the photo is projected on
 * lamps    what the photo's red, green and blue become (a 3 x 3 matrix)
 * beyond   a second photo, of what's behind the first: outside an open door, or the skyline
 * key      colour of the lamp above the car, `paint` how bright the car itself is lit
 * polish   how much the floor mirrors: seen from above, seen at a flat angle, how blurred
 * scan, bumps, tile, grain   the floor's fine grain: a scan, its size in metres, how strong
 * wet      how much water: 0 none, 1 puddles
 * fade     beyond this many metres the floor becomes the ground in the photo
 */
export const PLACES = {
  studio: garage('studio', { label: 'Raw garage', lamps: brightness(1.4), key: '#ffffff', paint: 1.35 }),
  neon: garage('neon', { label: 'Neon garage', lamps: brightness(1.3), key: '#d8d4ff', paint: 2 }),
  sunset: garage('sunset', { label: 'Golden hour', lamps: brightness(1.3), key: '#ffd2a1', paint: 1.6 }),
  tokyo: {
    label: 'Tokyo night',
    picture: file('tokyo.avif'),
    floor: file('tokyo-floor.avif'),
    small: file('tokyo-small.avif'),
    area: [15, 64],
    walls: tokyoWalls,
    beyond: { picture: file('tokyo-far.avif'), walls: [[[-400, -20, -900], [400, 400, 400]]] }, // the skyline
    lamps: brightness(0.9),
    key: '#ffe9d6',
    paint: 1.5,
    scan: file('asphalt.jpg'),
    bumps: file('asphalt-normal.jpg'),
    polish: [0.03, 0.4, 0.02],
    grain: 1,
    tile: 4,
    wet: 0.98,
    fade: 31
  },
  pit: {
    label: 'F1 garage',
    picture: file('pit.avif'),
    floor: file('pit-floor.avif'),
    small: file('pit-small.avif'),
    area: [14, 15],
    middle: [0, -0.5],
    walls: pitWalls.inside,
    lamps: brightness(1.15),
    beyond: { picture: file('pit-outside.avif'), centre: [0, 1.1, 8.2], walls: pitWalls.outside },
    key: '#ffffff',
    polish: [0.05, 0.55, 0.012],
    grain: 0.25
  }
}

/** Plain rooms: the colour of the paint on their walls. */
export const COLOURS = [
  ['#ffffff', 'White'],
  ['#9aa1ab', 'Grey'],
  ['#3a3f47', 'Dark grey'],
  ['#000000', 'Black'],
  ['#1e3a5f', 'Night blue']
]

/**
 * One photo of a room makes every plain room. Its three colour channels aren't
 * red, green and blue but three kinds of light: straight from the lamps, the
 * lamps themselves and their shine, and light that already bounced off a wall.
 * Straight light takes on the paint's colour once, bounced light again and
 * again, so a white room glows and a dark one doesn't.
 */
function colourRoom(hex) {
  // No paint is perfectly black or white; and in a black room you'd see nothing.
  const paint = new THREE.Color(hex).toArray().map((c) => 0.012 + 0.68 * c)
  const bounced = paint.map((c) => (0.5 * c * c) / (1 - 0.85 * c))
  return {
    picture: file('room.avif'),
    floor: file('room-floor.avif'),
    area: [16, 18],
    walls: [[[-8, 0, -9], [8, 5, 9]]],
    lamps: [paint, [1, 1, 1], bounced],
    key: '#ffffff',
    polish: [0.05, 0.4, 0.006]
  }
}

/** The place for a background: a PLACES key, or '#rrggbb' for a room in that colour. */
export const placeOf = (background) => ({
  scan: file('concrete.jpg'),
  bumps: file('concrete-normal.jpg'),
  ...(PLACES[background] ?? colourRoom(background))
})

/** Undo the photos' storage (they keep light x as sqrt(x / (1 + x)), so lamps far brighter than white fit in). */
export const DECODE = /* glsl */ `
vec3 decodeLight(vec3 e) { e *= e; return e / (1.004 - e); }`

/** Load a photo. From the file's bytes (not from an <img>) the browser unpacks it in the background, so the view doesn't freeze. */
export async function loadPhoto(url) {
  const bytes = await (await fetch(url)).blob()
  const texture = new THREE.Texture(await createImageBitmap(bytes, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
  texture.flipY = false // done above
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 8 // stays sharp when seen at a flat angle
  texture.needsUpdate = true
  texture.onUpdate = () => texture.image.close() // it's on the graphics card now: free the 100 MB copy
  return texture
}

/** The projector: paints whatever it's on with what the photo shows in that direction. */
function projector({ centre = CENTRE, lamps }, picture) {
  return new THREE.ShaderMaterial({
    uniforms: {
      picture: { value: picture },
      centre: { value: new THREE.Vector3(...centre) },
      lamps: { value: new THREE.Matrix3().fromArray(lamps.flat()) }
    },
    vertexShader: /* glsl */ `
varying vec3 vWorld;
void main() {
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform sampler2D picture;
uniform vec3 centre;
uniform mat3 lamps;
varying vec3 vWorld;
${DECODE}
void main() {
  vec3 d = normalize(vWorld - centre);
  vec2 uv = vec2(atan(d.x, -d.z) / 6.2831853 + 0.5, asin(d.y) / 3.1415927 + 0.5);
  // Straight behind, uv.x jumps from 1 to 0. For how much the photo shrinks there, use a copy that jumps elsewhere.
  vec2 other = vec2(fract(uv.x + 0.5), uv.y);
  bool behind = abs(uv.x - 0.5) > 0.25;
  vec2 dx = behind ? dFdx(other) : dFdx(uv);
  vec2 dy = behind ? dFdy(other) : dFdy(uv);
  gl_FragColor = vec4(lamps * decodeLight(textureGrad(picture, uv, dx, dy).rgb), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
  })
}

/**
 * The walls and things around the car, as boxes: every side that the photo's
 * camera could see. A box around that camera is a room, seen from inside.
 * They're one-sided: a camera behind a wall looks through it.
 */
export function placeWalls(place, picture) {
  const { centre = CENTRE, walls } = place
  const positions = []
  for (const [low, high] of walls) {
    const inside = centre.every((c, axis) => low[axis] < c && c < high[axis])
    for (let axis = 0; axis < 3; axis++) {
      for (const end of [low, high]) {
        const seen = end === low ? centre[axis] < low[axis] : centre[axis] > high[axis]
        if (!seen && !inside) continue
        const corner = (a, b) => {
          const point = [0, 0, 0]
          point[axis] = end[axis]
          point[(axis + 1) % 3] = a[(axis + 1) % 3]
          point[(axis + 2) % 3] = b[(axis + 2) % 3]
          return point
        }
        const corners = [corner(low, low), corner(high, low), corner(high, high), corner(low, high)]
        if (centre[axis] < end[axis]) corners.reverse() // its front looks at the car
        for (const k of [0, 1, 2, 0, 2, 3]) positions.push(...corners[k])
      }
    }
  }
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  return new THREE.Mesh(geometry, projector(place, picture))
}

/** What the paint reflects: the photo all around, on a box that stands where it was taken. */
export function reflectedPlace(place, picture) {
  const scene = new THREE.Scene()
  const walls = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), projector(place, picture))
  walls.material.side = THREE.BackSide
  walls.position.set(...CENTRE)
  scene.add(walls)
  return scene
}
