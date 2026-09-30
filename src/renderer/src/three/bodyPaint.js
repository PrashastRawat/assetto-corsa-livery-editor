// "Which materials are the car's paint?" and "change their colour".
//
// kn5 files don't label the body paint, so we guess. Real names seen in
// Assetto Corsa cars: "EXT_Carpaint", "Carpaint", "BODY", "SKIN_00",
// "carpaint_2", "Material_CAR_Skin_00" and, on Italian-made models,
// "CAR_Livrea" (livrea = livery). The user can fix the guess with
// checkboxes in the Paint panel.

import * as THREE from 'three'
import { usedMaterialIds } from './buildCarObject.js'
import { diffuseTextureName } from './kn5Materials.js'

// Kunos' own car-paint shader (paint with dirt and damage layers).
const CAR_PAINT_SHADER = 'ksPerPixelMultiMap_damage_dirt'

const PAINT_WORDS = /car_?paint|paint|livery|livrea|skin|body/i
// Words that mean "definitely not the outside paint", even if a paint word matches.
// "int" only counts as a separate word (INT_body), so "Carpaint_2" still matches.
const NOT_PAINT_WORDS =
  /(^|[_\s-])int([_\s-]|$)|interior|glass|window|light|lamp|mirror|chrome|carbon|rim|wheel|tyre|tire|brake|disc|caliper|badge|logo|plate|shadow|decal|driver|seat|belt|engine|exhaust|grill|susp/i

/**
 * A short description of every material used by at least one mesh, for the UI.
 * @param {import('@shared/kn5Model.js').Kn5Model} model
 */
export function describeMaterials(model) {
  const used = usedMaterialIds(model.root)
  const meshCounts = new Map()
  const walk = (node) => {
    if (node.mesh) meshCounts.set(node.mesh.materialId, (meshCounts.get(node.mesh.materialId) || 0) + 1)
    node.children.forEach(walk)
  }
  walk(model.root)

  return model.materials
    .map((m, id) => ({
      id,
      name: m.name,
      shader: m.shader,
      diffuseTexture: diffuseTextureName(m),
      meshCount: meshCounts.get(id) || 0
    }))
    .filter((m) => used.has(m.id))
}

/**
 * Guess the paint materials. Returns a Set of material ids.
 *
 * Three tries, from most to least reliable; the first one that finds
 * something wins:
 *   1. the material NAME sounds like paint ("Carpaint", "BODY", "CAR_Livrea")
 *   2. the material uses Kunos' car-paint shader
 *   3. the material's TEXTURE name sounds like paint. Least reliable: plastic
 *      and rubber parts often share the livery texture with the paint.
 */
export function guessBodyMaterialIds(materialInfos) {
  const notPaint = (m) => NOT_PAINT_WORDS.test(m.name)
  const tries = [
    (m) => PAINT_WORDS.test(m.name),
    (m) => m.shader === CAR_PAINT_SHADER,
    (m) => Boolean(m.diffuseTexture) && PAINT_WORDS.test(m.diffuseTexture)
  ]
  for (const matches of tries) {
    const found = materialInfos.filter((m) => matches(m) && !notPaint(m))
    if (found.length > 0) return new Set(found.map((m) => m.id))
  }
  return new Set()
}

/**
 * Apply (or undo) a body colour.
 * @param {THREE.Material[]} materials  from buildCarObject
 * @param {Set<number>} bodyIds          which materials count as paint
 * @param {{ enabled: boolean, color: string, keepTexture: boolean }} paint
 *   enabled=false restores the original look. keepTexture=true multiplies the
 *   colour with the existing livery texture (tint); false shows solid colour.
 */
export function applyBodyPaint(materials, bodyIds, paint) {
  const color = new THREE.Color(paint.color)
  materials.forEach((material, id) => {
    // First time we touch a material, remember how it looked originally.
    const original = (material.userData.original ??= {
      color: material.color.clone(),
      map: material.map
    })
    const painted = paint.enabled && bodyIds.has(id)

    const wantedMap = painted && !paint.keepTexture ? null : original.map
    if (material.map !== wantedMap) {
      material.map = wantedMap
      material.needsUpdate = true // adding/removing a texture changes the shader
    }
    material.color.copy(painted ? color : original.color)
  })
}
