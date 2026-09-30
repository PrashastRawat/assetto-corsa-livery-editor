// Tests for the kn5 parser. Run with: npm test
//
// `describe` groups tests, `it` is one test, `expect(x).toBe(y)` checks a value.
// Vitest runs every *.test.js file and reports which checks pass or fail.

import { describe, expect, it } from 'vitest'
import { KN5_ERROR } from '../src/main/kn5/Kn5Error.js'
import { detectImageFormat, parseKn5 } from '../src/main/kn5/parseKn5.js'
import { ByteWriter, buildSimpleKn5 } from './helpers/kn5Builder.js'

/** Run `fn` and return the error it throws (fails the test if nothing is thrown). */
function errorOf(fn) {
  try {
    fn()
  } catch (err) {
    return err
  }
  throw new Error('expected an error, but nothing was thrown')
}

describe('parseKn5: valid files', () => {
  it('reads textures, materials and the node tree of a version 6 file', () => {
    const model = parseKn5(buildSimpleKn5({ version: 6 }))

    expect(model.version).toBe(6)
    expect(model.warnings).toEqual([])

    expect(model.textures).toHaveLength(1)
    expect(model.textures[0].name).toBe('Carpaint.dds')
    expect(model.textures[0].format).toBe('dds')

    const mat = model.materials[0]
    expect(mat.name).toBe('EXT_Carpaint')
    expect(mat.shader).toBe('ksPerPixelMultiMap_damage_dirt')
    expect(mat.properties[0].name).toBe('ksDiffuse')
    expect(mat.properties[0].value).toBeCloseTo(0.4)
    expect(mat.samplers[0]).toEqual({ name: 'txDiffuse', slot: 0, texture: 'Carpaint.dds' })

    expect(model.root.type).toBe('base')
    expect(model.root.name).toBe('ROOT')
    expect(model.root.matrix).toHaveLength(16)

    const body = model.root.children[0]
    expect(body.type).toBe('mesh')
    expect(body.name).toBe('BODY')
    expect(Array.from(body.mesh.positions)).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0])
    expect(Array.from(body.mesh.normals)).toEqual([0, 1, 0, 0, 1, 0, 0, 1, 0])
    expect(Array.from(body.mesh.uvs)).toEqual([0, 1, 0.5, 0.5, 1, 0])
    expect(Array.from(body.mesh.indices)).toEqual([0, 1, 2])
    expect(body.mesh.materialId).toBe(0)
  })

  it('reads version 5 files (no extra header number)', () => {
    const model = parseKn5(buildSimpleKn5({ version: 5 }))
    expect(model.version).toBe(5)
    expect(model.root.children[0].name).toBe('BODY')
  })

  it('copies texture bytes, so they stay valid if the file buffer changes', () => {
    const file = buildSimpleKn5()
    const model = parseKn5(file)
    const before = Array.from(model.textures[0].bytes)
    file.fill(0)
    expect(Array.from(model.textures[0].bytes)).toEqual(before)
  })

  it('warns (but still succeeds) when there are extra bytes at the end', () => {
    const model = parseKn5(buildSimpleKn5({ trailingBytes: 5 }))
    expect(model.warnings[0]).toMatch(/5 extra bytes/)
  })

  it('reads skinned meshes (bones + 76-byte vertices)', () => {
    const w = new ByteWriter()
    w.raw(new TextEncoder().encode('sc6969')).i32(5)
    w.i32(0) // no textures
    w.i32(1).string('skin').string('ksSkinnedMesh').u8(0).u8(0).i32(0).i32(0).i32(0)
    w.i32(3).string('DRIVER').i32(0).u8(1) // skinned mesh node
    w.u8(1).u8(1).u8(0)
    w.i32(1).string('BONE').f32(...new Array(16).fill(0)) // one bone
    w.i32(3)
    for (let i = 0; i < 3; i++) {
      w.f32(i, 0, 0).f32(0, 1, 0).f32(0, 0).f32(1, 0, 0) // pos, normal, uv, tangent
      w.f32(1, 0, 0, 0).f32(0, 0, 0, 0) // bone weights, bone indices
    }
    w.i32(3).u16(0, 1, 2)
    w.u32(0).u32(0) // material, layer
    w.raw(new Uint8Array(8)) // trailer
    const model = parseKn5(w.build())

    expect(model.root.type).toBe('skinnedMesh')
    expect(model.root.mesh.bones[0].name).toBe('BONE')
    expect(Array.from(model.root.mesh.positions)).toEqual([0, 0, 0, 1, 0, 0, 2, 0, 0])
    expect(model.warnings).toEqual([])
  })
})

