// Turns pixels into image files for a skin.
//
// "Pixels" = a Uint8Array with 4 numbers (red, green, blue, alpha; 0-255)
// per pixel, top row first. liveryCompositor.js produces them; this file
// writes them in the format the file NAME asks for, because Assetto Corsa
// finds skin textures by exact file name: "Skin_00.dds" must stay a .dds
// and "Body.png" a .png.

import { encodeDds } from './ddsWriter.js'

/**
 * @param {string} fileName  decides the format: .dds, .png or .jpg/.jpeg
 * @param {{width: number, height: number, rgba: Uint8Array}} image
 * @returns {Promise<Uint8Array>} the file's bytes
 */
export async function encodeTexture(fileName, { width, height, rgba }) {
  const extension = fileName.split('.').pop().toLowerCase()
  if (extension === 'dds') return encodeDds(rgba, width, height)

  // PNG/JPEG: let the browser's own encoder do it, through a canvas that
  // isn't on the page (OffscreenCanvas).
  const canvas = new OffscreenCanvas(width, height)
  const pixels = new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.length)
  canvas.getContext('2d').putImageData(new ImageData(pixels, width, height), 0, 0)
  const type = extension === 'png' ? 'image/png' : 'image/jpeg'
  const blob = await canvas.convertToBlob({ type, quality: 0.95 })
  return new Uint8Array(await blob.arrayBuffer())
}

/** A simple livery.png: the colour dot the game shows in its skin list. */
export async function makeLiveryIcon(color) {
  const canvas = new OffscreenCanvas(128, 128)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = color
  ctx.fillRect(0, 0, 128, 128)
  const blob = await canvas.convertToBlob({ type: 'image/png' })
  return new Uint8Array(await blob.arrayBuffer())
}
