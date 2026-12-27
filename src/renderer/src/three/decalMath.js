// The geometry of stickers ("decals"): where they are, which way they face,
// and their mirrored twin on the other side of the car.
//
// A sticker is stored in CAR space (the kn5's own coordinates):
//   X = left/right (the car is symmetric around X = 0)
//   Y = up
//   Z = forward
// as plain numbers, so it can be saved to JSON and undone/redone:
//   { x, y, z }        centre point, on the car's surface
//   { nx, ny, nz }     surface normal: the direction the sticker faces
//   rotation           degrees, around the normal
//   width, aspect      size in metres; height = width * aspect
//   flip, opacity
//   mirror             also draw a twin on the other side of the car
//   mirrorFlip         the twin shows the picture flipped (a true mirror image)
//   panelOnly          cut off at the edges of its panel (see carParts.js)
//   trim               a cut sticker: the part of its picture that's left, { x, y, w, h }
//                      from 0 to 1 across and down. The picture itself keeps its size,
//                      so cutting never moves what's left (stickers/cut.js)
//   fit                'project': projected onto the body like a slide projector
//                      'wrap': bends with the surface like vinyl (vinylWrap.js)
//
// From that we build three directions (a "basis"):
//   n = out of the surface, u = the sticker's "up", r = its "right".
// The sticker is drawn by projecting the image along n onto the body, within
// a box of width x height x depth around the centre (liveryCompositor.js).

import * as THREE from 'three'

const WORLD_UP = new THREE.Vector3(0, 1, 0)
const CAR_FORWARD = new THREE.Vector3(0, 0, 1)

/** Sticker "up" before rotation: the car's up, laid flat onto the surface. */
function defaultUp(n) {
  // On a roof or bonnet the surface faces up, so "up" would be meaningless:
  // use the car's forward direction instead (the top of the image points to the front).
  const reference = Math.abs(n.dot(WORLD_UP)) > 0.9 ? CAR_FORWARD : WORLD_UP
  return reference.clone().addScaledVector(n, -reference.dot(n)).normalize()
}

/**
 * @returns {{ center: THREE.Vector3, n: THREE.Vector3, u: THREE.Vector3, r: THREE.Vector3,
 *   width: number, height: number, depth: number }}
 */
export function decalBasis(decal) {
  const center = new THREE.Vector3(decal.x, decal.y, decal.z)
  const n = new THREE.Vector3(decal.nx, decal.ny, decal.nz).normalize()
  const angle = THREE.MathUtils.degToRad(decal.rotation)
  const u0 = defaultUp(n)
  // Rotate "up" around the normal: u0*cos + (n x u0)*sin
  const u = u0.clone().multiplyScalar(Math.cos(angle)).addScaledVector(n.clone().cross(u0), Math.sin(angle))
  // Looking at the sticker from outside (along -n), "right" is u x n.
  const r = u.clone().cross(n)
  const width = decal.width
  const height = decal.width * decal.aspect
  // The box the picture is projected through. Car bodies curve INWARDS away
  // from the sticker's centre, so the box reaches deep into the body (to
  // wrap around curves) and a little outwards: enough for a body that rises
  // towards you past a crease (a fender line), but not far enough to paint
  // parts that stick right out, like side mirrors. (The shader also ignores
  // surfaces facing away, so it never shows on the inside.)
  const inward = 0.6 * Math.max(width, height) + 0.05
  const outward = 0.03 + 0.2 * Math.max(width, height)
  const depth = inward + outward
  const boxCenter = center.clone().addScaledVector(n, (outward - inward) / 2)
  return { center, boxCenter, n, u, r, width, height, depth }
}

/**
 * The rotation (degrees) that makes a sticker on a surface with normal `n`
 * have its "up" as close as possible to `desiredUp`. Used to place stickers
 * upright as seen on screen, and to keep their orientation steady while they
 * are dragged over curves and edges (otherwise "up" would jump when the
 * surface changes from a door to the bonnet).
 */
export function rotationFor(normal, desiredUp) {
  const n = new THREE.Vector3(normal.x, normal.y, normal.z).normalize()
  const d = new THREE.Vector3(desiredUp.x, desiredUp.y, desiredUp.z).addScaledVector(n, -desiredUp.x * n.x - desiredUp.y * n.y - desiredUp.z * n.z)
  if (d.lengthSq() < 1e-8) return 0 // looking straight along the normal: keep the default
  const u0 = defaultUp(n)
  const side = n.clone().cross(u0)
  return THREE.MathUtils.radToDeg(Math.atan2(side.dot(d), u0.dot(d)))
}

