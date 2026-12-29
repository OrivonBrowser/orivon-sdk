// The numbers of gpu/vk/wire.h, the layout of gpu/ring.h, and a bounds-checked reader of a record.

export const OP = {
  pad: 0, hello: 1, device: 2, destroy: 3, buffer: 4, image: 5, view: 6, sampler: 7, setLayout: 8, pipelineLayout: 9, shader: 10,
  graphicsPipeline: 11, computePipeline: 12, set: 13, writeSet: 14, submit: 15, ping: 16, swapchain: 17, present: 18,
  queryPool: 19, bufferView: 20,
} as const

export const CMD = {
  beginRendering: 1, endRendering: 2, bindPipeline: 3, bindSets: 4, bindVertex: 5, bindIndex: 6, viewport: 7, scissor: 8,
  blendConstant: 9, stencilRef: 10, push: 11, draw: 12, drawIndexed: 13, drawIndirect: 14, dispatch: 15, dispatchIndirect: 16,
  copyBuffer: 17, bufferToImage: 18, imageToBuffer: 19, copyImage: 20, blit: 21, clearColor: 22, clearDepth: 23, fill: 24, update: 25,
  clearAttachments: 26, depthBias: 27, stencilMask: 28, resolve: 29, beginQuery: 30, endQuery: 31, copyQueries: 32, resetQueries: 33,
} as const

/** Words the program waits on, from the ring's base: ORIVON_VK_STATUS_* of gpu/vk/wire.h. */
export const STATUS = { at: 4096 + 65536 - 64, completed: 0, lost: 1 } as const

export const RING = {
  magic: 0x5550474f, version: 2, apiVk: 2, headerBytes: 4096, replyBytes: 65536, bytes: 1 << 20, replyAt: 4096,
  dataAt: 4096 + 65536, fileBytes: 4096 + 65536 + (1 << 20),
  api: 8, ringBytes: 12, self: 16, head: 64, serverAsleep: 68, tail: 128, clientAsleep: 132, done: 192, state: 196, flags: 200, conn: 204, unseen: 208,
  ready: 1, dead: 2, direct: 1, sync: 1,
} as const

export const VK = { success: 0, outOfDeviceMemory: -2, initFailed: -3 } as const

export const PUSH_BINDING = 999
export const PUSH_BYTES = 128

/** The program sent something that cannot be right: its connection ends. */
export class ProtocolError extends Error {}

export function fail (what: string): never {
  throw new ProtocolError(what)
}

export function must<T> (value: T | undefined, what: string): T {
  if (value === undefined) fail(`no ${what}`)
  return value
}

export class Reader {
  private at = 0
  private readonly words: Uint32Array

  constructor (words: Uint32Array) {
    this.words = words
  }

  get left (): number { return this.words.length - this.at }

  u32 (): number {
    const v = this.words[this.at]
    if (v === undefined) fail('a record is too short')
    this.at++
    return v
  }

  i32 (): number {
    return this.u32() | 0
  }

  f32 (): number {
    return new Float32Array(new Uint32Array([this.u32()]).buffer)[0] ?? 0
  }

  u64 (): number {
    const low = this.u32()
    return this.u32() * 0x100000000 + low
  }

  /** A count, no larger than `limit`. */
  count (limit: number): number {
    const n = this.u32()
    if (n > limit) fail(`a count of ${n}, above ${limit}`)
    return n
  }

  list (n: number): number[] {
    if (n > this.words.length - this.at) fail('a record is too short')
    return Array.from({ length: n }, () => this.u32())
  }

  rest (bytes: number): Uint8Array {
    if (bytes > (this.words.length - this.at) * 4) fail('a record is too short')
    return new Uint8Array(this.words.buffer, this.words.byteOffset + this.at * 4, bytes)
  }

  string (words: number): string {
    const bytes = new Uint8Array(new Uint32Array(this.list(words)).buffer)
    const end = bytes.indexOf(0)
    return new TextDecoder().decode(bytes.subarray(0, end < 0 ? bytes.length : end))
  }
}
