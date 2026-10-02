// Shows a skin on the 3D car.
//
// Assetto Corsa's rule: if the skin folder contains a file with the same name
// as a texture inside the kn5 (e.g. "Skin_00.dds"), the skin's file is used
// instead. We do the same, for colour textures and for "detail" textures
// (metal_detail.dds, see kn5Materials.js).
//
// Paint and stickers are NOT applied here: liveryCompositor.js draws them on
// top of the base texture chosen here, for the paint materials only.

import { createTexture } from './kn5Textures.js'

const NO_TEXTURE_GREY = 0x8a8a8a

/**
 * Turn a skin's files into GPU textures. Only files the car model actually
 * uses are converted (skins also hold e.g. driver suit textures).
 * @param {{name: string, format: string, bytes: Uint8Array}[]} skinFiles
 * @param {Set<string>} neededNames  lower-case texture names (built.textureNames)
 * @param {{s3tc: boolean, rgtc: boolean, bptc: boolean}} gpu
 */
export async function createSkinTextureSet(skinFiles, neededNames, gpu) {
  const textures = new Map() // lower-case name -> THREE.Texture
  const problems = []
  for (const file of skinFiles) {
    const key = file.name.toLowerCase()
    if (!neededNames.has(key) || textures.has(key)) continue
    try {
      textures.set(key, await createTexture(file, gpu))
    } catch (err) {
      problems.push({ texture: file.name, reason: err.message })
    }
  }
  return {
    textures,
    problems,
    dispose: () => textures.forEach((t) => t.dispose())
  }
}

/** Change a material's colour texture (and tell three.js the shader may change). */
export function setMaterialMap(material, map) {
  if (material.map === map) return
  material.map = map
  material.needsUpdate = true
}

/**
 * Show the skin: each material's texture becomes the skin's version if the
 * skin has one, or the kn5's own texture if not. Pass null to go back to the
 * kn5 look. The chosen texture is remembered as userData.baseMap: the
 * compositor paints on top of it.
 * @param {import('three').Material[]} materials
 * @param {Map<string, import('three').Texture>|null} skinTextures
 */
export function applySkinTextures(materials, skinTextures) {
  const fromSkin = (name) => (name ? skinTextures?.get(name.toLowerCase()) : undefined)
  for (const material of materials) {
    const { diffuseName, kn5Map, detailName, kn5Detail, detailUniforms } = material.userData
    const baseMap = fromSkin(diffuseName) ?? kn5Map ?? null
    material.userData.baseMap = baseMap
    setMaterialMap(material, baseMap)
    // A texture is shown as-is (white colour); no texture -> neutral grey.
    material.color.set(baseMap ? 0xffffff : NO_TEXTURE_GREY)
    if (detailUniforms) detailUniforms.detailMap.value = fromSkin(detailName) ?? kn5Detail
  }
}
