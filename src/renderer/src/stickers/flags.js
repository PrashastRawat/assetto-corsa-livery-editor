// Country flags for the sticker library, from the "flag-icons" package
// (MIT licence: free to use; its notice is in THIRD-PARTY-NOTICES.md).
//
// The 271 drawings are vector files (SVG) inside node_modules. Vite's
// import.meta.glob collects them when the app is built; `?raw` means "give
// me the file's text". This whole module is loaded only when the Flags tab
// is opened (StickerLibrary.jsx imports it with import()), so the app
// doesn't carry 2 MB of flags at startup.

import countries from 'flag-icons/country.json'

const files = import.meta.glob('../../../../node_modules/flag-icons/flags/4x3/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true
})
// The drawings only say viewBox="0 0 640 480"; an explicit size makes every
// browser load them at that size (4 x 3), like the shapes.
const svgOf = (code) => {
  const svg = files[`../../../../node_modules/flag-icons/flags/4x3/${code}.svg`]
  return svg && (/<svg[^>]*\swidth=/.test(svg) ? svg : svg.replace('<svg ', '<svg width="640" height="480" '))
}

/** Every flag we have a drawing for, sorted by name: { code, name, previewUrl } */
export const FLAGS = countries
  .filter((country) => svgOf(country.code))
  .map((country) => ({
    code: country.code,
    name: country.name,
    previewUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgOf(country.code))}`
  }))
  .sort((a, b) => a.name.localeCompare(b.name))

/** A flag as a sticker picture (its own colours, so no recolour). */
export function flagImage(flag) {
  return { name: `${flag.name} flag`, mime: 'image/svg+xml', bytes: new TextEncoder().encode(svgOf(flag.code)) }
}
