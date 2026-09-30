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
  /** Read and parse one car's .kn5 model file. */
  loadCarModel: 'car:loadModel',

  // --- main tells the UI, no answer expected (webContents.send -> ipcRenderer.on) ---

  /** How much of the .kn5 file has been read so far: { loadedBytes, totalBytes }. */
  loadProgress: 'car:loadProgress'
}
