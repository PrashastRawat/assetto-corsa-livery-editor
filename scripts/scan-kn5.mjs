// Developer tool: parse EVERY car's main .kn5 in an Assetto Corsa install and
// report which ones load, which fail and why. Great for testing the parser
// against hundreds of real files instead of one or two.
//
// Usage:
//   npm run scan-kn5 -- "D:\SteamLibrary\steamapps\common\assettocorsa"
//   npm run scan-kn5            (uses the folder saved by the app)
//   npm run scan-kn5 -- <folder> --all    (every .kn5, not just the main model)

import { readdir, readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseKn5 } from '../src/main/kn5/parseKn5.js'

async function savedAcFolder() {
  const appData = process.env.APPDATA || join(homedir(), '.config')
  try {
    return JSON.parse(await readFile(join(appData, 'editrace', 'settings.json'), 'utf8')).acFolder
  } catch {
    return undefined
  }
}

async function kn5FilesOf(carDir, all) {
  const entries = await readdir(carDir, { withFileTypes: true })
  const files = []
  for (const e of entries) {
    if (!e.isFile() || !e.name.toLowerCase().endsWith('.kn5')) continue
    files.push({ name: e.name, size: (await stat(join(carDir, e.name))).size })
  }
  if (all) return files
  // Same rule as the app: biggest non-collider file = the main model.
  const main = files
    .filter((f) => f.name.toLowerCase() !== 'collider.kn5')
    .sort((a, b) => b.size - a.size)[0]
  return main ? [main] : []
}

function countNodes(node, stats) {
  stats.nodes++
  if (node.mesh) {
    stats.meshes++
    stats.vertices += node.mesh.positions.length / 3
    stats.triangles += node.mesh.indices.length / 3
  }
  node.children.forEach((c) => countNodes(c, stats))
}

const args = process.argv.slice(2)
const all = args.includes('--all')
const acFolder = args.find((a) => !a.startsWith('--')) || (await savedAcFolder())
if (!acFolder) {
  console.error('Pass the Assetto Corsa folder, or choose it in the app first.')
  process.exit(1)
}

const carsDir = join(acFolder, 'content', 'cars')
const carIds = (await readdir(carsDir, { withFileTypes: true }))
  .filter((e) => e.isDirectory())
  .map((e) => e.name)

const failures = []
const warnings = []
const formats = {}
let ok = 0
let totalMs = 0
let totalBytes = 0
let slowest = { ms: 0 }

for (const [n, id] of carIds.entries()) {
  // Progress on one line (\r = back to line start). The first read of a big
  // file from a hard drive can take a while, so show that we're alive.
  process.stderr.write(`\rScanning car ${n + 1}/${carIds.length}: ${id.padEnd(50).slice(0, 50)}`)
  for (const file of await kn5FilesOf(join(carsDir, id), all)) {
    const path = join(carsDir, id, file.name)
    const bytes = await readFile(path)
    const start = performance.now()
    try {
      const model = parseKn5(bytes)
      const ms = performance.now() - start
      totalMs += ms
      totalBytes += bytes.length
      if (ms > slowest.ms) slowest = { ms, file: `${id}/${file.name}`, mb: bytes.length / 1e6 }
      const stats = { nodes: 0, meshes: 0, vertices: 0, triangles: 0 }
      countNodes(model.root, stats)
      model.textures.forEach((t) => (formats[t.format] = (formats[t.format] || 0) + 1))
      model.warnings.forEach((w) => warnings.push(`${id}/${file.name}: ${w}`))
      ok++
    } catch (err) {
      failures.push({ file: `${id}/${file.name}`, code: err.code, message: err.message, details: err.details })
    }
  }
}

console.log(`\nParsed OK: ${ok}   Failed: ${failures.length}`)
console.log(`Total ${(totalBytes / 1e6).toFixed(0)} MB in ${(totalMs / 1000).toFixed(1)} s`)
console.log(`Slowest: ${slowest.file} (${slowest.mb?.toFixed(1)} MB) in ${slowest.ms.toFixed(0)} ms`)
console.log('Embedded texture formats:', formats)
if (warnings.length) console.log(`\nWarnings (${warnings.length}):\n  ` + warnings.slice(0, 20).join('\n  '))
if (failures.length) {
  const byCode = {}
  for (const f of failures) byCode[f.code] = (byCode[f.code] || 0) + 1
  console.log('\nFailures by reason:', byCode)
  console.log('\nFailures:')
  for (const f of failures) console.log(`  ${f.file}\n    ${f.code}: ${f.details || f.message}`)
}
