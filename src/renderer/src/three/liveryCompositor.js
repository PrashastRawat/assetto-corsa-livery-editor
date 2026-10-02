// Paints the livery: base texture + body colour + stickers, drawn by the
// graphics card straight INTO the texture image. The 3D preview shows that
// image, and saving writes the very same image: what you see is what you get.
//
// How do you draw "into a texture"? Every vertex of the car has a UV
// coordinate: where it sits on the texture image (0..1 across and down).
// If a mesh is drawn with each vertex placed at its UV position instead of
// its 3D position, the mesh is "unwrapped" flat onto the image. Every pixel
// the paint triangles cover is exactly a pixel of the paint on the texture.
// The shader still knows each pixel's real 3D position, which is how a
// sticker can be projected onto the curved body (like a slide projector).
//
// One "group" per paint texture (most cars have one, e.g. "Skin_00.dds"):
//   1. copy    base texture (skin's or kn5's)           -> colour target
//   2. paint   paint triangles: solid colour or tint     -> colour target
//   3. decals  each sticker (and mirrored twin), blended -> colour target
//              ("only on this panel" stickers skip other panels, carParts.js)
//   4. dilate  grow painted areas a few pixels, so the game's smaller
//              mip levels don't show thin lines of the old colour
// A "mask" target remembers which pixels belong to the paint (1), to other
// parts sharing the texture (0.5, never touched) or to nothing (0).
//
// Colour targets are sRGB, like the textures: the GPU converts to linear
// light when reading and back when writing, so maths is done correctly and
// untouched pixels come out exactly as they went in.

import * as THREE from 'three'
import { carMeshes, isShown } from './buildCarObject.js'
import { labelParts, partAtHit } from './carParts.js'
import { decalBasis, decalInverseMatrix, expandMirrors } from './decalMath.js'
import { applyFinishPreview, FINISHES } from './finishes.js'
import { createTexture } from './kn5Textures.js'
import { setMaterialMap } from './skinTextures.js'
import { encodeTexture } from './textureImage.js'

const DILATE_STEPS = 4 // pixels of seam protection (must be even, see dilate())

// ---------------------------------------------------------------- shaders --

// Draws a mesh "unwrapped": each vertex goes to its UV position on the image.
const UNWRAP_VERTEX = /* glsl */ `
out vec3 vWorldPos;
out vec3 vWorldNormal;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorldPos = world.xyz;
  vWorldNormal = mat3(modelMatrix) * normal;
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}`

// Same, for stickers: also passes on the panel number (see carParts.js).
// "flat" = no blending between corners; a triangle's corners share one panel.
const DECAL_VERTEX = /* glsl */ `
in float partId;
out vec3 vWorldPos;
out vec3 vWorldNormal;
flat out float vPartId;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorldPos = world.xyz;
  vWorldNormal = mat3(modelMatrix) * normal;
  vPartId = partId;
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}`

// A square covering the whole target, for whole-image passes.
const QUAD_VERTEX = /* glsl */ `
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`

const COPY_FRAGMENT = /* glsl */ `
uniform sampler2D src;
out highp vec4 outColor;
void main() { outColor = texelFetch(src, ivec2(gl_FragCoord.xy), 0); }`

// solid: the colour (alpha 1 for colour textures, so the game shows exactly
// this colour, see the detail rule in kn5Materials.js); tint: base x colour.
const PAINT_FRAGMENT = /* glsl */ `
uniform sampler2D baseMap;
uniform vec3 paintColor;
uniform bool solid;
uniform bool keepAlpha;
out highp vec4 outColor;
void main() {
  vec4 base = texelFetch(baseMap, ivec2(gl_FragCoord.xy), 0);
  float alpha = keepAlpha ? base.a : 1.0;
  outColor = solid ? vec4(paintColor, alpha) : vec4(base.rgb * paintColor, base.a);
}`

// A sticker: find where this pixel's 3D point falls in the sticker's box.
// Outside the box, or on a surface facing away from the sticker: nothing.
// decalPart > 0: "only on this panel", so other panels get nothing either.
const DECAL_FRAGMENT = /* glsl */ `
uniform sampler2D decalMap;
uniform mat4 decalInverse;
uniform vec3 decalNormal;
uniform float opacity;
uniform float decalPart;
in vec3 vWorldPos;
in vec3 vWorldNormal;
flat in float vPartId;
out highp vec4 outColor;
void main() {
  vec3 p = (decalInverse * vec4(vWorldPos, 1.0)).xyz;
  if (any(greaterThan(abs(p), vec3(0.5)))) discard;
  if (dot(normalize(vWorldNormal), decalNormal) < 0.3) discard; // stop at sharp corners (> ~70°)
  if (decalPart > 0.0 && abs(vPartId - decalPart) > 0.5) discard; // another panel
  outColor = texture(decalMap, vec2(p.x + 0.5, 0.5 - p.y)) * opacity;
}`

