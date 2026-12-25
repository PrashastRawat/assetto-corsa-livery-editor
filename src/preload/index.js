// PRELOAD script: runs inside the window, before the UI, with a tiny bit of
// extra power. It builds `window.editrace`, the ONLY way the UI can talk to
// the Node side. Each function just forwards a message over IPC and returns
// a Promise of { ok, data } or { ok: false, error }.
//
// Why not give the UI full Node access? A web page with file-system access is
// dangerous if it ever shows untrusted content. This keeps the door small.

import { contextBridge, ipcRenderer } from 'electron'
import { IPC } from '@shared/ipcChannels.js'

contextBridge.exposeInMainWorld('editrace', {
  getSettings: () => ipcRenderer.invoke(IPC.getSettings),
  pickAcFolder: () => ipcRenderer.invoke(IPC.pickAcFolder),
  listCars: () => ipcRenderer.invoke(IPC.listCars),
  /** JPEG bytes of a small picture of the car, or null. */
  carPreview: (carId) => ipcRenderer.invoke(IPC.carPreview, { carId }),
  loadCarModel: (carId, kn5File) => ipcRenderer.invoke(IPC.loadCarModel, { carId, kn5File }),
  listSkins: (carId) => ipcRenderer.invoke(IPC.listSkins, { carId }),
  loadSkin: (carId, skinId) => ipcRenderer.invoke(IPC.loadSkin, { carId, skinId }),
  /** skin = { mode, name, baseSkinId | skinId, textures: [{ name, bytes }], icon, project } */
  saveSkin: (carId, skin) => ipcRenderer.invoke(IPC.saveSkin, { carId, skin }),
  /** Opens a file dialog; resolves to { name, mime, bytes } or null if cancelled. */
  pickImage: () => ipcRenderer.invoke(IPC.pickImage),
  /** "My stickers" folder (Documents\EDITRace\Stickers): see src/main/stickerLibrary.js. */
  listMyStickers: () => ipcRenderer.invoke(IPC.listMyStickers),
  readMySticker: (name) => ipcRenderer.invoke(IPC.readMySticker, { name }),
  openMyStickersFolder: () => ipcRenderer.invoke(IPC.openMyStickers),
  addMyStickers: () => ipcRenderer.invoke(IPC.addMyStickers),
  /** Save dialog for a photo (PNG bytes); resolves to the path, or null if cancelled. */
  savePhoto: (name, bytes) => ipcRenderer.invoke(IPC.savePhoto, { name, bytes }),

  /**
   * Call `callback({ carId, kn5File, loadedBytes, totalBytes })` while a
   * model loads. Returns a function that stops listening (call it on cleanup).
   */
  onLoadProgress: (callback) => {
    const listener = (_event, progress) => callback(progress)
    ipcRenderer.on(IPC.loadProgress, listener)
    return () => ipcRenderer.removeListener(IPC.loadProgress, listener)
  }
})
