// Tests for the paintable parts (rims, calipers, carbon) and the colour palette.

import { describe, expect, it } from 'vitest'
import { COLOUR_PRESETS, hexToHsv, hsvToHex, liveryColors, normalizeHex } from '../src/renderer/src/liveryColors.js'
import { defaultPart, guessPartMaterialIds, layerOf, noStickerMaterialIds, toggleMaterial } from '../src/renderer/src/three/paintParts.js'

// Material names from real Assetto Corsa cars (see paintParts.js).
const NAMES = [
  ['CAR_Livrea', 'ksPerPixelMultiMap_damage_dirt'], // 0 body
  ['CAR_Cerchione', 'ksPerPixelNM'], // 1 rim (Italian)
  ['CAR_Cerchione_BLUR_Alpha', 'ksPerPixelNM'], // 2 spinning-rim blur: a rim too
  ['RT_rimBLUR_Alfa', 'ksPerPixelNM'], // 3 rim
  ['CAR_PinzaFreni', 'ksPerPixelNM'], // 4 caliper (Italian)
  ['EXT_caliper', 'ksPerPixelMultiMap'], // 5 caliper
  ['CAR_DiscoFreni', 'ksBrakeDisc'], // 6 brake disc: never a part
  ['brake_disk', 'ksPerPixel'], // 7 brake disc
  ['EXT_Tire', 'ksTyres'], // 8 tyre
  ['LOGHI_RIM', 'ksPerPixelReflection'], // 9 logos on the rim
  ['CAR_rim_bolts', 'ksPerPixelNM'], // 10 bolts
  ['CAR_carb', 'ksPerPixelMultiMap'], // 11 carbon
  ['INT_Carbon_reflex', 'ksPerPixelMultiMap'], // 12 interior carbon: not
  ['EXT_Trim_Black', 'ksPerPixel'], // 13 "trim" is not a rim
  ['CAR_brakes', 'ksPerPixelNM'], // 14 caliper
  ['Material_INT_leather_steerwheel', 'ksPerPixelNM'], // 15 steering wheel: not a rim
  ['CAR_RIM_notexture', 'ksPerPixel'], // 16 no texture: can't be painted
  ['EXT_Glass', 'ksPerPixel'], // 17 window (see-through)
  ['CAR_Vetri', 'ksPerPixel'], // 18 window (Italian)
  ['EXT_Lights_glass', 'ksPerPixel'], // 19 light cover: not a window
  ['Glass_opaque_frame', 'ksPerPixel'], // 20 not see-through: not a window
  ['CAR_Brake_Light', 'ksPerPixel'] // 21 a light cover, not a caliper
]
const SEE_THROUGH = new Set([17, 18, 19, 21])
const infos = NAMES.map(([name, shader], id) => ({ id, name, shader, diffuseTexture: id === 16 ? null : `${name}.dds`, seeThrough: SEE_THROUGH.has(id) }))

describe('guessPartMaterialIds', () => {
  it('finds rims, calipers and carbon by name, and nothing else', () => {
    expect(guessPartMaterialIds(infos, [0])).toEqual({ rims: [1, 2, 3], calipers: [4, 5, 14], carbon: [11], windows: [17, 18], lights: [19, 21], details: [] })
  })

  it('windows: only see-through glass, never light covers', () => {
    expect(guessPartMaterialIds(infos).windows).toEqual([17, 18])
    expect(defaultPart('windows').darkness).toBe(0.55)
    expect('darkness' in defaultPart('rims')).toBe(false)
    expect(defaultPart('lights').darkness).toBe(0.4)
  })

  it('never takes a body material', () => {
    expect(guessPartMaterialIds(infos, [1, 11]).rims).toEqual([2, 3])
    expect(guessPartMaterialIds(infos, [1, 11]).carbon).toEqual([])
  })
})

