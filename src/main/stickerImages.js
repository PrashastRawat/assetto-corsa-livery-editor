// "Add sticker": lets the user pick any picture on their PC.
//
// The UI can't read files itself (see preload), so main opens the file
// dialog, reads the chosen picture and sends its bytes back. Main also
// remembers the folder, so the next "Add sticker" opens in the same place.

import { BrowserWindow, dialog } from 'electron'
import { readFile, stat } from 'node:fs/promises'
import { basename, dirname, extname } from 'node:path'
import { AppError } from './appError.js'
import { loadSettings, saveSettings } from './settings.js'

export const MAX_BYTES = 50 * 1024 * 1024 // 50 MB is plenty for a sticker

export const MIME_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml'
}

/** @returns {Promise<{name: string, mime: string, bytes: Uint8Array} | null>} null if cancelled */
export async function pickStickerImage(webContents) {
  const { lastImageFolder } = await loadSettings()
  const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(webContents), {
    title: 'Choose a picture for the sticker',
    defaultPath: lastImageFolder || undefined,
    properties: ['openFile'],
    filters: [
      { name: 'Pictures', extensions: Object.keys(MIME_TYPES).map((e) => e.slice(1)) },
      { name: 'All files', extensions: ['*'] }
    ]
  })
  if (result.canceled || result.filePaths.length === 0) return null

  const path = result.filePaths[0]
  const mime = MIME_TYPES[extname(path).toLowerCase()]
  if (!mime) {
    throw new AppError('UNSUPPORTED_IMAGE', 'Choose a PNG, JPEG, WebP, GIF, BMP or SVG picture.')
  }
  if ((await stat(path)).size > MAX_BYTES) {
    throw new AppError('IMAGE_TOO_BIG', 'That picture is larger than 50 MB. Choose a smaller one.')
  }
  await saveSettings({ lastImageFolder: dirname(path) })
  return { name: basename(path), mime, bytes: new Uint8Array(await readFile(path)) }
}
