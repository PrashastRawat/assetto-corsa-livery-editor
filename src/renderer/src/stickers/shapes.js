// Ready-made shapes for the sticker library: stripes, numbers boards, stars...
//
// Each shape is a tiny vector drawing (SVG). It's drawn in the colours you
// choose, and remembers them (its "spec"), so the sticker can be recoloured
// later. Every shape has a SECOND colour too: a background part for shapes
// that have one (the inside of a number board or roundel, the other squares
// of a chequered flag), an outline for all others. Vector drawings are
// redrawn sharp at any size (stickerTexture.js draws SVGs at 2048 pixels).
//
// Every shape here was drawn for EDITRace (no logos, no copyrighted art).

/** A 5-pointed star, a "manga burst"... : points around a centre. */
function starPoints(cx, cy, spikes, outer, inner, turn = -90) {
  const points = []
  for (let i = 0; i < spikes * 2; i++) {
    const radius = i % 2 === 0 ? outer : inner
    const angle = ((turn + (i * 180) / spikes) * Math.PI) / 180
    points.push(`${(cx + radius * Math.cos(angle)).toFixed(1)},${(cy + radius * Math.sin(angle)).toFixed(1)}`)
  }
  return points.join(' ')
}

/** The squares of a chequered flag: `cols` x `rows`, every other one filled. */
function chequers(cols, rows, size) {
  const squares = []
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if ((x + y) % 2 === 0) squares.push(`<rect x="${x * size}" y="${y * size}" width="${size}" height="${size}"/>`)
    }
  }
  return squares.join('')
}

/** Diagonal hazard stripes inside a w x h band. */
function hazard(w, h, step) {
  const bars = []
  for (let x = -h; x < w; x += step * 2) bars.push(`<polygon points="${x},${h} ${x + h},0 ${x + h + step},0 ${x + step},${h}"/>`)
  return `<clipPath id="band"><rect width="${w}" height="${h}"/></clipPath><g clip-path="url(#band)">${bars.join('')}</g>`
}

// [id, name, width, height, drawing, background (optional: the second colour's part)]
const DRAWINGS = [
  ['square', 'Square', 100, 100, '<rect width="100" height="100"/>'],
  ['rounded', 'Rounded square', 100, 100, '<rect width="100" height="100" rx="18"/>'],
  ['circle', 'Circle', 100, 100, '<circle cx="50" cy="50" r="50"/>'],
  ['roundel', 'Roundel', 100, 100, '<path fill-rule="evenodd" d="M50 0a50 50 0 1 0 0.01 0zM50 14a36 36 0 1 1-0.01 0z"/>', '<circle cx="50" cy="50" r="37"/>'],
  ['number-board', 'Number board', 160, 120, '<path fill-rule="evenodd" d="M20 0h120a20 20 0 0 1 20 20v80a20 20 0 0 1-20 20H20a20 20 0 0 1-20-20V20A20 20 0 0 1 20 0zM24 12a12 12 0 0 0-12 12v72a12 12 0 0 0 12 12h112a12 12 0 0 0 12-12V24a12 12 0 0 0-12-12z"/>', '<rect x="11" y="11" width="138" height="98" rx="13"/>'],
  ['triangle', 'Triangle', 100, 90, '<polygon points="50,0 100,90 0,90"/>'],
  ['diamond', 'Diamond', 100, 100, '<polygon points="50,0 100,50 50,100 0,50"/>'],
  ['hexagon', 'Hexagon', 100, 88, '<polygon points="25,0 75,0 100,44 75,88 25,88 0,44"/>'],
  ['star', 'Star', 100, 96, `<polygon points="${starPoints(50, 52, 5, 50, 20)}"/>`],
  ['burst', 'Burst', 100, 100, `<polygon points="${starPoints(50, 50, 14, 50, 33)}"/>`],
  ['chevron', 'Chevron', 80, 100, '<polygon points="0,0 40,0 80,50 40,100 0,100 40,50"/>'],
  ['arrow', 'Arrow', 160, 100, '<polygon points="0,30 100,30 100,0 160,50 100,100 100,70 0,70"/>'],
  ['stripe', 'Stripe', 400, 60, '<rect width="400" height="60"/>'],
  ['twin-stripes', 'Racing stripes', 100, 300, '<rect width="40" height="300"/><rect x="60" width="40" height="300"/>'],
  ['speed-lines', 'Speed lines', 300, 100, '<rect x="60" y="0" width="240" height="20" rx="10"/><rect x="0" y="40" width="300" height="20" rx="10"/><rect x="120" y="80" width="180" height="20" rx="10"/>'],
  ['bolt', 'Lightning bolt', 70, 120, '<polygon points="40,0 0,70 32,70 22,120 70,46 38,46 52,0"/>'],
  ['flames', 'Flames', 300, 120, '<path d="M0 120C30 100 48 70 40 30C66 58 78 80 88 100C96 62 118 34 150 8C140 52 158 84 176 100C186 74 206 58 236 52C226 82 250 104 300 120Z"/>'],
  ['chequered', 'Chequered', 160, 100, chequers(8, 5, 20), '<rect width="160" height="100"/>'],
  ['hazard', 'Hazard stripes', 300, 60, hazard(300, 60, 20), '<rect width="300" height="60"/>'],
  ['petals', 'Blossom', 100, 100, [0, 72, 144, 216, 288].map((a) => `<ellipse cx="50" cy="26" rx="15" ry="24" transform="rotate(${a} 50 50)"/>`).join('')]
]

