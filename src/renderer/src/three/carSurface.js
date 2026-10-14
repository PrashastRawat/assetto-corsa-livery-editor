// "Where is the car's paint?", for the ready-made designs (stickers/designs.js):
// the car's size, and the paint under a ray shot at the car from outside,
// the way StickerTool finds the paint under the mouse.
//
// Everything is in CAR space, where stickers live: X across, Y up, Z forward.

import * as THREE from 'three'
import { isShown } from './buildCarObject.js'
import { liveryMeshes } from './liveryCompositor.js'
import { noStickerMaterialIds } from './paintParts.js'

/**
 * @param {object} built  from buildCarObject
 * @param {object} edit   the livery being edited (which materials are paint, which are parts)
 * @returns {{ box: THREE.Box3, empty: boolean,
 *   probe: (origin: number[], direction: number[]) => ({ point: THREE.Vector3, normal: THREE.Vector3 } | null) }}
 *   box: the size of everything that can carry stickers; probe: the first paint hit by a ray
 */
export function carSurface(built, edit) {
  const meshes = liveryMeshes(built, edit.bodyIds, noStickerMaterialIds(built.materials, edit.parts)).filter(isShown)
  built.object.updateMatrixWorld(true)
  const toWorld = built.object.matrixWorld
  const toCar = toWorld.clone().invert()

  const box = new THREE.Box3()
  for (const mesh of meshes) box.expandByObject(mesh)
  box.applyMatrix4(toCar)

  const raycaster = new THREE.Raycaster()
  function probe(origin, direction) {
    const from = new THREE.Vector3(...origin).applyMatrix4(toWorld)
    const towards = new THREE.Vector3(...direction).transformDirection(toWorld)
    raycaster.set(from, towards)
    const hit = raycaster.intersectObjects(meshes, false)[0]
    if (!hit) return null
    const normal = (hit.normal ?? hit.face.normal).clone().transformDirection(hit.object.matrixWorld)
    if (normal.dot(towards) > 0) normal.negate() // facing the ray, i.e. outwards
    return { point: hit.point.clone().applyMatrix4(toCar), normal: normal.transformDirection(toCar) }
  }

  return { box, probe, empty: meshes.length === 0 }
}
