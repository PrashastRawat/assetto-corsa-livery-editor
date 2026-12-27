// The place around the car: its walls, its floor, and what the paint reflects.
// All three come from the same photo (three/places.js).
//
// Shiny materials (paint, chrome, glass) need something to REFLECT, not just
// lights. PMREMGenerator turns the photo into blurred versions of itself, so
// rough and smooth surfaces both look right.
//
// `live`: frames are drawn all the time (show mode), so the water may move.

import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { placeFloor } from '../../three/placeFloor.js'
import { CENTRE, loadPhoto, placeOf, placeWalls, reflectedPlace } from '../../three/places.js'

export default function PlaceScene({ background, live }) {
  const gl = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)
  const invalidate = useThree((state) => state.invalidate)
  const photos = useRef({}) // the photos in use: file -> promise of a texture
  const shown = useRef(null) // the place you see now: { floor, dispose }

  useEffect(() => {
    const place = placeOf(background)
    const outside = place.beyond && { ...place, ...place.beyond } // what's behind the walls, through an open door or over the roofs, has its own photo
    const files = [place.picture, place.floor, place.scan, place.bumps, ...(outside ? [outside.picture] : [])]
    let cancelled = false
    // To the graphics card one by one, as they come in: all at once would be a long pause.
    const load = async (file) => {
      const photo = await loadPhoto(file)
      gl.initTexture(photo)
      return photo
    }
    // All plain rooms share one photo, so changing the colour is instant.
    Promise.all(files.map((file) => (photos.current[file] ??= load(file)))).then(([picture, lit, scan, bumps, outsidePicture]) => {
      if (cancelled) return
      const floor = placeFloor(place, { lit, scan, bumps })
      const parts = [floor, placeWalls(place, picture), ...(outside ? [placeWalls(outside, outsidePicture)] : [])]
      const mirrored = reflectedPlace(place, picture)
      const pmrem = new THREE.PMREMGenerator(gl)
      // 1024: sharp enough to recognise the lamps in the bonnet.
      const reflections = pmrem.fromScene(mirrored, 0, 0.1, 100, { size: 1024, position: new THREE.Vector3(...CENTRE) })
      pmrem.dispose()
      free(mirrored.children[0])

      shown.current?.dispose() // only now: until the new place is ready, you keep seeing the old one
      scene.add(...parts)
      // Draw the mirror picture before the scene, not in the middle of it as Reflector does:
      // there three.js would set up every material of the car again, twice per frame.
      const drawMirror = floor.onBeforeRender
      floor.onBeforeRender = () => {}
      scene.onBeforeRender = (gl, scene, camera) => floor.visible && drawMirror.call(floor, gl, scene, camera)
      scene.environment = reflections.texture
      scene.environmentIntensity = place.paint ?? 1
      shown.current = {
        floor,
        dispose() {
          scene.remove(...parts)
          scene.onBeforeRender = () => {}
          scene.environment = null
          reflections.dispose()
          floor.dispose() // its mirror picture
          parts.forEach(free)
        }
      }
      for (const file of Object.keys(photos.current)) {
        if (files.includes(file)) continue
        photos.current[file].then((texture) => texture.dispose())
        delete photos.current[file]
      }
      invalidate() // ask for a redraw (we only render when something changes)
    })
    return () => {
      cancelled = true
    }
  }, [background, gl, scene, invalidate])

  useEffect(() => () => {
    shown.current?.dispose()
    Object.values(photos.current).forEach((photo) => photo.then((texture) => texture.dispose()))
    photos.current = {} // their pictures are gone from memory (loadPhoto)
  }, [])

  useFrame((state, seconds) => {
    if (live && shown.current) shown.current.floor.material.uniforms.time.value += Math.min(seconds, 0.1)
  })

  return <color attach="background" args={['#08090a']} />
}

function free(mesh) {
  mesh.geometry.dispose()
  mesh.material.dispose()
}