/**
 * @type {{ id: string, name: string, width: number, height: number, drawing: string,
 *   background: string|null, secondLabel: string, svg: string }[]}
 *   secondLabel: what the second colour is ("Background" or "Outline");
 *   svg: the shape in white, one colour (used for tests and old stickers)
 */
export const SHAPES = DRAWINGS.map(([id, name, width, height, drawing, background = null]) => ({
  id,
  name,
  width,
  height,
  drawing,
  background,
  secondLabel: background ? 'Background' : 'Outline',
  svg: svgDocument(width, height, `<g fill="#fff">${drawing}</g>`)
}))

const BY_ID = new Map(SHAPES.map((shape) => [shape.id, shape]))
export const shapeById = (id) => BY_ID.get(id) ?? null

function svgDocument(width, height, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`
}

/**
 * The shape drawn in `color`, with `color2` (or null for none) as its
 * background part or outline. An outline grows the picture a little on
 * every side, so it isn't cut off at the edges.
 */
export function shapeSvg(shape, { color = '#ffffff', color2 = null } = {}) {
  if (!color2) return svgDocument(shape.width, shape.height, `<g fill="${color}">${shape.drawing}</g>`)
  if (shape.background) {
    return svgDocument(shape.width, shape.height, `<g fill="${color2}">${shape.background}</g><g fill="${color}">${shape.drawing}</g>`)
  }
  // The stroke is twice as wide as the visible outline; paint-order puts it
  // under the fill, so only its outer half shows.
  const line = Math.round(Math.min(shape.width, shape.height) * 0.07 * 10) / 10
  return svgDocument(
    shape.width + line * 2,
    shape.height + line * 2,
    `<g transform="translate(${line} ${line})" fill="${color}" stroke="${color2}" stroke-width="${line * 2}" stroke-linejoin="round" paint-order="stroke">${shape.drawing}</g>`
  )
}

/** A shape as a sticker picture, remembering its colours so they can be changed later. */
export function shapeImage(shape, { color, color2 = null }) {
  return {
    name: shape.name,
    mime: 'image/svg+xml',
    bytes: new TextEncoder().encode(shapeSvg(shape, { color, color2 })),
    shape: { id: shape.id, color, color2 }
  }
}

/** A data: URL to show the shape in the library. */
export function shapePreviewUrl(shape, colors) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(shapeSvg(shape, colors))}`
}

/** A sane shape spec from anything (a saved project file can contain anything), or null. */
export function cleanShapeSpec(spec) {
  if (!shapeById(spec?.id)) return null
  const color = (value) => (/^#[0-9a-f]{6}$/i.test(value ?? '') ? value : null)
  return { id: spec.id, color: color(spec.color) ?? '#ffffff', color2: color(spec.color2) }
}
