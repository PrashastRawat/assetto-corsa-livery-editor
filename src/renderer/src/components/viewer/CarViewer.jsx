// The 3D view: a React Three Fiber <Canvas> with lights, a ground shadow,
// orbit camera controls and the car.
//
// In React Three Fiber, 3D objects are written like HTML tags:
// <directionalLight position={[5, 8, 5]} /> creates a THREE.DirectionalLight.
//
// frameloop="demand": only redraw when something changes (camera moved,
// colour changed...) instead of 60 times per second. Saves battery and fans.
//
// The car never moves, so its shadows are drawn once per car or skin and then
// kept (`stamp`). Drawing them again for every frame made the view lag.

import { OrbitControls } from '@react-three/drei'
import { Canvas, useThree } from '@react-three/fiber'
import { useCallback, useEffect, useState } from 'react'
import * as THREE from 'three'
import { groundShadow } from '../../three/groundShadow.js'
import { placeOf } from '../../three/places.js'
import CarModel from './CarModel.jsx'
import PlaceScene from './PlaceScene.jsx'

/** The lamp above the car. It gives the body, wheel arches and cabin real shadows. */
function KeyLight({ color, stamp }) {
  const gl = useThree((state) => state.gl)
  const invalidate = useThree((state) => state.invalidate)
  useEffect(() => {
    gl.shadowMap.autoUpdate = false
    gl.shadowMap.needsUpdate = true // once, now
    invalidate()
  }, [gl, invalidate, stamp])
  return (
    <directionalLight
      position={[2.5, 7, 3]}
      intensity={1.3}
      color={color}
      castShadow
      shadow-mapSize={[2048, 2048]}
      shadow-bias={-0.0004}
      shadow-normalBias={0.02}
      shadow-camera-left={-4}
      shadow-camera-right={4}
      shadow-camera-top={4}
      shadow-camera-bottom={-4}
      shadow-camera-far={14}
    />
  )
}

/** The car's shadow on the ground (three/groundShadow.js). */
function GroundShadow({ stamp }) {
  const { gl, scene, invalidate } = useThree()
  useEffect(() => {
    const car = scene.getObjectByName('car')
    if (!car) return undefined
    const size = new THREE.Box3().setFromObject(car).getSize(new THREE.Vector3())
    const shadow = groundShadow(gl, scene, car, Math.max(size.x, size.z) * 1.5)
    scene.add(shadow)
    invalidate()
    return () => {
      scene.remove(shadow)
      shadow.dispose()
    }
  }, [gl, scene, invalidate, stamp])
  return null
}

export default function CarViewer({ model, skinData, skinPending, editor, liveryRef, viewRef, colorPick, cutting, onCutLine, showOriginal = false, spin = false, background = 'studio', onBuilt, onBuildError, onSkinApplied }) {
  const [stamp, setStamp] = useState(0) // +1 = the car or its skin changed: draw the shadows again

  const drawShadows = useCallback(() => setStamp((n) => n + 1), [])

  return (
    <Canvas
      frameloop={spin ? 'always' : 'demand'} // spinning needs a new frame all the time
      dpr={[1, 2]}
      shadows="percentage"
      // "Tone mapping" squeezes bright 3D lighting into screen colours. The
      // default (ACES) looks filmic but washes out saturated paint; Neutral
      // keeps the colour you pick close to the colour you see.
      gl={{ toneMapping: THREE.NeutralToneMapping, powerPreference: 'high-performance' }}
      camera={{ fov: 35, position: [5, 2, 6], near: 0.05, far: 2000 }} // Tokyo's sky is a kilometre away
      data-testid="car-canvas"
    >
      <PlaceScene background={background} live={spin} />
      <KeyLight color={placeOf(background).key} stamp={stamp} />

      <CarModel
        model={model}
        skinData={skinData}
        skinPending={skinPending}
        edit={editor.edit}
        images={editor.images}
        editor={editor}
        liveryRef={liveryRef}
        viewRef={viewRef}
        colorPick={colorPick}
        cutting={cutting}
        onCutLine={onCutLine}
        showOriginal={showOriginal}
        onBuilt={onBuilt}
        onBuildError={onBuildError}
        onSkinApplied={onSkinApplied}
        onShown={drawShadows}
      />

      <GroundShadow stamp={stamp} />

      {/* Left-drag: orbit. Right-drag: pan. Wheel: zoom. makeDefault lets
          other components find these controls through useThree(). */}
      <OrbitControls
        makeDefault
        enableDamping
        minDistance={0.5}
        maxDistance={10} // about as far as the walls of a place
        maxPolarAngle={Math.PI * 0.49}
        autoRotate={spin}
        autoRotateSpeed={1.5}
      />
    </Canvas>
  )
}
