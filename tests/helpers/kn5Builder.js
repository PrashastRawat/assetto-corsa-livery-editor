// Test helper: builds small, fake kn5 files byte by byte.
//
// Tests shouldn't depend on Assetto Corsa being installed, so instead of
// reading real cars we write tiny kn5 files ourselves, following the same
// layout the parser expects. This also lets us create BROKEN files on
// purpose to check the parser's error messages.

export class ByteWriter {
  constructor() {
    this.parts = []
  }
  u8(v) {
    this.parts.push(Uint8Array.of(v))
    return this
  }
  i32(v) {
    const b = new Uint8Array(4)
    new DataView(b.buffer).setInt32(0, v, true)
    this.parts.push(b)
    return this
  }
  u32(v) {
    const b = new Uint8Array(4)
    new DataView(b.buffer).setUint32(0, v, true)
    this.parts.push(b)
    return this
  }
  f32(...values) {
    for (const v of values) {
      const b = new Uint8Array(4)
      new DataView(b.buffer).setFloat32(0, v, true)
      this.parts.push(b)
    }
    return this
  }
  u16(...values) {
    for (const v of values) {
      const b = new Uint8Array(2)
      new DataView(b.buffer).setUint16(0, v, true)
      this.parts.push(b)
    }
    return this
  }
  raw(bytes) {
    this.parts.push(bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes))
    return this
  }
  string(s) {
    const bytes = new TextEncoder().encode(s)
    return this.i32(bytes.length).raw(bytes)
  }
  build() {
    const total = this.parts.reduce((n, p) => n + p.length, 0)
    const out = new Uint8Array(total)
    let o = 0
    for (const p of this.parts) {
      out.set(p, o)
      o += p.length
    }
    return out
  }
}

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]

/** Write one mesh node (type 2) with the given triangles. */
export function writeMeshNode(w, { name, positions, indices, materialId = 0 }) {
  w.i32(2).string(name).i32(0).u8(1) // type, name, no children, active
  w.u8(1).u8(1).u8(0) // castShadows, visible, transparent
  const vertexCount = positions.length / 3
  w.i32(vertexCount)
  for (let i = 0; i < vertexCount; i++) {
    w.f32(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]) // position
    w.f32(0, 1, 0) // normal
    w.f32(i * 0.5, 1 - i * 0.5) // uv
    w.f32(1, 0, 0) // tangent
  }
  w.i32(indices.length).u16(...indices)
  w.u32(materialId).u32(0) // material, layer
  w.f32(0, 0) // lodIn, lodOut
  w.f32(0, 0, 0, 1) // bounding sphere center + radius
  w.u8(1) // renderable
}

/**
 * A complete, valid kn5: one DDS texture, one material, a root group with
 * one triangle mesh inside. Options let tests change single pieces.
 */
export function buildSimpleKn5({
  version = 6,
  magic = 'sc6969',
  vertexCountOverride,
  indices = [0, 1, 2],
  materialId = 0,
  trailingBytes = 0,
  trailingEntryName // e.g. "ver.BODY.i": imitates a protected mod's appended block
} = {}) {
  const w = new ByteWriter()
  w.raw(new TextEncoder().encode(magic)).i32(version)
  if (version >= 6) w.i32(0)

  // textures
  const ddsBytes = Uint8Array.of(0x44, 0x44, 0x53, 0x20, 1, 2, 3, 4) // "DDS " + data
  w.i32(1)
  w.i32(1).string('Carpaint.dds').u32(ddsBytes.length).raw(ddsBytes)

  // materials
  w.i32(1)
  w.string('EXT_Carpaint').string('ksPerPixelMultiMap_damage_dirt')
  w.u8(0).u8(0).i32(0) // blend mode, alpha tested, depth mode
  w.i32(1).string('ksDiffuse').f32(0.4).f32(0, 0).f32(0, 0, 0).f32(0, 0, 0, 0)
  w.i32(1).string('txDiffuse').i32(0).string('Carpaint.dds')

  // node tree: root group -> one mesh
  w.i32(1).string('ROOT').i32(1).u8(1).f32(...IDENTITY)
  if (vertexCountOverride !== undefined) {
    // A mesh claiming an absurd number of vertices, then nothing.
    w.i32(2).string('BROKEN').i32(0).u8(1).u8(1).u8(1).u8(0).i32(vertexCountOverride)
  } else {
    writeMeshNode(w, { name: 'BODY', positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices, materialId })
  }

  for (let i = 0; i < trailingBytes; i++) w.u8(0)
  if (trailingEntryName) w.string(trailingEntryName).i32(16).raw(new Uint8Array(16))
  return w.build()
}
