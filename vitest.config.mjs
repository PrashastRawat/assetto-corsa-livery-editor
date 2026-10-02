// Settings for the test runner (Vitest, `npm test`).
//
// The only thing it needs: the same `@shared` shortcut electron.vite.config.mjs
// defines, so tests can import renderer files that use it.

import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: { '@shared': resolve('src/shared') }
  }
})
