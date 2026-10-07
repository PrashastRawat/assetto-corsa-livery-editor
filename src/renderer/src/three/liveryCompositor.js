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
//   2. paint   the PAINT materials' triangles: solid colour or tint
//   3. decals  each sticker (and mirrored twin), blended, on EVERY part that
//              uses this texture: paint, but also e.g. carbon parts, which
//              keep their own look but can carry stickers like the real car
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
import { decalBasis, decalInverseMatrix, expandMirrors, wrapToPicture } from './decalMath.js'
import { applyFinishPreview, FINISHES } from './finishes.js'
import { createTexture } from './kn5Textures.js'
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
 * image too). Used here and by StickerTool for mouse hits.
 * @param {object} built        from buildCarObject
 * @param {Iterable<number>} bodyIds paint material ids
 */
export function liveryMeshes(built, bodyIds) {
  const ids = new Set(bodyIds)
  const keyOf = (material) => material?.userData.diffuseName?.toLowerCase()
  const keys = new Set(built.materials.filter((_m, id) => ids.has(id)).map(keyOf).filter(Boolean))
  return carMeshes(built.object).filter(
    (m) => ids.has(m.userData.materialId) || keys.has(keyOf(built.materials[m.userData.materialId]))
  )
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
    this.bodyMaterials = []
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

    // Everything a sticker can go on. Panels are numbered before the proxies
    // are made, so copies of the geometry carry the numbers too.
    const stickerMeshes = liveryMeshes(built, bodyIds)
    labelParts(built, stickerMeshes)
    for (const mesh of stickerMeshes) mesh.userData.uvWraps = uvOutsideImage(mesh.geometry)
    this.targets = stickerMeshes
      .filter(isShown)
      .map((mesh) => ({ mesh, box: new THREE.Box3().setFromObject(mesh) }))
    this.surfaceCache = new Map()
    this.stickerMeshes = stickerMeshes
    this.clearWrapCache()
    this.wrapSurface = null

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
      group.meshes = [...bodyMeshes, ...otherMeshes]
      group.bodyScene = makeScene(bodyMeshes)
      group.otherScene = makeScene(otherMeshes)
    }
    this.groups = [...byKey.values()]
    this.bodyIds = bodyIds
    this.bodyMaterials = built.materials.filter((_m, id) => bodyIds.has(id))
    this.meshes = meshes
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
    const radius = wrapRadius(decal.width, decal.width * decal.aspect)
    const key = [decal.x, decal.y, decal.z, decal.nx, decal.ny, decal.nz, decal.width, decal.aspect, Boolean(decal.panelOnly)].join()
    let entry = this.wrapCache.get(key)
    if (!entry) {
      entry = { wrap: this.unfold(decal, radius), pieces: new Map() }
      if (this.wrapCache.size > 40) this.clearWrapCache()
      this.wrapCache.set(key, entry)
    }
    if (!entry.wrap) return null
    if (!entry.pieces.has(group.key)) entry.pieces.set(group.key, this.wrapScenes(group, decal, entry.wrap, radius))
    return entry.pieces.get(group.key)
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
      return [coords[from * 2] + step.dot(right), coords[from * 2 + 1] + step.dot(up)]
    }
    const reached = { uvs: [], flat: [] }
    const keepClean = { uvs: [], flat: [] }
    const corner = [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()]
    for (const mesh of group.meshes) {
      const m = surface.meshIndex.get(mesh)
      if (m === undefined || surface.boxes[m].distanceToPoint(center) > radius) continue
      const nodeOf = surface.vertexNode[m]
      const { uv } = mesh.geometry.attributes
      const index = mesh.geometry.index
      const triangles = index ? index.count : mesh.geometry.attributes.position.count
      for (let t = 0; t < triangles; t += 3) {
        const vs = [0, 1, 2].map((k) => (index ? index.getX(t + k) : t + k))
        const nodes = vs.map((v) => nodeOf[v])
        let target = null
        if (nodes.some((node) => !Number.isNaN(coords[node * 2]))) target = reached
        else if (blocked.has(surface.pieces[nodes[0]])) target = keepClean
        if (!target) continue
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
    this.draw(group.otherScene, this.maskMaterial, group.maskStatic)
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
    this.draw(group.bodyScene, this.decalMaterial, group.colorA)
    this.draw(group.otherScene, this.decalMaterial, group.colorA)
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
    for (const key of ['colorA', 'colorB', 'maskStatic', 'maskA', 'maskB', 'cover']) {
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
    this.clearWrapCache()
    this.disposeGroups()
    for (const m of [this.copyMaterial, this.paintMaterial, this.decalMaterial, this.wrapMaterial, this.maskMaterial, this.coverMaterial, this.dilateColorMaterial, this.dilateMaskMaterial]) {
      m.dispose()
    }
    this.quadScene.children[0].geometry.dispose()
  }
}
