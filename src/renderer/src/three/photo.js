// Photos of the car: camera angles and sharp pictures of the 3D view.
//
// A photo is taken by drawing the scene once more, at the photo's size
// (e.g. 3840 x 2160 for 4K), into the same canvas, copying it, and putting
// the canvas back to its normal size, all in one go, so the screen never
// shows the big frame. Things only meant for editing (the sticker outline)
// are hidden for that one frame.

import * as THREE from 'three'

/** Camera angles: where the camera sits, as parts of the "fit the whole car" distance. */
export const ANGLES = {
  front34: { label: 'Front ¾', x: 0.62, y: 0.17, z: 0.73 },
  rear34: { label: 'Rear ¾', x: 0.62, y: 0.17, z: -0.73 },
  side: { label: 'Side', x: 1, y: 0.12, z: 0 },
  front: { label: 'Front', x: 0, y: 0.2, z: 1 },
  rear: { label: 'Rear', x: 0, y: 0.2, z: -1 },
  top: { label: 'Top', x: 0.001, y: 1.05, z: 0 }
}

/**
 * Where the camera goes for an angle, for a car of size `carSize` (metres),
 * with a camera field of view of `fov` degrees (up and down) and a view
 * `aspect` (width / height).
 * @returns {{ position: THREE.Vector3, target: THREE.Vector3 }}
 */
export function anglePosition(name, carSize, fov, aspect = 16 / 9) {
  const angle = ANGLES[name] ?? ANGLES.front34
  const radius = carSize.length() / 2
  const halfUp = THREE.MathUtils.degToRad(fov) / 2
  const halfAcross = Math.atan(Math.tan(halfUp) * aspect)
  // Up and down, 0.72 of the "whole car always fits" distance: closer, as in a photo; a car is longer than tall.
  // Across, all of it: from the side or ¾ the car (and a wing near the camera) fills the whole width,
  // so a narrow view steps back.
  const distance = radius * Math.max(0.72 / Math.sin(halfUp), 1 / Math.sin(halfAcross))
  const direction = new THREE.Vector3(angle.x, angle.y, angle.z).normalize()
  return {
    position: direction.multiplyScalar(distance).add(new THREE.Vector3(0, carSize.y * 0.5, 0)),
    target: new THREE.Vector3(0, carSize.y * 0.4, 0)
  }
}

/**
 * Where the camera goes to show one part of the car up close (the Paint
 * tab's part buttons): the front wheel for rims and calipers, the nose for
 * the lights, the side for the windows; anything else, the whole car.
 * @returns {{ position: THREE.Vector3, target: THREE.Vector3 }}
 */
export function partView(part, carSize, fov, aspect) {
  const { x: w, y: h, z: l } = carSize
  if (part === 'rims' || part === 'calipers') {
    return { position: new THREE.Vector3(w * 1.35, h * 0.35, l * 0.55), target: new THREE.Vector3(w * 0.45, h * 0.25, l * 0.3) }
  }
  if (part === 'lights' || part === 'details') { // the grille is at the front too
    return { position: new THREE.Vector3(w * 0.5, h * 0.6, l * 1.05), target: new THREE.Vector3(0, h * 0.35, l * 0.45) }
  }
  return anglePosition(part === 'windows' ? 'side' : 'front34', carSize, fov, aspect)
}

/**
 * Draw the scene at width x height and return it as an image file.
 * @param {object} args
 * @param {THREE.WebGLRenderer} args.gl
 * @param {THREE.Scene} args.scene
 * @param {THREE.PerspectiveCamera} args.camera   the view's camera (copied, never moved)
 * @param {{width: number, height: number}} args.viewSize  the canvas's normal size
 * @param {number} args.dpr        the canvas's normal pixel ratio
 * @param {number} args.width
 * @param {number} args.height
 * @param {string} [args.type]     'image/png' or 'image/jpeg'
 * @param {string} [args.angle]    an ANGLES name; otherwise the current view
 * @param {THREE.Vector3} [args.carSize]  needed with `angle`
 * @returns {Promise<Uint8Array>}
 */
export async function capturePhoto({ gl, scene, camera, viewSize, dpr, width, height, type = 'image/png', angle, carSize }) {
  const shot = camera.clone()
  shot.aspect = width / height
  if (angle) {
    const { position, target } = anglePosition(angle, carSize, shot.fov, shot.aspect)
    shot.position.copy(position)
    shot.lookAt(target)
  }
  shot.updateProjectionMatrix()

  const hidden = []
  scene.traverse((o) => {
    if (o.userData.editorOnly && o.visible) {
      o.visible = false
      hidden.push(o)
    }
  })
  let blob
  try {
    gl.setPixelRatio(1)
    gl.setSize(width, height, false) // false: the canvas keeps its size on screen
    gl.render(scene, shot)
    // toBlob copies the picture right away (then encodes it in the background),
    // so the canvas can be put back straight after.
    blob = new Promise((resolve) => gl.domElement.toBlob(resolve, type, 0.92))
  } finally {
    hidden.forEach((o) => (o.visible = true))
    gl.setPixelRatio(dpr)
    gl.setSize(viewSize.width, viewSize.height, false)
  }
  const result = await blob
  if (!result) throw new Error('The photo could not be made (the picture may be too big for this graphics card).')
  return new Uint8Array(await result.arrayBuffer())
}
