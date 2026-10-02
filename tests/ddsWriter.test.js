// Tests for the DDS writer: whatever encodeDds writes, our own reader
// (and therefore any DirectX program) must read back identically.

import { describe, expect, it } from 'vitest'
import { parseDds } from '../src/renderer/src/three/dds.js'
import { downsample, encodeDds } from '../src/renderer/src/three/ddsWriter.js'

function solidImage(width, height, [r, g, b, a]) {
  const rgba = new Uint8Array(width * height * 4)
  for (let i = 0; i < rgba.length; i += 4) rgba.set([r, g, b, a], i)
  return rgba
}

describe('encodeDds', () => {
  it('round-trips through the DDS reader with the same pixels', () => {
    // 2x2 image: red, green / blue, half-transparent white
    const rgba = Uint8Array.of(255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 128)
    const dds = parseDds(encodeDds(rgba, 2, 2))
    expect(dds.compression).toBe(null)
    expect(dds.width).toBe(2)
    expect(dds.height).toBe(2)
    expect(Array.from(dds.rgba)).toEqual(Array.from(rgba))
  })

  it('writes a full mip chain down to 1x1', () => {
    const file = encodeDds(solidImage(8, 4, [10, 20, 30, 255]), 8, 4)
    const view = new DataView(file.buffer)
    expect(view.getUint32(28, true)).toBe(4) // 8x4, 4x2, 2x1, 1x1
    // 128-byte header + (32 + 8 + 2 + 1) pixels * 4 bytes
    expect(file.length).toBe(128 + (32 + 8 + 2 + 1) * 4)
  })

  it('uses the standard A8R8G8B8 layout (B, G, R, A bytes)', () => {
    const file = encodeDds(Uint8Array.of(1, 2, 3, 4), 1, 1)
    const view = new DataView(file.buffer)
    expect(view.getUint32(80, true)).toBe(0x41) // DDPF_RGB | DDPF_ALPHAPIXELS
    expect(view.getUint32(88, true)).toBe(32)
    expect(view.getUint32(92, true)).toBe(0x00ff0000)
    expect(view.getUint32(104, true)).toBe(0xff000000)
    expect(Array.from(file.subarray(128))).toEqual([3, 2, 1, 4])
  })
})

describe('downsample', () => {
  it('averages each 2x2 block', () => {
    const rgba = Uint8Array.of(0, 0, 0, 255, 100, 100, 100, 255, 200, 200, 200, 255, 100, 100, 100, 255)
    const half = downsample(rgba, 2, 2)
    expect(half.width).toBe(1)
    expect(Array.from(half.rgba)).toEqual([100, 100, 100, 255])
  })

  it('handles odd sizes', () => {
    const half = downsample(solidImage(3, 1, [9, 9, 9, 9]), 3, 1)
    expect([half.width, half.height]).toEqual([1, 1])
    expect(Array.from(half.rgba)).toEqual([9, 9, 9, 9])
  })
})
