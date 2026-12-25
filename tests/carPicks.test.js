// Tests for the favourite and recent car lists (hooks/useCarPicks.js).

import { describe, expect, it } from 'vitest'
import { MAX_RECENT, toggled, withRecent } from '../src/renderer/src/hooks/useCarPicks.js'

describe('car picks', () => {
  it('a star adds a car to the favourites, a second one takes it out', () => {
    expect(toggled(['a'], 'b')).toEqual(['a', 'b'])
    expect(toggled(['a', 'b'], 'a')).toEqual(['b'])
  })

  it('the car opened last comes first, without repeats, and the list stays short', () => {
    expect(withRecent(['a', 'b', 'c'], 'b')).toEqual(['b', 'a', 'c'])
    let list = []
    for (let i = 0; i < MAX_RECENT + 3; i++) list = withRecent(list, `car${i}`)
    expect(list).toHaveLength(MAX_RECENT)
    expect(list[0]).toBe(`car${MAX_RECENT + 2}`)
  })
})
