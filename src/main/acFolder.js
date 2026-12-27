// Everything about "where is Assetto Corsa installed?".

import { lstat, stat } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { AppError } from './appError.js'

async function isDirectory(path) {
  try {
    return (await stat(path)).isDirectory()
  } catch {
    return false
  }
}

/**
 * Given the folder the user picked, return the Assetto Corsa root folder
 * (the one that contains content/cars), or throw a clear error.
 *
 * Being forgiving here saves frustration: if someone picks
 * ".../assettocorsa/content" or ".../assettocorsa/content/cars" by mistake,
 * we walk up to the real root instead of failing.
 */
export async function resolveAcRoot(pickedFolder) {
  // resolve() also turns forward slashes into Windows-style backslashes.
  let candidate = resolve(pickedFolder)
  if (basename(candidate).toLowerCase() === 'cars') candidate = dirname(candidate)
  if (basename(candidate).toLowerCase() === 'content') candidate = dirname(candidate)

  if (await isDirectory(join(candidate, 'content', 'cars'))) return candidate

  const missing = await missingCarsError(candidate)
  if (missing) throw missing
  throw new AppError(
    'NOT_AC_FOLDER',
    `"${pickedFolder}" doesn't look like an Assetto Corsa folder: there is no content\\cars folder inside it. ` +
      'Pick the folder named "assettocorsa" (Steam: steamapps\\common\\assettocorsa).'
  )
}

/** Path of the folder that holds one sub-folder per car. */
export function carsFolder(acRoot) {
  return join(acRoot, 'content', 'cars')
}

/**
 * Why the cars folder can't be opened, as an AppError with a clear message,
 * or null if it's none of these:
 *   CARS_DRIVE_MISSING  content\cars is a junction (or link) to a folder that
 *                       can't be reached, e.g. on a drive that isn't connected
 *   AC_FOLDER_MISSING   the whole Assetto Corsa folder is gone (moved, or on
 *                       a drive that isn't connected)
 */
export async function missingCarsError(acRoot) {
  const cars = carsFolder(acRoot)
  if (await isDirectory(cars)) return null
  const isLink = await lstat(cars).then((s) => s.isSymbolicLink(), () => false)
  if (isLink) {
    return new AppError(
      'CARS_DRIVE_MISSING',
      `The cars folder "${cars}" links to a folder that can't be reached, probably on a drive that isn't connected. ` +
        'Connect that drive, then click Try again.'
    )
  }
  if (!(await isDirectory(acRoot))) {
    return new AppError(
      'AC_FOLDER_MISSING',
      `The Assetto Corsa folder "${acRoot}" can't be found. If it's on a drive that isn't connected, connect it and ` +
        'click Try again. If the game was moved, click Game folder… and choose its new folder.'
    )
  }
  return null
}
