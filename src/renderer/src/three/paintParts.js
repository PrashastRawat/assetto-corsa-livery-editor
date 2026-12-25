// The car's other paintable parts, next to the body: rims, brake calipers
// and carbon pieces, each with its own colour and finish (Paint tab, like
// the "parts" menu of a racing game's paint shop).
//
// kn5 files don't label these parts either, so, like the body paint
// (bodyPaint.js), they're found by material NAME. Real names seen in
// Assetto Corsa cars:
//   rims      "RIM", "CAR_rim", "wheel_rim", "EXT_Rim_Base", "RT_rimBLUR_Alfa",
//             "CAR_Cerchione" (Italian: big rim). The "BLUR" ones are the
//             see-through spinning rim the game shows at speed: they belong
//             to the rims, so the colour doesn't change when you drive off.
//   calipers  "EXT_caliper", "CAR_PinzaFreni" (Italian: brake caliper), "CAR_brakes"
//   carbon    "Carbon", "CAR_carb", "Material_CAR__body_carbon"
//   windows   "EXT_Glass", "CAR_Vetri" (Italian: glass), "Windscreen": only
//             see-through materials, and never light covers or mirrors.
//             Their tint is a colour plus a darkness (the glass's alpha).
//   lights    see-through light covers ("EXT_Lights_glass", "CAR_Fari"
//             (Italian: headlights)): "smoked" by mixing in a colour.
// Never a part: tyres, brake DISCS (their own shader, which glows when hot),
// logos and bolts on the rims, and anything in the interior.
// The user can fix every guess with checkboxes in the Paint tab.

/** The parts, in the order the Paint tab shows them. color: the first colour offered. */
export const PARTS = [
  { id: 'rims', label: 'Rims', color: '#c0c0c0' },
  { id: 'calipers', label: 'Calipers', color: '#d4001c' },
  { id: 'carbon', label: 'Carbon', color: '#1f1f22' },
  { id: 'windows', label: 'Windows', color: '#141a22' },
  { id: 'lights', label: 'Lights', color: '#111111' },
  // Anything else with its own colour: the grille, a badge... Picked by clicking on the car.
  { id: 'details', label: 'Grille & badges', color: '#111111' }
]

export const PART_IDS = PARTS.map((part) => part.id)

const LIGHT_WORDS = /light|lamp|faro|fari|fanal|lens|scheinwerfer/i
// "rim" only at the start of a word: "trim" and "primer" are not rims.
const RIM = /(^|[^a-z])rim|cerchi|felge|jante|(^|[^a-z])wheel/i
const PART_WORDS = {
  details: /grill|griglia/i,
  rims: RIM,
  calipers: /caliper|pinza|bremssattel|etrier|(^|[^a-z])brakes?([^a-z]|$)/i,
  carbon: /carbon|(^|[^a-z])carb([^a-z]|$)|(^|[^a-z])cf([^a-z]|$)/i,
  windows: /glass|window|windscreen|windshield|vetr|cristal|scheibe|vitre/i,
  lights: LIGHT_WORDS
}
// Glass that isn't a window: light covers, mirrors, displays.
const NOT_A_WINDOW = /light|lamp|faro|fari|fanal|lens|mirror|specchi|lcd|display|gauge/i
const NOT_A_PART = /tyre|tire|gomma|disc|disk|logo|loghi|badge|bolt|(^|[^a-z])int([^a-z]|$)|interior|cockpit|steer|seat|sedile|dash/i
const WHEEL_SHADERS = /ksTyres|ksBrakeDisc/i

// Wheels and brakes never carry stickers (a sticker on the door must not
// land on a tyre that happens to share its texture).
const WHEEL_WORDS = new RegExp(`${RIM.source}|tyre|tire|gomma|brake|disc|disk|caliper|pinza`, 'i')

/**
 * A default part setting. keepTexture: keep the shading and details of the
 * original. Windows also have a darkness (0 = clear, 1 = blacked out).
 */
