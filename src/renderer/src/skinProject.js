// The editable layers of a skin, saved as editrace\project.json inside the
// skin folder (the game ignores it). This file converts the editor's state
// to that JSON and back.
//
// project.json looks like:
//   {
//     "format": "editrace-skin", "version": 1, "app": "EDITRace 0.3.0",
//     "car": "abarth500", "baseSkinId": "red_white",
//     "paint": { "enabled": true, "color": "#1d4ed8", "keepTexture": false },
//     "finish": "matte",
//     "bodyMaterials": ["CAR_Livrea"],            <- names, not ids: sturdier
//     "decals": [ { "id": "...", "imageId": "...", "x": 0.7, ... } ],
//     "images": [ { "id": "...", "name": "logo.png", "mime": "image/png",
//                   "file": "images/<id>.png" } ],
//     "baseTextures": [ { "name": "SkinBase_DEFAULT.dds",
//                         "file": "base/SkinBase_DEFAULT.dds" } ]
//   }

import { DEFAULT_PAINT, extensionFor } from './hooks/useLiveryEditor.js'
import { FINISHES } from './three/finishes.js'

export const PROJECT_FORMAT = 'editrace-skin'
export const PROJECT_VERSION = 1

const DECAL_NUMBERS = ['x', 'y', 'z', 'nx', 'ny', 'nz', 'rotation', 'width', 'aspect', 'opacity']

/**
 * @param {object} args
 * @param {string} args.carId
 * @param {object} args.edit                  the editor's state
 * @param {object[]} args.materials           the kn5's materials (for names)
 * @param {Map<string, object>} args.images   sticker pictures { id, name, mime, bytes }
 * @param {{name: string, bytes: Uint8Array}[]} args.bases  unedited textures
 * @param {string|null} args.baseSkinId
 * @param {string} args.appVersion
 * @returns {{ json: string, files: {path: string, bytes: Uint8Array}[] }}
 */
export function buildProject({ carId, edit, materials, images, bases, baseSkinId, appVersion }) {
  // Only pictures that a sticker still uses are saved.
  const used = [...new Set(edit.decals.map((d) => d.imageId))].map((id) => images.get(id)).filter(Boolean)
  const imageFile = (image) => `images/${image.id}.${extensionFor(image.mime)}`

  const data = {
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    app: `EDITRace ${appVersion}`,
    car: carId,
    baseSkinId,
    paint: edit.paint,
    finish: edit.finish,
    bodyMaterials: edit.bodyIds.map((id) => materials[id]?.name).filter(Boolean),
    decals: edit.decals,
    images: used.map((image) => ({
      id: image.id,
      name: image.name,
      mime: image.mime,
      file: imageFile(image),
      ...(image.text ? { text: image.text } : {}) // a text sticker: how to make it again
    })),
    baseTextures: bases.map((b) => ({ name: b.name, file: `base/${b.name}` }))
  }
  const files = [
    ...bases.map((b) => ({ path: `base/${b.name}`, bytes: b.bytes })),
    ...used.map((image) => ({ path: imageFile(image), bytes: image.bytes }))
  ]
  return { json: JSON.stringify(data, null, 2), files }
}

/** A sticker read from a file: keep it only if all its numbers are real numbers. */
function isValidDecal(decal) {
  return (
    decal &&
    typeof decal.id === 'string' &&
    typeof decal.imageId === 'string' &&
    DECAL_NUMBERS.every((key) => Number.isFinite(decal[key]))
  )
}

/**
 * Turn a saved project back into editor state.
 * @param {object} data           parsed project.json
 * @param {object[]} materials    the kn5's materials
 * @param {number[]} fallbackBodyIds  used if none of the saved names exist anymore
 */
export function editFromProject(data, materials, fallbackBodyIds) {
  const idByName = new Map(materials.map((m, id) => [m.name, id]))
  const bodyIds = (data.bodyMaterials ?? [])
    .map((name) => idByName.get(name))
    .filter((id) => id !== undefined)
    .sort((a, b) => a - b)
  return {
    paint: { ...DEFAULT_PAINT, ...(data.paint ?? {}) },
    finish: FINISHES[data.finish] ? data.finish : 'original',
    bodyIds: bodyIds.length > 0 ? bodyIds : fallbackBodyIds,
    decals: Array.isArray(data.decals)
      ? data.decals
          .filter(isValidDecal)
          // Defaults for settings an older project file doesn't have yet.
          .map((d) => ({
            name: 'sticker',
            mirror: false,
            mirrorFlip: false,
            flip: false,
            panelOnly: false,
            ...d,
            fit: d.fit === 'wrap' ? 'wrap' : 'project',
            tint: /^#[0-9a-f]{6}$/i.test(d.tint ?? '') ? d.tint : '#ffffff'
          }))
      : []
  }
}
