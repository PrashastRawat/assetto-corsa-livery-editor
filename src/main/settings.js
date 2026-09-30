// Remembers the user's choices between app launches (for now: the Assetto
// Corsa folder). Stored as a small JSON file in Electron's per-user data
// folder, e.g. C:\Users\<you>\AppData\Roaming\editrace\settings.json

import { app } from 'electron'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'

function settingsPath() {
  return join(app.getPath('userData'), 'settings.json')
}

/** Returns the saved settings object, or {} if nothing was saved yet. */
export async function loadSettings() {
  try {
    return JSON.parse(await readFile(settingsPath(), 'utf8'))
  } catch {
    return {} // first launch, or the file is unreadable: start fresh
  }
}

/** Merges `changes` into the saved settings and writes them to disk. */
export async function saveSettings(changes) {
  const next = { ...(await loadSettings()), ...changes }
  await mkdir(dirname(settingsPath()), { recursive: true })
  await writeFile(settingsPath(), JSON.stringify(next, null, 2), 'utf8')
  return next
}
