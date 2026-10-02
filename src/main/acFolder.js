// Everything about "where is Assetto Corsa installed?".

import { stat } from 'node:fs/promises'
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
