// Fitting stickers to the car's surface: moving one along the paint, tracing
// its edge over the body's curves, and sizing it to fill a whole panel.
// All in CAR space (see decalMath.js).

import * as THREE from 'three'
import { acceleratedRaycast, MeshBVH } from 'three-mesh-bvh'
import { partAtHit } from './carParts.js'
import { decalBasis, rotationFor, visiblePart } from './decalMath.js'

/**
 * Make rays against these meshes fast. Normally a ray is tested against every
 * triangle; a "bounding volume hierarchy" sorts them into nested boxes first,
 * so only a handful are tested. (indirect: the triangle order stays as it is.)
 */
export function speedUpRays(meshes) {
  for (const mesh of meshes) {
    mesh.geometry.boundsTree ??= new MeshBVH(mesh.geometry, { indirect: true })
    mesh.raycast = acceleratedRaycast
  }
}

const raycaster = new THREE.Raycaster()

/** The paint under a car-space `point`, looking along -n from `above` metres over it, or null. */
function paintUnder(built, meshes, point, n, above) {
  const toWorld = built.object.matrixWorld
  raycaster.set(point.clone().addScaledVector(n, above).applyMatrix4(toWorld), n.clone().negate().transformDirection(toWorld))
  raycaster.far = above * 2 + 0.1
  const hit = raycaster.intersectObjects(meshes, false)[0]
  if (!hit) return null
  const toCar = toWorld.clone().invert()
  const normal = (hit.normal ?? hit.face.normal).clone().transformDirection(hit.object.matrixWorld).transformDirection(toCar)
  if (normal.dot(n) < 0) normal.negate()
  return { hit, point: hit.point.clone().applyMatrix4(toCar), normal }
}

/**
 * Move a sticker `dx`, `dy` metres along its own right and up, then back onto
 * the paint underneath, facing out of the surface there, its "up" kept.
 * @returns {object} the sticker fields that change
 */
export function slideOnSurface(built, meshes, decal, dx, dy) {
  const { center, n, r, u } = decalBasis(decal)
  const moved = center.clone().addScaledVector(r, dx).addScaledVector(u, dy)
  const under = paintUnder(built, meshes, moved, n, 0.15)
  if (!under) return { x: moved.x, y: moved.y, z: moved.z }
  const { point, normal } = under
  return { x: point.x, y: point.y, z: point.z, nx: normal.x, ny: normal.y, nz: normal.z, rotation: rotationFor(normal, u) }
}

/** The sticker's edge laid over the body: points for a closed line. Off the paint, it stays flat. */
export function outlineOnSurface(built, meshes, decal, perSide = 10) {
  const { center, n, r, u, width, height } = decalBasis(decal)
  const { left, right, bottom, top } = visiblePart(decal)
  const corners = [[left, bottom], [right, bottom], [right, top], [left, top]]
  const reach = 0.05 + 0.3 * Math.max(width, height)
  const points = []
  corners.forEach(([ax, ay], i) => {
    const [bx, by] = corners[(i + 1) % 4]
    for (let k = 0; k < perSide; k++) {
      const t = k / perSide
      const flat = center.clone().addScaledVector(r, ax + (bx - ax) * t).addScaledVector(u, ay + (by - ay) * t)
      points.push((paintUnder(built, meshes, flat, n, reach)?.point ?? flat).addScaledVector(n, 0.004))
    }
  })
  return points
}

/**
 * Resize, turn, stretch or flip a cut sticker around the piece you see. Its
 * centre may be far from that piece, so without this the piece would drift.
 * @param {object} changes  the sticker fields to change
 * @returns {object} the same changes, plus where the centre has to go
 */
export function aroundPiece(built, meshes, decal, changes) {
  if (!decal.trim) return changes
  const { r, u } = decalBasis(decal)
  const after = { ...decal, ...changes }
  const turned = decalBasis(after)
  const [old, now] = [visiblePart(decal), visiblePart(after)]
  const shift = r.clone().multiplyScalar(old.dx).addScaledVector(u, old.dy)
    .addScaledVector(turned.r, -now.dx).addScaledVector(turned.u, -now.dy)
  if (shift.length() < 1e-5) return changes
  return { ...changes, ...slideOnSurface(built, meshes, after, shift.dot(turned.r), shift.dot(turned.u)) }
}

/**
 * Size and centre a sticker so it covers the whole panel under it (door,
 * bonnet...), cut off at the panel's edges. Its rotation and proportions stay.
 * @returns {object|null} the sticker fields that change; null if there's no panel under it
 */
export function fillPanel(built, meshes, decal) {
  const { center, n, r, u } = decalBasis(decal)
  const under = paintUnder(built, meshes, center, n, 0.05)
  const part = partAtHit(under?.hit)
  if (!part) return null

  // How far the panel reaches from the sticker's centre, to its left, right, bottom and top.
  const { position, normal, partId } = under.hit.object.geometry.attributes
  const toCar = built.object.matrixWorld.clone().invert().multiply(under.hit.object.matrixWorld)
  const v = new THREE.Vector3()
  const range = { left: 0, right: 0, bottom: 0, top: 0 }
  for (let i = 0; i < position.count; i++) {
    if (partId.getX(i) !== part) continue
    if (v.fromBufferAttribute(normal, i).transformDirection(toCar).dot(n) < 0.3) continue // round the corner: not covered anyway
    v.fromBufferAttribute(position, i).applyMatrix4(toCar).sub(center)
    const x = v.dot(r)
    const y = v.dot(u)
    range.left = Math.min(range.left, x)
    range.right = Math.max(range.right, x)
    range.bottom = Math.min(range.bottom, y)
    range.top = Math.max(range.top, y)
  }

  // A cut sticker is bigger than the piece you see: that piece has to cover the panel.
  const { w: seenW, h: seenH } = decal.trim ?? { w: 1, h: 1 }
  const cover = (w, h) => THREE.MathUtils.clamp(Math.max(w / seenW, h / (decal.aspect * seenH)) * 1.06, 0.02, 6) // a little over, for curves
  const width = cover(range.right - range.left, range.top - range.bottom)
  const piece = visiblePart({ ...decal, width })
  const moved = slideOnSurface(built, meshes, decal, (range.left + range.right) / 2 - piece.dx, (range.bottom + range.top) / 2 - piece.dy)
  const middle = { ...decal, ...moved }
  const there = decalBasis(middle)
  if (partAtHit(paintUnder(built, meshes, there.center, there.n, 0.05)?.hit) === part) {
    return { ...moved, width, panelOnly: true }
  }
  // The panel's middle is a hole or another part (a vent): stay here and reach the farthest edge.
  return { width: cover(2 * Math.max(-range.left, range.right), 2 * Math.max(-range.bottom, range.top)), panelOnly: true }
}
