// Names of the messages sent between the UI (renderer) and the Node side (main).
//
// Both sides import this one file, so a typo can't make them disagree:
// if the name is wrong here, it's wrong everywhere and fails loudly.

export const IPC = {
  // --- UI asks, main answers (ipcRenderer.invoke <-> ipcMain.handle) ---

  /** Read saved settings (currently just the Assetto Corsa folder). */
  getSettings: 'settings:get',
  /** Open a "choose folder" dialog and save the Assetto Corsa folder. */
  pickAcFolder: 'acFolder:pick',
  /** List the cars in <AC folder>/content/cars. */
  listCars: 'cars:list',
  /** A small picture of a car (from its first skin's preview.jpg), or null. */
  carPreview: 'cars:preview',
  /** Read and parse one car's .kn5 model file. */
  loadCarModel: 'car:loadModel',
  /** List one car's skins (name, number, icon, texture file names). */
  listSkins: 'skins:list',
  /** Read the texture files of one skin. */
  loadSkin: 'skins:load',
  /** Create a new skin folder, or update one made by EDITRace. */
  saveSkin: 'skins:save',
  /** Open a file dialog to choose a sticker picture; returns its bytes. */
  pickImage: 'images:pick',
  /** "My stickers" folder: list it (with thumbnails), read one picture, open it in Explorer, add pictures. */
  listMyStickers: 'library:list',
  readMySticker: 'library:read',
  openMyStickers: 'library:open',
  addMyStickers: 'library:add',
  /** A Save dialog for a photo of the car; returns where it was saved. */
  savePhoto: 'photo:save',

  // --- main tells the UI, no answer expected (webContents.send -> ipcRenderer.on) ---

  /** How much of the .kn5 file has been read so far: { loadedBytes, totalBytes }. */
  loadProgress: 'car:loadProgress'
}
