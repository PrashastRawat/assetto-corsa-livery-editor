// Reads numbers and strings one after another from a block of bytes.
//
// A binary file is just a long list of bytes. To make sense of it you read
// "4 bytes as an integer, then 4 bytes as a float, then N bytes of text..."
// in exactly the order the format defines. This class keeps a cursor
// (`offset`) and moves it forward after every read.
//
// Every read first checks there are enough bytes left. With a damaged or
// encrypted file, the numbers we read are garbage (e.g. "2 billion vertices"),
// and these checks turn that into a clean error instead of a crash.
//
// kn5 stores numbers "little-endian" (least significant byte first), which
// is why every DataView call below passes `true`.

import { Kn5Error } from './Kn5Error.js'

const utf8 = new TextDecoder('utf-8')

export class BinaryReader {
  /** @param {Uint8Array} bytes (a Node.js Buffer is a Uint8Array too) */
  constructor(bytes) {
    this.bytes = bytes
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    this.offset = 0
  }

  get remaining() {
    return this.bytes.byteLength - this.offset
  }

  /** Throw if fewer than `count` bytes are left. */
  ensure(count, what) {
    if (count < 0 || count > this.remaining) {
      throw Kn5Error.unreadable(
        `at byte ${this.offset}: need ${count} bytes for ${what}, only ${this.remaining} left`
      )
    }
  }

  u8(what = 'byte') {
    this.ensure(1, what)
    return this.view.getUint8(this.offset++)
  }

  bool(what = 'flag') {
    return this.u8(what) !== 0
  }

  i32(what = 'int32') {
    this.ensure(4, what)
    const value = this.view.getInt32(this.offset, true)
    this.offset += 4
    return value
  }

  u32(what = 'uint32') {
    this.ensure(4, what)
    const value = this.view.getUint32(this.offset, true)
    this.offset += 4
    return value
  }

  f32(what = 'float') {
    this.ensure(4, what)
    const value = this.view.getFloat32(this.offset, true)
    this.offset += 4
    return value
  }

  /** `n` floats as a plain array, e.g. vec(3) -> [x, y, z]. */
  vec(n, what = 'vector') {
    this.ensure(4 * n, what)
    const out = new Array(n)
    for (let i = 0; i < n; i++) out[i] = this.f32(what)
    return out
  }

  /** A 4x4 transform matrix: 16 floats. */
  matrix(what = 'matrix') {
    return this.vec(16, what)
  }

  /** A COPY of the next `count` bytes (safe to keep after the file is gone). */
  bytesCopy(count, what = 'data') {
    this.ensure(count, what)
    // `new Uint8Array(view)` copies. (Careful: Node's Buffer.slice() does NOT
    // copy, it returns a view into the same memory.)
    const out = new Uint8Array(this.bytes.subarray(this.offset, this.offset + count))
    this.offset += count
    return out
  }

  skip(count, what = 'data') {
    this.ensure(count, what)
    this.offset += count
  }

  /** kn5 strings: a 4-byte length, then that many bytes of text. */
  string(what = 'string') {
    const length = this.i32(`${what} length`)
    if (length < 0 || length > 65536) {
      throw Kn5Error.unreadable(`at byte ${this.offset - 4}: ${what} length ${length} is not plausible`)
    }
    this.ensure(length, what)
    const text = utf8.decode(this.bytes.subarray(this.offset, this.offset + length))
    this.offset += length
    return text
  }

  /**
   * Read a count (number of textures, vertices, ...) and check it could
   * possibly fit: each item needs at least `minBytesEach` more bytes.
   */
  count(minBytesEach, what) {
    const n = this.i32(`${what} count`)
    if (n < 0 || n * minBytesEach > this.remaining) {
      throw Kn5Error.unreadable(`at byte ${this.offset - 4}: ${what} count ${n} is not plausible`)
    }
    return n
  }
}
