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

/** Name of the texture in a slot ("txDiffuse", "txDetail", "txMaps"...), if any. */
export function slotTextureName(kn5Material, slot) {
  return kn5Material.samplers.find((s) => s.name === slot)?.texture ?? null
}

/** Name of the texture in the material's txDiffuse (colour) slot, if any. */
export function diffuseTextureName(kn5Material) {
  return slotTextureName(kn5Material, 'txDiffuse')
}

/**
 * Does this material use AC's "detail" rule? Kunos' multi-map paint shaders
 * (ksPerPixelMultiMap...) with useDetail = 1 multiply a small tiling texture
 * (txDetail, usually "metal_detail.dds": metal flakes, often also the base
 * paint colour) into the colour wherever the colour texture's alpha is 0.
 * Returns { name, uvMultiplier } or null.
 */
export function detailInfo(kn5Material) {
  const name = slotTextureName(kn5Material, 'txDetail')
  const useDetail = prop(kn5Material, 'useDetail')?.value ?? 0
  if (!name || useDetail < 0.5 || !/multimap/i.test(kn5Material.shader)) return null
  return { name, uvMultiplier: prop(kn5Material, 'detailUVMultiplier')?.value || 1 }
}

/**
 * Teach a three.js material the detail rule. three.js builds its shaders from
 * small pieces ("chunks"); onBeforeCompile lets us add a few lines right
 * after the piece that samples the colour texture:
 *   colour = colour * mix(detail, 1, colourTexture.alpha)
 * alpha 0 -> fully multiplied by the detail texture, alpha 1 -> untouched.
 */
export function enableDetailTexture(material, detailTexture, uvMultiplier) {
  const uniforms = {
    detailMap: { value: detailTexture },
    detailUvMultiplier: { value: uvMultiplier }
  }
  material.userData.detailUniforms = uniforms // skins swap detailMap.value
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <map_pars_fragment>',
        '#include <map_pars_fragment>\nuniform sampler2D detailMap;\nuniform float detailUvMultiplier;'
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
#ifdef USE_MAP
  diffuseColor.rgb *= mix( texture2D( detailMap, vMapUv * detailUvMultiplier ).rgb, vec3( 1.0 ), sampledDiffuseColor.a );
#endif`
      )
  }
  // Tell three.js this material's shader differs from a plain one.
  material.customProgramCacheKey = () => 'editrace-detail'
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
