// Converts an Assetto Corsa material into a three.js material.
//
// AC uses its own shaders (ksPerPixel, ksPerPixelMultiMap, ksTyres...) with
// their own settings. three.js has different, physically-based materials. We
// can't copy AC's look exactly, so we translate the important parts:
//   txDiffuse texture  -> map (the colour image)
//   blend mode         -> transparent (glass) or alphaTest (cut-out grilles)
//   ksSpecularEXP      -> roughness (sharper highlight = smoother surface)
//   fresnelMaxLevel    -> clearcoat (the glossy lacquer layer on car paint)

import * as THREE from 'three'
import { BLEND_MODE } from '@shared/kn5Model.js'

/** Look up a material property by name, e.g. prop(m, 'ksSpecularEXP'). */
export function prop(kn5Material, name) {
  return kn5Material.properties.find((p) => p.name === name)
}

/** Name of the texture in the material's txDiffuse (colour) slot, if any. */
export function diffuseTextureName(kn5Material) {
  return kn5Material.samplers.find((s) => s.name === 'txDiffuse')?.texture ?? null
}

/**
 * AC highlights use a "specular exponent" (Blinn-Phong): 1 = very blurry,
 * 200+ = tight. three.js uses roughness 0..1 instead. This is the usual
 * conversion between the two, clamped to sensible values.
 */
function roughnessFromSpecularExponent(exponent) {
  const n = Math.max(1, exponent)
  return THREE.MathUtils.clamp(Math.sqrt(Math.sqrt(2 / (n + 2))), 0.08, 0.95)
}

/**
 * @param {import('@shared/kn5Model.js').Kn5Material} kn5Material
 * @param {THREE.Texture|null} diffuseMap
 */
export function createMaterial(kn5Material, diffuseMap) {
  const specularExponent = prop(kn5Material, 'ksSpecularEXP')?.value ?? 20
  const fresnelMaxLevel = prop(kn5Material, 'fresnelMaxLevel')?.value ?? 0

  const common = {
    name: kn5Material.name,
    map: diffuseMap,
    // No texture (or one we can't display): neutral grey instead of white.
    color: diffuseMap ? 0xffffff : 0x8a8a8a,
    roughness: roughnessFromSpecularExponent(specularExponent),
    metalness: 0
  }

  // Reflective AC materials (paint, chrome) get a clear-coat layer.
  const material =
    fresnelMaxLevel >= 0.1
      ? new THREE.MeshPhysicalMaterial({
          ...common,
          clearcoat: Math.min(1, fresnelMaxLevel * 2),
          clearcoatRoughness: 0.06
        })
      : new THREE.MeshStandardMaterial(common)

  if (kn5Material.blendMode === BLEND_MODE.ALPHA_BLEND) {
    material.transparent = true
    material.depthWrite = false // see-through surfaces shouldn't hide what's behind them
  }
  if (kn5Material.alphaTested || kn5Material.blendMode === BLEND_MODE.ALPHA_TO_COVERAGE) {
    material.alphaTest = 0.5 // pixels less than half-opaque are cut away
  }

  // Remember where this came from (used by the paint tools and for debugging).
  material.userData.kn5 = { name: kn5Material.name, shader: kn5Material.shader }
  return material
}
