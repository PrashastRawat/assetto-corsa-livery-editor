// Parser for Assetto Corsa's .kn5 model format.
//
// A kn5 file is laid out as four blocks, one after another:
//
//   1. HEADER     "sc6969" + version number (+ one extra number in version 6)
//   2. TEXTURES   count, then for each: name + the raw image file (DDS/PNG)
//   3. MATERIALS  count, then for each: name, shader, settings, texture slots
//   4. NODE TREE  one root node; every node lists its children, recursively.
//                 Mesh nodes carry the actual triangles.
//
// We read them in that order with a BinaryReader. If anything doesn't fit
// the layout, or the file carries an encrypted block (protected mods), we
// throw a Kn5Error. We never try to "fix", decrypt or unlock a file.

// A relative path (not the '@shared' alias) on purpose: the parser has no
// Electron dependencies, so plain Node scripts and tests can use it directly.
import { NODE_TYPE } from '../../shared/kn5Model.js'
import { BinaryReader } from './BinaryReader.js'
import { Kn5Error } from './Kn5Error.js'

const MAGIC = 'sc6969'
const SUPPORTED_VERSIONS = [5, 6]
const MAX_TREE_DEPTH = 200

// Node type numbers as stored in the file.
const NODE_CLASS = { 1: NODE_TYPE.BASE, 2: NODE_TYPE.MESH, 3: NODE_TYPE.SKINNED_MESH }

// Bytes per vertex: position(3 floats) normal(3) uv(2) tangent(3) = 11 floats.
// Skinned vertices add bone weights(4) and bone indices(4) = 19 floats.
const MESH_VERTEX_BYTES = 44
const SKINNED_VERTEX_BYTES = 76

/**
 * Parse a whole kn5 file.
 * @param {Uint8Array} bytes  the file contents
 * @returns {import('@shared/kn5Model.js').Kn5Model}
 */
export function parseKn5(bytes) {
  try {
    return parse(new BinaryReader(bytes))
  } catch (err) {
    if (err instanceof Kn5Error) throw err
    // Anything else (e.g. out of memory from a nonsense size) is still "unreadable".
    throw Kn5Error.unreadable(err.message)
  }
}

function parse(r) {
  // --- 1. HEADER ---------------------------------------------------------
  if (r.remaining < 10 || latin1(r.bytes.subarray(0, 6)) !== MAGIC) throw Kn5Error.notKn5()
  r.skip(6)
  const version = r.i32('version')
  if (!SUPPORTED_VERSIONS.includes(version)) throw Kn5Error.unsupportedVersion(version)
  if (version >= 6) r.i32('version 6 header value') // not needed to display the model

  // --- 2. TEXTURES -------------------------------------------------------
  const textures = []
  const textureCount = r.count(12, 'texture')
  for (let i = 0; i < textureCount; i++) textures.push(readTexture(r))

  // --- 3. MATERIALS ------------------------------------------------------
  const materials = []
  const materialCount = r.count(18, 'material')
  for (let i = 0; i < materialCount; i++) materials.push(readMaterial(r))

  // --- 4. NODE TREE ------------------------------------------------------
  const root = readNode(r, { materialCount }, 0)

  // --- After the tree: normally nothing. -----------------------------------
  const warnings = []
  if (r.remaining > 0) {
    const blockName = protectionBlockName(r)
    if (blockName) {
      throw Kn5Error.protected(
        `found a ${r.remaining}-byte block of named entries after the node tree (first: "${blockName}")`
      )
    }
    warnings.push(`${r.remaining} extra bytes after the node tree were ignored.`)
  }
  return { version, textures, materials, root, warnings }
}

/**
 * Some protected mods append a block of named entries after the node tree,
 * e.g. "ver.<mesh name>.i" / ".k" for every mesh, or "acd.checksum.e". In
 * those files the visible vertex data is deliberately scrambled (the car
 * looks shattered) and the real data is encrypted in that block.
 *
 * Returns the first entry's name if the leftover bytes start like such a
 * block (a 4-byte length, then that many printable characters), else null.
 * We only look at the name: nothing in the block is decoded.
 */
function protectionBlockName(r) {
  if (r.remaining < 8) return null
  const length = r.view.getInt32(r.offset, true)
  if (length < 1 || length > 256 || length + 4 > r.remaining) return null
  const name = latin1(r.bytes.subarray(r.offset + 4, r.offset + 4 + length))
  return /^[\x20-\x7e]+$/.test(name) ? name : null
}

function readTexture(r) {
  r.i32('texture type') // almost always 1 ("active"); not needed
  const name = r.string('texture name')
  const size = r.u32('texture size')
  const bytes = r.bytesCopy(size, `texture "${name}"`)
  return { name, format: detectImageFormat(bytes), bytes }
}

function readMaterial(r) {
  const name = r.string('material name')
  const shader = r.string('shader name')
  const blendMode = r.u8('blend mode')
  const alphaTested = r.bool('alpha test flag')
  const depthMode = r.i32('depth mode')

  const properties = []
  const propertyCount = r.count(44, 'material property')
  for (let i = 0; i < propertyCount; i++) {
    properties.push({
      name: r.string('property name'),
      value: r.f32('property value'),
      vec2: r.vec(2, 'property vec2'),
      vec3: r.vec(3, 'property vec3'),
      vec4: r.vec(4, 'property vec4')
    })
  }

  const samplers = []
  const samplerCount = r.count(12, 'texture slot')
  for (let i = 0; i < samplerCount; i++) {
    samplers.push({
      name: r.string('texture slot name'),
      slot: r.i32('texture slot number'),
      texture: r.string('texture slot texture')
    })
  }

  return { name, shader, blendMode, alphaTested, depthMode, properties, samplers }
}

