// Tests for the sticker library's ready-made stickers: shapes, flags, text settings.

import { describe, expect, it } from 'vitest'
import { FLAGS, flagImage } from '../src/renderer/src/stickers/flags.js'
import { SHAPES, shapeImage } from '../src/renderer/src/stickers/shapes.js'
import { DEFAULT_TEXT, FONTS, cleanTextSpec } from '../src/renderer/src/stickers/textSticker.js'

const text = (bytes) => new TextDecoder().decode(bytes)

describe('shapes', () => {
  it('every shape is a complete white drawing with a size, and ids are unique', () => {
    expect(SHAPES.length).toBeGreaterThanOrEqual(20)
    expect(new Set(SHAPES.map((s) => s.id)).size).toBe(SHAPES.length)
    for (const shape of SHAPES) {
      expect(shape.svg).toMatch(new RegExp(`^<svg [^>]*width="${shape.width}" height="${shape.height}" viewBox="0 0 ${shape.width} ${shape.height}"`))
      expect(shape.svg).toContain('<g fill="#fff">')
      expect(shape.svg.endsWith('</svg>')).toBe(true)
    }
  })

  it('a shape sticker starts in the chosen colour (its tint)', () => {
    const picked = shapeImage(SHAPES[0], '#1d4ed8')
    expect(picked).toMatchObject({ mime: 'image/svg+xml', tint: '#1d4ed8' })
    expect(text(picked.bytes)).toBe(SHAPES[0].svg)
  })
})

describe('flags', () => {
  it('has the countries, sorted by name, each with a drawing', () => {
    expect(FLAGS.length).toBeGreaterThan(250)
    const names = FLAGS.map((f) => f.name)
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)))
    expect(FLAGS.find((f) => f.code === 'jp')?.name).toBe('Japan')
  })

  it('a flag sticker is its SVG drawing, given an explicit 640 x 480 size', () => {
    const picked = flagImage(FLAGS.find((f) => f.code === 'it'))
    expect(picked.name).toBe('Italy flag')
    expect(text(picked.bytes)).toMatch(/^<svg[^>]* width="640" height="480"/)
  })
})

describe('text settings', () => {
  it('keeps good settings as they are', () => {
    const spec = { text: '7', font: 'Orbitron', color: '#ff0000', outline: false, outlineColor: '#000000', italic: true }
    expect(cleanTextSpec(spec)).toEqual(spec)
  })

  it('repairs bad settings from a damaged project file', () => {
    const repaired = cleanTextSpec({ text: 'x'.repeat(100), font: 'Comic Sans', color: 'red', outline: 'yes' })
    expect(repaired.text).toHaveLength(40)
    expect(repaired.font).toBe(DEFAULT_TEXT.font)
    expect(repaired.color).toBe(DEFAULT_TEXT.color)
    expect(repaired.outline).toBe(true)
    expect(FONTS.map((f) => f.family)).toContain(repaired.font)
  })
})
