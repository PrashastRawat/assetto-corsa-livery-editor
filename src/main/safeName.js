// Checks for names that come from the UI and end up in file paths.
//
// The UI only ever sends plain names ("abarth500", "Skin_00.dds",
// "black_red"), never paths. We rebuild every path ourselves inside the
// Assetto Corsa folder and reject anything that could escape it, such as
// "..\..\Windows" or "C:\something". Never trust paths coming from the UI.

import { basename } from 'node:path'
import { AppError } from './appError.js'

/** Throws BAD_REQUEST unless `name` is a single, plain file or folder name. */
export function assertPlainName(name, what) {
  const ok =
    typeof name === 'string' &&
    name.length > 0 &&
    name.length <= 255 &&
    name !== '.' &&
    name !== '..' &&
    name === basename(name) &&
    !/[\\/:*?"<>|\x00-\x1f]/.test(name) // characters Windows forbids in names
  if (!ok) throw new AppError('BAD_REQUEST', `Invalid ${what}: ${JSON.stringify(name)}`)
}