function readNode(r, context, depth) {
  if (depth > MAX_TREE_DEPTH) {
    throw Kn5Error.unreadable(`node tree is deeper than ${MAX_TREE_DEPTH} levels`)
  }

  const classId = r.i32('node type')
  const type = NODE_CLASS[classId]
  if (!type) throw Kn5Error.unreadable(`at byte ${r.offset - 4}: unknown node type ${classId}`)

  const name = r.string('node name')
  const childCount = r.count(13, 'child node')
  const active = r.bool('node active flag')

  const node = { type, name, active, children: [] }
  if (type === NODE_TYPE.BASE) node.matrix = r.matrix('node transform')
  else if (type === NODE_TYPE.MESH) node.mesh = readMesh(r, context, name)
  else node.mesh = readSkinnedMesh(r, context, name)

  for (let i = 0; i < childCount; i++) node.children.push(readNode(r, context, depth + 1))
  return node
}

function readMesh(r, context, nodeName) {
  const castShadows = r.bool('cast shadows flag')
  const visible = r.bool('visible flag')
  const transparent = r.bool('transparent flag')

  const vertexCount = r.count(MESH_VERTEX_BYTES, `vertex (mesh "${nodeName}")`)
  const vertices = readVertices(r, vertexCount, MESH_VERTEX_BYTES, nodeName)
  const indices = readIndices(r, vertexCount, nodeName)
  const materialId = readMaterialId(r, context, nodeName)

  const layer = r.u32('layer')
  const lodIn = r.f32('lod in')
  const lodOut = r.f32('lod out')
  const boundingSphere = { center: r.vec(3, 'bounding sphere'), radius: r.f32('bounding sphere') }
  const renderable = r.bool('renderable flag')

  return {
    ...vertices,
    indices,
    materialId,
    castShadows,
    visible,
    transparent,
    layer,
    lodIn,
    lodOut,
    boundingSphere,
    renderable
  }
}

function readSkinnedMesh(r, context, nodeName) {
  const castShadows = r.bool('cast shadows flag')
  const visible = r.bool('visible flag')
  const transparent = r.bool('transparent flag')

  const bones = []
  const boneCount = r.count(68, 'bone')
  for (let i = 0; i < boneCount; i++) {
    bones.push({ name: r.string('bone name'), matrix: r.matrix('bone matrix') })
  }

  const vertexCount = r.count(SKINNED_VERTEX_BYTES, `vertex (skinned mesh "${nodeName}")`)
  const vertices = readVertices(r, vertexCount, SKINNED_VERTEX_BYTES, nodeName)
  const indices = readIndices(r, vertexCount, nodeName)
  const materialId = readMaterialId(r, context, nodeName)
  const layer = r.u32('layer')
  r.skip(8, 'skinned mesh trailer') // 8 bytes whose meaning isn't documented; not needed

  return { ...vertices, indices, materialId, castShadows, visible, transparent, layer, bones }
}

/**
 * Vertices are stored "interleaved": all data for vertex 0, then vertex 1...
 * three.js wants separate arrays (all positions, all normals, all uvs), so we
 * split them while reading. Tangents and bone weights are skipped: the viewer
 * doesn't use them yet.
 */
function readVertices(r, count, stride, nodeName) {
  r.ensure(count * stride, `vertices of "${nodeName}"`)
  const positions = new Float32Array(count * 3)
  const normals = new Float32Array(count * 3)
  const uvs = new Float32Array(count * 2)
  const view = r.view
  let o = r.offset
  for (let i = 0; i < count; i++) {
    positions[i * 3] = view.getFloat32(o, true)
    positions[i * 3 + 1] = view.getFloat32(o + 4, true)
    positions[i * 3 + 2] = view.getFloat32(o + 8, true)
    normals[i * 3] = view.getFloat32(o + 12, true)
    normals[i * 3 + 1] = view.getFloat32(o + 16, true)
    normals[i * 3 + 2] = view.getFloat32(o + 20, true)
    uvs[i * 2] = view.getFloat32(o + 24, true)
    uvs[i * 2 + 1] = view.getFloat32(o + 28, true)
    o += stride
  }
  r.offset = o
  return { positions, normals, uvs }
}

/** Triangle corners: 3 vertex numbers (16-bit) per triangle. */
function readIndices(r, vertexCount, nodeName) {
  const count = r.count(2, `index (mesh "${nodeName}")`)
  r.ensure(count * 2, `indices of "${nodeName}"`)
  const indices = new Uint16Array(count)
  const view = r.view
  let max = 0
  for (let i = 0; i < count; i++) {
    const index = view.getUint16(r.offset + i * 2, true)
    indices[i] = index
    if (index > max) max = index
  }
  r.offset += count * 2
  // A triangle pointing at a vertex that doesn't exist means the data is garbage.
  if (count > 0 && max >= vertexCount) {
    throw Kn5Error.unreadable(`mesh "${nodeName}" uses vertex ${max} but only has ${vertexCount}`)
  }
  return indices
}

function readMaterialId(r, context, nodeName) {
  const id = r.u32('material id')
  if (id >= context.materialCount) {
    throw Kn5Error.unreadable(
      `mesh "${nodeName}" uses material ${id} but the file only has ${context.materialCount}`
    )
  }
  return id
}

/** Identify an embedded image by its first bytes (its "magic number"). */
export function detectImageFormat(bytes) {
  if (bytes.length >= 4 && latin1(bytes.subarray(0, 4)) === 'DDS ') return 'dds'
  if (bytes.length >= 8 && bytes[0] === 0x89 && latin1(bytes.subarray(1, 4)) === 'PNG') return 'png'
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg'
  return 'unknown'
}

function latin1(bytes) {
  return String.fromCharCode(...bytes)
}
