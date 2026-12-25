// IPC = "inter-process communication": how the UI asks the Node side to do
// things it isn't allowed to do itself (open dialogs, read files).
//
// Every handler returns the same shape, so the UI always knows what to expect:
//   { ok: true,  data: ... }                             on success
//   { ok: false, error: { code, message, details } }     on failure

import { BrowserWindow, dialog, ipcMain } from 'electron'
import { IPC } from '@shared/ipcChannels.js'
import { resolveAcRoot } from './acFolder.js'
import { AppError } from './appError.js'
import { loadCarModel } from './carModel.js'
import { carPreview } from './carPreview.js'
import { listCars } from './cars.js'
import { Kn5Error } from './kn5/Kn5Error.js'
import { loadSettings, saveSettings } from './settings.js'
import { listSkins, loadSkinTextures, saveSkin } from './skins.js'
import { pickStickerImage } from './stickerImages.js'
import { addMyStickers, listMyStickers, openMyStickersFolder, readMySticker } from './stickerLibrary.js'
import { savePhoto } from './photos.js'

/**
 * Register one handler and wrap it so thrown errors become
 * { ok: false, error } instead of crashing or leaking stack traces.
 * `fn` receives the same (event, ...args) that ipcMain.handle gives.
 */
function handle(channel, fn) {
  ipcMain.handle(channel, async (event, ...args) => {
    try {
      return { ok: true, data: await fn(event, ...args) }
    } catch (err) {
      // AppError/Kn5Error are expected situations with good messages already;
      // anything else is a bug, so log it for whoever is debugging.
      const expected = err instanceof AppError || err instanceof Kn5Error
      if (!expected) console.error(`[ipc] ${channel} failed:`, err)
      return {
        ok: false,
        error: {
          code: err.code || 'UNKNOWN',
          message: err.message || String(err),
          details: err.details || ''
        }
      }
    }
  })
}

/** The saved AC folder, or a clear error if the user hasn't picked one. */
async function requireAcFolder() {
  const { acFolder } = await loadSettings()
  if (!acFolder) throw new AppError('NO_AC_FOLDER', 'Choose your Assetto Corsa folder first.')
  return acFolder
}

export function registerIpcHandlers() {
  handle(IPC.getSettings, async () => {
    const { acFolder = null } = await loadSettings()
    return { acFolder }
  })

  // Returns { acFolder } after a successful pick, or null if the user cancelled.
  handle(IPC.pickAcFolder, async (event) => {
    const { acFolder: current } = await loadSettings()
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), {
      title: 'Choose your Assetto Corsa folder',
      properties: ['openDirectory'],
      defaultPath: current || undefined
    })
    if (result.canceled || result.filePaths.length === 0) return null

    const acFolder = await resolveAcRoot(result.filePaths[0])
    await saveSettings({ acFolder })
    return { acFolder }
  })

  handle(IPC.listCars, async () => listCars(await requireAcFolder()))
  handle(IPC.carPreview, async (_event, { carId }) => carPreview(await requireAcFolder(), carId))

  // Progress updates are pushed to the window with webContents.send while the
  // file is read; the final result comes back as the normal reply.
  handle(IPC.loadCarModel, async (event, { carId, kn5File }) =>
    loadCarModel(await requireAcFolder(), carId, kn5File, (progress) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send(IPC.loadProgress, { carId, kn5File, ...progress })
      }
    })
  )

  handle(IPC.listSkins, async (_event, { carId }) => listSkins(await requireAcFolder(), carId))

  handle(IPC.loadSkin, async (_event, { carId, skinId }) =>
    loadSkinTextures(await requireAcFolder(), carId, skinId)
  )

  handle(IPC.saveSkin, async (_event, { carId, skin }) =>
    saveSkin(await requireAcFolder(), carId, skin)
  )

  handle(IPC.pickImage, async (event) => pickStickerImage(event.sender))

  handle(IPC.listMyStickers, async () => listMyStickers())
  handle(IPC.readMySticker, async (_event, { name }) => readMySticker(name))
  handle(IPC.openMyStickers, async () => openMyStickersFolder())
  handle(IPC.addMyStickers, async (event) => addMyStickers(event.sender))

  handle(IPC.savePhoto, async (event, photo) => savePhoto(event.sender, photo))
}
