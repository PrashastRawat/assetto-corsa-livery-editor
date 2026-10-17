// Tests for the History list's step names: worked out by comparing two versions of the edit.

import { describe, expect, it } from 'vitest'
import { describeChange } from '../src/renderer/src/historyLabels.js'

const sticker = { id: 'a', imageId: 'i', name: 'Star', x: 0, y: 1, z: 0, width: 0.4, rotation: 0, aspect: 1, opacity: 1, tint: '#ffffff', hidden: false, locked: false }
const base = {
  paint: { enabled: false, color: '#ffffff', keepTexture: false },
  finish: 'original',
  bodyIds: [0],
  parts: { rims: { enabled: false, color: '#c0c0c0', materialIds: [1] }, windows: { enabled: false, color: '#000000', darkness: 0.5, materialIds: [2] } },
  decals: [sticker]
}
const withSticker = (changes) => ({ ...base, decals: [{ ...sticker, ...changes }] })

describe('describeChange', () => {
  it('names the first version "Start"', () => {
    expect(describeChange(undefined, base)).toBe('Start')
  })

  it('names paint, finish and part changes', () => {
    expect(describeChange(base, { ...base, paint: { ...base.paint, enabled: true, color: '#7e22ce' } })).toBe('Body colour')
    expect(describeChange(base, { ...base, finish: 'matte' })).toBe('Finish: matte')
    expect(describeChange(base, { ...base, parts: { ...base.parts, rims: { ...base.parts.rims, enabled: true, color: '#111111' } } })).toBe('Rims colour')
    expect(describeChange(base, { ...base, parts: { ...base.parts, windows: { ...base.parts.windows, darkness: 0.9 } } })).toBe('Windows darkness')
  })

  it('names what happened to stickers', () => {
    expect(describeChange(base, { ...base, decals: [sticker, { ...sticker, id: 'b' }, { ...sticker, id: 'c' }] })).toBe('Added 2 stickers')
    expect(describeChange(base, { ...base, decals: [] })).toBe('Removed a sticker')
    expect(describeChange(base, withSticker({ x: 0.5 }))).toBe('Moved sticker')
    expect(describeChange(base, withSticker({ width: 0.8 }))).toBe('Resized sticker')
    expect(describeChange(base, withSticker({ hidden: true }))).toBe('Hid sticker')
    expect(describeChange(base, withSticker({ name: 'Mine' }))).toBe('Renamed sticker')
  })

  it('a design with a new body colour names both, starting with a capital', () => {
    const after = { ...base, paint: { ...base.paint, enabled: true, color: '#111111' }, decals: [sticker, { ...sticker, id: 'b' }] }
    expect(describeChange(base, after)).toBe('Body colour, Added a sticker')
  })
})

describe('describeChange: designs', () => {
  it('a look that paints the body and rims is named by its body colour and stickers', () => {
    const after = {
      ...base,
      paint: { ...base.paint, enabled: true, color: '#f4f4f5' },
      parts: { ...base.parts, rims: { ...base.parts.rims, enabled: true, color: '#111111' } },
      decals: [sticker, { ...sticker, id: 'b' }, { ...sticker, id: 'c' }, { ...sticker, id: 'd' }]
    }
    expect(describeChange(base, after)).toBe('Body colour, Added 3 stickers')
  })
})
