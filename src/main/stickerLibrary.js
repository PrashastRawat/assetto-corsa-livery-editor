// "My stickers": a folder for your own sticker pictures (team logos, anime
// art, sponsor badges...), shown in the sticker library so they're one
// click away instead of a file dialog every time.
//
// The folder is Documents\EDITRace\Stickers. You can drop pictures into it
// in Explorer, or use "Add pictures..." in the library (which copies them
// there). EDITRace only ever reads it, apart from copying in what you add.

import { app, BrowserWindow, dialog, nativeImage, shell } from 'electron'
import { copyFile, mkdir, readdir, readFile, stat } from 'node:fs/promises'
import { basename, extname, join, parse } from 'node:path'
import { AppError } from './appError.js'
import { listFolder } from './folderEntries.js'
import { assertPlainName } from './safeName.js'
import { MAX_BYTES, MIME_TYPES } from './stickerImages.js'

const THUMB_SIZE = { width: 160, height: 160 }
const SMALL_FILE = 2 * 1024 * 1024 // without a Windows thumbnail, files up to 2 MB are shown as they are

export function myStickersFolder() {
  return join(app.getPath('documents'), 'EDITRace', 'Stickers')
}

async function ensureFolder() {
  const folder = myStickersFolder()
  await mkdir(folder, { recursive: true })
  return folder
}

/**
 * A small preview of a picture. Windows makes one for most picture types
 * (the same thumbnails Explorer shows); for others (like SVG) a small file
 * is sent as it is, and a big one gets no preview.
 */
async function thumbnail(path, mime) {
  try {
    const image = await nativeImage.createThumbnailFromPath(path, THUMB_SIZE)
    if (!image.isEmpty()) return { thumb: new Uint8Array(image.toPNG()), thumbMime: 'image/png' }
  } catch {
    // no thumbnail from Windows: try below
  }
  const { size } = await stat(path)
  if (size <= SMALL_FILE) return { thumb: new Uint8Array(await readFile(path)), thumbMime: mime }
  return { thumb: null, thumbMime: null }
}

/**
 * The pictures in the folder (creating the folder the first time).
 * @returns {Promise<{ folder: string, items: {name: string, mime: string,
 *   thumb: Uint8Array|null, thumbMime: string|null}[] }>}
 */
export async function listMyStickers() {
  const folder = await ensureFolder()
  const items = []
  for (const { name, kind } of await listFolder(folder)) {
    const mime = MIME_TYPES[extname(name).toLowerCase()]
    if (kind !== 'file' || !mime) continue
    items.push({ name, mime, ...(await thumbnail(join(folder, name), mime)) })
  }
  items.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }))
  return { folder, items }
}

/** One picture's bytes, to make a sticker of it. */
export async function readMySticker(name) {
  assertPlainName(name, 'picture name') // never a path: only files directly in the folder
  const mime = MIME_TYPES[extname(name).toLowerCase()]
  if (!mime) throw new AppError('UNSUPPORTED_IMAGE', 'Choose a PNG, JPEG, WebP, GIF, BMP or SVG picture.')
  const path = join(myStickersFolder(), name)
  if ((await stat(path)).size > MAX_BYTES) {
    throw new AppError('IMAGE_TOO_BIG', 'That picture is larger than 50 MB. Choose a smaller one.')
  }
  return { name, mime, bytes: new Uint8Array(await readFile(path)) }
}

/** Show the folder in Explorer. */
export async function openMyStickersFolder() {
  const problem = await shell.openPath(await ensureFolder())
  if (problem) throw new AppError('FOLDER_NOT_OPENED', `Couldn't open the folder: ${problem}`)
}

/** A file name not used yet in the folder: "logo.png", "logo (2).png", ... */
async function freeName(folder, fileName) {
  const { name, ext } = parse(fileName)
  const taken = new Set((await readdir(folder)).map((n) => n.toLowerCase()))
  let candidate = fileName
  for (let i = 2; taken.has(candidate.toLowerCase()); i++) candidate = `${name} (${i})${ext}`
  return candidate
}

/**
 * "Add pictures...": choose pictures on the PC; they're copied into the
 * folder (never replacing a file already there). Returns the new list.
 */
export async function addMyStickers(webContents) {
  const folder = await ensureFolder()
  const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(webContents), {
    title: 'Add pictures to My stickers',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Pictures', extensions: Object.keys(MIME_TYPES).map((e) => e.slice(1)) }]
  })
  if (!result.canceled) {
    for (const path of result.filePaths) {
      if (!MIME_TYPES[extname(path).toLowerCase()]) continue
      await copyFile(path, join(folder, await freeName(folder, basename(path))))
    }
  }
  return listMyStickers()
}
