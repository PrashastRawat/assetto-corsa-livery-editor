// Tests for reading and saving skins (src/main/skins.js).
// Each test builds a tiny fake Assetto Corsa folder in the system's temp
// folder, so the real game install is never touched.

import { mkdtemp, mkdir, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { listSkins, loadSkinTextures, saveSkin, skinFolderName } from '../src/main/skins.js'

let acRoot
const skinsDir = () => join(acRoot, 'content', 'cars', 'test_car', 'skins')

beforeEach(async () => {
  acRoot = await mkdtemp(join(tmpdir(), 'editrace-test-'))
  const base = join(skinsDir(), '00_red')
  await mkdir(base, { recursive: true })
  await writeFile(join(base, 'Skin_00.dds'), 'DDS original')
  await writeFile(join(base, 'metal_detail.dds'), 'DDS detail')
  await writeFile(join(base, 'preview.jpg'), 'old picture')
  await writeFile(join(base, 'livery.png'), 'icon')
  await writeFile(join(base, 'skin.ini'), '[CREW]\nSUIT=\\type1\\red')
  await writeFile(join(base, 'ui_skin.json'), '{"skinname": "Red", "drivername": "Ann", "number": "7",}')
  await mkdir(join(skinsDir(), '10_blue'))
  await mkdir(join(skinsDir(), '2_green'))
})

afterEach(async () => {
  await rm(acRoot, { recursive: true, force: true })
})

describe('listSkins', () => {
  it('lists skins in number-aware folder order, with names from ui_skin.json', async () => {
    const skins = await listSkins(acRoot, 'test_car')
    expect(skins.map((s) => s.id)).toEqual(['00_red', '2_green', '10_blue'])
    expect(skins[0]).toMatchObject({ name: 'Red', driver: 'Ann', number: '7' })
    expect(skins[0].textureFiles.sort()).toEqual(['Skin_00.dds', 'metal_detail.dds'])
    expect(skins[0].icon).toBeInstanceOf(Uint8Array)
    expect(skins[1].name).toBe('2_green') // no ui_skin.json: folder name
  })

  it('returns an empty list for a car without a skins folder', async () => {
    expect(await listSkins(acRoot, 'no_such_car')).toEqual([])
  })

  it('lists and loads a skin folder that is a junction to another drive', async () => {
    const elsewhere = join(acRoot, 'other_drive', 'blue_moved')
    await mkdir(elsewhere, { recursive: true })
    await writeFile(join(elsewhere, 'Skin_00.dds'), 'DDS moved')
    await symlink(elsewhere, join(skinsDir(), 'blue_moved'), 'junction')
    expect((await listSkins(acRoot, 'test_car')).map((s) => s.id)).toContain('blue_moved')
    const { textures } = await loadSkinTextures(acRoot, 'test_car', 'blue_moved')
    expect(textures.map((t) => [t.name, new TextDecoder().decode(t.bytes)])).toEqual([['Skin_00.dds', 'DDS moved']])
  })
})

describe('loadSkinTextures', () => {
  it('loads car textures but not menu pictures', async () => {
    const { textures } = await loadSkinTextures(acRoot, 'test_car', '00_red')
    expect(textures.map((t) => t.name).sort()).toEqual(['Skin_00.dds', 'metal_detail.dds'])
  })

  it('refuses names that try to leave the skins folder', async () => {
    await expect(loadSkinTextures(acRoot, 'test_car', '..')).rejects.toMatchObject({ code: 'BAD_REQUEST' })
    await expect(loadSkinTextures(acRoot, '..\\..', '00_red')).rejects.toMatchObject({ code: 'BAD_REQUEST' })
  })
})

describe('saveSkin', () => {
  const newTexture = { name: 'Skin_00.dds', bytes: new TextEncoder().encode('DDS repainted') }

  it('creates a new folder: base files copied, new textures written, old preview left out', async () => {
    const result = await saveSkin(acRoot, 'test_car', {
      name: 'My Blue Skin!',
      baseSkinId: '00_red',
      textures: [newTexture],
      icon: new TextEncoder().encode('new icon')
    })
    expect(result.skinId).toBe('my_blue_skin')

    const dir = join(skinsDir(), 'my_blue_skin')
    expect((await readdir(dir)).sort()).toEqual(
      ['Skin_00.dds', 'livery.png', 'metal_detail.dds', 'skin.ini', 'ui_skin.json'].sort()
    )
    expect(await readFile(join(dir, 'Skin_00.dds'), 'utf8')).toBe('DDS repainted')
    expect(await readFile(join(dir, 'metal_detail.dds'), 'utf8')).toBe('DDS detail')
    expect(await readFile(join(dir, 'livery.png'), 'utf8')).toBe('new icon')
    const ui = JSON.parse(await readFile(join(dir, 'ui_skin.json'), 'utf8'))
    expect(ui).toMatchObject({ skinname: 'My Blue Skin!', drivername: 'Ann', number: '7' })

    // The original skin is untouched.
    expect(await readFile(join(skinsDir(), '00_red', 'Skin_00.dds'), 'utf8')).toBe('DDS original')
  })

  it('writes a new preview.jpg (the game menu picture) when one is given', async () => {
    const preview = new TextEncoder().encode('JPEG photo')
    await saveSkin(acRoot, 'test_car', { name: 'With photo', baseSkinId: '00_red', textures: [], icon: null, preview })
    expect(await readFile(join(skinsDir(), 'with_photo', 'preview.jpg'))).toEqual(Buffer.from(preview))
  })

  it('never overwrites an existing skin folder', async () => {
    await expect(
      saveSkin(acRoot, 'test_car', { name: '00 red', baseSkinId: null, textures: [newTexture], icon: null })
    ).rejects.toMatchObject({ code: 'SKIN_EXISTS' })
    expect(await readFile(join(skinsDir(), '00_red', 'Skin_00.dds'), 'utf8')).toBe('DDS original')
  })

  it('refuses texture names with paths in them', async () => {
    const evil = { name: '..\\..\\evil.dds', bytes: new Uint8Array(1) }
    await expect(
      saveSkin(acRoot, 'test_car', { name: 'x', baseSkinId: null, textures: [evil], icon: null })
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' })
  })

  it('removes its half-written folder if something fails', async () => {
    await expect(
      saveSkin(acRoot, 'test_car', { name: 'broken', baseSkinId: 'missing_base', textures: [newTexture], icon: null })
    ).rejects.toThrow()
    expect((await readdir(skinsDir())).includes('broken')).toBe(false)
  })
})

describe('EDITRace projects (v0.3)', () => {
  const texture = (text) => ({ name: 'Skin_00.dds', bytes: new TextEncoder().encode(text) })
  const project = {
    json: JSON.stringify({ format: 'editrace-skin', baseTextures: [{ name: 'Skin_00.dds', file: 'base/Skin_00.dds' }], images: [{ id: 'i1', name: 'logo.png', mime: 'image/png', file: 'images/i1.png' }] }),
    files: [
      { path: 'base/Skin_00.dds', bytes: new TextEncoder().encode('DDS clean') },
      { path: 'images/i1.png', bytes: new TextEncoder().encode('PNG logo') }
    ]
  }

  it('saves the project next to the skin, and reads it back', async () => {
    await saveSkin(acRoot, 'test_car', { name: 'Edited', baseSkinId: '00_red', textures: [texture('DDS painted')], icon: null, project })
    const listed = (await listSkins(acRoot, 'test_car')).find((s) => s.id === 'edited')
    expect(listed.editable).toBe(true)

    const { textures, project: loaded } = await loadSkinTextures(acRoot, 'test_car', 'edited')
    expect(textures.find((t) => t.name === 'Skin_00.dds').bytes).toEqual(new TextEncoder().encode('DDS painted'))
    expect(loaded.base.map((b) => b.name)).toEqual(['Skin_00.dds'])
    expect(new TextDecoder().decode(loaded.base[0].bytes)).toBe('DDS clean')
    expect(loaded.images[0]).toMatchObject({ id: 'i1', name: 'logo.png', mime: 'image/png' })
  })

  it("keeps a text sticker's settings when reading the project back", async () => {
    const data = JSON.parse(project.json)
    data.images[0].text = { text: '42', font: 'Anton' }
    await saveSkin(acRoot, 'test_car', { name: 'Texty', textures: [texture('x')], icon: null, project: { ...project, json: JSON.stringify(data) } })
    const { project: loaded } = await loadSkinTextures(acRoot, 'test_car', 'texty')
    expect(loaded.images[0].text).toEqual({ text: '42', font: 'Anton' })
  })

  it('skips damaged entries in project.json instead of refusing the whole skin', async () => {
    const data = JSON.parse(project.json)
    data.images.push({ id: 'evil', name: 'x.png', mime: 'image/png', file: '../../../evil.png' })
    data.baseTextures = 'not a list'
    await saveSkin(acRoot, 'test_car', { name: 'Damaged', textures: [texture('x')], icon: null, project: { ...project, json: JSON.stringify(data) } })
    const { textures, project: loaded } = await loadSkinTextures(acRoot, 'test_car', 'damaged')
    expect(textures.map((t) => t.name)).toEqual(['Skin_00.dds'])
    expect(loaded.images.map((i) => i.id)).toEqual(['i1'])
    expect(loaded.base).toEqual([])
  })

  it("updates an EDITRace skin in place, leaving no temporary folders", async () => {
    await saveSkin(acRoot, 'test_car', { name: 'Edited', baseSkinId: '00_red', textures: [texture('v1')], icon: null, project })
    await saveSkin(acRoot, 'test_car', { mode: 'update', skinId: 'edited', name: 'Edited v2', textures: [texture('v2')], icon: null, project })

    const dir = join(skinsDir(), 'edited')
    expect(await readFile(join(dir, 'Skin_00.dds'), 'utf8')).toBe('v2')
    expect(await readFile(join(dir, 'metal_detail.dds'), 'utf8')).toBe('DDS detail') // kept from before
    expect(JSON.parse(await readFile(join(dir, 'ui_skin.json'), 'utf8')).skinname).toBe('Edited v2')
    expect((await readdir(skinsDir())).filter((n) => n.includes('editrace-'))).toEqual([])
  })

  it("refuses to update skins EDITRace didn't make", async () => {
    await expect(
      saveSkin(acRoot, 'test_car', { mode: 'update', skinId: '00_red', name: 'x', textures: [texture('v2')], icon: null, project })
    ).rejects.toMatchObject({ code: 'NOT_EDITRACE_SKIN' })
    expect(await readFile(join(skinsDir(), '00_red', 'Skin_00.dds'), 'utf8')).toBe('DDS original')
  })

  it('refuses project file paths outside the project folder', async () => {
    const evil = { json: '{}', files: [{ path: '../../evil.dds', bytes: new Uint8Array(1) }] }
    await expect(
      saveSkin(acRoot, 'test_car', { name: 'evil', textures: [], icon: null, project: evil })
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' })
  })

  it('hides leftovers of an interrupted save from the list', async () => {
    await mkdir(join(skinsDir(), 'edited.editrace-old'))
    expect((await listSkins(acRoot, 'test_car')).map((s) => s.id)).not.toContain('edited.editrace-old')
  })
})

describe('skinFolderName', () => {
  it('makes simple, safe folder names', () => {
    expect(skinFolderName('My Blue Skin!')).toBe('my_blue_skin')
    expect(skinFolderName('  Café  Racer  #7 ')).toBe('cafe_racer_7')
    expect(skinFolderName('!!!')).toBe('')
  })
})