describe('parseKn5: files it must refuse, with a clear reason', () => {
  it('refuses files without the kn5 signature', () => {
    const err = errorOf(() => parseKn5(buildSimpleKn5({ magic: 'xx1234' })))
    expect(err.code).toBe(KN5_ERROR.NOT_KN5)
    expect(err.message).toMatch(/encrypted or protected/)
  })

  it('refuses unknown versions', () => {
    const err = errorOf(() => parseKn5(buildSimpleKn5({ version: 7 })))
    expect(err.code).toBe(KN5_ERROR.UNSUPPORTED_VERSION)
    expect(err.message).toMatch(/version 7/)
  })

  it('refuses a file that ends too early', () => {
    const file = buildSimpleKn5()
    const err = errorOf(() => parseKn5(file.subarray(0, file.length - 10)))
    expect(err.code).toBe(KN5_ERROR.UNREADABLE)
  })

  it('refuses an absurd vertex count instead of trying to allocate it', () => {
    const err = errorOf(() => parseKn5(buildSimpleKn5({ vertexCountOverride: 2_000_000_000 })))
    expect(err.code).toBe(KN5_ERROR.UNREADABLE)
    expect(err.details).toMatch(/vertex .*count .* not plausible/)
  })

  it('refuses triangles that point at vertices that do not exist', () => {
    const err = errorOf(() => parseKn5(buildSimpleKn5({ indices: [0, 1, 9] })))
    expect(err.code).toBe(KN5_ERROR.UNREADABLE)
    expect(err.details).toMatch(/uses vertex 9/)
  })

  it('refuses meshes that point at a material that does not exist', () => {
    const err = errorOf(() => parseKn5(buildSimpleKn5({ materialId: 3 })))
    expect(err.code).toBe(KN5_ERROR.UNREADABLE)
    expect(err.details).toMatch(/material 3/)
  })

  it('refuses files with an encrypted block after the node tree (protected mods)', () => {
    const err = errorOf(() => parseKn5(buildSimpleKn5({ trailingEntryName: 'ver.BODY.i' })))
    expect(err.code).toBe(KN5_ERROR.PROTECTED)
    expect(err.message).toMatch(/protected by its author/)
    expect(err.details).toMatch(/"ver\.BODY\.i"/)
  })

  it('refuses random bytes (what an encrypted file looks like)', () => {
    const noise = new Uint8Array(4096)
    for (let i = 0; i < noise.length; i++) noise[i] = (i * 2654435761) >>> 24
    noise.set(new TextEncoder().encode('sc6969'), 0)
    noise.set([6, 0, 0, 0], 6)
    const err = errorOf(() => parseKn5(noise))
    expect(err.code).toBe(KN5_ERROR.UNREADABLE)
  })
})

describe('detectImageFormat', () => {
  it('recognises DDS, PNG and JPEG by their first bytes', () => {
    expect(detectImageFormat(new TextEncoder().encode('DDS |....'))).toBe('dds')
    expect(detectImageFormat(Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10))).toBe('png')
    expect(detectImageFormat(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0))).toBe('jpg')
    expect(detectImageFormat(Uint8Array.of(1, 2, 3, 4))).toBe('unknown')
  })
})
