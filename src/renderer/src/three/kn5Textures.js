// Turns an image embedded in a kn5 file into a three.js texture the GPU can use.
//
//   DDS, compressed    -> CompressedTexture (sent to the GPU as-is: fast, small)
//   DDS, uncompressed  -> DataTexture (we decoded it to RGBA in dds.js)
//   PNG / JPEG         -> the browser decodes it (createImageBitmap)
//
// About "flipY = false": Assetto Corsa (DirectX) puts texture coordinate
// v = 0 at the TOP of an image, and image data starts with the top row too.
// So we upload images as-is and use the model's UVs unchanged.

import * as THREE from 'three'
import { parseDds } from './dds.js'

// Compressed format -> three.js constant + which GPU feature it needs.
const COMPRESSED = {
  bc1: { format: THREE.RGBA_S3TC_DXT1_Format, feature: 's3tc', srgb: true },
  bc2: { format: THREE.RGBA_S3TC_DXT3_Format, feature: 's3tc', srgb: true },
  bc3: { format: THREE.RGBA_S3TC_DXT5_Format, feature: 's3tc', srgb: true },
  bc4: { format: THREE.RED_RGTC1_Format, feature: 'rgtc', srgb: false },
  bc5: { format: THREE.RED_GREEN_RGTC2_Format, feature: 'rgtc', srgb: false },
  bc7: { format: THREE.RGBA_BPTC_Format, feature: 'bptc', srgb: true }
}

/**
 * Which compressed formats this computer's GPU/browser can display.
 * @param {THREE.WebGLRenderer} renderer
 */
export function detectGpuTextureSupport(renderer) {
  const has = (name) => renderer.extensions.has(name)
  return {
    s3tc: has('WEBGL_compressed_texture_s3tc'),
    rgtc: has('EXT_texture_compression_rgtc'),
    bptc: has('EXT_texture_compression_bptc')
  }
}

/**
 * @param {import('@shared/kn5Model.js').Kn5Texture} kn5Texture
 * @param {{s3tc: boolean, rgtc: boolean, bptc: boolean}} gpu  from detectGpuTextureSupport
 * @returns {Promise<THREE.Texture>}  throws an Error with a readable reason if unsupported
 */
export async function createTexture(kn5Texture, gpu) {
  let texture
  if (kn5Texture.format === 'dds') texture = createDdsTexture(kn5Texture.bytes, gpu)
  else if (kn5Texture.format === 'png' || kn5Texture.format === 'jpg') {
    texture = await createImageTexture(kn5Texture.bytes, kn5Texture.format)
  } else throw new Error('unknown image format')

  texture.name = kn5Texture.name
  texture.flipY = false
  // Repeat instead of clamp: AC models often use UVs outside 0..1 (tiling).
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 4 // sharper at grazing angles
  texture.needsUpdate = true
  return texture
}

function createDdsTexture(bytes, gpu) {
  const dds = parseDds(bytes)

  if (dds.compression) {
    const info = COMPRESSED[dds.compression]
    if (!gpu[info.feature]) {
      throw new Error(`${dds.label} textures aren't supported by this graphics card/driver`)
    }
    const texture = new THREE.CompressedTexture(dds.mipmaps, dds.width, dds.height, info.format)
    // Colour textures are stored in sRGB; tell three.js so colours look right.
    if (info.srgb) texture.colorSpace = THREE.SRGBColorSpace
    texture.minFilter =
      dds.mipmaps.length > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter
    texture.magFilter = THREE.LinearFilter
    texture.userData.ddsLabel = dds.label
    return texture
  }

  const texture = new THREE.DataTexture(dds.rgba, dds.width, dds.height, THREE.RGBAFormat)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.userData.ddsLabel = dds.label
  return texture
}

async function createImageTexture(bytes, format) {
  const blob = new Blob([bytes], { type: format === 'png' ? 'image/png' : 'image/jpeg' })
  const bitmap = await createImageBitmap(blob)
  const texture = new THREE.Texture(bitmap)
  texture.colorSpace = THREE.SRGBColorSpace
  // ImageBitmaps hold memory outside JavaScript; free it with the texture.
  texture.addEventListener('dispose', () => bitmap.close())
  return texture
}
