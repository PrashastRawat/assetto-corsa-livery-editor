// Paint finishes: how shiny the body is.
//
// Two sides to each finish:
//   preview  three.js material settings (roughness = how blurry reflections
//            are, clearcoat = the glossy lacquer layer on top)
//   game     Assetto Corsa's "multi map" paint shaders read a second texture,
//            txMaps, whose colour channels mean:
//              red   = specular (strength of the highlight)
//              green = gloss    (how sharp the highlight is)
//              blue  = reflection
//            Saving writes these values into the paint area of that texture.

export const FINISHES = {
  original: { label: 'Original', preview: null, maps: null },
  gloss: {
    label: 'Gloss',
    preview: { roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03 },
    maps: [255, 255, 255]
  },
  satin: {
    label: 'Satin',
    preview: { roughness: 0.45, clearcoat: 0.25, clearcoatRoughness: 0.35 },
    maps: [110, 90, 60]
  },
  matte: {
    label: 'Matte',
    preview: { roughness: 0.85, clearcoat: 0, clearcoatRoughness: 1 },
    maps: [20, 12, 0]
  }
}

/**
 * Set a body material's look for a finish. The material's own values are
 * remembered the first time, so 'original' can restore them.
 * @param {import('three').Material} material
 * @param {keyof FINISHES} finish
 */
export function applyFinishPreview(material, finish) {
  const own = (material.userData.ownFinish ??= {
    roughness: material.roughness,
    clearcoat: material.clearcoat ?? 0,
    clearcoatRoughness: material.clearcoatRoughness ?? 0
  })
  const values = FINISHES[finish]?.preview ?? own
  material.roughness = values.roughness
  // Only "physical" materials have a clear-coat layer (see kn5Materials.js).
  if (material.isMeshPhysicalMaterial) {
    material.clearcoat = values.clearcoat
    material.clearcoatRoughness = values.clearcoatRoughness
  }
}
