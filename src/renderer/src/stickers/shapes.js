// Ready-made shapes for the sticker library: stripes, numbers boards, stars...
//
// Each shape is a tiny vector drawing (SVG), all in WHITE. A sticker's
// "colour" (tint) multiplies its picture, so white becomes exactly the colour
// you pick, and the same shape works in any colour. Vector drawings are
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

// [id, name, width, height, drawing (inside a white <g>)]
const DRAWINGS = [
  ['square', 'Square', 100, 100, '<rect width="100" height="100"/>'],
  ['rounded', 'Rounded square', 100, 100, '<rect width="100" height="100" rx="18"/>'],
  ['circle', 'Circle', 100, 100, '<circle cx="50" cy="50" r="50"/>'],
  ['roundel', 'Roundel', 100, 100, '<path fill-rule="evenodd" d="M50 0a50 50 0 1 0 0.01 0zM50 14a36 36 0 1 1-0.01 0z"/>'],
  ['number-board', 'Number board', 160, 120, '<path fill-rule="evenodd" d="M20 0h120a20 20 0 0 1 20 20v80a20 20 0 0 1-20 20H20a20 20 0 0 1-20-20V20A20 20 0 0 1 20 0zM24 12a12 12 0 0 0-12 12v72a12 12 0 0 0 12 12h112a12 12 0 0 0 12-12V24a12 12 0 0 0-12-12z"/>'],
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
  ['chequered', 'Chequered', 160, 100, chequers(8, 5, 20)],
  ['hazard', 'Hazard stripes', 300, 60, hazard(300, 60, 20)],
  ['petals', 'Blossom', 100, 100, [0, 72, 144, 216, 288].map((a) => `<ellipse cx="50" cy="26" rx="15" ry="24" transform="rotate(${a} 50 50)"/>`).join('')]
]

/**
 * @type {{ id: string, name: string, width: number, height: number, svg: string }[]}
 *   svg: the complete drawing, white, width x height
 */
export const SHAPES = DRAWINGS.map(([id, name, width, height, drawing]) => ({
  id,
  name,
  width,
  height,
  svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><g fill="#fff">${drawing}</g></svg>`
}))

/** A shape as a sticker picture, starting in `color`. */
export function shapeImage(shape, color) {
  return { name: shape.name, mime: 'image/svg+xml', bytes: new TextEncoder().encode(shape.svg), tint: color }
}

/** A data: URL for showing the shape in the library (in `color`, on screen only). */
export function shapePreviewUrl(shape, color) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(shape.svg.replace('fill="#fff"', `fill="${color}"`))}`
}
