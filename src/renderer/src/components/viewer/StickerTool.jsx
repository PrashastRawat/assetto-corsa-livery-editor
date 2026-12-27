// Mouse handling for stickers in the 3D view (lives inside the <Canvas>).
//
//   placing a sticker   click on the paint -> the sticker is created there
//   on a sticker        left-drag moves it over the surface (dragging its
//                       mirrored twin moves the original, mirrored back)
//   its corner dots     drag to resize; the dot above it: drag to turn
//   a click next to it  unselects it (a drag there turns the car, as always)
//   cutting             drag to draw the line on the car, or click corner by corner
//   Shift + wheel       resize the selected sticker
//   Alt + wheel         rotate the selected sticker
//   picking a colour    click anywhere on the car: its exact colour (colorPick.js)
//   anywhere else       the camera orbits as usual
//
// How we find what's under the mouse: a "raycaster" shoots an invisible ray
// from the camera through the mouse position and reports the first paint
// triangle it hits, with the point and the surface direction (normal).
//
// To win over the camera controls, we listen in the "capture" phase on the
// canvas's parent element. Capture runs from the outside in, so we see the
// event before the canvas does, and stopPropagation() keeps it from the
// orbit controls when the event is ours.

import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { carMeshes, isShown } from '../../three/buildCarObject.js'
import { readColorAt } from '../../three/colorPick.js'
import { decalBasis, isOnDecal, mirrorDecal, rotationFor, visiblePart } from '../../three/decalMath.js'
import { disposeOverlay, overlayDots, overlayLine, setDots, setLine } from '../../three/editorLines.js'
import { liveryMeshes } from '../../three/liveryCompositor.js'
import { aroundPiece, outlineOnSurface, slideOnSurface, speedUpRays } from '../../three/stickerPlacement.js'

const mirrorPoint = (p) => ({ x: -p.x, y: p.y, z: p.z })
const CLICK = 4 // pixels: a mouse that moved less than this was a click, not a drag
const GRAB = 13 // pixels: how close to a dot counts as on it
const TURN_DOT = 4 // the handles are the four corners, then the turning dot
const wrapDegrees = (degrees) => ((((degrees + 180) % 360) + 360) % 360) - 180

/** The middle of the part of a sticker you see, car space. */
function pieceCenter(decal) {
  const { center, r, u } = decalBasis(decal)
  const { dx, dy } = visiblePart(decal)
  return center.addScaledVector(r, dx).addScaledVector(u, dy)
}

/** The dots around the selected sticker, car space: its four corners, and one above it. */
function handlesOf(decal, edge) {
  const { u } = decalBasis(decal)
  const { top, bottom } = visiblePart(decal)
  const perSide = edge.length / 4
  const above = edge[Math.floor(perSide * 2.5)].clone().addScaledVector(u, 0.06 + 0.12 * (top - bottom))
  return [...[0, 1, 2, 3].map((i) => edge[i * perSide]), above]
}

