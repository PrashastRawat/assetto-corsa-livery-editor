// Assetto Corsa's own JSON files (ui_car.json etc.) are often NOT valid JSON:
// Kunos writes real line breaks and tabs inside text, and some mods leave
// trailing commas. JSON.parse rejects those, so we repair them first.

/**
 * Escape raw control characters (newline, tab, ...) that appear INSIDE
 * strings. We walk the text one character at a time and remember whether we
 * are inside a "string" so we don't touch the whitespace between values.
 */
function escapeControlCharsInStrings(text) {
  let out = ''
  let inString = false
  let escaped = false
  for (const ch of text) {
    if (inString) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      else if (ch === '\n') { out += '\\n'; continue }
      else if (ch === '\r') { out += '\\r'; continue }
      else if (ch === '\t') { out += '\\t'; continue }
      else if (ch < ' ') continue // other invisible control chars: drop
    } else if (ch === '"') {
      inString = true
    }
    out += ch
  }
  return out
}

/** Parse "almost JSON". Throws if it still can't be understood. */
export function parseLooseJson(text) {
  const clean = text.replace(/^﻿/, '') // strip byte-order mark
  try {
    return JSON.parse(clean)
  } catch {
    const repaired = escapeControlCharsInStrings(clean).replace(/,(\s*[}\]])/g, '$1')
    return JSON.parse(repaired)
  }
}
