// Tests for the ready-made designs: placed from the car's size and the paint
// found by rays (a fake car here: a box with flat sides and a flat top).

import { describe, expect, it, vi } from 'vitest'
import { designById, DESIGNS, surprise, withDesign } from '../src/renderer/src/stickers/designs.js'

// Drawing a sponsor needs a browser canvas: here it just hands back its settings.
vi.mock('../src/renderer/src/stickers/sponsors.js', async (importOriginal) => ({
  ...(await importOriginal()),
  renderSponsor: async (spec) => ({ name: 'Sponsor', mime: 'image/png', bytes: new Uint8Array(), sponsor: spec })
}))
// The same for text (the numbers).
vi.mock('../src/renderer/src/stickers/textSticker.js', async (importOriginal) => ({
  ...(await importOriginal()),
  renderTextSticker: async (spec) => ({ name: spec.text, mime: 'image/png', bytes: new Uint8Array(), text: spec })
}))

const box = { min: { x: -0.9, y: 0.1, z: -2.1 }, max: { x: 0.9, y: 1.4, z: 2.1 } }
const rays = []
const surface = {
  box,
  probe(origin, direction) {
    rays.push({ origin, direction })
    if (direction[0] === -1) return { point: { x: 0.85, y: origin[1], z: origin[2] }, normal: { x: 1, y: 0, z: 0 } } // the side
    return { point: { x: 0, y: 1.0, z: origin[2] }, normal: { x: 0, y: 1, z: 0 } } // the top
  }
}

