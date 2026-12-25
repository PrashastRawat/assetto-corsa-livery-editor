// Tests for saving and reading a skin's editable layers (project.json).

import { describe, expect, it } from 'vitest'
import { buildProject, editFromProject, PROJECT_FORMAT } from '../src/renderer/src/skinProject.js'
import { defaultPart } from '../src/renderer/src/three/paintParts.js'

const materials = [{ name: 'EXT_Carpaint' }, { name: 'EXT_Plastic' }, { name: 'Glass' }, { name: 'EXT_Rim' }]
const decal = {
  id: 'd1', imageId: 'img1', name: 'logo.png',
  x: 0.8, y: 0.6, z: 0, nx: 1, ny: 0, nz: 0,
  rotation: 10, width: 0.3, aspect: 0.5, opacity: 1, mirror: true, mirrorFlip: true, flip: false, panelOnly: true, fit: 'wrap',
  tint: '#c8102e',
  hidden: false,
  locked: true
}
const edit = {
  paint: { enabled: true, color: '#1d4ed8', keepTexture: false },
  finish: 'matte',
  bodyIds: [0],
  parts: {
    rims: { enabled: true, color: '#7e22ce', keepTexture: false, finish: 'gloss', materialIds: [3] },
    calipers: defaultPart('calipers'),
    carbon: defaultPart('carbon'),
    windows: { ...defaultPart('windows'), enabled: true, darkness: 0.8 },
    lights: defaultPart('lights'),
    details: defaultPart('details')
  },
  decals: [decal]
}
const images = new Map([
  ['img1', { id: 'img1', name: 'logo.png', mime: 'image/png', bytes: Uint8Array.of(1, 2, 3) }],
  ['unused', { id: 'unused', name: 'old.jpg', mime: 'image/jpeg', bytes: Uint8Array.of(9) }]
])
const bases = [{ name: 'Skin_00.dds', bytes: Uint8Array.of(7, 7) }]

describe('buildProject', () => {
  const project = buildProject({ carId: 'abarth500', edit, materials, images, bases, baseSkinId: 'red_white', appVersion: '0.3.0' })
  const data = JSON.parse(project.json)

  it('records the layers, with material NAMES instead of ids', () => {
    expect(data).toMatchObject({
      format: PROJECT_FORMAT,
      app: 'EDITRace 0.3.0',
      car: 'abarth500',
      baseSkinId: 'red_white',
      finish: 'matte',
      bodyMaterials: ['EXT_Carpaint'],
      decals: [decal]
    })
    expect(data.parts.rims).toEqual({ enabled: true, color: '#7e22ce', keepTexture: false, finish: 'gloss', materials: ['EXT_Rim'] })
  })

  it('stores only pictures that a sticker still uses, plus the clean base textures', () => {
    expect(data.images).toEqual([{ id: 'img1', name: 'logo.png', mime: 'image/png', file: 'images/img1.png' }])
    expect(project.files.map((f) => f.path)).toEqual(['base/Skin_00.dds', 'images/img1.png'])
  })
})

describe('editFromProject', () => {
  it('turns a saved project back into the same edit', () => {
    const project = buildProject({ carId: 'x', edit, materials, images, bases, baseSkinId: null, appVersion: '0.3.0' })
    expect(editFromProject(JSON.parse(project.json), materials, [1])).toEqual(edit)
  })

  it('falls back sensibly for missing or damaged values', () => {
    const restored = editFromProject(
      { finish: 'sparkly', bodyMaterials: ['NoLongerThere'], decals: [decal, { id: 'bad', x: 'NaN' }] },
      materials,
      [1]
    )
    expect(restored.finish).toBe('original')
    expect(restored.bodyIds).toEqual([1])
    expect(restored.paint.enabled).toBe(false)
    expect(restored.decals.map((d) => d.id)).toEqual(['d1'])
  })

  it('a project from before parts existed gets the guessed parts, switched off', () => {
    const { parts } = editFromProject({ bodyMaterials: ['EXT_Carpaint'] }, materials, [0], { rims: [3], carbon: [0] })
    expect(parts.rims).toEqual(defaultPart('rims', [3]))
    expect(parts.carbon.materialIds).toEqual([]) // material 0 is the body's: one material, one layer
  })

  it('repairs damaged part settings', () => {
    const { parts } = editFromProject(
      { parts: { rims: { enabled: 1, color: 'purple', keepTexture: 'no', finish: 'shiny', materials: ['EXT_Rim', 'Gone'] }, calipers: 'x' } },
      materials,
      [0]
    )
    expect(parts.rims).toEqual({ enabled: true, color: defaultPart('rims').color, keepTexture: true, finish: 'original', materialIds: [3] })
    expect(parts.calipers).toEqual(defaultPart('calipers'))
  })

  it('keeps window darkness between 0 and 1', () => {
    const darkness = (value) => editFromProject({ parts: { windows: { darkness: value } } }, materials, [0]).parts.windows.darkness
    expect([darkness(0.3), darkness(7), darkness('x')]).toEqual([0.3, 1, defaultPart('windows').darkness])
  })

  it('new sticker settings start off in older projects: hidden, locked', () => {
    const { hidden, locked, ...older } = decal
    const [restored] = editFromProject({ decals: [older] }, materials, [0]).decals
    expect([restored.hidden, restored.locked]).toEqual([false, false])
  })

  it('gives stickers from older project files the newer settings, switched off', () => {
    const { mirrorFlip, panelOnly, fit, tint, ...olderDecal } = decal
    const [restored] = editFromProject({ decals: [olderDecal] }, materials, [0]).decals
    expect([restored.mirrorFlip, restored.panelOnly, restored.fit, restored.tint]).toEqual([false, false, 'project', '#ffffff'])
    expect([mirrorFlip, panelOnly, fit, tint]).toEqual([true, true, 'wrap', '#c8102e']) // (the fixture had them on)
  })

  it('keeps how a text sticker was made, so it can be edited after reopening', () => {
    const withText = new Map([['img1', { ...images.get('img1'), text: { text: '42', font: 'Anton' } }]])
    const project = buildProject({ carId: 'x', edit, materials, images: withText, bases: [], baseSkinId: null, appVersion: '0.3.0' })
    expect(JSON.parse(project.json).images[0].text).toEqual({ text: '42', font: 'Anton' })
  })
})
