// Soft "photo studio" lighting for the 3D view.
//
// Shiny materials (paint, chrome, glass) need something to REFLECT, not just
// lights. three.js ships a small virtual room (RoomEnvironment) made for this.
// PMREMGenerator pre-blurs it so rough and smooth surfaces both look right.
// It's generated in code, so it works offline (no image download).

import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

export default function StudioEnvironment() {
  const gl = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)
  const invalidate = useThree((state) => state.invalidate)

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl)
    const room = new RoomEnvironment()
    const envMap = pmrem.fromScene(room, 0.04).texture
    scene.environment = envMap
    scene.environmentIntensity = 0.8 // a bit dimmer so reflections don't wash out paint
    invalidate() // ask for a redraw (we only render when something changes)

    return () => {
      scene.environment = null
      envMap.dispose()
      room.dispose()
      pmrem.dispose()
    }
  }, [gl, scene, invalidate])

  return null // nothing to draw itself; it only sets scene.environment
}