describe('designs', () => {
  it('every design has a name, a hint and a preview shape', () => {
    for (const design of DESIGNS) expect(design.name && design.hint && design.preview).toBeTruthy()
  })

  it('racing stripes: one sticker projected from above, as long as the car', async () => {
    const [stripes] = await designById('racing-stripes').make({ surface, accent: '#ffffff', number: '' })
    expect(stripes).toMatchObject({ x: 0, y: 1.4, z: 0, nx: 0, ny: 1, nz: 0, fit: 'project' })
    expect(stripes.width * stripes.aspect).toBeCloseTo(4.2 * 1.02)
  })

  it('side stripe: found by a ray from the side, mirrored to the other side', async () => {
    const [stripe] = await designById('side-stripe').make({ surface, accent: '#ff0000', number: '' })
    expect(stripe).toMatchObject({ x: 0.85, nx: 1, mirror: true, mirrorFlip: true })
    expect(stripe.picked.shape).toEqual({ id: 'stripe', color: '#ff0000', color2: null })
  })

  it('door numbers without a number: just the board, on both sides', async () => {
    const items = await designById('door-numbers').make({ surface, accent: '#ffffff', number: ' ' })
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ mirror: true, fit: 'wrap', picked: { shape: { id: 'number-board' } } })
  })

  it('numbers use the chosen font, and Racing Sans One when none is chosen', async () => {
    const [, number] = await designById('door-numbers').make({ surface, accent: '#ffffff', number: '7', font: 'Orbitron' })
    expect(number.picked.text).toMatchObject({ text: '7', font: 'Orbitron' })
    const [, roof] = await designById('roof-number').make({ surface, accent: '#ffffff', number: '12' })
    expect(roof.picked.text.font).toBe('Racing Sans One')
  })

  it('two-tone roof: only as long as the highest part of the car', async () => {
    const roofCar = {
      box,
      probe: (origin) => ({ point: { x: 0, y: Math.abs(origin[2]) < 0.8 ? 1.4 : 1.0, z: origin[2] }, normal: { x: 0, y: 1, z: 0 } })
    }
    const [roof] = await designById('two-tone-roof').make({ surface: roofCar, accent: '#111111', number: '' })
    expect(roof).toMatchObject({ x: 0, y: 1.4, ny: 1, fit: 'project' })
    expect(roof.z).toBeCloseTo(0)
    expect(roof.width * roof.aspect).toBeGreaterThan(1.5)
    expect(roof.width * roof.aspect).toBeLessThan(1.9)
  })

  it('centre stripe and roof number come from above; speed lines from the side', async () => {
    const [stripe] = await designById('centre-stripe').make({ surface, accent: '#ffffff', number: '' })
    expect(stripe).toMatchObject({ x: 0, ny: 1, fit: 'project' })
    const roof = await designById('roof-number').make({ surface, accent: '#ffffff', number: ' ' })
    expect(roof).toHaveLength(1)
    expect(roof[0]).toMatchObject({ y: 1.0, ny: 1 })
    const [lines] = await designById('speed-lines').make({ surface, accent: '#ffffff', number: '' })
    expect(lines).toMatchObject({ x: 0.85, mirror: true, mirrorFlip: true })
  })

  it('bonnet designs project straight down from the highest paint under them', async () => {
    // A bonnet rising 30 cm per metre towards the windscreen, with a tilted normal.
    const slope = { box, probe: (origin) => ({ point: { x: origin[0], y: 1 - 0.3 * origin[2], z: origin[2] }, normal: { x: 0, y: 0.8, z: 0.6 } }) }
    // (Without a number: drawing one needs a browser canvas. The number shares the roundel's placement.)
    const [roundel] = await designById('bonnet-roundel').make({ surface: slope, accent: '#1d4ed8', number: ' ' })
    const z = 2.1 - 4.2 * 0.17
    expect(roundel).toMatchObject({ nx: 0, ny: 1, nz: 0, fit: 'project', rotation: 180 })
    expect(roundel.y).toBeCloseTo(1 - 0.3 * (z - roundel.width / 2)) // its back edge, not its centre
    const [flames] = await designById('bonnet-flames').make({ surface: slope, accent: '#39ff14', number: '' })
    expect(flames.y).toBeGreaterThan(1 - 0.3 * flames.z)
  })

  it('adding a design again replaces its earlier copy, and nothing else', () => {
    const decals = [{ id: 'a', design: 'racing-stripes' }, { id: 'b' }, { id: 'c', design: 'surprise' }]
    expect(withDesign(decals, 'racing-stripes', [{ id: 'd' }]).map((d) => d.id)).toEqual(['b', 'c', 'd'])
    expect(withDesign(decals, null, [{ id: 'd' }]).map((d) => d.id)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('no paint found: no stickers', async () => {
    const nothing = { box, probe: () => null }
    expect(await designById('side-stripe').make({ surface: nothing, accent: '#fff', number: '' })).toEqual([])
  })

  it('surprise: a body colour, an accent that stands out, and the chosen designs', async () => {
    const result = await surprise({ surface, random: () => 0.99 }) // always the last choice
    expect(result.body).toBe('#e11d48')
    expect(result.accent).not.toBe(result.body)
    expect(result.designs).toEqual(['speed-lines'])
    expect(result.items).toHaveLength(1)
  })
})

describe('complete looks', () => {
  it('every look uses designs that exist, and valid colours', async () => {
    const { LOOKS } = await import('../src/renderer/src/stickers/looks.js')
    for (const look of LOOKS) {
      for (const id of look.designs) expect(designById(id), `${look.id}: ${id}`).toBeTruthy()
      for (const c of [look.body, look.accent]) expect(c).toMatch(/^#[0-9a-f]{6}$/)
    }
  })

  it('a look places its designs, and paints the body and only the parts the car has', async () => {
    const { lookById, lookEdit, makeLook, lookPreviewUrl } = await import('../src/renderer/src/stickers/looks.js')
    const look = lookById('midnight') // speed lines; rims, calipers, windows, lights
    expect(await makeLook(look, surface)).toHaveLength(1)
    const part = (ids) => ({ enabled: false, color: '#ffffff', materialIds: ids, darkness: 0.5 })
    const edit = { paint: { enabled: false, color: '#ffffff', keepTexture: true }, parts: { rims: part([3]), calipers: part([]), windows: part([7]) } }
    const painted = lookEdit(look)(edit)
    expect(painted.paint).toEqual({ enabled: true, color: '#0b0b0d', keepTexture: false })
    expect(painted.parts.rims).toMatchObject({ enabled: true, color: '#111111' })
    expect(painted.parts.calipers.enabled).toBe(false) // this car has no calipers
    expect(painted.parts.windows).toMatchObject({ enabled: true, darkness: 0.85 })
    expect(decodeURIComponent(lookPreviewUrl(look))).toContain('#0b0b0d')
  })

  it('surprise is shaped like a look: its rims and calipers take the accent', async () => {
    const result = await surprise({ surface, random: () => 0.5 })
    expect(result.parts).toEqual({ rims: result.accent, calipers: result.accent })
  })
})

describe('batch 5: sponsors, new colours, matching colours', () => {
  it('sponsors are made-up names with known fonts and badges; bad specs are repaired', async () => {
    const { SPONSORS, cleanSponsorSpec } = await import('../src/renderer/src/stickers/sponsors.js')
    const { FONTS } = await import('../src/renderer/src/stickers/textSticker.js')
    expect(SPONSORS).toHaveLength(8)
    for (const s of SPONSORS) {
      expect(FONTS.map((f) => f.family)).toContain(s.font)
      expect(['slant', 'oval', 'box', 'plain']).toContain(s.style)
    }
    expect(cleanSponsorSpec({ id: 'veloxa', color: 'red' })).toEqual({ id: 'veloxa', color: '#ffffff', color2: '#111111' })
    expect(cleanSponsorSpec({ id: 'real-brand' })).toBe(null)
  })

  it('new colours: the main design colour and the body change, black and white details stay', async () => {
    const { remixColours } = await import('../src/renderer/src/stickers/looks.js')
    const images = new Map([
      ['s', { shape: { id: 'twin-stripes', color: '#1d4ed8', color2: null } }],
      ['b', { shape: { id: 'number-board', color: '#111111', color2: '#ffffff' } }],
      ['p', { sponsor: { id: 'veloxa', color: '#ffffff', color2: '#1d4ed8' } }],
      ['mine', { shape: { id: 'star', color: '#1d4ed8', color2: null } }]
    ])
    const edit = {
      paint: { color: '#f4f4f5' },
      decals: [{ id: '1', imageId: 's', design: 'look' }, { id: '2', imageId: 'b', design: 'look' }, { id: '3', imageId: 'p', design: 'sponsor-pack' }, { id: '4', imageId: 'mine' }]
    }
    const result = remixColours({ edit, images, random: () => 0 })
    expect(result.body).not.toBe('#f4f4f5')
    const spec = (id) => result.pictures.find((p) => p.decalId === id).spec
    expect(spec('1').color).toBe(result.accent)
    expect(spec('2')).toMatchObject({ color: '#111111', color2: '#ffffff' })
    expect(spec('3').color2).toBe(result.accent)
    expect(result.pictures.map((p) => p.decalId)).toEqual(['1', '2', '3']) // not my own sticker
  })

  it('matching colours: the opposite colour first; greys get classics', async () => {
    const { matchingColours } = await import('../src/renderer/src/liveryColors.js')
    expect(matchingColours('#ff0000')[0]).toBe('#00ffff')
    expect(matchingColours('#ff0000')).toHaveLength(5)
    expect(matchingColours('#808080')).toContain('#ffffff')
  })
})

describe('sponsor pack colours', () => {
  const badge = async (accent, body) => {
    const items = await designById('sponsor-pack').make({ surface, accent, number: '', body })
    return items.map((item) => item.picked.sponsor)
  }

  it('uses the chosen colour for the badges, with a name that reads on it', async () => {
    const [door] = await badge('#1d4ed8', '#f4f4f5')
    expect(door).toMatchObject({ id: 'veloxa', color2: '#1d4ed8', color: '#ffffff' })
  })

  it('a badge in the body colour would vanish, so it turns dark (or light) instead', async () => {
    expect((await badge('#ffffff', '#f4f4f5'))[0].color2).toBe('#111111')
    expect((await badge('#111111', '#0b0b0d'))[0].color2).toBe('#ffffff')
  })
})

describe('batch 6: my looks, camera views', () => {
  it('captures the car look: body, painted parts, designs, their main colour and number', async () => {
    const { captureLook, cleanLook } = await import('../src/renderer/src/stickers/looks.js')
    const images = new Map([
      ['s', { shape: { id: 'twin-stripes', color: '#7e22ce', color2: null } }],
      ['n', { text: { text: '27', color: '#111111' } }],
      ['mine', { shape: { id: 'star', color: '#00ff00', color2: null } }]
    ])
    const edit = {
      paint: { enabled: true, color: '#111111' },
      parts: { rims: { enabled: true, color: '#7e22ce' }, windows: { enabled: true, darkness: 0.8 }, calipers: { enabled: false, color: '#ff0000' } },
      decals: [
        { id: '1', imageId: 's', from: 'racing-stripes' },
        { id: '2', imageId: 'n', from: 'door-numbers' },
        { id: '3', imageId: 'mine' } // my own sticker: not part of a design
      ]
    }
    const look = captureLook({ edit, images, name: '  Purple rain  ' })
    expect(look).toMatchObject({
      name: 'Purple rain', body: '#111111', accent: '#7e22ce', number: '27',
      designs: ['racing-stripes', 'door-numbers'], parts: { rims: '#7e22ce', windows: 0.8 }, mine: true
    })
    expect(cleanLook(look)).toEqual(look) // a saved look reads back the same
  })

  it('a damaged saved look is repaired or dropped', async () => {
    const { cleanLook } = await import('../src/renderer/src/stickers/looks.js')
    expect(cleanLook({ body: 'red', accent: '#ffffff' })).toBe(null)
    const repaired = cleanLook({ body: '#ffffff', accent: '#000000', designs: ['racing-stripes', 'laser-beams'], parts: { rims: 'blue', windows: 7 } })
    expect(repaired.designs).toEqual(['racing-stripes'])
    expect(repaired.parts).toEqual({})
  })

  it('the camera goes close to the front wheel for rims, to the nose for lights', async () => {
    const THREE = await import('three')
    const { partView } = await import('../src/renderer/src/three/photo.js')
    const size = new THREE.Vector3(1.6, 1.5, 3.7)
    const wheel = partView('rims', size, 40)
    expect(wheel.target.z).toBeGreaterThan(0) // towards the front
    expect(wheel.position.distanceTo(wheel.target)).toBeLessThan(2.5) // close up
    expect(partView('lights', size, 40).position.z).toBeGreaterThan(3)
  })

  it('a photo angle steps back in a narrow view so the long car still fits across', async () => {
    const THREE = await import('three')
    const { anglePosition } = await import('../src/renderer/src/three/photo.js')
    const size = new THREE.Vector3(2, 1.2, 4.6)
    const away = (aspect) => anglePosition('rear34', size, 40, aspect).position.length()
    expect(away(16 / 9)).toBeCloseTo(away(2.5)) // wide views: height decides, as before
    expect(away(1.16)).toBeGreaterThan(away(16 / 9) * 1.1)
  })
})
