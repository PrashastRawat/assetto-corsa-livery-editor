// Listing a folder when some of its entries may be junctions or links.
//
// A common way to move cars to another drive is a "junction" (mklink /J):
// a folder that Windows redirects to a folder somewhere else. The game
// follows it like a real folder, but Node lists it as a link, not as a
// folder, so a plain isDirectory() check would hide those cars. These
// helpers follow links, and tell apart a link whose target can't be reached
// (for example a car on an external drive that isn't plugged in).

import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * What an entry from readdir(..., { withFileTypes: true }) really is,
 * following links: 'folder', 'file', 'missing' (a link whose target can't
 * be reached) or 'other'.
 */
export async function entryKind(dir, entry) {
  if (entry.isDirectory()) return 'folder'
  if (entry.isFile()) return 'file'
  if (!entry.isSymbolicLink()) return 'other'
  try {
    const target = await stat(join(dir, entry.name)) // stat follows the link
    return target.isDirectory() ? 'folder' : target.isFile() ? 'file' : 'other'
  } catch {
    return 'missing'
  }
}

/** The entries of `dir`, links followed: [{ name, kind }] (kind as in entryKind). */
export async function listFolder(dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  return Promise.all(entries.map(async (entry) => ({ name: entry.name, kind: await entryKind(dir, entry) })))
}
