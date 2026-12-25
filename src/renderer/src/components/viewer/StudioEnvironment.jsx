// What the car reflects, and most of its light.
//
// Shiny materials (paint, chrome, glass) need something to REFLECT, not just
// lights. We photograph the garage's lamps (lightRoom, three/garageLights.js)
// from where the car stands; PMREMGenerator turns that into blurred versions,
// so rough and smooth surfaces both look right. All made in code: no download.

import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import * as THREE from 'three'
import { disposeTree, lightRoom, MOODS } from '../../three/garageLights.js'

export default function StudioEnvironment({ mood }) {
  const gl = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)
  const invalidate = useThree((state) => state.invalidate)

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl)
    const room = lightRoom(MOODS[mood])
    // 1024: sharp enough to see the hexagons in the bonnet.
    const envMap = pmrem.fromScene(room, 0, 0.1, 100, { size: 1024, position: new THREE.Vector3(0, 0.9, 0) })
    scene.environment = envMap.texture
    disposeTree(room)
    pmrem.dispose()
    invalidate() // ask for a redraw (we only render when something changes)

    return () => {
      scene.environment = null
      envMap.dispose()
    }
  }, [gl, scene, invalidate, mood])

  return null // nothing to draw itself; it only sets scene.environment
}
