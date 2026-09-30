// Build configuration for electron-vite.
//
// An Electron app is really three programs, so this file has three sections:
//   main     -> src/main      (Node.js side: files, dialogs, kn5 parsing)
//   preload  -> src/preload   (the small, safe bridge between the two)
//   renderer -> src/renderer  (the React UI that runs in the window)
//
// `@shared` is an alias so any of the three can write
//   import { IPC } from '@shared/ipcChannels.js'
// instead of long relative paths like '../../../shared/ipcChannels.js'.

import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const alias = { '@shared': resolve('src/shared') }

export default defineConfig({
  main: {
    resolve: { alias }
  },
  preload: {
    resolve: { alias }
  },
  renderer: {
    resolve: { alias },
    plugins: [react(), tailwindcss()]
  }
})
