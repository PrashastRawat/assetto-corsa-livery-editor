// Tests for the sticker library's ready-made stickers: shapes, flags, text settings.

import { describe, expect, it } from 'vitest'
import { FLAGS, flagImage } from '../src/renderer/src/stickers/flags.js'
import { cleanShapeSpec, SHAPES, shapeById, shapeImage } from '../src/renderer/src/stickers/shapes.js'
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

  it('a shape sticker is drawn in the chosen colour and remembers it', () => {
    const picked = shapeImage(shapeById('star'), { color: '#1d4ed8' })
    expect(picked).toMatchObject({ mime: 'image/svg+xml', shape: { id: 'star', color: '#1d4ed8', color2: null } })
    expect(text(picked.bytes)).toBe(SHAPES.find((s) => s.id === 'star').svg.replace('fill="#fff"', 'fill="#1d4ed8"'))
  })

  it('the second colour fills the background part of shapes that have one', () => {
    const svg = text(shapeImage(shapeById('number-board'), { color: '#ffffff', color2: '#7e22ce' }).bytes)
    expect(svg).toMatch(/^<svg [^>]*width="160" height="120"/) // same size
    expect(svg.indexOf('<g fill="#7e22ce">')).toBeLessThan(svg.indexOf('<g fill="#ffffff">')) // behind
  })

  it('for other shapes it is an outline, and the picture grows so it is not cut off', () => {
    const svg = text(shapeImage(shapeById('square'), { color: '#ffffff', color2: '#000000' }).bytes)
    expect(svg).toMatch(/^<svg [^>]*width="114" height="114"/) // 7 % of 100 on each side
    expect(svg).toContain('stroke="#000000"')
    expect(shapeById('square').secondLabel).toBe('Outline')
    expect(shapeById('roundel').secondLabel).toBe('Background')
  })

  it('repairs shape settings from a damaged project file', () => {
    expect(cleanShapeSpec({ id: 'star', color: 'blue', color2: '#ABCDEF' })).toEqual({ id: 'star', color: '#ffffff', color2: '#ABCDEF' })
    expect(cleanShapeSpec({ id: 'no-such-shape' })).toBe(null)
    expect(cleanShapeSpec(null)).toBe(null)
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
