// Lists the cars installed in <AC>/content/cars.
//
// Each car is a folder. Inside it we care about:
//   ui/ui_car.json   -> display name and brand (plain text, not encrypted)
//   *.kn5            -> 3D model files (main model, lower-detail LODs, collider)
//   data/lods.ini    -> which .kn5 is the main model (only if a mod ships an
//                       unpacked data folder; Kunos cars pack it into the
//                       encrypted data.acd, which we deliberately never open)
//
// A car folder may be a junction to another drive (folderEntries.js); it's
// listed like any other car.

import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { carsFolder, missingCarsError } from './acFolder.js'
import { listFolder } from './folderEntries.js'
import { parseLooseJson } from './looseJson.js'

/** Read name/brand from ui/ui_car.json. Returns {} if missing or unreadable. */
async function readUiInfo(carDir) {
  let text
  try {
    text = await readFile(join(carDir, 'ui', 'ui_car.json'), 'utf8')
  } catch {
    return {}
  }
  try {
    const json = parseLooseJson(text)
    return { name: json.name, brand: json.brand, carClass: json.class }
  } catch {
    // Still broken? Grab just the fields we need with a regular expression.
    const field = (key) => text.match(new RegExp(`"${key}"\\s*:\\s*"([^"]*)"`))?.[1]
    return { name: field('name'), brand: field('brand'), carClass: field('class') }
  }
}

/** If the car ships an unpacked data/lods.ini, return its [LOD_0] FILE= value. */
async function readLod0FromIni(carDir) {
  try {
    const ini = await readFile(join(carDir, 'data', 'lods.ini'), 'utf8')
    const section = ini.split(/^\s*\[/m).find((s) => /^LOD_0\]/i.test(s))
    return section?.match(/^\s*FILE\s*=\s*(.+?)\s*$/im)?.[1]
  } catch {
    return undefined
  }
}

/**
 * Choose which .kn5 to show by default:
 *   1. the LOD_0 file named in data/lods.ini, if present;
 *   2. otherwise the biggest .kn5 that isn't the collider. LOD "A" is the
 *      most detailed version, so it's always the largest file.
 */
function pickDefaultKn5(kn5Files, lod0FromIni) {
  if (lod0FromIni) {
    const match = kn5Files.find((f) => f.file.toLowerCase() === lod0FromIni.toLowerCase())
    if (match) return match.file
  }
  const candidates = kn5Files.filter((f) => f.file.toLowerCase() !== 'collider.kn5')
  candidates.sort((a, b) => b.sizeBytes - a.sizeBytes)
  return candidates[0]?.file ?? null
}

async function describeCar(carsDir, id) {
  const carDir = join(carsDir, id)

  const kn5Files = []
  for (const { name, kind } of await listFolder(carDir)) {
    if (kind === 'file' && name.toLowerCase().endsWith('.kn5')) {
      const { size } = await stat(join(carDir, name))
      kn5Files.push({ file: name, sizeBytes: size })
    }
  }
  kn5Files.sort((a, b) => a.file.localeCompare(b.file))

  const [ui, lod0] = await Promise.all([readUiInfo(carDir), readLod0FromIni(carDir)])

  return {
    id, // folder name, e.g. "abarth500" - this is how AC itself identifies cars
    name: ui.name?.trim() || id,
    brand: ui.brand?.trim() || '',
    carClass: ui.carClass?.trim() || '',
    kn5Files,
    defaultKn5: pickDefaultKn5(kn5Files, lod0)
  }
}

/**
 * Returns { cars, hiddenWithoutModel, unreachable }.
 * Folders without any .kn5 (e.g. DLC you don't own: Steam installs a folder
 * with only a badge) are left out and counted instead. So are junctions to
 * a folder that can't be reached (`unreachable`: a drive that isn't connected).
 * Throws a clear AppError if the cars folder itself can't be found.
 */
export async function listCars(acRoot) {
  const carsDir = carsFolder(acRoot)
  let entries
  try {
    entries = await listFolder(carsDir)
  } catch (err) {
    throw (await missingCarsError(acRoot)) ?? err
  }
  const ids = entries.filter((e) => e.kind === 'folder').map((e) => e.name)
  const unreachable = entries.filter((e) => e.kind === 'missing').length

  // Read all car folders in parallel; one broken folder must not break the list.
  const results = await Promise.allSettled(ids.map((id) => describeCar(carsDir, id)))
  const all = results.filter((r) => r.status === 'fulfilled').map((r) => r.value)

  const cars = all.filter((c) => c.defaultKn5 !== null)
  cars.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))

  return { cars, hiddenWithoutModel: all.length - cars.length, unreachable }
}
