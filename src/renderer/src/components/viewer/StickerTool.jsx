// Mouse handling for stickers in the 3D view (lives inside the <Canvas>).
//
//   placing a sticker   click on the paint -> the sticker is created there
//   on a sticker        left-drag moves it over the surface (dragging its
//                       mirrored twin moves the original, mirrored back)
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

import { useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { carMeshes, isShown } from '../../three/buildCarObject.js'
import { readColorAt } from '../../three/colorPick.js'
import { decalBasis, decalCorners, isOnDecal, mirrorDecal, rotationFor } from '../../three/decalMath.js'
import { liveryMeshes } from '../../three/liveryCompositor.js'

const mirrorPoint = (p) => ({ x: -p.x, y: p.y, z: p.z })

export default function StickerTool({ built, decals, bodyIds, noStickerIds, selectedId, placing, colorPick, onPlace, onSelect, onMove, onTransform }) {
  const gl = useThree((state) => state.gl)
  const camera = useThree((state) => state.camera)
  const invalidate = useThree((state) => state.invalidate)

  // Only visible parts that can carry stickers can be hit: the paint, and
  // other parts sharing its texture (like carbon panels), never wheels.
  const bodyKey = bodyIds.join(',')
  const bodyMeshes = useMemo(
    () => liveryMeshes(built, bodyIds, noStickerIds).filter(isShown),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [built, bodyKey, noStickerIds]
  )

  // For colour picking, every visible part of the car can be clicked.
  const allMeshes = useMemo(() => carMeshes(built.object).filter(isShown), [built])

  // Event listeners are added once; they read the newest props from here.
  const latest = useRef({})
  latest.current = { decals, selectedId, placing, colorPick, onPlace, onSelect, onMove, onTransform }

  useEffect(() => {
    const canvas = gl.domElement
    const target = canvas.parentElement
    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    let drag = null // { id, twin, screenAngle } while dragging a sticker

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

    /** What paint is under the mouse? Point and normal in CAR space. */
    function hitPaint(event) {
      const rect = canvas.getBoundingClientRect()
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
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
        normal: normal.transformDirection(toCar)
      }
    }

    /** The topmost sticker (or mirrored twin) at a car-space point, selected one first. */
    function stickerAt(point) {
      const { decals, selectedId } = latest.current
      const ordered = [...decals].reverse() // last drawn = on top
      ordered.sort((a, b) => (b.id === selectedId) - (a.id === selectedId))
      for (const decal of ordered) {
        if (decal.hidden) continue // hidden layers can't be clicked
        if (isOnDecal(decal, point)) return { id: decal.id, twin: false }
        if (decal.mirror && isOnDecal(mirrorDecal(decal), point)) return { id: decal.id, twin: true }
      }
      return null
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
          colorPick(readColorAt(gl, hit.object.material, hit.uv))
        }
        return
      }
      const hit = hitPaint(event)
      if (placing) {
        if (hit) {
          ours(event)
          onPlace({ ...hit, rotation: rotationFor(hit.normal, screenUp()) }) // upright on screen
        }
        return
      }
      const found = hit && stickerAt(hit.point)
      if (!found) return // not on a sticker: let the camera orbit
      ours(event)
      onSelect(found.id)
      const decal = latest.current.decals.find((d) => d.id === found.id)
      if (decal.locked) return // locked: it can be selected, never moved by the mouse
      drag = { ...found, screenAngle: screenAngleOf(found.twin ? mirrorDecal(decal) : decal) }
      target.setPointerCapture(event.pointerId)
      canvas.style.cursor = 'grabbing'
    }

    function onPointerMove(event) {
      if (!drag) {
        // Hover feedback only.
        const { placing, selectedId, colorPick } = latest.current
        if (placing || colorPick) canvas.style.cursor = 'crosshair'
        else {
          const hit = selectedId && hitPaint(event)
          canvas.style.cursor = hit && stickerAt(hit.point)?.id === selectedId ? 'grab' : ''
        }
        return
      }
      ours(event)
      const hit = hitPaint(event)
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
      latest.current.onMove(drag.id, {
        x: point.x, y: point.y, z: point.z,
        nx: normal.x, ny: normal.y, nz: normal.z,
        rotation
      })
    }

    function onPointerUp(event) {
      if (!drag) return
      ours(event)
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
        onTransform(selectedId, (d) => ({ width: THREE.MathUtils.clamp(d.width * factor, 0.02, 6) }), 'size')
      } else {
        onTransform(selectedId, (d) => ({ rotation: ((d.rotation + (up ? 5 : -5) + 540) % 360) - 180 }), 'rotate')
      }
    }

    /**
     * Move a sticker `dx`, `dy` metres along its own right and up, then back
     * onto the paint underneath (a short ray along its normal), facing out
     * of the surface there, with its "up" kept as before.
     */
    function nudge(decal, dx, dy) {
      const { center, n, r, u } = decalBasis(decal)
      const moved = center.clone().addScaledVector(r, dx).addScaledVector(u, dy)
      const carMatrix = built.object.matrixWorld
      raycaster.set(moved.clone().addScaledVector(n, 0.15).applyMatrix4(carMatrix), n.clone().negate().transformDirection(carMatrix))
      raycaster.far = 0.4
      const hit = raycaster.intersectObjects(bodyMeshes, false)[0]
      raycaster.far = Infinity
      if (!hit) return { x: moved.x, y: moved.y, z: moved.z }
      const toCar = carMatrix.clone().invert()
      const point = hit.point.clone().applyMatrix4(toCar)
      const normal = (hit.normal ?? hit.face.normal).clone().transformDirection(hit.object.matrixWorld).transformDirection(toCar)
      if (normal.dot(n) < 0) normal.negate()
      return { x: point.x, y: point.y, z: point.z, nx: normal.x, ny: normal.y, nz: normal.z, rotation: rotationFor(normal, u) }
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
        onTransform(selected.id, (d) => nudge(d, dx * step, dy * step), 'nudge')
      } else if (event.key === '[' || event.key === ']' || event.key === '{' || event.key === '}') {
        const turn = (event.key === ']' || event.key === '}' ? 1 : -1) * (big ? 15 : 5)
        onTransform(selected.id, (d) => ({ rotation: ((d.rotation + turn + 540) % 360) - 180 }), 'rotate')
      } else if (['-', '_', '=', '+'].includes(event.key)) {
        const grow = event.key === '=' || event.key === '+'
        const factor = big ? 1.15 : 1.05
        onTransform(selected.id, (d) => ({ width: THREE.MathUtils.clamp(d.width * (grow ? factor : 1 / factor), 0.02, 6) }), 'size')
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
      target.removeEventListener('pointerdown', onPointerDown, { capture: true })
      target.removeEventListener('pointermove', onPointerMove, { capture: true })
      target.removeEventListener('pointerup', onPointerUp, { capture: true })
      target.removeEventListener('wheel', onWheel, { capture: true })
      window.removeEventListener('keydown', onKeyDown)
      canvas.style.cursor = ''
    }
  }, [gl, camera, built, bodyMeshes, allMeshes])

  // Outline of the selected sticker (solid) and its mirrored twin (faint),
  // drawn on top of everything so it's visible even behind the car.
  const outline = useMemo(() => {
    const group = new THREE.Group()
    group.userData.editorOnly = true // not in photos (three/photo.js)
    const opacities = [1, 0.35]
    for (const opacity of opacities) {
      const material = new THREE.LineBasicMaterial({ color: 0xff4d6a, depthTest: false, transparent: true, opacity })
      const line = new THREE.LineLoop(new THREE.BufferGeometry(), material)
      line.renderOrder = 999
      line.frustumCulled = false
      group.add(line)
    }
    return group
  }, [])

  useEffect(() => {
    built.object.add(outline) // car space, like the stickers
    return () => {
      built.object.remove(outline)
    }
  }, [built, outline])

  useEffect(
    () => () =>
      outline.children.forEach((line) => {
        line.geometry.dispose()
        line.material.dispose()
      }),
    [outline]
  )

  const selected = decals.find((d) => d.id === selectedId && !d.hidden)
  useEffect(() => {
    const shapes = selected ? [selected, selected.mirror ? mirrorDecal(selected) : null] : [null, null]
    outline.children.forEach((line, i) => {
      line.visible = Boolean(shapes[i])
      if (shapes[i]) line.geometry.setFromPoints(decalCorners(shapes[i]))
    })
    invalidate()
  }, [selected, outline, invalidate])

  return null
}
