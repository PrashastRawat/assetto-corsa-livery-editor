// Tests for the forgiving JSON reader used for ui_car.json files.

import { describe, expect, it } from 'vitest'
import { parseLooseJson } from '../src/main/looseJson.js'

describe('parseLooseJson', () => {
  it('reads normal JSON unchanged', () => {
    expect(parseLooseJson('{"name": "Abarth", "tags": ["a", "b"]}')).toEqual({
      name: 'Abarth',
      tags: ['a', 'b']
    })
  })

  it('accepts real line breaks and tabs inside text (common in Kunos files)', () => {
    const text = '{\n\t"name": "Abarth",\n\t"description": "Line one\n\tLine two"\n}'
    expect(parseLooseJson(text).description).toBe('Line one\n\tLine two')
  })

  it('accepts trailing commas', () => {
    expect(parseLooseJson('{"a": [1, 2,], "b": 3,}')).toEqual({ a: [1, 2], b: 3 })
  })

  it('ignores a byte-order mark at the start', () => {
    expect(parseLooseJson('﻿{"name": "x"}')).toEqual({ name: 'x' })
  })

  it('keeps escaped quotes inside text intact', () => {
    expect(parseLooseJson('{"name": "The \\"Beast\\"\nv2"}').name).toBe('The "Beast"\nv2')
  })

  it('still throws for text that is not JSON at all', () => {
    expect(() => parseLooseJson('not json')).toThrow()
  })
})
