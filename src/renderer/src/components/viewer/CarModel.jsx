// Puts the car into the 3D scene. Lives INSIDE the <Canvas>, which is what
// gives it access to the WebGL renderer, camera and controls via useThree().
//
// Three jobs, one useEffect each:
//   1. model changed      -> build three.js objects (and free the old ones)
//   2. new car built      -> aim the camera at it
//   3. paint changed      -> recolour the body materials

import { useThree } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import { applyBodyPaint } from '../../three/bodyPaint.js'
import { buildCarObject } from '../../three/buildCarObject.js'
import { detectGpuTextureSupport } from '../../three/kn5Textures.js'

export default function CarModel({ model, paint, bodyMaterialIds, onBuilt, onBuildError }) {
  const gl = useThree((state) => state.gl)
  const camera = useThree((state) => state.camera)
  const controls = useThree((state) => state.controls)
  const invalidate = useThree((state) => state.invalidate)
  const [built, setBuilt] = useState(null)

  // Keep the latest callbacks in a ref so the build effect doesn't re-run
  // just because the parent passed a new function on re-render.
  const callbacks = useRef({ onBuilt, onBuildError })
  callbacks.current = { onBuilt, onBuildError }

  // 1. Build. The cleanup function runs when `model` changes or the
  //    component disappears: it frees GPU memory held by the previous car.
  useEffect(() => {
    if (!model) return
    let cancelled = false
    let result = null

    buildCarObject(model, detectGpuTextureSupport(gl))
      .then((r) => {
        if (cancelled) return r.dispose() // user already picked another car
        result = r
        setBuilt(r)
        callbacks.current.onBuilt?.(r)
      })
      .catch((err) => {
        if (!cancelled) callbacks.current.onBuildError?.(err)
      })

    return () => {
      cancelled = true
      result?.dispose()
      setBuilt(null)
    }
  }, [model, gl])

  // 2. Frame the car: a 3/4 front view from a distance that fits it.
  useEffect(() => {
    if (!built) return
    const { size } = built
    const radius = size.length() / 2
    const fov = (camera.fov * Math.PI) / 180
    const distance = (radius / Math.sin(fov / 2)) * 0.9
    camera.position.set(distance * 0.62, size.y * 0.5 + distance * 0.28, distance * 0.73)
    camera.near = Math.max(0.01, distance / 200)
    camera.far = distance * 30
    camera.updateProjectionMatrix()
    if (controls) {
      controls.target.set(0, size.y * 0.4, 0)
      controls.update()
    }
    invalidate()
  }, [built, camera, controls, invalidate])

  // 3. Paint. Runs on every colour change, which is what makes it "live".
  useEffect(() => {
    if (!built) return
    applyBodyPaint(built.materials, bodyMaterialIds, paint)
    invalidate()
  }, [built, paint, bodyMaterialIds, invalidate])

  return built ? <primitive object={built.object} /> : null
}
