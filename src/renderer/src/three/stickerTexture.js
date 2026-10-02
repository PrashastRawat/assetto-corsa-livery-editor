// Turns a picture chosen by the user (PNG, JPEG, WebP, GIF, BMP, SVG) into
// a texture the livery compositor can project onto the car.

import * as THREE from 'three'

const MAX_SIZE = 4096 // bigger pictures are scaled down: plenty for a sticker
const SVG_SIZE = 2048 // vector pictures are drawn at this size

/**
 * Decode the picture into an ImageBitmap (an image ready for the GPU).
 * "premultiply": colours are stored already multiplied by their
 * transparency, which keeps soft edges clean when the image is scaled down.
 * @param {{mime: string, bytes: Uint8Array}} image
 * @returns {Promise<ImageBitmap>}
 */
export async function decodeStickerImage({ mime, bytes }) {
  const blob = new Blob([bytes], { type: mime })

  if (mime === 'image/svg+xml') {
    // createImageBitmap can't read SVG directly: let an <img> draw it first.
    const url = URL.createObjectURL(blob)
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      const w = img.naturalWidth || 1024
      const h = img.naturalHeight || 1024
      const scale = SVG_SIZE / Math.max(w, h)
      const canvas = new OffscreenCanvas(Math.round(w * scale), Math.round(h * scale))
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
      return await createImageBitmap(canvas, { premultiplyAlpha: 'premultiply' })
    } finally {
      URL.revokeObjectURL(url)
    }
  }

  const probe = await createImageBitmap(blob) // just to learn the size
  const scale = Math.min(1, MAX_SIZE / Math.max(probe.width, probe.height))
  const options = { premultiplyAlpha: 'premultiply' }
  if (scale < 1) {
    options.resizeWidth = Math.round(probe.width * scale)
    options.resizeHeight = Math.round(probe.height * scale)
    options.resizeQuality = 'high'
  }
  probe.close()
  return createImageBitmap(blob, options)
}

/** Height / width of the picture, so a new sticker keeps its proportions. */
export async function stickerAspect(image) {
  const bitmap = await decodeStickerImage(image)
  const aspect = bitmap.height / bitmap.width
  bitmap.close()
  return aspect
}

/** @returns {Promise<THREE.Texture>} */
export async function createStickerTexture(image) {
  const bitmap = await decodeStickerImage(image)
  const texture = new THREE.Texture(bitmap)
  texture.flipY = false // the shader reads the top row at the sticker's top
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping // no repeating at the edges
  texture.generateMipmaps = true // smaller copies for when the sticker is small
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.anisotropy = 8
  texture.needsUpdate = true
  texture.addEventListener('dispose', () => bitmap.close())
  return texture
}
