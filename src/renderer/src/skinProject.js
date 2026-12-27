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
//     "parts": { "rims": { "enabled": true, "color": "#7e22ce", "keepTexture": true,
//                          "finish": "original", "materials": ["CAR_Cerchione"] }, ... },
//     "decals": [ { "id": "...", "imageId": "...", "x": 0.7, ... } ],
//     "images": [ { "id": "...", "name": "logo.png", "mime": "image/png",
//                   "file": "images/<id>.png" } ],
//     "baseTextures": [ { "name": "SkinBase_DEFAULT.dds",
//                         "file": "base/SkinBase_DEFAULT.dds" } ]
//   }

import { DEFAULT_PAINT, extensionFor } from './hooks/useLiveryEditor.js'
import { FINISHES } from './three/finishes.js'
import { defaultPart, PART_IDS } from './three/paintParts.js'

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
    parts: Object.fromEntries(
      Object.entries(edit.parts ?? {}).map(([id, { materialIds, ...settings }]) => [
        id,
        { ...settings, materials: materialIds.map((m) => materials[m]?.name).filter(Boolean) }
      ])
    ),
    decals: edit.decals,
    images: used.map((image) => ({
      id: image.id,
      name: image.name,
      mime: image.mime,
      file: imageFile(image),
      ...(image.text ? { text: image.text } : {}), // a text sticker: how to make it again
      ...(image.shape ? { shape: image.shape } : {}), // a library shape and its colours
      ...(image.sponsor ? { sponsor: image.sponsor } : {}) // a made-up sponsor and its colours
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

/** A cut sticker's visible part (decalMath.js): inside the picture, and not empty. */
function isValidTrim(trim) {
  const { x, y, w, h } = trim ?? {}
  return [x, y, w, h].every(Number.isFinite) && x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 1.001 && y + h <= 1.001
}

const HEX = /^#[0-9a-f]{6}$/i

/**
 * The parts (rims, calipers, carbon) from a project file. A project from
 * before parts existed, or whose material names are gone, gets the guess.
 * A material already used by the body or an earlier part is skipped: one
 * material, one layer.
 */
function partsFromProject(saved, idsOf, fallbackPartIds, taken) {
  return Object.fromEntries(
    PART_IDS.map((id) => {
      const entry = saved?.[id] && typeof saved[id] === 'object' ? saved[id] : null
      const names = Array.isArray(entry?.materials) ? entry.materials : null
      let ids = names ? idsOf(names) : []
      if (!names || (names.length > 0 && ids.length === 0)) ids = fallbackPartIds[id] ?? []
      ids = ids.filter((m) => !taken.has(m))
      ids.forEach((m) => taken.add(m))
      const part = defaultPart(id, ids)
      if (!entry) return [id, part]
      return [
        id,
        {
          ...part,
          enabled: Boolean(entry.enabled),
          color: HEX.test(entry.color ?? '') ? entry.color : part.color,
          keepTexture: entry.keepTexture !== false,
          finish: FINISHES[entry.finish] ? entry.finish : 'original',
          ...('darkness' in part ? { darkness: Number.isFinite(entry.darkness) ? Math.min(1, Math.max(0, entry.darkness)) : part.darkness } : {})
        }
      ]
    })
  )
}

/**
 * Turn a saved project back into editor state.
 * @param {object} data           parsed project.json
 * @param {object[]} materials    the kn5's materials
 * @param {number[]} fallbackBodyIds  used if none of the saved names exist anymore
 * @param {{[part: string]: number[]}} [fallbackPartIds]  guessed parts (paintParts.js)
 */
export function editFromProject(data, materials, fallbackBodyIds, fallbackPartIds = {}) {
  const idByName = new Map(materials.map((m, id) => [m.name, id]))
  const idsOf = (names) =>
    names
      .map((name) => idByName.get(name))
      .filter((id) => id !== undefined)
      .sort((a, b) => a - b)
  const savedBodyIds = idsOf(Array.isArray(data.bodyMaterials) ? data.bodyMaterials : [])
  const bodyIds = savedBodyIds.length > 0 ? savedBodyIds : fallbackBodyIds
  return {
    paint: { ...DEFAULT_PAINT, ...(data.paint ?? {}) },
    finish: FINISHES[data.finish] ? data.finish : 'original',
    bodyIds,
    parts: partsFromProject(data.parts, idsOf, fallbackPartIds, new Set(bodyIds)),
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
            hidden: false,
            locked: false,
            ...d,
            fit: d.fit === 'wrap' ? 'wrap' : 'project',
            trim: isValidTrim(d.trim) ? d.trim : undefined,
            tint: /^#[0-9a-f]{6}$/i.test(d.tint ?? '') ? d.tint : '#ffffff'
          }))
      : []
  }
}