const MASK_FRAGMENT = /* glsl */ `
uniform float value;
out highp vec4 outColor;
void main() { outColor = vec4(value); }`

// Empty pixels next to painted ones take the average of those neighbours.
const DILATE_COLOR_FRAGMENT = /* glsl */ `
uniform sampler2D colorTex;
uniform sampler2D maskTex;
out highp vec4 outColor;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 last = textureSize(maskTex, 0) - 1;
  vec4 own = texelFetch(colorTex, p, 0);
  if (texelFetch(maskTex, p, 0).r > 0.25) { outColor = own; return; }
  vec4 sum = vec4(0.0);
  float count = 0.0;
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      ivec2 q = clamp(p + ivec2(dx, dy), ivec2(0), last);
      if (texelFetch(maskTex, q, 0).r > 0.75) { sum += texelFetch(colorTex, q, 0); count += 1.0; }
    }
  }
  outColor = count > 0.0 ? sum / count : own;
}`

const DILATE_MASK_FRAGMENT = /* glsl */ `
uniform sampler2D maskTex;
out highp vec4 outColor;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 last = textureSize(maskTex, 0) - 1;
  float m = texelFetch(maskTex, p, 0).r;
  if (m <= 0.25) {
    for (int dy = -1; dy <= 1; dy++) {
      for (int dx = -1; dx <= 1; dx++) {
        if (texelFetch(maskTex, clamp(p + ivec2(dx, dy), ivec2(0), last), 0).r > 0.75) m = 1.0;
      }
    }
  }
  outColor = vec4(m);
}`

function shaderMaterial(vertexShader, fragmentShader, uniforms, extra = {}) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader,
    fragmentShader,
    uniforms,
    side: THREE.DoubleSide, // unwrapped triangles can face either way
    depthTest: false,
    depthWrite: false,
    ...extra
  })
}

// ---------------------------------------------------------------- helpers --

function textureSize(texture) {
  const image = texture.image
  return { width: image.width, height: image.height }
}

/** sRGB colour textures need sRGB targets, so pixels round-trip exactly. */
function isSrgb(texture) {
  return texture.colorSpace === THREE.SRGBColorSpace
}

