// Tests for the ready-made designs: placed from the car's size and the paint
// found by rays (a fake car here: a box with flat sides and a flat top).

import { describe, expect, it } from 'vitest'
import { designById, DESIGNS, surprise, withDesign } from '../src/renderer/src/stickers/designs.js'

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
