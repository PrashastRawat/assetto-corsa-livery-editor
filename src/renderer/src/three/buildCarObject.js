// Builds a three.js object (a tree of Groups and Meshes) from a parsed kn5.
//
// kn5 node tree                 three.js scene graph
//   base node  (a transform) ->   THREE.Group   (position/rotation/scale)
//   mesh node  (triangles)   ->   THREE.Mesh    (BufferGeometry + material)
//
// Coordinates: kn5 positions can be used in three.js exactly as stored
// (Y is up in both). We checked this on a real car: the "ABARTH" decal on
// the Abarth 500 reads correctly on both sides. An earlier version mirrored
// the X axis, assuming DirectX-style "left-handed" data, and the decal read
// "HTRABA", which proved that assumption wrong.

import * as THREE from 'three'
import { NODE_TYPE } from '@shared/kn5Model.js'
import {
  createMaterial,
  detailInfo,
  diffuseTextureName,
  enableDetailTexture,
  slotTextureName
} from './kn5Materials.js'
import { createTexture } from './kn5Textures.js'

// Nodes Assetto Corsa hides in the normal outside view:
//   COCKPIT_HR, STEER_HR  high-detail interior / steering wheel, only used
//                         in the driver's-seat camera (COCKPIT_LR is shown)
//   *BLUR*                motion-blurred rims, only while spinning fast
//   DAMAGE*               cracked glass etc., only after a crash
//   CINTURE_ON*           fastened seatbelts ("cinture" = belts in Italian),
//                         only with a driver in the seat
const HIDDEN_BY_DEFAULT = [/^COCKPIT_HR$/i, /^STEER_HR$/i, /BLUR/i, /^DAMAGE/i, /^CINTURE_ON/i]

export function isHiddenByDefault(nodeName) {
  return HIDDEN_BY_DEFAULT.some((pattern) => pattern.test(nodeName))
}

/** Every material id used by at least one mesh (some materials are unused). */
export function usedMaterialIds(root) {
  const ids = new Set()
  const walk = (node) => {
    if (node.mesh) ids.add(node.mesh.materialId)
    node.children.forEach(walk)
  }
  walk(root)
  return ids
}

/**
 * @param {import('@shared/kn5Model.js').Kn5Model} model
 * @param {{s3tc: boolean, rgtc: boolean, bptc: boolean}} gpu
 * @returns {Promise<{ object: THREE.Group, materials: THREE.Material[],
 *   textureNames: Set<string>, stats: object,
 *   textureProblems: {texture: string, reason: string}[],
 *   size: THREE.Vector3, dispose: () => void }>}
 */
