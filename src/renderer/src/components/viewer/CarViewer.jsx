// The 3D view: a React Three Fiber <Canvas> with lights, a ground shadow,
// orbit camera controls and the car.
//
// In React Three Fiber, 3D objects are written like HTML tags:
// <directionalLight position={[5, 8, 5]} /> creates a THREE.DirectionalLight.
//
// frameloop="demand": only redraw when something changes (camera moved,
// colour changed...) instead of 60 times per second. Saves battery and fans.

import { ContactShadows, OrbitControls } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { useCallback, useState } from 'react'
import * as THREE from 'three'
import CarModel from './CarModel.jsx'
import StudioEnvironment from './StudioEnvironment.jsx'

export default function CarViewer({ model, skinData, skinPending, editor, liveryRef, viewRef, colorPick, showOriginal = false, spin = false, background = '#16181d', onBuilt, onBuildError, onSkinApplied }) {
  const [groundSize, setGroundSize] = useState(10)

  const handleBuilt = useCallback(
    (built) => {
      setGroundSize(Math.max(built.size.x, built.size.z) * 1.8)
      onBuilt?.(built)
    },
    [onBuilt]
  )

  return (
    <Canvas
      frameloop={spin ? 'always' : 'demand'} // spinning needs a new frame all the time
      dpr={[1, 2]}
      // "Tone mapping" squeezes bright 3D lighting into screen colours. The
      // default (ACES) looks filmic but washes out saturated paint; Neutral
      // keeps the colour you pick close to the colour you see.
      gl={{ toneMapping: THREE.NeutralToneMapping }}
      camera={{ fov: 35, position: [5, 2, 6], near: 0.05, far: 200 }}
      data-testid="car-canvas"
    >
      <color attach="background" args={[background]} />
      <StudioEnvironment />
      <directionalLight position={[4, 8, 5]} intensity={1.1} />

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
        showOriginal={showOriginal}
        onBuilt={handleBuilt}
        onBuildError={onBuildError}
        onSkinApplied={onSkinApplied}
      />

      {/* A soft dark patch under the car so it doesn't float in space. */}
      <ContactShadows position={[0, 0.001, 0]} scale={groundSize} far={3} blur={2.5} opacity={0.65} />

      {/* Left-drag: orbit. Right-drag: pan. Wheel: zoom. makeDefault lets
          other components find these controls through useThree(). */}
      <OrbitControls
        makeDefault
        enableDamping
        minDistance={0.5}
        maxDistance={60}
        maxPolarAngle={Math.PI * 0.49}
        autoRotate={spin}
        autoRotateSpeed={1.5}
      />
    </Canvas>
  )
}
