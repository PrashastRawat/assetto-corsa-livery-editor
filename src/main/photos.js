// "Save photo": a Save dialog for a photo of the car (made in the 3D view,
// see three/photo.js), suggesting the Pictures folder.

import { app, BrowserWindow, dialog } from 'electron'
import { writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { AppError } from './appError.js'

/**
 * @param {Electron.WebContents} webContents
 * @param {{ name: string, bytes: Uint8Array }} photo  name: a suggested file name
 * @returns {Promise<string|null>} where it was saved, or null if cancelled
 */
export async function savePhoto(webContents, { name, bytes }) {
  if (!ArrayBuffer.isView(bytes)) throw new AppError('BAD_REQUEST', 'Invalid photo')
  // Only a file NAME is suggested (never a path), cleaned of characters Windows forbids.
  // Cleaned first: a car named "GT3 2016/2019" must not lose everything before the slash.
  const suggested = basename(String(name ?? 'EDITRace photo.png').replace(/[\\/:*?"<>|]/g, '-'))
  const result = await dialog.showSaveDialog(BrowserWindow.fromWebContents(webContents), {
    title: 'Save photo',
    defaultPath: join(app.getPath('pictures'), suggested),
    filters: [{ name: 'PNG picture', extensions: ['png'] }]
  })
  if (result.canceled || !result.filePath) return null
  await writeFile(result.filePath, bytes)
  return result.filePath
}
