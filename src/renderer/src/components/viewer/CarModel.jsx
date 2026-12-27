// Puts the car into the 3D scene. Lives INSIDE the <Canvas>, which is what
// gives it access to the WebGL renderer, camera and controls via useThree().
//
// Jobs, in order:
//   1. model changed      -> build three.js objects (and free the old ones)
//   2. new car built      -> aim the camera at it
//   3. skin ready         -> swap in the skin's textures, THEN show the car
//                            (never the bare car first, then the skin)
//   4. sticker pictures   -> turn them into GPU textures
//   5. edit changed       -> the livery compositor repaints colour, finish
//                            and stickers into the textures
// It also hands App a small "livery" object (exportSkin) for saving, and a
// "view" object (camera angles and photos, three/photo.js).

import { useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { buildCarObject, isShown } from '../../three/buildCarObject.js'
import { detectGpuTextureSupport } from '../../three/kn5Textures.js'
import { LiveryCompositor, liveryMeshes } from '../../three/liveryCompositor.js'
import { noStickerMaterialIds, PART_IDS } from '../../three/paintParts.js'
import { anglePosition, capturePhoto, partView } from '../../three/photo.js'
import { applySkinTextures, createSkinTextureSet } from '../../three/skinTextures.js'
import { aroundPiece, fillPanel } from '../../three/stickerPlacement.js'
import { createStickerTexture } from '../../three/stickerTexture.js'
import StickerTool from './StickerTool.jsx'

export default function CarModel({ model, skinData, skinPending, edit, images, editor, liveryRef, viewRef, colorPick, cutting, onCutLine, showOriginal, onBuilt, onBuildError, onSkinApplied, onShown }) {
  const gl = useThree((state) => state.gl)
  const camera = useThree((state) => state.camera)
  const controls = useThree((state) => state.controls)
  const invalidate = useThree((state) => state.invalidate)
  const scene = useThree((state) => state.scene)
  const viewSize = useThree((state) => state.size)
  const dpr = useThree((state) => state.viewport.dpr)
  const [built, setBuilt] = useState(null)
  const [shown, setShown] = useState(false)
  const [skinVersion, setSkinVersion] = useState(0)
  const [stickerVersion, setStickerVersion] = useState(0)

  // Keep the latest callbacks in a ref so effects can call them without
  // re-running (and rebuilding the car) every time the parent re-renders.
  const latest = useRef({})
  latest.current = { onBuilt, onBuildError, onSkinApplied, skinData, bodyIds: edit.bodyIds }

  const compositor = useMemo(() => new LiveryCompositor(gl), [gl])
  useEffect(() => () => compositor.dispose(), [compositor])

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
        latest.current.onBuilt?.(r)
      })
      .catch((err) => {
        if (!cancelled) latest.current.onBuildError?.(err)
      })

    return () => {
      cancelled = true
      result?.dispose()
      setBuilt(null)
      setShown(false)
    }
  }, [model, gl])

  // 2. Frame the car: a 3/4 front view from a distance that fits it.
  useEffect(() => {
    if (!built) return
    const { position, target } = anglePosition('front34', built.size, camera.fov, camera.aspect)
    camera.position.copy(position)
    camera.near = Math.max(0.01, position.length() / 200)
    camera.updateProjectionMatrix()
    if (controls) {
      controls.target.copy(target)
      controls.update()
    }
    invalidate()
  }, [built, camera, controls, invalidate])

  // 3. Skin. While the selected skin is still loading (skinPending) nothing
  //    changes: the old skin stays, or the car stays hidden on first load.
  //    The new skin's textures are created, swapped in, and only then are
  //    the previous ones freed.
  const skinSet = useRef(null)
  useEffect(() => {
    if (!built || skinPending) return
    let cancelled = false
    const show = (set) => {
      applySkinTextures(built.materials, set?.textures ?? null)
      skinSet.current?.dispose()
      skinSet.current = set
      setSkinVersion((v) => v + 1) // the compositor repaints on the new base
      setShown(true)
      latest.current.onSkinApplied?.({ skinId: latest.current.skinData?.skinId ?? null, problems: set?.problems ?? [] })
    }
    if (!skinData?.textures?.length) {
      show(null)
      return
    }
    createSkinTextureSet(skinData.textures, built.textureNames, detectGpuTextureSupport(gl)).then((set) => {
      if (cancelled) return set.dispose()
      show(set)
    })
    return () => {
      cancelled = true
    }
  }, [built, skinData, skinPending, gl])

  // The car (with this skin) is now really in the scene: its shadows can be drawn.
  // Not from onSkinApplied: that runs before the car is there.
  useEffect(() => {
    if (built && shown) onShown?.()
  }, [built, shown, skinVersion, onShown])

  // When the car itself goes away, its skin textures go too.
  useEffect(
    () => () => {
      skinSet.current?.dispose()
      skinSet.current = null
    },
    [built]
  )

  // 4. Sticker pictures -> GPU textures, created once per picture.
  //    A picture that is still loading when the list changes again (a design
  //    adds several pictures quickly) must still arrive: whether it's wanted
  //    is checked against the NEWEST list, not the one it started with.
  const stickerTextures = useRef(new Map())
  const latestImages = useRef(images)
  latestImages.current = images
  const mounted = useRef(true)
  useEffect(() => {
    const cache = stickerTextures.current
    for (const [id, texture] of cache) {
      if (!images.has(id)) {
        texture?.dispose() // (null while still loading)
        cache.delete(id)
      }
    }
    for (const image of images.values()) {
      if (cache.has(image.id)) continue
      cache.set(image.id, null) // "loading"
      createStickerTexture(image)
        .then((texture) => {
          const wanted = mounted.current && latestImages.current.has(image.id) && cache.has(image.id)
          if (!wanted) return texture.dispose()
          cache.set(image.id, texture)
          setStickerVersion((v) => v + 1)
        })
        .catch(() => cache.delete(image.id))
    }
  }, [images])
  useEffect(() => {
    mounted.current = true // (again after React's test unmount in development)
    return () => {
      mounted.current = false
      stickerTextures.current.forEach((t) => t?.dispose())
      stickerTextures.current.clear()
    }
  }, [])

  // 5. Repaint the livery whenever anything that affects it changes.
  //    Which materials are body or parts changes rarely (a checkbox); only
  //    then is the compositor set up again. Colours just repaint.
  const setupFor = useRef(null)
  const layersKey = [edit.bodyIds, ...PART_IDS.map((id) => edit.parts?.[id]?.materialIds ?? [])].map((ids) => ids.join(',')).join('|')
  const noStickerIds = useMemo(
    () => (built ? noStickerMaterialIds(built.materials, edit.parts) : new Set()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [built, layersKey]
  )
  useEffect(() => {
    if (!built || !shown) return
    if (setupFor.current?.built !== built || setupFor.current.layersKey !== layersKey) {
      compositor.setup(built, {
        bodyIds: new Set(edit.bodyIds),
        parts: PART_IDS.map((id) => ({ id, materialIds: new Set(edit.parts?.[id]?.materialIds ?? []) })),
        noStickerIds
      })
      setupFor.current = { built, layersKey }
    }
    if (showOriginal) {
      compositor.restoreMaterials() // "Before": the skin as it was, while the button is held
    } else {
      const ready = new Map([...stickerTextures.current].filter(([, t]) => t))
      compositor.setStickerTextures(ready)
      compositor.render(editor.previewEdit ?? edit) // a design being tried on, or the edit
    }
    invalidate()
  }, [built, shown, edit, editor.previewEdit, layersKey, noStickerIds, skinVersion, stickerVersion, compositor, invalidate, showOriginal])

  // Hand App what it needs to save, once the car is on screen.
  useEffect(() => {
    if (!liveryRef) return
    liveryRef.current =
      built && shown
        ? { exportSkin: (args) => compositor.exportSkin({ ...args, gpu: detectGpuTextureSupport(gl) }) }
        : null
  }, [built, shown, compositor, gl, liveryRef])

  // Hand App the camera angles and photos (ShowBar.jsx, and preview.jpg when saving).
  useEffect(() => {
    if (!viewRef) return
    const stickerMeshes = () => liveryMeshes(built, latest.current.bodyIds, noStickerIds).filter(isShown)
    viewRef.current =
      built && shown
        ? {
            setAngle: (name) => {
              const { position, target } = anglePosition(name, built.size, camera.fov, camera.aspect)
              camera.position.copy(position)
              controls?.target.copy(target)
              controls?.update()
              invalidate()
            },
            // Fitting a sticker to the body (StickerPanel.jsx): the fields that change.
            around: (decal, changes) => aroundPiece(built, stickerMeshes(), decal, changes),
            fillPanel: (decal) => fillPanel(built, stickerMeshes(), decal),
            // Taking a photo resizes the canvas, which wipes what's on screen; we only
            // draw on demand, so ask for a new frame or the view stays empty. (The
            // canvas is already back to its size when capturePhoto returns.)
            capture: (options) => {
              const photo = capturePhoto({ gl, scene, camera, viewSize, dpr, carSize: built.size, ...options })
              invalidate()
              return photo
            },
            // Glide the camera to a part of the car in 0.7 s (the Paint tab's part buttons).
            flyTo: (part) => {
              const { position, target } = partView(part, built.size, camera.fov, camera.aspect)
              const fromPosition = camera.position.clone()
              const fromTarget = controls?.target.clone() ?? target.clone()
              const start = performance.now()
              const step = (now) => {
                const t = Math.min(1, (now - start) / 700)
                const k = t * t * (3 - 2 * t) // ease in and out
                camera.position.lerpVectors(fromPosition, position, k)
                controls?.target.lerpVectors(fromTarget, target, k)
                controls?.update()
                invalidate()
                if (t < 1) requestAnimationFrame(step)
              }
              requestAnimationFrame(step)
            }
          }
        : null
  }, [built, shown, camera, controls, gl, scene, viewSize, dpr, invalidate, viewRef, noStickerIds])

  if (!built || !shown) return null
  return (
    <>
      <primitive object={built.object} />
      <StickerTool
        built={built}
        decals={edit.decals}
        bodyIds={edit.bodyIds}
        noStickerIds={noStickerIds}
        selectedId={editor.selectedDecalId}
        placing={Boolean(editor.placingImageId)}
        brush={editor.brush}
        onDab={editor.brushDab}
        colorPick={colorPick}
        cutting={cutting}
        pictureAt={(decal, point, hit) => compositor.pictureAt(decal, point, hit)}
        onCutLine={onCutLine}
        onPlace={editor.placeSticker}
        onSelect={editor.selectSticker}
        onMove={(id, position) => editor.updateSticker(id, position, `move:${id}`)}
        onTransform={(id, change, kind) => editor.updateSticker(id, change, `${kind}:${id}`)}
      />
    </>
  )
}
