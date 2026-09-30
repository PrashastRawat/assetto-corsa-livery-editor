// Loads one car's .kn5 file from disk and parses it.
//
// Security note: the UI only sends a car id ("abarth500") and a file name
// ("abarth500.kn5"), never a full path. We rebuild the path ourselves inside
// the chosen Assetto Corsa folder and reject anything that tries to escape it
// (like "..\..\Windows\something"). Never trust paths coming from the UI.
//
// Big kn5 files (40-300 MB) can take a while to read from a hard drive, so
// we read in chunks and report progress, and we give up early if the user
// has already clicked another car.

import { open } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { carsFolder } from './acFolder.js'
import { AppError } from './appError.js'
import { parseKn5 } from './kn5/parseKn5.js'

const CHUNK_BYTES = 4 * 1024 * 1024 // read 4 MB at a time

// Each load gets a number; starting a new load makes older ones stale.
let latestLoadId = 0

function assertPlainName(name, what) {
  const ok =
    typeof name === 'string' &&
    name.length > 0 &&
    name !== '.' &&
    name !== '..' &&
    name === basename(name) &&
    !/[\\/]/.test(name)
  if (!ok) throw new AppError('BAD_REQUEST', `Invalid ${what}: ${JSON.stringify(name)}`)
}

/**
 * Read a whole file, calling onProgress(loadedBytes, totalBytes) after each
 * chunk and asking isCancelled() whether to stop early.
 */
async function readFileInChunks(path, onProgress, isCancelled) {
  const file = await open(path, 'r')
  try {
    const { size } = await file.stat()
    const bytes = new Uint8Array(size)
    let loaded = 0
    onProgress(0, size)
    while (loaded < size) {
      if (isCancelled()) throw new AppError('CANCELLED', 'Loading was cancelled.')
      const length = Math.min(CHUNK_BYTES, size - loaded)
      const { bytesRead } = await file.read(bytes, loaded, length, loaded)
      if (bytesRead === 0) break // file got shorter while reading
      loaded += bytesRead
      onProgress(loaded, size)
    }
    return bytes.subarray(0, loaded)
  } finally {
    await file.close()
  }
}

/**
 * @param {string} acRoot
 * @param {string} carId
 * @param {string} kn5File
 * @param {(progress: {loadedBytes: number, totalBytes: number}) => void} onProgress
 * @returns {Promise<{carId: string, kn5File: string, fileSizeBytes: number,
 *   parseMs: number, model: import('@shared/kn5Model.js').Kn5Model}>}
 */
export async function loadCarModel(acRoot, carId, kn5File, onProgress = () => {}) {
  assertPlainName(carId, 'car id')
  assertPlainName(kn5File, 'model file name')
  if (!kn5File.toLowerCase().endsWith('.kn5')) {
    throw new AppError('BAD_REQUEST', `Not a .kn5 file: ${kn5File}`)
  }

  const loadId = ++latestLoadId
  const path = join(carsFolder(acRoot), carId, kn5File)

  let bytes
  try {
    bytes = await readFileInChunks(
      path,
      (loadedBytes, totalBytes) => onProgress({ loadedBytes, totalBytes }),
      () => loadId !== latestLoadId
    )
  } catch (err) {
    if (err instanceof AppError) throw err
    const reason = err.code === 'ENOENT' ? 'the file does not exist' : err.message
    throw new AppError('FILE_UNREADABLE', `Couldn't open ${carId}\\${kn5File}: ${reason}`)
  }

  const started = performance.now()
  const model = parseKn5(bytes) // throws Kn5Error with a clear message if it can't
  const parseMs = Math.round(performance.now() - started)

  return { carId, kn5File, fileSizeBytes: bytes.length, parseMs, model }
}
