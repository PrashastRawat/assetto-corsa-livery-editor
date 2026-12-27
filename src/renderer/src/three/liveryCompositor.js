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
// What gets painted comes in "layers": the body, and the parts (rims,
// calipers, carbon: paintParts.js), each a set of materials with its own
// colour and finish. One "group" per texture those materials use (most
// cars: one livery texture, e.g. "Skin_00.dds", plus one per part):
//   1. copy    base texture (skin's or kn5's)           -> colour target
//   2. paint   each layer's triangles: solid colour, tint, or "keep details"
//   3. decals  each sticker (and mirrored twin), blended, on EVERY part that
//              uses a body texture: paint, but also e.g. carbon parts, which
//              keep their own look but can carry stickers like the real car
//              (never wheels and brakes, though: paintParts.js)
//              ("only on this panel" stickers skip other panels, carParts.js;
//              "wrap like vinyl" stickers bend with the surface, vinylWrap.js,
//              and are projected only onto what the wrap couldn't reach)
//   4. dilate  grow the used areas a few pixels, so the game's smaller
//              mip levels don't show thin lines of the old colour
// A "mask" target remembers which pixels some part uses (1) and which are
// unused (0); dilation only ever writes into unused pixels.
//
// Colour targets are sRGB, like the textures: the GPU converts to linear
// light when reading and back when writing, so maths is done correctly and
// untouched pixels come out exactly as they went in.

import * as THREE from 'three'
import { carMeshes, isShown } from './buildCarObject.js'
import { labelParts, partAtHit } from './carParts.js'
import { decalBasis, decalInverseMatrix, expandMirrors, pointInDecal, wrapToPicture } from './decalMath.js'
import { applyFinishPreview, FINISHES } from './finishes.js'
import { createTexture } from './kn5Textures.js'
import { PARTS } from './paintParts.js'
import { setMaterialMap } from './skinTextures.js'
import { encodeTexture } from './textureImage.js'
import { buildSurface, pieceSeeds, unfoldAround, wrapRadius } from './vinylWrap.js'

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

// Just the unwrapping, for meshes that only carry UVs (the wrap pieces).
const UV_ONLY_VERTEX = /* glsl */ `
void main() { gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0); }`

// A square covering the whole target, for whole-image passes.
const QUAD_VERTEX = /* glsl */ `
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`

const COPY_FRAGMENT = /* glsl */ `
uniform sampler2D src;
out highp vec4 outColor;
void main() { outColor = texelFetch(src, ivec2(gl_FragCoord.xy), 0); }`

// mode 0, solid: the colour (alpha 1 for the body, so the game shows exactly
//   this colour, see the detail rule in kn5Materials.js);
// mode 1, tint: base x colour;
// mode 2, keep details: the colour, with the original's light and shade
//   (spokes, edges, baked shadows), so a silver rim becomes a purple rim;
// mode 3, glass: the colour, with `glassAlpha` as its see-through-ness
//   (window tint: alpha 0 = clear, 1 = blacked out);
// mode 4, smoke: the original mixed with the colour by `glassAlpha`, and
//   at least that see-through (smoked light covers).
const PAINT_FRAGMENT = /* glsl */ `
uniform sampler2D baseMap;
uniform vec3 paintColor;
uniform int mode;
uniform bool keepAlpha;
uniform float glassAlpha;
out highp vec4 outColor;
void main() {
  vec4 base = texelFetch(baseMap, ivec2(gl_FragCoord.xy), 0);
  float alpha = keepAlpha ? base.a : 1.0;
  if (mode == 1) {
    outColor = vec4(base.rgb * paintColor, base.a);
  } else if (mode == 3) {
    outColor = vec4(paintColor, glassAlpha);
  } else if (mode == 4) {
    outColor = vec4(mix(base.rgb, paintColor, glassAlpha), max(base.a, glassAlpha));
  } else if (mode == 2) {
    float light = dot(base.rgb, vec3(0.2126, 0.7152, 0.0722)); // brightness (linear light)
    float shade = clamp(pow(light, 0.4545) * 1.25, 0.0, 1.0); // as the eye sees it, light parts = full colour
    outColor = vec4(paintColor * shade, alpha);
  } else {
    outColor = vec4(paintColor, alpha);
  }
}`

const PAINT_MODES = { solid: 0, tint: 1, details: 2, glass: 3, smoke: 4 }

/** A layer's paint, as composite() wants it. */
function layerPaint(edit, layerId) {
  if (layerId === 'body') {
    const { enabled, color, keepTexture } = edit.paint
    return { enabled, color, mode: keepTexture ? 'tint' : 'solid', keepAlpha: false }
  }
  const part = edit.parts?.[layerId]
  if (layerId === 'windows' || layerId === 'lights') {
    const mode = layerId === 'windows' ? 'glass' : 'smoke'
    return { enabled: Boolean(part?.enabled), color: part?.color ?? '#000000', mode, alpha: part?.darkness ?? 0.5, keepAlpha: true }
  }
  // Parts keep their alpha: on see-through materials (the spinning-rim blur) it's the see-through.
  return { enabled: Boolean(part?.enabled), color: part?.color ?? '#ffffff', mode: part?.keepTexture ? 'details' : 'solid', keepAlpha: true }
}

