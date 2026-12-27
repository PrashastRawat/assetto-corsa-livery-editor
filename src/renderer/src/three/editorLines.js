// The lines and dots drawn over the car while editing: the selected sticker's
// outline, its handles, and the line of a cut. They show through the car, are
// never in photos (editorOnly) and never in the floor's mirror (layer 1).

import * as THREE from 'three'
import { Line2 } from 'three/examples/jsm/lines/Line2.js'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'

const ACCENT = 0xdfff2e
const onTop = { depthTest: false, depthWrite: false, transparent: true, toneMapped: false }

function overlay(object, order) {
  object.renderOrder = order
  object.frustumCulled = false
  object.layers.set(1)
  object.visible = false
  return object
}

/** A line 2.5 pixels wide (WebGL's own lines are always 1). */
export function overlayLine() {
  return overlay(new Line2(new LineGeometry(), new LineMaterial({ color: ACCENT, linewidth: 2.5, ...onTop })), 998)
}

/** Draw the line through these points; no points: hide it. */
export function setLine(line, points, closed = false) {
  line.visible = Boolean(points && points.length > 1)
  if (!line.visible) return
  line.geometry.dispose()
  line.geometry = new LineGeometry()
  line.geometry.setPositions((closed ? [...points, points[0]] : points).flatMap((p) => [p.x, p.y, p.z]))
}

/** Round dots, always `size` pixels big. */
export function overlayDots(size) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const g = canvas.getContext('2d')
  g.fillStyle = '#11130a'
  g.beginPath()
  g.arc(32, 32, 31, 0, 7)
  g.fill()
  g.fillStyle = '#ffffff' // times the material's colour
  g.beginPath()
  g.arc(32, 32, 22, 0, 7)
  g.fill()
  const material = new THREE.PointsMaterial({ color: ACCENT, size, sizeAttenuation: false, map: new THREE.CanvasTexture(canvas), ...onTop })
  return overlay(new THREE.Points(new THREE.BufferGeometry(), material), 999)
}

export function setDots(dots, points) {
  dots.visible = Boolean(points?.length)
  if (!dots.visible) return
  dots.geometry.dispose()
  dots.geometry = new THREE.BufferGeometry().setFromPoints(points)
}

export function disposeOverlay(objects) {
  for (const object of objects) {
    object.geometry.dispose()
    object.material.map?.dispose()
    object.material.dispose()
  }
}
