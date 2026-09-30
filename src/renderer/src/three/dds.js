// Reads DDS image files, the texture format Assetto Corsa uses.
//
// A DDS file = a 128-byte header describing the image, then the pixels.
// Pixels come in two families:
//   - COMPRESSED ("BC1", "BC3", "BC7"...; older names "DXT1", "DXT5"). The GPU
//     understands these directly, so we just cut the data into mip levels.
//   - UNCOMPRESSED (plain colour channels packed into 8/16/24/32 bits). We
//     convert those into standard RGBA bytes (4 bytes per pixel).
//
// This file has no three.js code on purpose: it only understands the file.
// kn5Textures.js turns the result into a three.js texture.

const DDS_MAGIC = 0x20534444 // the text "DDS " read as a number

// Header flags (from Microsoft's DDS documentation).
const DDSD_MIPMAPCOUNT = 0x20000
const DDSCAPS2_CUBEMAP = 0x200
const DDPF_ALPHAPIXELS = 0x1
const DDPF_ALPHA = 0x2
const DDPF_FOURCC = 0x4
const DDPF_RGB = 0x40
const DDPF_LUMINANCE = 0x20000

// Four-letter codes of compressed formats -> our short names.
const FOURCC_COMPRESSION = {
  DXT1: 'bc1',
  DXT2: 'bc2',
  DXT3: 'bc2',
  DXT4: 'bc3',
  DXT5: 'bc3',
  ATI1: 'bc4',
  BC4U: 'bc4',
  ATI2: 'bc5',
  BC5U: 'bc5'
}

// Newer files use a "DX10" header with a numeric DXGI format instead.
const DXGI_COMPRESSION = {
  71: 'bc1', 72: 'bc1',
  74: 'bc2', 75: 'bc2',
  77: 'bc3', 78: 'bc3',
  80: 'bc4',
  83: 'bc5',
  98: 'bc7', 99: 'bc7'
}
const DXGI_UNCOMPRESSED = {
  28: { bits: 32, r: 0xff, g: 0xff00, b: 0xff0000, a: 0xff000000 }, // R8G8B8A8
  29: { bits: 32, r: 0xff, g: 0xff00, b: 0xff0000, a: 0xff000000 }, // R8G8B8A8 sRGB
  87: { bits: 32, r: 0xff0000, g: 0xff00, b: 0xff, a: 0xff000000 }, // B8G8R8A8
  91: { bits: 32, r: 0xff0000, g: 0xff00, b: 0xff, a: 0xff000000 }, // B8G8R8A8 sRGB
  88: { bits: 32, r: 0xff0000, g: 0xff00, b: 0xff, a: 0 }, // B8G8R8X8
  93: { bits: 32, r: 0xff0000, g: 0xff00, b: 0xff, a: 0 }, // B8G8R8X8 sRGB
  61: { bits: 8, r: 0xff, g: 0, b: 0, a: 0, luminance: true } // R8 (shown as grey)
}

// Bytes per 4x4 pixel block for each compressed format.
const BLOCK_BYTES = { bc1: 8, bc2: 16, bc3: 16, bc4: 8, bc5: 16, bc7: 16 }

export class DdsError extends Error {}

/**
 * @param {Uint8Array} bytes  a whole .dds file
 * @returns {{ width: number, height: number, label: string,
 *   compression: 'bc1'|'bc2'|'bc3'|'bc4'|'bc5'|'bc7'|null,
 *   mipmaps?: {data: Uint8Array, width: number, height: number}[],
 *   rgba?: Uint8Array }}
 *   Compressed images have `mipmaps` (all sizes, biggest first);
 *   uncompressed images have `rgba` (full size only).
 */
