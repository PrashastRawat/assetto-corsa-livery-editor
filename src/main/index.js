// Entry point of the MAIN process (the Node.js side of Electron).
//
// It runs first when the app starts. Its jobs:
//   1. create the app window,
//   2. register the IPC handlers the UI will call (see ipc.js).
// The UI itself lives in src/renderer and is loaded INTO the window.

import { app, BrowserWindow, dialog, shell } from 'electron'
import { join } from 'node:path'
import { registerIpcHandlers } from './ipc.js'

function createWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    show: false, // shown in 'ready-to-show' below, avoids a white flash
    backgroundColor: '#0b0d12',
    title: 'EDITRace',
    autoHideMenuBar: true,
    webPreferences: {
      // The preload script is the only bridge between UI and Node.
      preload: join(__dirname, '../preload/index.js'),
      // Security: the UI gets NO direct access to Node.js or the file system.
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  win.once('ready-to-show', () => win.show())

  // Never open new windows inside the app; send http(s) links to the browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) shell.openExternal(url)
    return { action: 'deny' }
  })

  // Never let the window itself navigate away from our page. A web page
  // loaded here would get window.editrace too, so the answer is always no.
  win.webContents.on('will-navigate', (event, url) => {
    if (url !== win.webContents.getURL()) event.preventDefault()
  })

  // Closing with unsaved livery changes: ask first. The page reports its
  // state through window.editraceHasUnsavedChanges (set in App.jsx).
  let closeConfirmed = false
  win.on('close', (event) => {
    if (closeConfirmed) return
    event.preventDefault() // stop now; decide after asking the page
    win.webContents
      .executeJavaScript('Boolean(window.editraceHasUnsavedChanges && window.editraceHasUnsavedChanges())')
      .catch(() => false)
      .then((unsaved) => {
        if (unsaved) {
          const choice = dialog.showMessageBoxSync(win, {
            type: 'warning',
            title: 'Unsaved changes',
            message: 'Your livery has unsaved changes.',
            detail: 'If you quit now, everything since your last save is lost.',
            buttons: ['Keep editing', 'Quit without saving'],
            defaultId: 0,
            cancelId: 0
          })
          if (choice === 0) return
        }
        closeConfirmed = true
        win.close()
      })
  })

  // In development (`npm run dev`) electron-vite runs a dev server with live
  // reload and tells us its URL. In a built app we load the HTML file instead.
  if (process.env.ELECTRON_RENDERER_URL) {
    win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  registerIpcHandlers()
  createWindow()

  // macOS: re-create a window when the dock icon is clicked.
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Quit when the window is closed (except on macOS, where apps stay open).
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
