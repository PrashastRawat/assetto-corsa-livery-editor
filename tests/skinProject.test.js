// Tests for saving and reading a skin's editable layers (project.json).

import { describe, expect, it } from 'vitest'
import { buildProject, editFromProject, PROJECT_FORMAT } from '../src/renderer/src/skinProject.js'

const materials = [{ name: 'EXT_Carpaint' }, { name: 'EXT_Plastic' }, { name: 'Glass' }]
const decal = {
  id: 'd1', imageId: 'img1', name: 'logo.png',
  x: 0.8, y: 0.6, z: 0, nx: 1, ny: 0, nz: 0,
  rotation: 10, width: 0.3, aspect: 0.5, opacity: 1, mirror: true, mirrorFlip: true, flip: false, panelOnly: true, fit: 'wrap'
}
const edit = {
  paint: { enabled: true, color: '#1d4ed8', keepTexture: false },
  finish: 'matte',
  bodyIds: [0],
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

  it('gives stickers from older project files the newer settings, switched off', () => {
    const { mirrorFlip, panelOnly, fit, ...olderDecal } = decal
    const [restored] = editFromProject({ decals: [olderDecal] }, materials, [0]).decals
    expect([restored.mirrorFlip, restored.panelOnly, restored.fit]).toEqual([false, false, 'project'])
    expect([mirrorFlip, panelOnly, fit]).toEqual([true, true, 'wrap']) // (the fixture had them on)
  })
})