export function parseDds(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const u32 = (offset) => view.getUint32(offset, true)

  if (bytes.length < 128 || u32(0) !== DDS_MAGIC) throw new DdsError('not a DDS file')

  const flags = u32(8)
  const height = u32(12)
  const width = u32(16)
  const mipCount = flags & DDSD_MIPMAPCOUNT ? Math.max(1, u32(28)) : 1
  const pfFlags = u32(80)
  const fourCC = String.fromCharCode(bytes[84], bytes[85], bytes[86], bytes[87])
  const caps2 = u32(112)

  if (!width || !height || width > 16384 || height > 16384) {
    throw new DdsError(`invalid image size ${width}x${height}`)
  }
  if (caps2 & DDSCAPS2_CUBEMAP) throw new DdsError('cube-map textures are not supported')

  let dataOffset = 128
  let compression = null
  let pixels = null // { bits, r, g, b, a, luminance?, alphaOnly? } for uncompressed
  let label

  if (pfFlags & DDPF_FOURCC) {
    if (fourCC === 'DX10') {
      if (bytes.length < 148) throw new DdsError('file is truncated')
      const dxgi = u32(128)
      dataOffset = 148
      compression = DXGI_COMPRESSION[dxgi] ?? null
      pixels = DXGI_UNCOMPRESSED[dxgi] ?? null
      label = compression ? compression.toUpperCase() : `DXGI format ${dxgi}`
      if (!compression && !pixels) throw new DdsError(`unsupported DDS format (DXGI ${dxgi})`)
    } else {
      compression = FOURCC_COMPRESSION[fourCC] ?? null
      label = fourCC
      if (!compression) {
        const printable = /^[\x20-\x7e]{4}$/.test(fourCC) ? fourCC : `code ${u32(84)}`
        throw new DdsError(`unsupported DDS format (${printable})`)
      }
    }
  } else if (pfFlags & (DDPF_RGB | DDPF_LUMINANCE | DDPF_ALPHA)) {
    pixels = {
      bits: u32(88),
      r: u32(92),
      g: u32(96),
      b: u32(100),
      a: pfFlags & (DDPF_ALPHAPIXELS | DDPF_ALPHA) ? u32(104) : 0,
      luminance: Boolean(pfFlags & DDPF_LUMINANCE),
      alphaOnly: Boolean(pfFlags & DDPF_ALPHA) && !(pfFlags & (DDPF_RGB | DDPF_LUMINANCE))
    }
    label = `${pixels.bits}-bit ${pixels.luminance ? 'grey' : pixels.alphaOnly ? 'alpha' : 'RGB'}`
    if (![8, 16, 24, 32].includes(pixels.bits)) {
      throw new DdsError(`unsupported DDS format (${pixels.bits} bits per pixel)`)
    }
  } else {
    throw new DdsError('unsupported DDS format (unknown pixel layout)')
  }

  if (compression) {
    return { width, height, label, compression, mipmaps: sliceMipmaps(bytes, dataOffset, width, height, mipCount, compression) }
  }
  return { width, height, label, compression: null, rgba: decodeUncompressed(bytes, dataOffset, width, height, pixels) }
}

/** Cut compressed data into mip levels: full size, half size, quarter size... */
function sliceMipmaps(bytes, offset, width, height, mipCount, compression) {
  const mipmaps = []
  let w = width
  let h = height
  for (let level = 0; level < mipCount; level++) {
    const size = Math.max(1, Math.ceil(w / 4)) * Math.max(1, Math.ceil(h / 4)) * BLOCK_BYTES[compression]
    if (offset + size > bytes.length) break // some files stop early; keep what is complete
    mipmaps.push({ data: bytes.subarray(offset, offset + size), width: w, height: h })
    offset += size
    w = Math.max(1, w >> 1)
    h = Math.max(1, h >> 1)
  }
  if (mipmaps.length === 0) throw new DdsError('file is truncated')
  return mipmaps
}

/**
 * Convert packed pixels into RGBA bytes. Each channel is described by a
 * bit mask, e.g. red = 0x00ff0000 means "bits 16-23 of each pixel".
 */
function decodeUncompressed(bytes, offset, width, height, px) {
  const bytesPerPixel = px.bits / 8
  const count = width * height
  if (offset + count * bytesPerPixel > bytes.length) throw new DdsError('file is truncated')

  const channel = (mask) => {
    mask >>>= 0
    if (!mask) return null
    const shift = 31 - Math.clz32(mask & -mask) // position of the lowest set bit
    return { mask, shift, max: mask >>> shift }
  }
  const R = channel(px.r)
  const G = channel(px.g)
  const B = channel(px.b)
  const A = channel(px.a)
  const read = (value, c) => (c ? Math.round((((value & c.mask) >>> c.shift) * 255) / c.max) : 0)

  const out = new Uint8Array(count * 4)
  let src = offset
  for (let i = 0; i < count; i++) {
    let value = bytes[src]
    if (bytesPerPixel > 1) value |= bytes[src + 1] << 8
    if (bytesPerPixel > 2) value |= bytes[src + 2] << 16
    if (bytesPerPixel > 3) value = (value | (bytes[src + 3] << 24)) >>> 0
    src += bytesPerPixel

    let r, g, b
    if (px.alphaOnly) r = g = b = 255
    else if (px.luminance) r = g = b = read(value, R)
    else {
      r = read(value, R)
      g = read(value, G)
      b = read(value, B)
    }
    out[i * 4] = r
    out[i * 4 + 1] = g
    out[i * 4 + 2] = b
    out[i * 4 + 3] = A ? read(value, A) : 255
  }
  return out
}
