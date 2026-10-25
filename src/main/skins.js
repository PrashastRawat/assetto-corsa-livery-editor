// Reads and writes car skins (liveries).
//
// A skin is a folder: content\cars\<car>\skins\<skin>\. It contains:
//   - textures named EXACTLY like textures inside the car's kn5 file, e.g.
//     "Skin_00.dds". Assetto Corsa uses the skin's file instead of the kn5's
//     built-in one. That's how one 3D model can wear many liveries.
//   - ui_skin.json  the skin's name, driver, number (loose JSON, see looseJson.js)
//   - livery.png    small icon shown in the game's skin picker
//   - preview.jpg   showroom picture
//   - skin.ini      (sometimes) driver suit/helmet settings
//
// Skins made by EDITRace (v0.3+) also carry an "editrace" sub-folder that the
// game ignores. It holds the editable layers, so the skin can be opened and
// changed again later:
//   editrace\project.json   colour, finish, stickers, which materials are paint
//   editrace\base\...       the textures as they were BEFORE editing
//   editrace\images\...     the sticker pictures
//
// This is the only place EDITRace WRITES into the game folder, so it is careful:
//   - "new" saves only ever create a NEW folder and refuse existing names;
//   - "update" saves only touch skins that have editrace\project.json, and
//     write the new version to a temporary folder first, then swap it in,
//     so a failed save never damages the existing skin.

import { copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { carsFolder } from './acFolder.js'
import { AppError } from './appError.js'
import { listFolder } from './folderEntries.js'
import { detectImageFormat } from './kn5/parseKn5.js'
import { parseLooseJson } from './looseJson.js'
import { assertPlainName } from './safeName.js'

const IMAGE_FILE = /\.(dds|png|jpe?g)$/i
// Pictures OF the skin (for menus), not textures FOR the car.
const MENU_IMAGES = new Set(['livery.png', 'preview.jpg', 'preview.png'])
const PROJECT_DIR = 'editrace'
// Leftovers of an interrupted "update" save; never shown as skins.
const TEMP_SUFFIXES = ['.editrace-saving', '.editrace-old']

function isCarTexture(fileName) {
  return IMAGE_FILE.test(fileName) && !MENU_IMAGES.has(fileName.toLowerCase())
}

function skinsFolder(acRoot, carId) {
  assertPlainName(carId, 'car id')
  return join(carsFolder(acRoot), carId, 'skins')
}

async function exists(path) {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}

async function readUiSkin(skinDir) {
  try {
    return parseLooseJson(await readFile(join(skinDir, 'ui_skin.json'), 'utf8'))
  } catch {
    return {} // missing or unreadable: the folder name will be used as the name
  }
}

async function readIfExists(path) {
  try {
    return new Uint8Array(await readFile(path))
  } catch {
    return null
  }
}

/** "base/Skin_00.dds" or "images/abc.png": the only paths a project may use. */
function assertProjectPath(path) {
  const match = /^(base|images)\/([^\\/]+)$/.exec(String(path))
  if (!match) throw new AppError('BAD_REQUEST', `Invalid project file path: ${JSON.stringify(path)}`)
  assertPlainName(match[2], 'project file name')
  return [match[1], match[2]]
}

/**
 * All skins of a car, sorted by folder name (the order Assetto Corsa uses;
 * the first one is the car's default look).
 * @returns {Promise<{id: string, name: string, number: string, driver: string,
 *   textureFiles: string[], icon: Uint8Array|null, editable: boolean}[]>}
 */
export async function listSkins(acRoot, carId) {
  const dir = skinsFolder(acRoot, carId)
  let entries
  try {
    entries = await listFolder(dir) // skin folders may be junctions too
  } catch {
    return [] // this car has no skins folder
  }

  const skins = await Promise.all(
    entries
      .filter((e) => e.kind === 'folder' && !TEMP_SUFFIXES.some((s) => e.name.endsWith(s)))
      .map(async (e) => {
        const skinDir = join(dir, e.name)
        const [ui, files, icon, editable] = await Promise.all([
          readUiSkin(skinDir),
          readdir(skinDir),
          readIfExists(join(skinDir, 'livery.png')),
          exists(join(skinDir, PROJECT_DIR, 'project.json'))
        ])
        return {
          id: e.name, // the folder name: how the game identifies the skin
          name: String(ui.skinname ?? '').trim() || e.name,
          number: String(ui.number ?? '').trim(),
          driver: String(ui.drivername ?? '').trim(),
          textureFiles: files.filter(isCarTexture),
          icon,
          editable // made by EDITRace: can be re-opened and updated
        }
      })
  )
  // numeric: true sorts "skin_2" before "skin_10", like people expect.
  skins.sort((a, b) => a.id.localeCompare(b.id, undefined, { sensitivity: 'base', numeric: true }))
  return skins
}

/** A project file's bytes, or null if it's missing or its path isn't allowed (a damaged project.json). */
async function readProjectFile(projectDir, path) {
  let parts
  try {
    parts = assertProjectPath(path)
  } catch {
    return null
  }
  return readIfExists(join(projectDir, ...parts))
}

const listOf = (value) => (Array.isArray(value) ? value : [])

async function readProject(skinDir) {
  const projectDir = join(skinDir, PROJECT_DIR)
  let data
  try {
    data = parseLooseJson(await readFile(join(projectDir, 'project.json'), 'utf8'))
  } catch {
    return null // not an EDITRace skin (or a damaged project file: treat as normal skin)
  }
  const base = []
  for (const entry of listOf(data.baseTextures)) {
    const bytes = await readProjectFile(projectDir, entry?.file)
    if (bytes) base.push({ name: entry.name, format: detectImageFormat(bytes), bytes })
  }
  const images = []
  for (const entry of listOf(data.images)) {
    const bytes = await readProjectFile(projectDir, entry?.file)
    if (!bytes) continue
    const image = { id: entry.id, name: entry.name, mime: entry.mime, bytes }
    if (entry.text && typeof entry.text === 'object') image.text = entry.text // a text sticker's settings
    if (entry.shape && typeof entry.shape === 'object') image.shape = entry.shape // a library shape's colours
    if (entry.sponsor && typeof entry.sponsor === 'object') image.sponsor = entry.sponsor // a sponsor sticker's colours
    images.push(image)
  }
  return { data, base, images }
}

/**
 * Read every car texture in one skin folder, plus its EDITRace project if it has one.
 * @returns {Promise<{skinId: string, textures: {name: string, format: string, bytes: Uint8Array}[],
 *   project: null | {data: object, base: object[], images: object[]}}>}
 */
export async function loadSkinTextures(acRoot, carId, skinId) {
  assertPlainName(skinId, 'skin id')
  const skinDir = join(skinsFolder(acRoot, carId), skinId)
  let entries
  try {
    entries = await listFolder(skinDir)
  } catch {
    throw new AppError('SKIN_NOT_FOUND', `The skin "${skinId}" doesn't exist anymore.`)
  }

  const textures = []
  for (const { name, kind } of entries) {
    if (kind !== 'file' || !isCarTexture(name)) continue
    // new Uint8Array(...) makes an exact-size copy, which keeps IPC transfers small.
    const bytes = new Uint8Array(await readFile(join(skinDir, name)))
    textures.push({ name, format: detectImageFormat(bytes), bytes })
  }
  return { skinId, textures, project: await readProject(skinDir) }
}

/**
 * "My Blue Skin!" -> "my_blue_skin". Folder names stay simple so they work
 * everywhere (game, servers, other tools).
 */
export function skinFolderName(displayName) {
  return String(displayName)
    .normalize('NFKD') // "é" -> "e" + accent mark...
    .replace(/[̀-ͯ]/g, '') // ...then drop the accent mark
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40)
}