/** A layer's finish (FINISHES key). */
function layerFinish(edit, layerId) {
  return (layerId === 'body' ? edit.finish : edit.parts?.[layerId]?.finish) ?? 'original'
}

// A sticker: find where this pixel's 3D point falls in the sticker's box.
// Outside the box, or on a surface facing away from the sticker: nothing.
// decalPart > 0: "only on this panel", so other panels get nothing either.
const DECAL_FRAGMENT = /* glsl */ `
uniform sampler2D decalMap;
uniform mat4 decalInverse;
uniform vec3 decalNormal;
uniform float opacity;
uniform vec3 tint; // recolour: multiplies the picture (white parts become exactly this colour)
uniform float decalPart;
uniform sampler2D coverMap; // pixels the wrapped version of this sticker covers
uniform bool useCover;
in vec3 vWorldPos;
in vec3 vWorldNormal;
flat in float vPartId;
out highp vec4 outColor;
void main() {
  vec3 p = (decalInverse * vec4(vWorldPos, 1.0)).xyz;
  if (any(greaterThan(abs(p), vec3(0.5)))) discard;
  if (dot(normalize(vWorldNormal), decalNormal) < 0.3) discard; // stop at sharp corners (> ~70°)
  if (decalPart > 0.0 && abs(vPartId - decalPart) > 0.5) discard; // another panel
  if (useCover && texelFetch(coverMap, ivec2(gl_FragCoord.xy), 0).r > 0.5) discard; // already wrapped there
  vec4 picture = texture(decalMap, vec2(p.x + 0.5, 0.5 - p.y));
  outColor = vec4(picture.rgb * tint, picture.a) * opacity;
}`

// A "wrap like vinyl" sticker: vinylWrap.js has laid the surface around the
// sticker flat, so every corner near it carries its flat position (metres
// from the sticker's centre, measured along the surface). toPicture turns
// that into a point of the picture (rotation, size and flip). Only the
// triangles near the sticker are drawn (see wrapPiece).
const WRAP_VERTEX = /* glsl */ `
in vec2 stickerCoord;
out vec2 vCoord;
void main() {
  vCoord = stickerCoord;
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}`