describe('noStickerMaterialIds', () => {
  const materials = NAMES.map(([name, shader]) => ({ userData: { kn5: { name, shader } } }))

  it('keeps stickers off wheels and brakes, but not off trim or carbon', () => {
    const ids = noStickerMaterialIds(materials)
    for (const id of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 14]) expect(ids.has(id), NAMES[id][0]).toBe(true)
    for (const id of [0, 11, 12, 13]) expect(ids.has(id), NAMES[id][0]).toBe(false)
  })

  it('also keeps them off anything the user put into the rims or calipers', () => {
    const ids = noStickerMaterialIds(materials, { rims: { materialIds: [13] }, calipers: { materialIds: [12] } })
    expect(ids.has(13) && ids.has(12)).toBe(true)
  })
})

describe('toggleMaterial', () => {
  const edit = {
    bodyIds: [0, 13],
    parts: { rims: defaultPart('rims', [1, 2]), calipers: defaultPart('calipers', [4]), carbon: defaultPart('carbon', []) }
  }

  it('ticking moves a material from wherever it was: one material, one colour', () => {
    const moved = toggleMaterial(edit, 'rims', 13)
    expect(moved.bodyIds).toEqual([0])
    expect(moved.parts.rims.materialIds).toEqual([1, 2, 13])
    expect(layerOf(moved, 13)).toBe('rims')
    const back = toggleMaterial(moved, 'body', 13)
    expect(back.bodyIds).toEqual([0, 13])
    expect(back.parts.rims.materialIds).toEqual([1, 2])
  })

  it('unticking only removes it from that layer', () => {
    const removed = toggleMaterial(edit, 'calipers', 4)
    expect(removed.parts.calipers.materialIds).toEqual([])
    expect(layerOf(removed, 4)).toBe(null)
    expect(removed.bodyIds).toBe(edit.bodyIds)
  })
})

describe('liveryColors', () => {
  it('collects the colours the livery uses, most important first, without repeats', () => {
    const edit = {
      paint: { enabled: true, color: '#7E22CE' },
      parts: { rims: { enabled: true, color: '#111111' }, calipers: { enabled: false, color: '#ff0000' } },
      decals: [
        { imageId: 'a', tint: '#ffffff' },
        { imageId: 'b', tint: '#facc15' },
        { imageId: 'c', tint: '#ffffff' }
      ]
    }
    const images = new Map([
      ['a', { text: { color: '#ffffff', outline: true, outlineColor: '#7e22ce' } }],
      ['c', { shape: { id: 'roundel', color: '#00ff00', color2: null } }]
    ])
    expect(liveryColors({ edit, images, recent: ['#123456', '#facc15'] })).toEqual([
      '#7e22ce', // body
      '#111111', // painted rims (not the calipers: they show their original colour)
      '#ffffff', // the text's colour (a white TINT doesn't count: it means "own colours")
      '#facc15', // a sticker colour
      '#00ff00', // a shape
      '#123456' // picked from the car
    ])
  })

  it('hue, saturation and brightness convert both ways', () => {
    expect(hexToHsv('#ff0000')).toEqual({ h: 0, s: 1, v: 1 })
    expect(hexToHsv('#808080')).toMatchObject({ h: 0, s: 0 })
    expect(hsvToHex({ h: 120, s: 1, v: 1 })).toBe('#00ff00')
    expect(hsvToHex({ h: 360, s: 1, v: 0.5 })).toBe('#800000') // 360 degrees is red again
    for (const hex of ['#7e22ce', '#facc15', '#123456', '#000000', '#ffffff']) expect(hsvToHex(hexToHsv(hex))).toBe(hex)
  })

  it('the preset palettes are all valid colours', () => {
    for (const { colors } of COLOUR_PRESETS) for (const c of colors) expect(normalizeHex(c)).toBe(c)
  })

  it('accepts only 6-digit colours', () => {
    expect(normalizeHex('#ABCDEF')).toBe('#abcdef')
    expect([normalizeHex('red'), normalizeHex('#abc'), normalizeHex(null)]).toEqual([null, null, null])
  })
})