function validateSkin({ textures, project, icon, preview }) {
  for (const texture of textures) {
    assertPlainName(texture.name, 'texture name')
    if (!isCarTexture(texture.name) || !ArrayBuffer.isView(texture.bytes)) {
      throw new AppError('BAD_REQUEST', `Invalid texture: ${JSON.stringify(texture.name)}`)
    }
  }
  if (icon != null && !ArrayBuffer.isView(icon)) throw new AppError('BAD_REQUEST', 'Invalid icon')
  if (preview != null && !ArrayBuffer.isView(preview)) throw new AppError('BAD_REQUEST', 'Invalid preview')
  for (const file of project?.files ?? []) {
    assertProjectPath(file.path)
    if (!ArrayBuffer.isView(file.bytes)) throw new AppError('BAD_REQUEST', 'Invalid project file')
  }
}

/**
 * Fill `target` (an empty folder): copy the files of `sourceDir` that we
 * don't replace, then write the new textures, icon, ui_skin.json and project.
 */
async function writeSkinFolder(target, sourceDir, { name, textures, icon, preview, project }) {
  const replaced = new Set(textures.map((t) => t.name.toLowerCase()))
  let baseUi = {}
  if (sourceDir) {
    baseUi = await readUiSkin(sourceDir)
    for (const { name, kind } of await listFolder(sourceDir)) {
      const lower = name.toLowerCase()
      const skip =
        kind !== 'file' || // folders, including an old "editrace" project
        replaced.has(lower) || // we write our own version below
        lower === 'ui_skin.json' || // written below with the new name
        lower === 'preview.jpg' || // would show the OLD paint
        (icon && lower === 'livery.png')
      if (!skip) await copyFile(join(sourceDir, name), join(target, name))
    }
  }

  for (const texture of textures) await writeFile(join(target, texture.name), texture.bytes)
  if (icon) await writeFile(join(target, 'livery.png'), icon)
  if (preview) await writeFile(join(target, 'preview.jpg'), preview) // the game menu's picture of the skin

  const uiSkin = {
    skinname: name,
    drivername: baseUi.drivername ?? '',
    country: baseUi.country ?? '',
    team: baseUi.team ?? '',
    number: baseUi.number ?? '0',
    priority: baseUi.priority ?? 1
  }
  await writeFile(join(target, 'ui_skin.json'), JSON.stringify(uiSkin, null, 2), 'utf8')

  if (project) {
    const projectDir = join(target, PROJECT_DIR)
    await mkdir(join(projectDir, 'base'), { recursive: true })
    await mkdir(join(projectDir, 'images'), { recursive: true })
    await writeFile(join(projectDir, 'project.json'), project.json, 'utf8')
    for (const file of project.files) {
      const [folder, fileName] = assertProjectPath(file.path)
      await writeFile(join(projectDir, folder, fileName), file.bytes)
    }
  }
}