const WRAP_FRAGMENT = /* glsl */ `
uniform sampler2D decalMap;
uniform mat2 toPicture;
uniform float opacity;
uniform vec3 tint; // recolour: multiplies the picture (white parts become exactly this colour)
in vec2 vCoord;
out highp vec4 outColor;
void main() {
  vec2 p = toPicture * vCoord;
  if (any(greaterThan(abs(p), vec2(0.5)))) discard;
  vec4 picture = texture(decalMap, vec2(p.x + 0.5, 0.5 - p.y));
  outColor = vec4(picture.rgb * tint, picture.a) * opacity;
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

/** Does this geometry use tiling UVs (e.g. 1.2 or -0.3), outside the image? */
function uvOutsideImage(geometry) {
  const uv = geometry.attributes.uv
  for (let i = 0; i < uv.count * 2; i++) {
    const v = uv.array[i]
    if (v < -0.001 || v > 1.001) return true
  }
  return false
}

/** The whole-image shift unwrapGeometry gives one triangle (corner UVs t0..t2). */
function tileShift(t0, t1, t2) {
  return new THREE.Vector2(Math.floor(Math.min(t0.x, t1.x, t2.x)), Math.floor(Math.min(t0.y, t1.y, t2.y)))
}

/**
 * Tiling UVs would land outside the image when unwrapped. For such meshes,
 * make a copy where each triangle is shifted by whole image widths back onto
 * the image (same rule as the game's texture repeat).
 */
function unwrapGeometry(geometry) {
  if (!uvOutsideImage(geometry)) return { geometry, owned: false }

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

/**
 * Every mesh that can carry stickers: all meshes whose colour texture is the
 * colour texture of a paint material (so carbon parts sharing the livery
 * image too), except wheels and brakes. Used here and by StickerTool for
 * mouse hits.
 * @param {object} built        from buildCarObject
 * @param {Iterable<number>} bodyIds paint material ids
 * @param {Set<number>} [noStickerIds] materials that never get stickers (noStickerMaterialIds)
 */
export function liveryMeshes(built, bodyIds, noStickerIds = new Set()) {
  const ids = new Set(bodyIds)
  const keyOf = (material) => material?.userData.diffuseName?.toLowerCase()
  const keys = new Set(built.materials.filter((_m, id) => ids.has(id) && !noStickerIds.has(id)).map(keyOf).filter(Boolean))
  return carMeshes(built.object).filter((m) => {
    const id = m.userData.materialId
    return !noStickerIds.has(id) && (ids.has(id) || keys.has(keyOf(built.materials[id])))
  })
}

/** A small scene of triangles that only carry UVs (and flat sticker positions), or null if none. */
function uvScene({ uvs, flat }) {
  if (uvs.length === 0) return null
  const geometry = new THREE.BufferGeometry()
  const positions = new Float32Array((uvs.length / 2) * 3) // unused by the shaders, but three.js needs it
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2))
  geometry.setAttribute('stickerCoord', new THREE.BufferAttribute(new Float32Array(flat), 2))
  const mesh = new THREE.Mesh(geometry)
  mesh.frustumCulled = false
  const scene = new THREE.Scene()
  scene.matrixWorldAutoUpdate = false
  scene.add(mesh)
  return scene
}

// ------------------------------------------------------------- compositor --

export class LiveryCompositor {
  /** @param {THREE.WebGLRenderer} renderer  the 3D view's renderer */
  constructor(renderer) {
    this.renderer = renderer
    this.camera = new THREE.Camera() // unused by our shaders, but render() needs one
    this.groups = []
    this.layers = [] // the body and the parts being painted (setup)
    this.stickerTextures = new Map() // image id -> THREE.Texture
    this.targets = [] // shown sticker-able meshes with their boxes, for surfaceAt()
    this.surfaceCache = new Map() // sticker position -> what's under it
    this.wrapSurface = null // vinylWrap.js surface, built the first time it's needed
    this.wrapCache = new Map() // sticker position + size -> flat coordinates and pieces to draw

    this.quadScene = new THREE.Scene()
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2))
    quad.frustumCulled = false
    this.quadScene.add(quad)

    this.copyMaterial = shaderMaterial(QUAD_VERTEX, COPY_FRAGMENT, { src: { value: null } })
    this.paintMaterial = shaderMaterial(UNWRAP_VERTEX, PAINT_FRAGMENT, {
      baseMap: { value: null },
      paintColor: { value: new THREE.Color() },
      mode: { value: 0 },
      keepAlpha: { value: false },
      glassAlpha: { value: 0.5 }
    })
    this.decalMaterial = shaderMaterial(
      DECAL_VERTEX,
      DECAL_FRAGMENT,
      {
        decalMap: { value: null },
        decalInverse: { value: new THREE.Matrix4() },
        decalNormal: { value: new THREE.Vector3() },
        opacity: { value: 1 },
        tint: { value: new THREE.Color(1, 1, 1) },
        decalPart: { value: 0 },
        coverMap: { value: null },
        useCover: { value: false }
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
    this.wrapMaterial = shaderMaterial(
      WRAP_VERTEX,
      WRAP_FRAGMENT,
      {
        decalMap: { value: null },
        toPicture: { value: new Float32Array(4) },
        opacity: { value: 1 },
        tint: { value: new THREE.Color(1, 1, 1) }
      },
      {
        transparent: true,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor
      }
    )
    this.maskMaterial = shaderMaterial(UNWRAP_VERTEX, MASK_FRAGMENT, { value: { value: 1 } })
    this.coverMaterial = shaderMaterial(UV_ONLY_VERTEX, MASK_FRAGMENT, { value: { value: 1 } })
    this.dilateColorMaterial = shaderMaterial(QUAD_VERTEX, DILATE_COLOR_FRAGMENT, {
      colorTex: { value: null },
      maskTex: { value: null }
    })
    this.dilateMaskMaterial = shaderMaterial(QUAD_VERTEX, DILATE_MASK_FRAGMENT, { maskTex: { value: null } })
  }

  /**
   * Decide which textures get painted, and where stickers can go. Call again
   * when the car, the paint materials or the parts' materials change (not
   * for colours: those only need render()).
   * @param {object} built        from buildCarObject
   * @param {object} layers
   * @param {Set<number>} layers.bodyIds        paint material ids
   * @param {{id: string, materialIds: Set<number>}[]} [layers.parts]  rims, calipers... (paintParts.js)
   * @param {Set<number>} [layers.noStickerIds] materials that never get stickers
   */
  setup(built, { bodyIds, parts = [], noStickerIds = new Set() }) {
    this.restoreMaterials()
    this.disposeGroups()
    built.object.updateMatrixWorld(true)
    const meshes = carMeshes(built.object)
    const diffuseKey = (m) => m?.userData.diffuseName?.toLowerCase()

    // Everything a sticker can go on. Panels are numbered before the proxies
    // are made, so copies of the geometry carry the numbers too. Kept if only
    // the parts changed: then the wrap surface needn't be built again.
    const stickerKey = `${[...bodyIds].sort()}|${[...noStickerIds].sort()}`
    if (this.built !== built || this.stickerKey !== stickerKey) {
      const stickerMeshes = liveryMeshes(built, bodyIds, noStickerIds)
      labelParts(built, stickerMeshes)
      for (const mesh of stickerMeshes) mesh.userData.uvWraps = uvOutsideImage(mesh.geometry)
      this.targets = stickerMeshes
        .filter(isShown)
        .map((mesh) => ({ mesh, box: new THREE.Box3().setFromObject(mesh) }))
      this.surfaceCache = new Map()
      this.stickerMeshes = stickerMeshes
      this.clearWrapCache()
      this.wrapSurface = null
      this.stickerKey = stickerKey
    }
    this.built = built

    // The layers, and one group per texture they use.
    this.layers = [{ id: 'body', materialIds: bodyIds }, ...parts.filter((part) => part.materialIds.size > 0)]
    const stickerSet = new Set(this.stickerMeshes)
    const byKey = new Map()
    for (const layer of this.layers) {
      for (const id of layer.materialIds) {
        const key = diffuseKey(built.materials[id])
        if (key && !byKey.has(key)) byKey.set(key, { key, name: built.materials[id].userData.diffuseName })
      }
    }
    for (const group of byKey.values()) {
      // Every material showing this texture uses the painted result in the preview.
      group.materials = built.materials.filter((m) => diffuseKey(m) === group.key)
      const all = meshes.filter((m) => diffuseKey(built.materials[m.userData.materialId]) === group.key)
      group.allScene = makeScene(all) // which pixels are used at all (the mask)
      group.layerScenes = this.layers
        .map((layer) => ({ id: layer.id, meshes: all.filter((m) => layer.materialIds.has(m.userData.materialId)) }))
        .filter((layer) => layer.meshes.length > 0)
        .map((layer) => ({ id: layer.id, scene: makeScene(layer.meshes) }))
      group.stickerMeshes = all.filter((m) => stickerSet.has(m))
      group.stickerScene = group.stickerMeshes.length > 0 ? makeScene(group.stickerMeshes) : null
      group.hasBody = group.layerScenes.some((layer) => layer.id === 'body')
    }
    this.groups = [...byKey.values()]
    this.meshes = meshes
  }

  /** The three.js materials of a layer. */
  layerMaterials(layer) {
    return [...layer.materialIds].map((id) => this.built.materials[id]).filter(Boolean)
  }

  /**
   * What's under a sticker's centre: a short ray is shot from just above it
   * straight into the surface. Returns null if nothing was hit, otherwise
   *   part     the panel number ("only on this panel")
   *   mesh     the mesh hit, and corners: the 3 vertex numbers of the triangle
   */
  surfaceAt(decal) {
    const key = [decal.x, decal.y, decal.z, decal.nx, decal.ny, decal.nz].join()
    if (this.surfaceCache.has(key)) return this.surfaceCache.get(key)

    const carMatrix = this.built.object.matrixWorld
    const { center, n } = decalBasis(decal)
    const start = center.clone().addScaledVector(n, 0.05).applyMatrix4(carMatrix)
    const direction = n.clone().negate().transformDirection(carMatrix)
    // Only test meshes near the sticker: much faster on big cars.
    const near = this.targets.filter(({ box }) => box.distanceToPoint(start) < 0.1).map(({ mesh }) => mesh)
    const hit = new THREE.Raycaster(start, direction, 0, 0.15).intersectObjects(near, false)[0]
    const surface = hit ? { part: partAtHit(hit), mesh: hit.object, corners: [hit.face.a, hit.face.b, hit.face.c] } : null

    if (this.surfaceCache.size > 500) this.surfaceCache.clear()
    this.surfaceCache.set(key, surface)
    return surface
  }

  // -- wrap like vinyl -------------------------------------------------------

  /**
   * A wrapped sticker's flat coordinates, and per texture group what to
   * draw: { sticker, blocked } (each a small scene, or null). `sticker`: the
   * triangles the walk reached; `blocked`: triangles of pieces that stick
   * out (like a mirror), kept clean. Cached, so changing rotation, flip or
   * opacity reuses it; moving or resizing the sticker computes it again.
   */
  wrapPiece(decal, group) {
    const entry = this.wrapEntry(decal)
    if (!entry.wrap) return null
    if (!entry.pieces.has(group.key)) entry.pieces.set(group.key, this.wrapScenes(group, decal, entry.wrap, entry.radius))
    return entry.pieces.get(group.key)
  }

  /** The cached part of wrapPiece: { wrap, radius, pieces }. */
  wrapEntry(decal) {
    const radius = wrapRadius(decal.width, decal.width * decal.aspect)
    const key = [decal.x, decal.y, decal.z, decal.nx, decal.ny, decal.nz, decal.width, decal.aspect, Boolean(decal.panelOnly)].join()
    let entry = this.wrapCache.get(key)
    if (!entry) {
      entry = { wrap: this.unfold(decal, radius), radius, pieces: new Map() }
      if (this.wrapCache.size > 40) this.clearWrapCache()
      this.wrapCache.set(key, entry)
    }
    return entry
  }

  /**
   * Lay the surface around the sticker flat (vinylWrap.js).
   * @returns {{ coords: Float32Array, blocked: Set<number> } | null} null if not on the car
   */
  unfold(decal, radius) {
    const hit = this.surfaceAt(decal)
    if (!hit) return null
    this.wrapSurface ??= buildSurface(this.stickerMeshes, this.built.object.matrixWorld.clone().invert())
    const surface = this.wrapSurface
    const meshIndex = surface.meshIndex.get(hit.mesh)
    // The flat axes: the sticker's right and up WITHOUT its rotation, so
    // rotating it later only changes toPicture, not the cached coordinates.
    const { center, n, r, u } = decalBasis({ ...decal, rotation: 0 })
    const start = { nodes: hit.corners.map((v) => surface.vertexNode[meshIndex][v]), point: center, normal: n, right: r, up: u }
    // Other separate pieces under the sticker get their own starting point
    // (or are blocked if they stick out), unless it should stay on its own
    // panel. The box is a square as wide as the sticker's diagonal, so
    // turning the sticker needs no new walk.
    let blocked = new Set()
    if (!decal.panelOnly) {
      const square = { ...decal, rotation: 0, flip: false, width: Math.hypot(decal.width, decal.width * decal.aspect), aspect: 1 }
      const found = pieceSeeds(surface, start, decalInverseMatrix(square), radius)
      start.seeds = found.seeds
      blocked = found.blocked
    }
    return { coords: unfoldAround(surface, start, radius), blocked }
  }

  /**
   * Which point of a sticker's picture is at a spot on the car: { x, y }, 0..1
   * across and down (outside that: next to the picture). For cutting on the car.
   * @param {object} decal
   * @param {THREE.Vector3} point     the spot, car space
   * @param {{ object: THREE.Mesh, face: object }} hit  the raycaster's hit there
   */
  pictureAt(decal, point, hit) {
    if (decal.fit === 'wrap') {
      const flat = this.flatAt(decal, point, hit)
      if (flat) {
        const [a, b, c, d] = wrapToPicture(decal)
        return { x: 0.5 + a * flat.x + c * flat.y, y: 0.5 - b * flat.x - d * flat.y }
      }
    }
    const p = pointInDecal(decal, point)
    return { x: p.x + 0.5, y: 0.5 - p.y }
  }

  /** A spot on the car laid flat (see unfold), blended from its triangle's corners; null if the wrap doesn't reach it. */
  flatAt(decal, point, hit) {
    const wrap = this.wrapEntry(decal).wrap
    const m = this.wrapSurface?.meshIndex.get(hit.object)
    if (!wrap || m === undefined) return null
    const P = this.wrapSurface.positions
    const nodes = [hit.face.a, hit.face.b, hit.face.c].map((v) => this.wrapSurface.vertexNode[m][v])
    if (nodes.some((node) => Number.isNaN(wrap.coords[node * 2]))) return null
    const share = THREE.Triangle.getBarycoord(point, ...nodes.map((node) => new THREE.Vector3().fromArray(P, node * 3)), new THREE.Vector3())
    if (!share) return null
    const mix = (k) => share.x * wrap.coords[nodes[0] * 2 + k] + share.y * wrap.coords[nodes[1] * 2 + k] + share.z * wrap.coords[nodes[2] * 2 + k]
    return { x: mix(0), y: mix(1) }
  }

  /**
   * This texture group's triangles near the sticker: reached ones, and
   * blocked ones. A triangle the walk only partly reached (at the edge of
   * where it may go, e.g. where the surface turns away) is kept too: its
   * missing corners continue flat from a reached corner, so the sticker's
   * edge isn't a staircase of missing triangles.
   */
  wrapScenes(group, decal, { coords, blocked }, radius) {
    const surface = this.wrapSurface
    const P = surface.positions
    const center = new THREE.Vector3(decal.x, decal.y, decal.z)
    const { r: right, u: up } = decalBasis({ ...decal, rotation: 0 }) // the flat axes (see unfold)
    const step = new THREE.Vector3()
    const flatOf = (node, nodes) => {
      if (!Number.isNaN(coords[node * 2])) return [coords[node * 2], coords[node * 2 + 1]]
      const from = nodes.find((n) => !Number.isNaN(coords[n * 2]))
      step.set(P[node * 3] - P[from * 3], P[node * 3 + 1] - P[from * 3 + 1], P[node * 3 + 2] - P[from * 3 + 2])
      // Keep the step's full length: round a sharp bend, a short flat step
      // would pull a far corner back into the picture (a long red "fin").
      const x = step.dot(right)
      const y = step.dot(up)
      const flat = Math.hypot(x, y)
      const scale = flat > 1e-9 ? step.length() / flat : 0
      return [coords[from * 2] + x * scale, coords[from * 2 + 1] + y * scale]
    }
    const reached = { uvs: [], flat: [] }
    const keepClean = { uvs: [], flat: [] }
    const corner = [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()]
    for (const mesh of group.stickerMeshes) {
      const m = surface.meshIndex.get(mesh)
      if (m === undefined || surface.boxes[m].distanceToPoint(center) > radius) continue
      const nodeOf = surface.vertexNode[m]
      const { uv } = mesh.geometry.attributes
      const index = mesh.geometry.index?.array
      const triangles = index ? index.length : mesh.geometry.attributes.position.count
      for (let t = 0; t < triangles; t += 3) {
        // This runs for every triangle near the sticker, for every step of a
        // drag: nothing is created until a triangle turns out to be needed.
        const a = index ? index[t] : t
        const b = index ? index[t + 1] : t + 1
        const c = index ? index[t + 2] : t + 2
        let target = null
        if (!Number.isNaN(coords[nodeOf[a] * 2]) || !Number.isNaN(coords[nodeOf[b] * 2]) || !Number.isNaN(coords[nodeOf[c] * 2])) target = reached
        else if (blocked.size > 0 && blocked.has(surface.pieces[nodeOf[a]])) target = keepClean
        if (!target) continue
        const vs = [a, b, c]
        const nodes = vs.map((v) => nodeOf[v])
        vs.forEach((v, k) => corner[k].fromBufferAttribute(uv, v))
        const shift = mesh.userData.uvWraps ? tileShift(...corner) : null
        for (let k = 0; k < 3; k++) {
          target.uvs.push(corner[k].x - (shift?.x ?? 0), corner[k].y - (shift?.y ?? 0))
          if (target === reached) target.flat.push(...flatOf(nodes[k], nodes))
          else target.flat.push(0, 0)
        }
      }
    }
    const sticker = uvScene(reached)
    const blockedScene = uvScene(keepClean)
    return sticker || blockedScene ? { sticker, blocked: blockedScene } : null
  }

  clearWrapCache() {
    for (const entry of this.wrapCache.values()) {
      for (const piece of entry.pieces.values()) {
        piece?.sticker?.children[0].geometry.dispose()
        piece?.blocked?.children[0].geometry.dispose()
      }
    }
    this.wrapCache.clear()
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
      cover: maskTarget(width, height), // what a wrapped sticker covers (drawWrappedDecal)
      maskReady: false
    })
  }

  drawMask(group) {
    const r = this.renderer
    r.setRenderTarget(group.maskStatic)
    r.setClearColor(0x000000, 0)
    r.clear(true, false, false)
    this.maskMaterial.uniforms.value.value = 1 // used by some part
    this.draw(group.allScene, this.maskMaterial, group.maskStatic)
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
   * @param {{scene: THREE.Scene, paint: object}[]} layers  what to paint where; paint =
   *   { enabled, color ("#rrggbb" or [r,g,b]), mode ('solid'|'tint'|'details'), keepAlpha }
   * @param {object[]} decals stickers to draw (already including mirrored twins)
   */
  composite(group, base, layers, decals) {
    const { width, height } = textureSize(base)
    const srgb = isSrgb(base)
    this.ensureTargets(group, width, height, srgb)
    if (!group.maskReady) this.drawMask(group)

    this.copyMaterial.uniforms.src.value = base
    this.draw(this.quadScene, this.copyMaterial, group.colorA)

    for (const { scene, paint } of layers) {
      if (!paint.enabled) continue
      const u = this.paintMaterial.uniforms
      u.baseMap.value = base
      u.paintColor.value.copy(shaderColor(paint.color, srgb))
      u.mode.value = PAINT_MODES[paint.mode] ?? 0
      u.keepAlpha.value = Boolean(paint.keepAlpha)
      u.glassAlpha.value = paint.alpha ?? 0.5
      this.draw(scene, this.paintMaterial, group.colorA)
    }

    for (const decal of decals) {
      const texture = this.stickerTextures.get(decal.imageId)
      if (!texture) continue // picture still loading
      if (decal.fit === 'wrap') this.drawWrappedDecal(group, decal, texture)
      else this.drawProjectedDecal(group, decal, texture)
    }

    this.dilate(group)
  }

  /**
   * A sticker projected onto the body, on every part using this texture.
   * `cover` (optional): skip the pixels a wrapped version already painted.
   */
  drawProjectedDecal(group, decal, texture, cover = null) {
    // Stickers are stored in car space; the shader works in world space.
    const carMatrix = this.built.object.matrixWorld
    const u = this.decalMaterial.uniforms
    u.decalMap.value = texture
    u.decalInverse.value.multiplyMatrices(decalInverseMatrix(decal), carMatrix.clone().invert())
    u.decalNormal.value.copy(decalBasis(decal).n).transformDirection(carMatrix)
    u.opacity.value = decal.opacity
    u.tint.value.copy(shaderColor(decal.tint ?? '#ffffff', group.srgb))
    u.decalPart.value = decal.panelOnly ? (this.surfaceAt(decal)?.part ?? 0) : 0
    u.coverMap.value = cover
    u.useCover.value = Boolean(cover)
    this.draw(group.stickerScene, this.decalMaterial, group.colorA)
  }

  /**
   * A sticker wrapped onto the surface like vinyl (vinylWrap.js). The wrap
   * stops where the surface is cut (a gap between panels, or a car built
   * from many small loose pieces); there, the same sticker is projected
   * instead, so it still looks whole. Near the sticker both ways measure
   * the same distances, so they meet up across a gap.
   */
  drawWrappedDecal(group, decal, texture) {
    const piece = this.wrapPiece(decal, group)
    if (piece) {
      // 1. Remember which pixels are taken care of: the wrapped surface, and
      //    pieces that stick out (like a mirror), which stay clean...
      const r = this.renderer
      r.setRenderTarget(group.cover)
      r.setClearColor(0x000000, 0)
      r.clear(true, false, false)
      if (piece.sticker) this.draw(piece.sticker, this.coverMaterial, group.cover)
      if (piece.blocked) this.draw(piece.blocked, this.coverMaterial, group.cover)
      // 2. ...draw the wrapped sticker...
      if (piece.sticker) {
        const u = this.wrapMaterial.uniforms
        u.decalMap.value = texture
        u.toPicture.value.set(wrapToPicture(decal))
        u.opacity.value = decal.opacity
        u.tint.value.copy(shaderColor(decal.tint ?? '#ffffff', group.srgb))
        this.draw(piece.sticker, this.wrapMaterial, group.colorA)
      }
    }
    // 3. ...and project it everywhere else. "Only on this panel": stay on the wrapped surface.
    if (piece?.sticker && decal.panelOnly) return
    this.drawProjectedDecal(group, decal, texture, piece ? group.cover.texture : null)
  }

  /**
   * Repaint every livery texture for the current edit and show the result.
   * @param {{paint: object, finish: string, parts: object, decals: object[]}} edit
   */
  render(edit) {
    if (!this.built) return
    const decals = expandMirrors(edit.decals.filter((d) => !d.hidden)) // hidden layers aren't drawn (or saved)
    this.withRenderer(() => {
      for (const group of this.groups) {
        const base = group.materials[0]?.userData.baseMap
        const layers = group.layerScenes.map(({ id, scene }) => ({ scene, paint: layerPaint(edit, id) }))
        // A texture with only parts that show their original colour (and no
        // stickers) stays untouched: shown as it is, and not saved.
        group.wanted = group.hasBody || Boolean(group.stickerScene) || layers.some((l) => l.paint.enabled)
        group.ready = Boolean(base) && group.wanted
        if (!group.ready) continue
        // Unchanged since last time (e.g. the rims while a sticker is dragged): nothing to do.
        const key = group.stickerScene ? null : JSON.stringify([base.uuid, layers.map((l) => l.paint)])
        if (key && key === group.lastKey) continue
        this.composite(group, base, layers, group.stickerScene ? decals : [])
        group.lastKey = key
      }
    })

    // Preview: the painted images, the finishes, and a plain colour for paint
    // materials that have no texture at all (rare; that colour can't be saved).
    for (const group of this.groups) {
      for (const material of group.materials) {
        setMaterialMap(material, group.ready ? group.colorA.texture : material.userData.baseMap)
        if (group.ready) material.color.set(0xffffff)
      }
    }
    for (const layer of this.layers) {
      for (const material of this.layerMaterials(layer)) applyFinishPreview(material, layerFinish(edit, layer.id))
    }
    for (const material of this.layerMaterials(this.layers[0])) {
      if (!material.userData.diffuseName && edit.paint.enabled) material.color.set(edit.paint.color)
    }
  }

  /** Put the plain base textures back (paint materials changed, or teardown). */
  restoreMaterials() {
    for (const group of this.groups) {
      for (const material of group.materials) setMaterialMap(material, material.userData.baseMap)
    }
    for (const layer of this.layers ?? []) {
      for (const material of this.layerMaterials(layer)) applyFinishPreview(material, 'original')
    }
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
    // The screen may be showing a design that's only being tried on
    // (render(previewEdit), see CarModel.jsx): paint exactly the edit being
    // saved, so the skin's files match its project.json.
    this.render(edit)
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
        // (A texture with only parts in their original colours isn't needed at all.)
        if (group.wanted) warnings.push(`"${group.name}" couldn't be loaded, so it wasn't saved.`)
        continue
      }
      const rgba = this.withRenderer(() => this.readPixels(group.colorA, group.width, group.height))
      files.push({ name: group.name, bytes: await encodeTexture(group.name, { width: group.width, height: group.height, rgba }) })
      const source = sourceOf(group.name)
      if (source) bases.push({ name: group.name, bytes: source.bytes })
    }
    for (const layer of this.layers) {
      if (!layerPaint(edit, layer.id).enabled && layer.id !== 'body') continue
      for (const material of this.layerMaterials(layer)) {
        if (!material.userData.diffuseName) {
          warnings.push(`"${material.name}" has no colour texture, so its colour can't be saved in a skin.`)
        }
      }
    }

    // 2. Finish textures (txMaps). The body's are always written, so
    //    re-saving after going back to "Original" really restores the
    //    original shine (for parts, useSkinSaving puts the originals back).
    const finishValues = (layer) => FINISHES[layerFinish(edit, layer.id)]?.maps ?? null
    const mapsKey = (m) => m.userData.mapsName?.toLowerCase()
    // lower-case name -> { name, finish: does a layer using it have a finish chosen? }
    const mapsTextures = new Map()
    for (const layer of this.layers) {
      if (layer.id !== 'body' && !finishValues(layer)) continue
      const named = this.layerMaterials(layer).filter((material) => material.userData.mapsName)
      for (const material of named) {
        const entry = mapsTextures.get(mapsKey(material)) ?? { name: material.userData.mapsName, finish: false }
        entry.finish ||= Boolean(finishValues(layer))
        mapsTextures.set(mapsKey(material), entry)
      }
      if (finishValues(layer) && named.length === 0) {
        const what = layer.id === 'body' ? "This car's paint has" : `The ${PARTS.find((p) => p.id === layer.id)?.label.toLowerCase()} have`
        warnings.push(`${what} no finish texture (txMaps), so the finish can't be saved.`)
      }
    }
    for (const [key, { name, finish }] of mapsTextures) {
      // A texture that can't be used is only worth a warning if a finish was
      // chosen: otherwise the car simply keeps its original shine.
      const source = sourceOf(name)
      if (!source) {
        if (finish) warnings.push(`The finish texture "${name}" wasn't found, so the finish can't be saved.`)
        continue
      }
      let texture
      try {
        texture = await createTexture(source, gpu)
      } catch (err) {
        if (finish) warnings.push(`The finish texture "${name}" can't be read (${err.message}).`)
        continue
      }
      const usesThis = (m) => mapsKey(this.built.materials[m.userData.materialId]) === key
      const group = { allScene: makeScene(this.meshes.filter(usesThis)) }
      // Each layer's finish values, painted like a solid colour on its own triangles.
      const layers = this.layers.map((layer) => {
        const values = finishValues(layer)
        const meshes = this.meshes.filter((m) => layer.materialIds.has(m.userData.materialId) && usesThis(m))
        return { scene: makeScene(meshes), paint: { enabled: Boolean(values), color: values ?? [0, 0, 0], mode: 'solid', keepAlpha: true } }
      })
      try {
        const rgba = this.withRenderer(() => {
          this.composite(group, texture, layers, [])
          return this.readPixels(group.colorA, group.width, group.height)
        })
        files.push({ name, bytes: await encodeTexture(name, { width: group.width, height: group.height, rgba }) })
        bases.push({ name, bytes: source.bytes })
      } finally {
        this.disposeTargets(group)
        disposeScene(group.allScene)
        layers.forEach((layer) => disposeScene(layer.scene))
        texture.dispose()
      }
    }
    return { files, bases, warnings }
  }

  // -- cleanup ---------------------------------------------------------------

  disposeTargets(group) {
    for (const key of ['colorA', 'colorB', 'maskStatic', 'maskA', 'maskB', 'cover']) {
      group[key]?.dispose()
      group[key] = null
    }
    group.lastKey = null
  }

  disposeGroups() {
    for (const group of this.groups) {
      this.disposeTargets(group)
      disposeScene(group.allScene)
      group.layerScenes.forEach((layer) => disposeScene(layer.scene))
      disposeScene(group.stickerScene)
    }
    this.groups = []
  }

  dispose() {
    this.restoreMaterials()
    this.clearWrapCache()
    this.disposeGroups()
    for (const m of [this.copyMaterial, this.paintMaterial, this.decalMaterial, this.wrapMaterial, this.maskMaterial, this.coverMaterial, this.dilateColorMaterial, this.dilateMaskMaterial]) {
      m.dispose()
    }
    this.quadScene.children[0].geometry.dispose()
  }
}