export default function StickerTool({ built, decals, bodyIds, noStickerIds, selectedId, placing, brush, onDab, colorPick, cutting, pictureAt, onCutLine, onPlace, onSelect, onMove, onTransform }) {
  const gl = useThree((state) => state.gl)
  const camera = useThree((state) => state.camera)
  const scene = useThree((state) => state.scene)
  const invalidate = useThree((state) => state.invalidate)

  // Only visible parts that can carry stickers can be hit: the paint, and
  // other parts sharing its texture (like carbon panels), never wheels.
  const bodyKey = bodyIds.join(',')
  const bodyMeshes = useMemo(
    () => {
      const meshes = liveryMeshes(built, bodyIds, noStickerIds).filter(isShown)
      speedUpRays(meshes)
      return meshes
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [built, bodyKey, noStickerIds]
  )

  // For colour picking, every visible part of the car can be clicked.
  const allMeshes = useMemo(() => carMeshes(built.object).filter(isShown), [built])

  // Event listeners are added once; they read the newest props from here.
  const latest = useRef({})
  latest.current = { decals, selectedId, placing, brush, onDab, colorPick, cutting, pictureAt, onCutLine, onPlace, onSelect, onMove, onTransform }
  // The dots of the selected sticker (car space), on the side of the car that faces you: { twin, spots }.
  const handles = useRef(null)

  // Everything drawn over the car while editing.
  const overlays = useMemo(() => {
    const group = new THREE.Group()
    group.userData.editorOnly = true // not in photos (three/photo.js)
    const parts = { outline: overlayLine(), twin: overlayLine(), stem: overlayLine(), dots: overlayDots(15), cut: overlayLine(), cutStart: overlayDots(13) }
    group.add(...Object.values(parts))
    return { group, ...parts }
  }, [])

  useEffect(() => {
    const canvas = gl.domElement
    const target = canvas.parentElement
    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    let drag = null // { id, twin, screenAngle, offset, event, frame } while dragging a sticker
    let handle = null // { dot, twin, start, center, from, step, event, frame } while dragging one of its dots
    let press = null // { x, y } where the mouse went down next to every sticker
    let line = null // { cutting, points, spots, last, fresh, drawing } the cut being drawn
    let stroke = null // { id, last, pending } while painting with the brush
    let flushing = 0
    // Dabs are handed over at most once per screen frame: each hand-over
    // repaints the livery, so doing it per dab made painting lag.
    function flushDabs() {
      if (flushing) return
      flushing = requestAnimationFrame(() => {
        flushing = 0
        if (!stroke || stroke.pending.length === 0) return
        latest.current.onDab(stroke.pending, stroke.id)
        stroke.pending = []
      })
    }

    /** The screen's "up" direction, in car space. */
    function screenUp() {
      return new THREE.Vector3(0, 1, 0)
        .applyQuaternion(camera.quaternion)
        .transformDirection(built.object.matrixWorld.clone().invert())
    }

    /** Screen-up laid flat onto a surface with normal n. */
    function flatScreenUp(n) {
      const up = screenUp()
      return up.addScaledVector(n, -up.dot(n)).normalize()
    }

    /**
     * How much the sticker is turned compared with "upright on screen"
     * (radians, around its normal). Kept constant while dragging, so the
     * sticker looks the same on screen wherever you slide it.
     */
    function screenAngleOf(decal) {
      const { n, u } = decalBasis(decal)
      const s = flatScreenUp(n)
      return Math.atan2(n.clone().cross(s).dot(u), s.dot(u))
    }

    /** Where a car-space point is on the screen, in pixels like event.clientX/Y. */
    function onScreen(point) {
      const rect = canvas.getBoundingClientRect()
      const p = new THREE.Vector3(point.x, point.y, point.z).applyMatrix4(built.object.matrixWorld).project(camera)
      return { x: rect.left + ((p.x + 1) / 2) * rect.width, y: rect.top + ((1 - p.y) / 2) * rect.height }
    }
    const pixelsBetween = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
    const mouse = (event) => ({ x: event.clientX, y: event.clientY })

    /** What paint is at this spot on the screen? Point and normal in CAR space. */
    function hitPaint({ x, y }) {
      const rect = canvas.getBoundingClientRect()
      pointer.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1)
      raycaster.setFromCamera(pointer, camera)
      const hit = raycaster.intersectObjects(bodyMeshes, false)[0]
      if (!hit) return null
      // The smooth surface direction at this exact point (blended from the
      // triangle's corners), not the flat triangle's: steadier on curves.
      const normal = (hit.normal ?? hit.face.normal).clone().transformDirection(hit.object.matrixWorld)
      if (normal.dot(raycaster.ray.direction) > 0) normal.negate() // always face the viewer
      const toCar = built.object.matrixWorld.clone().invert()
      return {
        point: hit.point.clone().applyMatrix4(toCar),
        normal: normal.transformDirection(toCar),
        hit
      }
    }

    /** The dot under the mouse, or -1. On a small sticker its middle wins, so you can still move it. */
    function dotAt(event) {
      const { selectedId, decals, placing, brush, colorPick, cutting } = latest.current
      const selected = decals.find((d) => d.id === selectedId)
      if (!handles.current || !selected || placing || brush || colorPick || cutting) return -1
      const { twin, spots } = handles.current
      const toMiddle = pixelsBetween(onScreen(pieceCenter(twin ? mirrorDecal(selected) : selected)), mouse(event))
      const away = spots.map((spot) => pixelsBetween(onScreen(spot), mouse(event)))
      const nearest = Math.min(...away)
      return nearest < GRAB && nearest < toMiddle ? away.indexOf(nearest) : -1
    }

    /** The topmost sticker (or mirrored twin) at a car-space point; `selectedFirst`: even if it's under another. */
    function stickerAt(point, selectedFirst = true) {
      const { decals, selectedId } = latest.current
      const ordered = [...decals].reverse() // last drawn = on top
      if (selectedFirst) ordered.sort((a, b) => (b.id === selectedId) - (a.id === selectedId))
      for (const decal of ordered) {
        if (decal.hidden || decal.brush) continue // hidden layers and brush paint can't be clicked
        if (isOnDecal(decal, point)) return { id: decal.id, twin: false }
        if (decal.mirror && isOnDecal(mirrorDecal(decal), point)) return { id: decal.id, twin: true }
      }
      return null
    }

    // -- cutting: a line drawn on the car ------------------------------------

    /** Add a spot to the cut, if there's paint under the mouse. */
    function addToLine(event) {
      const found = hitPaint(mouse(event))
      const { decals, selectedId, pictureAt } = latest.current
      const decal = decals.find((d) => d.id === selectedId)
      if (!found || !decal) return
      // On the mirrored side you cut the twin; it's the same picture.
      const twin = decal.mirror ? mirrorDecal(decal) : null
      const near = twin && pieceCenter(twin).distanceTo(found.point) < pieceCenter(decal).distanceTo(found.point) ? twin : decal
      line.points.push(pictureAt(near, found.point, found.hit))
      line.spots.push(found.point.addScaledVector(found.normal, 0.004))
      line.last = mouse(event)
      showLine(false)
    }

    function showLine(closed) {
      setLine(overlays.cut, line?.spots, closed)
      setDots(overlays.cutStart, closed || !line ? null : line.spots.slice(0, 1))
      invalidate()
    }

    function closeLine() {
      line.closed = true
      showLine(true)
      latest.current.onCutLine(line.points)
    }

    function onCutDown(event) {
      if (!hitPaint(mouse(event))) return // next to the car: turn it
      ours(event)
      target.setPointerCapture(event.pointerId)
      if (line?.cutting !== latest.current.cutting || line.closed) {
        line = { cutting: latest.current.cutting, points: [], spots: [], closed: false }
        latest.current.onCutLine(null)
      }
      // A click on the first dot finishes a line made of clicks.
      if (line.points.length > 2 && pixelsBetween(onScreen(line.spots[0]), mouse(event)) < GRAB) return closeLine()
      line.drawing = true
      line.before = line.points.length
      addToLine(event)
    }

    const ours = (event) => {
      event.stopPropagation()
      event.preventDefault()
    }

    function onPointerDown(event) {
      if (event.button !== 0) return
      const { placing, colorPick, onPlace, onSelect } = latest.current
      if (colorPick) {
        // Picking a colour: read the livery colour where the car was clicked.
        const rect = canvas.getBoundingClientRect()
        pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
        raycaster.setFromCamera(pointer, camera)
        const hit = raycaster.intersectObjects(allMeshes, false)[0]
        if (hit) {
          ours(event)
          colorPick(readColorAt(gl, hit.object.material, hit.uv), hit.object.userData.materialId)
        }
        return
      }
      if (latest.current.cutting) return onCutDown(event)

      const dot = dotAt(event)
      if (dot >= 0) {
        ours(event)
        const start = latest.current.decals.find((d) => d.id === latest.current.selectedId)
        const { twin } = handles.current
        const center = onScreen(pieceCenter(twin ? mirrorDecal(start) : start))
        handle = { dot, twin, start, center, from: mouse(event), step: `pull-${event.timeStamp}` }
        target.setPointerCapture(event.pointerId)
        return
      }

      const hit = hitPaint(mouse(event))
      const { brush, onDab } = latest.current
      if (brush) {
        // Painting: a dab here, more while the mouse moves (onPointerMove).
        if (!hit) return // off the paint: let the camera orbit
        ours(event)
        stroke = { id: `${Date.now()}`, last: hit.point, pending: [hit] }
        flushDabs()
        target.setPointerCapture(event.pointerId)
        return
      }
      if (placing) {
        if (hit) {
          ours(event)
          onPlace({ ...hit, rotation: rotationFor(hit.normal, screenUp()) }) // upright on screen
        }
        return
      }
      const found = hit && stickerAt(hit.point)
      if (!found) {
        press = mouse(event) // let the camera orbit; if it turns out to be a click: unselect
        return
      }
      ours(event)
      onSelect(found.id)
      const decal = latest.current.decals.find((d) => d.id === found.id)
      const shown = found.twin ? mirrorDecal(decal) : decal
      const center = onScreen(pieceCenter(shown))
      drag = {
        ...found,
        locked: decal.locked, // it can be selected, never moved by the mouse
        screenAngle: screenAngleOf(shown),
        point: hit.point,
        from: mouse(event),
        offset: { x: center.x - event.clientX, y: center.y - event.clientY } // it stays under the mouse where you grabbed it
      }
      target.setPointerCapture(event.pointerId)
      canvas.style.cursor = decal.locked ? '' : 'grabbing'
    }

    function onPointerMove(event) {
      if (stroke) {
        ours(event)
        const hit = hitPaint(mouse(event))
        // A dab every 30% of the brush width, filling in the gap when the
        // mouse moved fast, so the line stays smooth.
        const spacing = latest.current.brush.size * 0.3
        const gap = hit ? hit.point.distanceTo(stroke.last) : 0
        if (gap >= spacing) {
          const steps = Math.min(Math.floor(gap / spacing), 40)
          for (let k = 1; k <= steps; k++) {
            const point = stroke.last.clone().lerp(hit.point, k / steps)
            stroke.pending.push({ ...hit, point })
          }
          flushDabs()
          stroke.last = hit.point
        }
        return
      }
      if (line?.drawing) {
        ours(event)
        if (line.last && pixelsBetween(line.last, mouse(event)) >= 4) addToLine(event)
        return
      }
      if (handle) {
        ours(event)
        handle.event = event
        handle.frame ||= requestAnimationFrame(moveHandle)
        return
      }
      if (!drag) {
        // Hover feedback only.
        const { placing, selectedId, colorPick } = latest.current
        const dot = dotAt(event)
        if (placing || colorPick || latest.current.brush || latest.current.cutting) canvas.style.cursor = 'crosshair'
        else if (dot >= 0) canvas.style.cursor = dot === TURN_DOT ? 'alias' : 'nwse-resize'
        else {
          const hit = selectedId && hitPaint(mouse(event))
          canvas.style.cursor = hit && stickerAt(hit.point)?.id === selectedId ? 'grab' : ''
        }
        return
      }
      ours(event)
      // The mouse reports more often than the screen redraws, and every move
      // repaints the livery: move once per frame, to the newest position.
      if (drag.locked || (!drag.event && pixelsBetween(drag.from, mouse(event)) < CLICK)) return
      drag.event = event
      drag.frame ||= requestAnimationFrame(moveSticker)
    }

    /** Dragging a dot: a corner resizes, the one above turns, both around the sticker's middle on screen. */
    function moveHandle() {
      if (!handle?.frame) return
      handle.frame = 0
      const { dot, twin, step, start, center, from } = handle
      const now = mouse(handle.event)
      let changes
      if (dot === TURN_DOT) {
        const angle = (p) => Math.atan2(center.y - p.y, p.x - center.x)
        // On the twin, turning left is turning the original right.
        const turned = start.rotation + THREE.MathUtils.radToDeg(angle(now) - angle(from)) * (twin ? -1 : 1)
        const straight = Math.round(turned / 90) * 90
        changes = { rotation: wrapDegrees(Math.abs(turned - straight) < 3 ? straight : turned) } // clicks into place when straight
      } else {
        const factor = pixelsBetween(now, center) / Math.max(1, pixelsBetween(from, center))
        changes = { width: THREE.MathUtils.clamp(start.width * factor, 0.02, 6) }
      }
      latest.current.onTransform(start.id, () => aroundPiece(built, bodyMeshes, start, changes), step) // one pull = one undo step
    }

    function moveSticker() {
      if (!drag?.frame) return
      drag.frame = 0
      const hit = hitPaint({ x: drag.event.clientX + drag.offset.x, y: drag.event.clientY + drag.offset.y })
      if (!hit) return
      // Keep the sticker looking the same on screen: same angle to "screen up"
      // as when it was grabbed, now on the new surface under the mouse.
      const s = flatScreenUp(hit.normal)
      const wantedUp = s.clone().multiplyScalar(Math.cos(drag.screenAngle))
        .addScaledVector(hit.normal.clone().cross(s), Math.sin(drag.screenAngle))
      let rotation = rotationFor(hit.normal, wantedUp)
      // Dragging the twin: move the original to the mirrored spot (and angle).
      let { point, normal } = hit
      if (drag.twin) {
        point = mirrorPoint(point)
        normal = mirrorPoint(normal)
        rotation = -rotation
      }
      const place = { x: point.x, y: point.y, z: point.z, nx: normal.x, ny: normal.y, nz: normal.z, rotation }
      // That's where the piece you see goes; a cut sticker's own centre is next to it.
      const decal = { ...latest.current.decals.find((d) => d.id === drag.id), ...place }
      const { dx, dy } = visiblePart(decal)
      latest.current.onMove(drag.id, decal.trim ? { ...place, ...slideOnSurface(built, bodyMeshes, decal, -dx, -dy) } : place)
    }

    function onPointerUp(event) {
      if (stroke) {
        if (stroke.pending.length > 0) latest.current.onDab(stroke.pending, stroke.id)
        stroke = null
        target.releasePointerCapture?.(event.pointerId)
        return
      }
      if (line?.drawing) {
        ours(event)
        line.drawing = false
        target.releasePointerCapture?.(event.pointerId)
        // Drawn in one go: letting go closes the line. A click only added a corner.
        if (line.before === 0 && line.points.length > 8) closeLine()
        return
      }
      if (handle) {
        ours(event)
        cancelAnimationFrame(handle.frame)
        moveHandle()
        handle = null
        target.releasePointerCapture?.(event.pointerId)
        return
      }
      if (!drag) {
        const { selectedId, cutting, placing, brush, colorPick, onSelect } = latest.current
        const clicked = press && pixelsBetween(press, mouse(event)) < CLICK
        press = null
        if (clicked && selectedId && !cutting && !placing && !brush && !colorPick) onSelect(null)
        return
      }
      ours(event)
      if (!drag.event) {
        // Only a click: take the sticker on top, also when the selected one was under it.
        const top = stickerAt(drag.point, false)
        if (top) latest.current.onSelect(top.id)
      }
      if (drag.frame) {
        cancelAnimationFrame(drag.frame)
        moveSticker() // the last bit of the drag
      }
      drag = null
      target.releasePointerCapture?.(event.pointerId)
      canvas.style.cursor = ''
    }

    function onWheel(event) {
      const { selectedId, onTransform, decals } = latest.current
      const selected = decals.find((d) => d.id === selectedId)
      if (!selected || selected.locked || !(event.shiftKey || event.altKey)) return
      ours(event)
      const up = event.deltaY < 0
      if (event.shiftKey) {
        const factor = up ? 1.06 : 1 / 1.06
        onTransform(selectedId, (d) => aroundPiece(built, bodyMeshes, d, { width: THREE.MathUtils.clamp(d.width * factor, 0.02, 6) }), 'size')
      } else {
        onTransform(selectedId, (d) => aroundPiece(built, bodyMeshes, d, { rotation: wrapDegrees(d.rotation + (up ? 5 : -5)) }), 'rotate')
      }
    }

    // Keyboard control of the selected sticker: arrows move it along the
    // paint, [ and ] turn it, - and = size it; Shift for bigger steps.
    function onKeyDown(event) {
      if (event.key === 'Escape') canvas.style.cursor = ''
      const { selectedId, decals, onTransform } = latest.current
      const selected = decals.find((d) => d.id === selectedId)
      if (!selected || selected.locked || selected.hidden || event.ctrlKey || event.altKey || event.metaKey) return
      if (event.target.closest?.('input, textarea, select')) return // typing, or moving a slider
      const big = event.shiftKey
      const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }
      if (arrows[event.key]) {
        const step = big ? 0.05 : 0.01 // metres
        const [dx, dy] = arrows[event.key]
        onTransform(selected.id, (d) => slideOnSurface(built, bodyMeshes, d, dx * step, dy * step), 'nudge')
      } else if (event.key === '[' || event.key === ']' || event.key === '{' || event.key === '}') {
        const turn = (event.key === ']' || event.key === '}' ? 1 : -1) * (big ? 15 : 5)
        onTransform(selected.id, (d) => aroundPiece(built, bodyMeshes, d, { rotation: wrapDegrees(d.rotation + turn) }), 'rotate')
      } else if (['-', '_', '=', '+'].includes(event.key)) {
        const grow = event.key === '=' || event.key === '+'
        const factor = big ? 1.15 : 1.05
        onTransform(selected.id, (d) => aroundPiece(built, bodyMeshes, d, { width: THREE.MathUtils.clamp(d.width * (grow ? factor : 1 / factor), 0.02, 6) }), 'size')
      } else {
        return
      }
      event.preventDefault() // arrows would scroll the sidebar
    }

    target.addEventListener('pointerdown', onPointerDown, { capture: true })
    target.addEventListener('pointermove', onPointerMove, { capture: true })
    target.addEventListener('pointerup', onPointerUp, { capture: true })
    target.addEventListener('wheel', onWheel, { capture: true, passive: false })
    window.addEventListener('keydown', onKeyDown)
    return () => {
      cancelAnimationFrame(flushing)
      cancelAnimationFrame(drag?.frame)
      cancelAnimationFrame(handle?.frame)
      target.removeEventListener('pointerdown', onPointerDown, { capture: true })
      target.removeEventListener('pointermove', onPointerMove, { capture: true })
      target.removeEventListener('pointerup', onPointerUp, { capture: true })
      target.removeEventListener('wheel', onWheel, { capture: true })
      window.removeEventListener('keydown', onKeyDown)
      canvas.style.cursor = ''
    }
  }, [gl, camera, built, bodyMeshes, allMeshes, overlays, invalidate])

  const { group } = overlays
  useEffect(() => {
    // Next to the car, not inside it: painting and saving go through every mesh
    // in the car, and these lines are meshes too. Same place, so they use car space.
    built.object.updateWorldMatrix(true, false)
    group.matrixAutoUpdate = false
    group.matrix.copy(built.object.matrixWorld)
    group.matrixWorldNeedsUpdate = true
    scene.add(group)
    camera.layers.enable(1)
    return () => {
      scene.remove(group)
    }
  }, [built, group, camera, scene])
  useEffect(() => () => disposeOverlay(group.children), [group])

  // The selected sticker's outline, and its mirrored twin's. The side that
  // faces you is bright and gets the dots (useFrame below); while cutting,
  // there are no dots, so nothing is in the way.
  const selected = decals.find((d) => d.id === selectedId && !d.hidden)
  const sides = useRef([]) // { decal, edge, line } of the sticker, then of its twin
  useEffect(() => {
    sides.current = (selected ? [selected, ...(selected.mirror ? [mirrorDecal(selected)] : [])] : [])
      .map((decal, i) => ({ decal, edge: outlineOnSurface(built, bodyMeshes, decal), line: [overlays.outline, overlays.twin][i] }))
    setLine(overlays.outline, sides.current[0]?.edge, true)
    setLine(overlays.twin, sides.current[1]?.edge, true)
    handles.current = null // useFrame puts them back where they belong now
    setDots(overlays.dots, null)
    setLine(overlays.stem, null)
    invalidate()
  }, [selected, cutting, overlays, invalidate, built, bodyMeshes])

  // Before every frame: which side faces the camera?
  useFrame(() => {
    if (sides.current.length === 0) return
    const eye = built.object.worldToLocal(camera.position.clone())
    const facing = sides.current.findIndex(({ decal }) => eye.clone().sub(pieceCenter(decal)).dot(decalBasis(decal).n) > 0)
    sides.current.forEach(({ line }, i) => (line.material.opacity = i === facing ? 1 : 0.3))
    if (facing === (handles.current?.side ?? -1)) return
    const side = sides.current[facing]
    const usable = side && !side.decal.locked && !cutting
    handles.current = usable ? { side: facing, twin: facing === 1, spots: handlesOf(side.decal, side.edge) } : null
    setDots(overlays.dots, handles.current?.spots)
    setLine(overlays.stem, handles.current && [side.edge[Math.floor(side.edge.length * 0.625)], handles.current.spots[TURN_DOT]])
  })

  // A new cut (or none) starts without a line.
  useEffect(() => {
    setLine(overlays.cut, null)
    setDots(overlays.cutStart, null)
    invalidate()
  }, [cutting, overlays, invalidate])

  return null
}