/** "#1d4ed8" -> [29, 78, 216] */
function hexToBytes(hex) {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/**
 * A colour ("#1d4ed8" or [r, g, b] 0-255) ready for a shader. For an sRGB
 * target we hand the shader linear light; the GPU encodes it back on write,
 * so the stored bytes are exactly the ones asked for.
 */
function shaderColor(value, srgbTarget) {
  const [r, g, b] = Array.isArray(value) ? value : hexToBytes(value)
  const space = srgbTarget ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace
  return new THREE.Color().setRGB(r / 255, g / 255, b / 255, space)
}

/**
 * Tiling UVs (e.g. 1.2 or -0.3) would land outside the image when unwrapped.
 * For such meshes, make a copy where each triangle is shifted by whole image
 * widths back onto the image (same rule as the game's texture repeat).
 */
function unwrapGeometry(geometry) {
  const uv = geometry.attributes.uv
  let outside = false
  for (let i = 0; i < uv.count * 2; i++) {
    const v = uv.array[i]
    if (v < -0.001 || v > 1.001) {
      outside = true
      break
    }
  }
  if (!outside) return { geometry, owned: false }

  const flat = geometry.index ? geometry.toNonIndexed() : geometry.clone()
  const uvs = flat.attributes.uv.array
  for (let t = 0; t < uvs.length; t += 6) {
    const du = Math.floor(Math.min(uvs[t], uvs[t + 2], uvs[t + 4]))
    const dv = Math.floor(Math.min(uvs[t + 1], uvs[t + 3], uvs[t + 5]))
    for (let k = 0; k < 6; k += 2) {
      uvs[t + k] -= du
      uvs[t + k + 1] -= dv
    }
  }
  return { geometry: flat, owned: true }
}

/** A stand-in for a car mesh, placed exactly where the real one is. */
function makeProxy(mesh) {
  const { geometry, owned } = unwrapGeometry(mesh.geometry)
  const proxy = new THREE.Mesh(geometry)
  proxy.matrixAutoUpdate = false
  proxy.matrix.copy(mesh.matrixWorld)
  proxy.matrixWorld.copy(mesh.matrixWorld)
  proxy.frustumCulled = false
  proxy.userData.ownsGeometry = owned
  return proxy
}

function makeScene(meshes) {
  const scene = new THREE.Scene()
  scene.matrixWorldAutoUpdate = false // proxies already have their final position
  for (const mesh of meshes) scene.add(makeProxy(mesh))
  return scene
}

function disposeScene(scene) {
  scene?.traverse((o) => o.userData.ownsGeometry && o.geometry.dispose())
}

function colorTarget(width, height, srgb, withMipmaps) {
  const target = new THREE.WebGLRenderTarget(width, height, { depthBuffer: false })
  const t = target.texture
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.generateMipmaps = withMipmaps
  t.minFilter = withMipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter
  t.magFilter = THREE.LinearFilter
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  return target
}

function maskTarget(width, height) {
  const target = new THREE.WebGLRenderTarget(width, height, { depthBuffer: false })
  const t = target.texture
  t.format = THREE.RedFormat // one channel is enough
  t.generateMipmaps = false
  t.minFilter = t.magFilter = THREE.NearestFilter
  return target
}

// ------------------------------------------------------------- compositor --

export class LiveryCompositor {
  /** @param {THREE.WebGLRenderer} renderer  the 3D view's renderer */
  constructor(renderer) {
    this.renderer = renderer
    this.camera = new THREE.Camera() // unused by our shaders, but render() needs one
    this.groups = []
    this.bodyMaterials = []
    this.stickerTextures = new Map() // image id -> THREE.Texture
    this.panelMeshes = [] // shown paint meshes with their boxes, for panelOf()
    this.panelCache = new Map() // sticker position -> panel number

    this.quadScene = new THREE.Scene()
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2))
    quad.frustumCulled = false
    this.quadScene.add(quad)

    this.copyMaterial = shaderMaterial(QUAD_VERTEX, COPY_FRAGMENT, { src: { value: null } })
    this.paintMaterial = shaderMaterial(UNWRAP_VERTEX, PAINT_FRAGMENT, {
      baseMap: { value: null },
      paintColor: { value: new THREE.Color() },
      solid: { value: true },
      keepAlpha: { value: false }
    })
    this.decalMaterial = shaderMaterial(
      DECAL_VERTEX,
      DECAL_FRAGMENT,
      {
        decalMap: { value: null },
        decalInverse: { value: new THREE.Matrix4() },
        decalNormal: { value: new THREE.Vector3() },
        opacity: { value: 1 },
        decalPart: { value: 0 }
      },
      {
        // Stickers are see-through where the picture is: "over" blending with
        // premultiplied colours (see stickerTexture.js).
        transparent: true,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor
      }
    )
    this.maskMaterial = shaderMaterial(UNWRAP_VERTEX, MASK_FRAGMENT, { value: { value: 1 } })
    this.dilateColorMaterial = shaderMaterial(QUAD_VERTEX, DILATE_COLOR_FRAGMENT, {
      colorTex: { value: null },
      maskTex: { value: null }
    })
    this.dilateMaskMaterial = shaderMaterial(QUAD_VERTEX, DILATE_MASK_FRAGMENT, { maskTex: { value: null } })
  }

  /**
   * Decide which textures are livery textures: the colour textures of the
   * paint materials. Call again when the car or the paint materials change.
   * @param {object} built        from buildCarObject
   * @param {Set<number>} bodyIds paint material ids
   */
  setup(built, bodyIds) {
    this.restoreMaterials()
    this.disposeGroups()
    this.built = built
    built.object.updateMatrixWorld(true)
    const meshes = carMeshes(built.object)
    const diffuseKey = (m) => m.userData.diffuseName?.toLowerCase()

    // Panels, for "only on this panel" stickers. Numbered before the proxies
    // are made, so copies of the geometry carry the numbers too.
    const paintMeshes = meshes.filter((m) => bodyIds.has(m.userData.materialId))
    labelParts(built, paintMeshes)
    this.panelMeshes = paintMeshes
      .filter(isShown)
      .map((mesh) => ({ mesh, box: new THREE.Box3().setFromObject(mesh) }))
    this.panelCache = new Map()

    const byKey = new Map()
    built.materials.forEach((material, id) => {
      const key = diffuseKey(material)
      if (!bodyIds.has(id) || !key) return
      if (!byKey.has(key)) byKey.set(key, { key, name: material.userData.diffuseName, bodyIds: new Set() })
      byKey.get(key).bodyIds.add(id)
    })
    for (const group of byKey.values()) {
      // Every material showing this texture uses the painted result in the preview.
      group.materials = built.materials.filter((m) => diffuseKey(m) === group.key)
      const bodyMeshes = meshes.filter((m) => group.bodyIds.has(m.userData.materialId))
      const otherMeshes = meshes.filter(
        (m) => !group.bodyIds.has(m.userData.materialId) && diffuseKey(built.materials[m.userData.materialId]) === group.key
      )
      group.bodyScene = makeScene(bodyMeshes)
      group.otherScene = makeScene(otherMeshes)
    }
    this.groups = [...byKey.values()]
    this.bodyIds = bodyIds
    this.bodyMaterials = built.materials.filter((_m, id) => bodyIds.has(id))
    this.meshes = meshes
  }

  /**
   * The panel under a sticker's centre (0 if none was found). A short ray
   * is shot from just above the centre straight into the surface.
   */
  panelOf(decal) {
    const key = [decal.x, decal.y, decal.z, decal.nx, decal.ny, decal.nz].join()
    if (this.panelCache.has(key)) return this.panelCache.get(key)

    const carMatrix = this.built.object.matrixWorld
    const { center, n } = decalBasis(decal)
    const start = center.clone().addScaledVector(n, 0.05).applyMatrix4(carMatrix)
    const direction = n.clone().negate().transformDirection(carMatrix)
    // Only test meshes near the sticker: much faster on big cars.
    const near = this.panelMeshes.filter(({ box }) => box.distanceToPoint(start) < 0.1).map(({ mesh }) => mesh)
    const raycaster = new THREE.Raycaster(start, direction, 0, 0.15)
    const panel = partAtHit(raycaster.intersectObjects(near, false)[0])

    if (this.panelCache.size > 500) this.panelCache.clear()
    this.panelCache.set(key, panel)
    return panel
  }

  /** Make the sticker pictures available (called when the image list changes). */
  setStickerTextures(textures) {
    this.stickerTextures = textures
  }

  // -- drawing ---------------------------------------------------------------

  draw(scene, material, target) {
    scene.overrideMaterial = material
    this.renderer.setRenderTarget(target)
    this.renderer.render(scene, this.camera)
  }

  /** Run `fn` with the renderer set up for our passes, then put it back. */
  withRenderer(fn) {
    const r = this.renderer
    const saved = {
      target: r.getRenderTarget(),
      autoClear: r.autoClear,
      clearColor: r.getClearColor(new THREE.Color()),
      clearAlpha: r.getClearAlpha()
    }
    r.autoClear = false
    try {
      return fn()
    } finally {
      r.setRenderTarget(saved.target)
      r.autoClear = saved.autoClear
      r.setClearColor(saved.clearColor, saved.clearAlpha)
    }
  }

  ensureTargets(group, width, height, srgb) {
    const same = group.width === width && group.height === height && group.srgb === srgb
    if (same && group.colorA) return
    this.disposeTargets(group)
    Object.assign(group, {
      width,
      height,
      srgb,
      colorA: colorTarget(width, height, srgb, true),
      colorB: colorTarget(width, height, srgb, false),
      maskStatic: maskTarget(width, height),
      maskA: maskTarget(width, height),
      maskB: maskTarget(width, height),
      maskReady: false
    })
  }

  drawMask(group) {
    const r = this.renderer
    r.setRenderTarget(group.maskStatic)
    r.setClearColor(0x000000, 0)
    r.clear(true, false, false)
    this.maskMaterial.uniforms.value.value = 0.5 // other parts: never touch
    this.draw(group.otherScene, this.maskMaterial, group.maskStatic)
    this.maskMaterial.uniforms.value.value = 1 // paint
    this.draw(group.bodyScene, this.maskMaterial, group.maskStatic)
    group.maskReady = true
  }

  /** Grow painted areas by DILATE_STEPS pixels; the result ends in colorA. */
  dilate(group) {
    let colorIn = group.colorA
    let colorOut = group.colorB
    let maskIn = group.maskStatic
    for (let i = 0; i < DILATE_STEPS; i++) {
      const maskOut = i % 2 === 0 ? group.maskA : group.maskB
      this.dilateColorMaterial.uniforms.colorTex.value = colorIn.texture
      this.dilateColorMaterial.uniforms.maskTex.value = maskIn.texture
      this.draw(this.quadScene, this.dilateColorMaterial, colorOut)
      this.dilateMaskMaterial.uniforms.maskTex.value = maskIn.texture
      this.draw(this.quadScene, this.dilateMaskMaterial, maskOut)
      ;[colorIn, colorOut] = [colorOut, colorIn]
      maskIn = maskOut
    }
  }

  /**
   * One full composite into group.colorA.
   * @param {object} paint   { enabled, color ("#rrggbb" or [r,g,b]), keepTexture, keepAlpha }
   * @param {object[]} decals stickers to draw (already including mirrored twins)
   */
  composite(group, base, paint, decals) {
    const { width, height } = textureSize(base)
    const srgb = isSrgb(base)
    this.ensureTargets(group, width, height, srgb)
    if (!group.maskReady) this.drawMask(group)

    this.copyMaterial.uniforms.src.value = base
    this.draw(this.quadScene, this.copyMaterial, group.colorA)

    if (paint.enabled) {
      const u = this.paintMaterial.uniforms
      u.baseMap.value = base
      u.paintColor.value.copy(shaderColor(paint.color, srgb))
      u.solid.value = !paint.keepTexture
      u.keepAlpha.value = Boolean(paint.keepAlpha)
      this.draw(group.bodyScene, this.paintMaterial, group.colorA)
    }

    // Stickers are stored in car space; the shader works in world space.
    const carMatrix = this.built.object.matrixWorld
    const carInverse = carMatrix.clone().invert()
    for (const decal of decals) {
      const texture = this.stickerTextures.get(decal.imageId)
      if (!texture) continue // picture still loading
      const u = this.decalMaterial.uniforms
      u.decalMap.value = texture
      u.decalInverse.value.multiplyMatrices(decalInverseMatrix(decal), carInverse)
      u.decalNormal.value.copy(decalBasis(decal).n).transformDirection(carMatrix)
      u.opacity.value = decal.opacity
      u.decalPart.value = decal.panelOnly ? this.panelOf(decal) : 0
      this.draw(group.bodyScene, this.decalMaterial, group.colorA)
    }

    this.dilate(group)
  }

  /**
   * Repaint every livery texture for the current edit and show the result.
   * @param {{paint: object, finish: string, decals: object[]}} edit
   */
  render(edit) {
    if (!this.built) return
    const decals = expandMirrors(edit.decals)
    this.withRenderer(() => {
      for (const group of this.groups) {
        const base = group.materials[0]?.userData.baseMap
        group.ready = Boolean(base)
        if (base) this.composite(group, base, edit.paint, decals)
      }
    })

    // Preview: the painted images, the finish, and a plain colour for paint
    // materials that have no texture at all (rare; that colour can't be saved).
    for (const group of this.groups) {
      if (!group.ready) continue
      for (const material of group.materials) {
        setMaterialMap(material, group.colorA.texture)
        material.color.set(0xffffff)
      }
    }
    for (const material of this.bodyMaterials) {
      applyFinishPreview(material, edit.finish)
      if (!material.userData.diffuseName && edit.paint.enabled) material.color.set(edit.paint.color)
    }
  }

  /** Put the plain base textures back (paint materials changed, or teardown). */
  restoreMaterials() {
    for (const group of this.groups) {
      for (const material of group.materials) setMaterialMap(material, material.userData.baseMap)
    }
    for (const material of this.bodyMaterials) applyFinishPreview(material, 'original')
  }

  // -- saving ----------------------------------------------------------------

  readPixels(target, width, height) {
    const rgba = new Uint8Array(width * height * 4)
    this.renderer.readRenderTargetPixels(target, 0, 0, width, height, rgba)
    return rgba // row 0 = v 0 = the top row of the image file, like the source
  }

  /**
   * Everything a skin needs: the painted colour textures and the finish
   * ("maps") textures, encoded as files.
   * @param {object} args
   * @param {import('@shared/kn5Model.js').Kn5Model} args.model
   * @param {{name: string, format: string, bytes: Uint8Array}[]|null} args.skinFiles
   * @param {{paint: object, finish: string, decals: object[]}} args.edit
   * @param {{s3tc: boolean, rgtc: boolean, bptc: boolean}} args.gpu
   * @returns {Promise<{ files: {name: string, bytes: Uint8Array}[],
   *   bases: {name: string, bytes: Uint8Array}[], warnings: string[] }>}
   *   bases = the unedited source of every written texture (for re-editing)
   */
  async exportSkin({ model, skinFiles, edit, gpu }) {
    const files = []
    const bases = []
    const warnings = []
    const sourceOf = (name) => {
      const key = name.toLowerCase()
      return skinFiles?.find((f) => f.name.toLowerCase() === key) ?? model.textures.find((t) => t.name.toLowerCase() === key)
    }

    // 1. Colour textures: already painted for the preview, just read them back.
    for (const group of this.groups) {
      if (!group.ready) {
        warnings.push(`"${group.name}" couldn't be loaded, so it wasn't saved.`)
        continue
      }
      const rgba = this.withRenderer(() => this.readPixels(group.colorA, group.width, group.height))
      files.push({ name: group.name, bytes: await encodeTexture(group.name, { width: group.width, height: group.height, rgba }) })
      const source = sourceOf(group.name)
      if (source) bases.push({ name: group.name, bytes: source.bytes })
    }
    for (const material of this.bodyMaterials) {
      if (!material.userData.diffuseName) {
        warnings.push(`"${material.name}" has no colour texture, so its colour can't be saved in a skin.`)
      }
    }

    // 2. Finish textures (txMaps). Always written, so re-saving after going
    //    back to "Original" really restores the original shine.
    const finishValues = FINISHES[edit.finish]?.maps ?? null
    const mapsKey = (m) => m.userData.mapsName?.toLowerCase()
    const mapsNames = new Map()
    for (const material of this.bodyMaterials) {
      if (material.userData.mapsName) mapsNames.set(mapsKey(material), material.userData.mapsName)
    }
    if (finishValues && mapsNames.size === 0) {
      warnings.push("This car's paint has no finish texture (txMaps), so the finish can't be saved.")
    }
    for (const [key, name] of mapsNames) {
      const source = sourceOf(name)
      if (!source) {
        if (finishValues) warnings.push(`The finish texture "${name}" wasn't found, so the finish can't be saved.`)
        continue
      }
      let texture
      try {
        texture = await createTexture(source, gpu)
      } catch (err) {
        warnings.push(`The finish texture "${name}" can't be read (${err.message}).`)
        continue
      }
      const bodyMeshes = this.meshes.filter((m) => this.bodyIds.has(m.userData.materialId) && mapsKey(this.built.materials[m.userData.materialId]) === key)
      const otherMeshes = this.meshes.filter(
        (m) => !this.bodyIds.has(m.userData.materialId) && mapsKey(this.built.materials[m.userData.materialId]) === key
      )
      const group = { bodyScene: makeScene(bodyMeshes), otherScene: makeScene(otherMeshes) }
      try {
        const rgba = this.withRenderer(() => {
          const paint = { enabled: Boolean(finishValues), color: finishValues ?? [0, 0, 0], keepTexture: false, keepAlpha: true }
          this.composite(group, texture, paint, [])
          return this.readPixels(group.colorA, group.width, group.height)
        })
        files.push({ name, bytes: await encodeTexture(name, { width: group.width, height: group.height, rgba }) })
        bases.push({ name, bytes: source.bytes })
      } finally {
        this.disposeTargets(group)
        disposeScene(group.bodyScene)
        disposeScene(group.otherScene)
        texture.dispose()
      }
    }
    return { files, bases, warnings }
  }

  // -- cleanup ---------------------------------------------------------------

  disposeTargets(group) {
    for (const key of ['colorA', 'colorB', 'maskStatic', 'maskA', 'maskB']) {
      group[key]?.dispose()
      group[key] = null
    }
  }

  disposeGroups() {
    for (const group of this.groups) {
      this.disposeTargets(group)
      disposeScene(group.bodyScene)
      disposeScene(group.otherScene)
    }
    this.groups = []
  }

  dispose() {
    this.restoreMaterials()
    this.disposeGroups()
    for (const m of [this.copyMaterial, this.paintMaterial, this.decalMaterial, this.maskMaterial, this.dilateColorMaterial, this.dilateMaskMaterial]) {
      m.dispose()
    }
    this.quadScene.children[0].geometry.dispose()
  }
}