/**
 * The twin on the other side: X mirrored. Its basis is built with the same
 * u x n rule, so the image still reads correctly (not back-to-front).
 * With mirrorFlip the twin's picture is flipped: a true mirror image, so an
 * arrow pointing to the front of the car points to the front on both sides.
 */
export function mirrorDecal(decal) {
  return {
    ...decal,
    x: -decal.x,
    nx: -decal.nx,
    rotation: -decal.rotation,
    flip: decal.mirrorFlip ? !decal.flip : decal.flip
  }
}

/** Every sticker that should be drawn: each one, plus its twin when mirrored. */
export function expandMirrors(decals) {
  return decals.flatMap((d) => (d.mirror ? [d, { ...mirrorDecal(d), twinOf: d.id }] : [d]))
}

/**
 * Matrix that maps CAR-space points into the sticker's box: inside the box
 * means all three coordinates are between -0.5 and 0.5.
 */
export function decalInverseMatrix(decal) {
  const { boxCenter, r, u, n, width, height, depth } = decalBasis(decal)
  const flip = decal.flip ? -1 : 1
  const m = new THREE.Matrix4().makeBasis(
    r.clone().multiplyScalar(width * flip),
    u.clone().multiplyScalar(height),
    n.clone().multiplyScalar(depth)
  )
  m.setPosition(boxCenter)
  return m.invert()
}

/** Where a car-space point lies in the sticker's box (see decalInverseMatrix). */
export function pointInDecal(decal, point) {
  return new THREE.Vector3(point.x, point.y, point.z).applyMatrix4(decalInverseMatrix(decal))
}

/** Is this car-space point on the sticker (used to "grab" it with the mouse)? */
export function isOnDecal(decal, point) {
  const p = pointInDecal(decal, point)
  const { x, y, w, h } = decal.trim ?? WHOLE
  const [across, down] = [p.x + 0.5, 0.5 - p.y]
  return across >= x && across <= x + w && down >= y && down <= y + h && Math.abs(p.z) <= 0.5
}

const WHOLE = { x: 0, y: 0, w: 1, h: 1 }

/**
 * The part of the sticker you see (all of it, unless it was cut), in metres
 * along the sticker's own right and up, measured from its centre.
 * @returns {{ left: number, right: number, bottom: number, top: number, dx: number, dy: number }}
 *   dx, dy: the middle of that part
 */
export function visiblePart(decal) {
  const { x, y, w, h } = decal.trim ?? WHOLE
  const height = decal.width * decal.aspect
  const across = [x - 0.5, x + w - 0.5].map((v) => v * decal.width * (decal.flip ? -1 : 1)).sort((a, b) => a - b)
  const [left, right] = across
  const [bottom, top] = [(0.5 - y - h) * height, (0.5 - y) * height]
  return { left, right, bottom, top, dx: (left + right) / 2, dy: (bottom + top) / 2 }
}

/**
 * For "wrap like vinyl" stickers: the 2x2 matrix that turns a flat position
 * on the unrolled surface (metres along the sticker's right and up, measured
 * WITHOUT its rotation; see vinylWrap.js) into a point of the picture (x and
 * y from -0.5 to 0.5). Rotation, size and flip live only here, so they can
 * change without unrolling the surface again.
 * @returns {number[]} the 4 numbers of a GLSL mat2, column by column
 */
export function wrapToPicture(decal) {
  const angle = THREE.MathUtils.degToRad(decal.rotation)
  const width = decal.width
  const height = decal.width * decal.aspect
  const flip = decal.flip ? -1 : 1
  // Turned by the rotation, the sticker's right is (cos, sin) and its up is
  // (-sin, cos) on the flat surface (the same turn decalBasis makes in 3D).
  const [rx, ry] = [Math.cos(angle), Math.sin(angle)]
  const [ux, uy] = [-Math.sin(angle), Math.cos(angle)]
  // Rows: picture x = (point . right) / width, picture y = (point . up) / height.
  return [(rx * flip) / width, ux / height, (ry * flip) / width, uy / height]
}

