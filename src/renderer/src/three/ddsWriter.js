// Writes DDS image files: the opposite of dds.js.
//
// We write the simplest DDS variant every DirectX game can load:
// UNCOMPRESSED 32-bit colour (4 bytes per pixel, stored as B, G, R, A),
// with a full chain of mip levels (half size, quarter size... down to 1x1).
// Games use the smaller levels for far-away surfaces, so they don't shimmer.
//
// Trade-off: uncompressed files are bigger than the compressed ones Kunos
// ships (a 2048x2048 texture is about 21 MB instead of 4 MB). Compressing
// (DXT/BC) is a possible future improvement.

// Header flags, from Microsoft's DDS documentation.
const DDSD_CAPS = 0x1
const DDSD_HEIGHT = 0x2
const DDSD_WIDTH = 0x4
const DDSD_PITCH = 0x8
const DDSD_PIXELFORMAT = 0x1000
const DDSD_MIPMAPCOUNT = 0x20000
const DDPF_ALPHAPIXELS = 0x1
const DDPF_RGB = 0x40
const DDSCAPS_COMPLEX = 0x8
const DDSCAPS_TEXTURE = 0x1000
const DDSCAPS_MIPMAP = 0x400000

/**
 * Halve an RGBA image: every new pixel is the average of a 2x2 block.
 * Odd sizes are handled by re-using the last row/column.
 */
export function downsample(rgba, width, height) {
  const w = Math.max(1, width >> 1)
  const h = Math.max(1, height >> 1)
  const out = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y++) {
    const y0 = Math.min(height - 1, y * 2)
    const y1 = Math.min(height - 1, y * 2 + 1)
    for (let x = 0; x < w; x++) {
      const x0 = Math.min(width - 1, x * 2)
      const x1 = Math.min(width - 1, x * 2 + 1)
      for (let c = 0; c < 4; c++) {
        const sum =
          rgba[(y0 * width + x0) * 4 + c] +
          rgba[(y0 * width + x1) * 4 + c] +
          rgba[(y1 * width + x0) * 4 + c] +
          rgba[(y1 * width + x1) * 4 + c]
        out[(y * w + x) * 4 + c] = (sum + 2) >> 2 // +2 rounds to nearest
      }
    }
  }
  return { rgba: out, width: w, height: h }
}

/**
 * @param {Uint8Array} rgba  width*height*4 bytes, top row first
 * @returns {Uint8Array} a complete .dds file
 */
export function encodeDds(rgba, width, height) {
  // Build all mip levels first so we know the total size.
  const levels = [{ rgba, width, height }]
  while (levels.at(-1).width > 1 || levels.at(-1).height > 1) {
    const last = levels.at(-1)
    levels.push(downsample(last.rgba, last.width, last.height))
  }

  const dataSize = levels.reduce((sum, l) => sum + l.width * l.height * 4, 0)
  const bytes = new Uint8Array(128 + dataSize)
  const view = new DataView(bytes.buffer)
  const u32 = (offset, value) => view.setUint32(offset, value >>> 0, true)

  bytes.set([0x44, 0x44, 0x53, 0x20], 0) // "DDS "
  u32(4, 124) // header size
  u32(8, DDSD_CAPS | DDSD_HEIGHT | DDSD_WIDTH | DDSD_PITCH | DDSD_PIXELFORMAT | DDSD_MIPMAPCOUNT)
  u32(12, height)
  u32(16, width)
  u32(20, width * 4) // bytes per row of the biggest level
  u32(28, levels.length)
  u32(76, 32) // pixel format block size
  u32(80, DDPF_RGB | DDPF_ALPHAPIXELS)
  u32(88, 32) // bits per pixel
  u32(92, 0x00ff0000) // red mask
  u32(96, 0x0000ff00) // green mask
  u32(100, 0x000000ff) // blue mask
  u32(104, 0xff000000) // alpha mask
  u32(108, DDSCAPS_TEXTURE | (levels.length > 1 ? DDSCAPS_COMPLEX | DDSCAPS_MIPMAP : 0))

  // Pixels: RGBA in memory -> B, G, R, A in the file (that's what the masks say).
  let o = 128
  for (const level of levels) {
    const src = level.rgba
    for (let i = 0; i < src.length; i += 4) {
      bytes[o++] = src[i + 2]
      bytes[o++] = src[i + 1]
      bytes[o++] = src[i]
      bytes[o++] = src[i + 3]
    }
  }
  return bytes
}