export async function buildCarObject(model, gpu) {
  // --- Textures: create each needed one once, even if many materials share it.
  const embedded = new Map(model.textures.map((t) => [t.name.toLowerCase(), t]))
  const textures = new Map() // lower-case name -> THREE.Texture or null
  const textureProblems = []

  async function textureFor(name) {
    const key = name.toLowerCase()
    if (textures.has(key)) return textures.get(key)
    let texture = null
    const kn5Texture = embedded.get(key)
    if (!kn5Texture) {
      textureProblems.push({ texture: name, reason: 'not stored in this kn5 file' })
    } else {
      try {
        texture = await createTexture(kn5Texture, gpu)
      } catch (err) {
        textureProblems.push({ texture: name, reason: err.message })
      }
    }
    textures.set(key, texture)
    return texture
  }

  // --- Materials: one three.js material per kn5 material, shared by meshes.
  const used = usedMaterialIds(model.root)
  const materials = []
  const textureNames = new Set() // lower-case names of colour + detail textures in use
  for (const [id, kn5Material] of model.materials.entries()) {
    const isUsed = used.has(id)
    const textureName = isUsed ? diffuseTextureName(kn5Material) : null
    const map = textureName ? await textureFor(textureName) : null
    const material = createMaterial(kn5Material, map)

    // AC's detail rule (see kn5Materials.js), if this material uses it.
    const detail = isUsed ? detailInfo(kn5Material) : null
    const detailMap = detail ? await textureFor(detail.name) : null
    if (detail && detailMap) {
      enableDetailTexture(material, detailMap, detail.uvMultiplier)
      material.userData.detailName = detail.name
      material.userData.kn5Detail = detailMap
      textureNames.add(detail.name.toLowerCase())
    }

    // Remembered for skins, paint and finishes (skinTextures.js, liveryCompositor.js):
    material.userData.diffuseName = textureName // which texture a skin may replace
    material.userData.mapsName = isUsed ? slotTextureName(kn5Material, 'txMaps') : null // shine texture
    material.userData.kn5Map = map // the kn5's own texture
    material.userData.baseMap = map // what's shown without edits (kn5 or skin)
    if (textureName) textureNames.add(textureName.toLowerCase())
    materials.push(material)
  }

  // --- Node tree -> scene graph.
  const stats = { nodes: 0, meshes: 0, visibleMeshes: 0, triangles: 0, vertices: 0 }
  const tree = convertNode(model.root, materials, stats)
  tree.traverseVisible((obj) => obj.isMesh && stats.visibleMeshes++)

  const car = new THREE.Group()
  car.name = 'car'
  car.add(tree)

  // --- Put the car on the ground (y = 0) and centre it.
  car.updateMatrixWorld(true)
  const box = visibleBounds(car)
  const center = box.getCenter(new THREE.Vector3())
  car.position.set(-center.x, -box.min.y, -center.z)
  const size = box.getSize(new THREE.Vector3())
  // Nothing in the car moves: work out where everything is once, not for every frame.
  car.updateMatrixWorld(true)
  car.traverse((obj) => {
    obj.matrixAutoUpdate = false
  })
  car.updateMatrix()
  car.updateMatrixWorld(true)

  function dispose() {
    car.traverse((obj) => obj.geometry?.dispose())
    materials.forEach((m) => m.dispose())
    textures.forEach((t) => t?.dispose())
  }

  return { object: car, materials, textureNames, stats, textureProblems, size, dispose }
}

/**
 * Every mesh of the car with the id of its material, as a flat list.
 * Used to find the meshes of the paint materials (painting, stickers).
 */
export function carMeshes(carObject) {
  const meshes = []
  carObject.traverse((obj) => {
    if (obj.isMesh) meshes.push(obj)
  })
  return meshes
}

/** Is this object shown, i.e. it and all its parents are visible? */
export function isShown(object) {
  for (let o = object; o; o = o.parent) if (!o.visible) return false
  return true
}

function convertNode(node, materials, stats) {
  stats.nodes++
  let object

  if (node.type === NODE_TYPE.BASE) {
    object = new THREE.Group()
    // kn5 stores DirectX row-major matrices; three.js reads arrays
    // column-major. The two conventions cancel out, so fromArray is correct.
    new THREE.Matrix4()
      .fromArray(node.matrix)
      .decompose(object.position, object.quaternion, object.scale)
  } else {
    // Mesh or skinned mesh (bones are ignored for now: we show the rest pose).
    const { mesh } = node
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3))
    geometry.setAttribute('normal', new THREE.BufferAttribute(mesh.normals, 3))
    geometry.setAttribute('uv', new THREE.BufferAttribute(mesh.uvs, 2))
    geometry.setIndex(new THREE.BufferAttribute(mesh.indices, 1))

    object = new THREE.Mesh(geometry, materials[mesh.materialId])
    object.userData.materialId = mesh.materialId
    if (!mesh.visible) object.visible = false
    object.castShadow = !materials[mesh.materialId]?.transparent // glass lets the light in
    object.receiveShadow = true

    stats.meshes++
    stats.triangles += mesh.indices.length / 3
    stats.vertices += mesh.positions.length / 3
  }

  object.name = node.name
  if (!node.active || isHiddenByDefault(node.name)) object.visible = false

  for (const child of node.children) object.add(convertNode(child, materials, stats))
  return object
}

/** Bounding box of only the meshes that are actually shown. */
function visibleBounds(root) {
  const box = new THREE.Box3()
  const meshBox = new THREE.Box3()
  root.traverseVisible((obj) => {
    if (!obj.isMesh) return
    obj.geometry.computeBoundingBox()
    meshBox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld)
    box.union(meshBox)
  })
  if (box.isEmpty()) box.set(new THREE.Vector3(-1, 0, -2), new THREE.Vector3(1, 1.4, 2))
  return box
}