/**
 * Save a skin.
 * @param {object} skin
 * @param {'new'|'update'} [skin.mode]     'new' (default) creates a folder; 'update' rewrites an EDITRace skin
 * @param {string} skin.name               display name, e.g. "My Blue Skin"
 * @param {string|null} [skin.baseSkinId]  'new': skin to copy the other files from
 * @param {string} [skin.skinId]           'update': the skin to update
 * @param {{name: string, bytes: Uint8Array}[]} skin.textures  new/changed textures
 * @param {Uint8Array|null} [skin.icon]    new livery.png
 * @param {Uint8Array|null} [skin.preview] new preview.jpg (a photo of the car)
 * @param {{json: string, files: {path: string, bytes: Uint8Array}[]}|null} [skin.project]
 * @returns {Promise<{skinId: string, path: string}>}
 */
export async function saveSkin(acRoot, carId, skin) {
  const { mode = 'new', name, baseSkinId = null, skinId, textures, icon = null, preview = null, project = null } = skin
  const displayName = typeof name === 'string' ? name.trim() : ''
  if (!displayName) throw new AppError('BAD_REQUEST', 'Give the skin a name.')
  validateSkin({ textures, project, icon, preview })
  const dir = skinsFolder(acRoot, carId)
  const content = { name: displayName, textures, icon, preview, project }

  if (mode === 'update') return updateSkin(dir, skinId, content)

  const folder = skinFolderName(displayName)
  if (!folder) throw new AppError('BAD_REQUEST', 'Use at least one letter or number in the skin name.')
  if (baseSkinId) assertPlainName(baseSkinId, 'skin id')

  const target = join(dir, folder)
  await mkdir(dir, { recursive: true })
  try {
    await mkdir(target) // NOT recursive: fails if the folder already exists
  } catch (err) {
    if (err.code === 'EEXIST') {
      throw new AppError('SKIN_EXISTS', `This car already has a skin folder named "${folder}". Choose a different name.`)
    }
    throw err
  }

  try {
    await writeSkinFolder(target, baseSkinId ? join(dir, baseSkinId) : null, content)
  } catch (err) {
    // Don't leave half a skin in the game folder.
    await rm(target, { recursive: true, force: true })
    throw err
  }
  return { skinId: folder, path: target }
}

async function updateSkin(dir, skinId, content) {
  assertPlainName(skinId, 'skin id')
  const target = join(dir, skinId)
  if (!(await exists(join(target, PROJECT_DIR, 'project.json')))) {
    throw new AppError(
      'NOT_EDITRACE_SKIN',
      `"${skinId}" wasn't made by EDITRace, so it can't be updated. Use "Save as new skin" instead.`
    )
  }

  // 1. Build the new version next to the old one.
  const temp = target + '.editrace-saving'
  const old = target + '.editrace-old'
  await rm(temp, { recursive: true, force: true })
  await rm(old, { recursive: true, force: true })
  await mkdir(temp)
  try {
    await writeSkinFolder(temp, target, content)
  } catch (err) {
    await rm(temp, { recursive: true, force: true })
    throw err
  }

  // 2. Swap: old -> .editrace-old, new -> the real name, then delete the old one.
  //    Renaming a folder is near-instant, so the skin is never half-written.
  await rename(target, old)
  try {
    await rename(temp, target)
  } catch (err) {
    await rename(old, target) // put the original back
    await rm(temp, { recursive: true, force: true })
    throw err
  }
  await rm(old, { recursive: true, force: true })
  return { skinId, path: target }
}