export function defaultPart(id, materialIds = []) {
  const color = PARTS.find((part) => part.id === id)?.color ?? '#ffffff'
  const part = { enabled: false, color, keepTexture: true, finish: 'original', materialIds }
  if (id === 'windows') return { ...part, darkness: 0.55 }
  if (id === 'lights') return { ...part, darkness: 0.4 }
  return part
}

/** Does material info `m` look like part `id`? */
function looksLike(id, m) {
  if (!PART_WORDS[id].test(m.name)) return false
  if (id === 'windows') return m.seeThrough && !NOT_A_WINDOW.test(m.name)
  if (id === 'lights') return m.seeThrough // the cover, not the bulb behind it
  return !LIGHT_WORDS.test(m.name) // "CAR_Brake_Light" is a light, not a caliper
}

/**
 * Guess each part's materials.
 * @param {{id: number, name: string, shader: string, diffuseTexture: string|null}[]} materialInfos
 *   from describeMaterials (bodyPaint.js)
 * @param {Iterable<number>} bodyIds  the paint materials: never also a part
 * @returns {{ rims: number[], calipers: number[], carbon: number[] }}
 */
export function guessPartMaterialIds(materialInfos, bodyIds = []) {
  // (materialInfos also carry seeThrough: windows must be see-through)
  const body = new Set(bodyIds)
  const found = Object.fromEntries(PART_IDS.map((id) => [id, []]))
  for (const m of materialInfos) {
    // Only materials with a colour texture can be painted: a skin can only replace textures.
    if (body.has(m.id) || !m.diffuseTexture || NOT_A_PART.test(m.name) || WHEEL_SHADERS.test(m.shader)) continue
    const part = PART_IDS.find((id) => looksLike(id, m)) // first match wins
    if (part) found[part].push(m.id)
  }
  return found
}

/**
 * Materials that never carry stickers: everything wheel or brake by name or
 * shader, plus whatever the user put into the rims and calipers.
 * @param {object[]} materials  the three.js materials (built.materials)
 * @param {{rims?: {materialIds: number[]}, calipers?: {materialIds: number[]}}} [parts]
 * @returns {Set<number>}
 */
export function noStickerMaterialIds(materials, parts = {}) {
  const ids = new Set([...(parts.rims?.materialIds ?? []), ...(parts.calipers?.materialIds ?? [])])
  materials.forEach((material, id) => {
    const kn5 = material?.userData.kn5
    if (kn5 && (WHEEL_WORDS.test(kn5.name) || WHEEL_SHADERS.test(kn5.shader))) ids.add(id)
  })
  return ids
}

/**
 * Which layer a material is in: 'body', a part id, or null. Every material
 * is in at most one layer (see toggleMaterial).
 */
export function layerOf(edit, materialId) {
  if (edit.bodyIds.includes(materialId)) return 'body'
  return PART_IDS.find((id) => edit.parts?.[id]?.materialIds.includes(materialId)) ?? null
}

/**
 * The edit with material `id` ticked or unticked for `layer` ('body' or a
 * part id). Ticking takes it out of any other layer: one material, one colour.
 */
export function toggleMaterial(edit, layer, id) {
  const ids = layer === 'body' ? edit.bodyIds : edit.parts[layer].materialIds
  const adding = !ids.includes(id)
  const without = (list) => list.filter((x) => x !== id)
  const update = (list, isLayer) => {
    if (isLayer) return adding ? [...list, id].sort((a, b) => a - b) : without(list)
    return adding ? without(list) : list // ticked elsewhere: leaves this layer
  }
  return {
    ...edit,
    bodyIds: update(edit.bodyIds, layer === 'body'),
    parts: Object.fromEntries(
      Object.entries(edit.parts).map(([partId, part]) => [partId, { ...part, materialIds: update(part.materialIds, partId === layer) }])
    )
  }
}
