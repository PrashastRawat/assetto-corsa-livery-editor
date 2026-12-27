// Developer tool: makes sure every file in the project is explained on the
// explanation site (explanation/files.html), and that the site doesn't
// describe files that no longer exist.
//
// Usage: npm run check-explanation
//
// "Every file" = what git would track: `git ls-files` lists tracked files,
// plus new ones not ignored by .gitignore (so node_modules/ and out/ are skipped).

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')

const projectFiles = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
  cwd: root,
  encoding: 'utf8'
})
  .split('\n')
  .map((f) => f.trim())
  .filter((f) => f && existsSync(join(root, f))) // git lists a deleted file until that's committed

// Every file card on the page is <article class="file" ... data-path="src/main/index.js">.
// Matching only <article> tags skips examples of the attribute in the text.
// A path ending in "/" is one card for everything in that folder (pictures).
const html = readFileSync(join(root, 'explanation', 'files.html'), 'utf8')
const explained = new Set([...html.matchAll(/<article\b[^>]*\bdata-path="([^"]+)"/g)].map((m) => m[1]))

const covers = (card, file) => (card.endsWith('/') ? file.startsWith(card) : file === card)

const missing = projectFiles.filter((f) => ![...explained].some((card) => covers(card, f)))
const outdated = [...explained].filter((card) => !projectFiles.some((f) => covers(card, f)))

console.log(`${projectFiles.length} project files, ${explained.size} cards.`)
if (missing.length) console.log('\nNot explained yet:\n  ' + missing.join('\n  '))
if (outdated.length) console.log('\nExplained but no longer in the project:\n  ' + outdated.join('\n  '))

if (missing.length || outdated.length) {
  process.exitCode = 1
} else {
  console.log('Every file is explained. ✓')
}
