// Tests for the DDS image reader (src/renderer/src/three/dds.js).
// We build tiny DDS files in memory: a 128-byte header + pixel data.

import { describe, expect, it } from 'vitest'
import { DdsError, parseDds } from '../src/renderer/src/three/dds.js'

const DDSD_MIPMAPCOUNT = 0x20000
const DDPF_ALPHAPIXELS = 0x1
const DDPF_FOURCC = 0x4
const DDPF_RGB = 0x40
const DDPF_LUMINANCE = 0x20000

/** Build a DDS file. `dxgi` adds the 20-byte DX10 header. */
function makeDds({ width, height, mipCount = 1, fourCC = '', pfFlags = 0, bits = 0, masks = [0, 0, 0, 0], dxgi, data }) {
  const headerSize = 128 + (dxgi !== undefined ? 20 : 0)
  const bytes = new Uint8Array(headerSize + data.length)
  const view = new DataView(bytes.buffer)
  bytes.set([0x44, 0x44, 0x53, 0x20], 0) // "DDS "
  view.setUint32(4, 124, true)
  view.setUint32(8, mipCount > 1 ? DDSD_MIPMAPCOUNT : 0, true)
  view.setUint32(12, height, true)
  view.setUint32(16, width, true)
  view.setUint32(28, mipCount, true)
  view.setUint32(76, 32, true)
  view.setUint32(80, fourCC ? pfFlags | DDPF_FOURCC : pfFlags, true)
  for (let i = 0; i < 4; i++) bytes[84 + i] = fourCC.charCodeAt(i) || 0
  view.setUint32(88, bits, true)
  masks.forEach((m, i) => view.setUint32(92 + i * 4, m >>> 0, true))
  if (dxgi !== undefined) view.setUint32(128, dxgi, true)
  bytes.set(data, headerSize)
  return bytes
}

describe('parseDds: compressed', () => {
  it('splits a DXT1 image into its mip levels', () => {
    // 16x16 DXT1: levels 16x16 (4x4 blocks), 8x8, 4x4, 2x2, 1x1 -> 128+32+8+8+8 bytes
    const dds = parseDds(makeDds({ width: 16, height: 16, mipCount: 5, fourCC: 'DXT1', data: new Uint8Array(184) }))
    expect(dds.compression).toBe('bc1')
    expect(dds.label).toBe('DXT1')
    expect(dds.mipmaps.map((m) => [m.width, m.height, m.data.length])).toEqual([
      [16, 16, 128],
      [8, 8, 32],
      [4, 4, 8],
      [2, 2, 8],
      [1, 1, 8]
    ])
  })

  it('keeps only the complete mip levels when the file stops early', () => {
    const dds = parseDds(makeDds({ width: 16, height: 16, mipCount: 5, fourCC: 'DXT5', data: new Uint8Array(256 + 10) }))
    expect(dds.compression).toBe('bc3')
    expect(dds.mipmaps).toHaveLength(1)
  })

  it('reads BC7 from the newer DX10 header', () => {
    const dds = parseDds(makeDds({ width: 4, height: 4, fourCC: 'DX10', dxgi: 98, data: new Uint8Array(16) }))
    expect(dds.compression).toBe('bc7')
    expect(dds.mipmaps[0].data.length).toBe(16)
  })

  it('explains unsupported formats', () => {
    expect(() => parseDds(makeDds({ width: 4, height: 4, fourCC: 'XYZW', data: new Uint8Array(16) }))).toThrow(
      /unsupported DDS format \(XYZW\)/
    )
  })
})

describe('parseDds: uncompressed -> RGBA', () => {
  it('decodes 24-bit BGR pixels', () => {
    // Two pixels stored as B,G,R: pure red, then pure blue.
    const dds = parseDds(
      makeDds({
        width: 2, height: 1, pfFlags: DDPF_RGB, bits: 24,
        masks: [0xff0000, 0x00ff00, 0x0000ff, 0],
        data: Uint8Array.of(0, 0, 255, 255, 0, 0)
      })
    )
    expect(dds.compression).toBe(null)
    expect(Array.from(dds.rgba)).toEqual([255, 0, 0, 255, 0, 0, 255, 255])
  })

  it('decodes 16-bit grey + alpha (A8L8)', () => {
    const dds = parseDds(
      makeDds({
        width: 1, height: 1, pfFlags: DDPF_LUMINANCE | DDPF_ALPHAPIXELS, bits: 16,
        masks: [0x00ff, 0, 0, 0xff00],
        data: Uint8Array.of(100, 50) // grey 100, alpha 50
      })
    )
    expect(Array.from(dds.rgba)).toEqual([100, 100, 100, 50])
  })

  it('decodes 16-bit R5G6B5 colour', () => {
    const dds = parseDds(
      makeDds({
        width: 1, height: 1, pfFlags: DDPF_RGB, bits: 16,
        masks: [0xf800, 0x07e0, 0x001f, 0],
        data: Uint8Array.of(0x00, 0xf8) // 0xF800 = full red
      })
    )
    expect(Array.from(dds.rgba)).toEqual([255, 0, 0, 255])
  })
})

describe('parseDds: not a DDS', () => {
  it('throws a DdsError', () => {
    expect(() => parseDds(new Uint8Array(200))).toThrow(DdsError)
  })
})
