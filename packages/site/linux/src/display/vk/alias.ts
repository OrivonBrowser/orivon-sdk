// A buffer that one draw or dispatch writes as storage and also reads through another binding. Vulkan allows it,
// where the bytes differ; WebGPU refuses the whole submit. A dispatch reads a copy, made just before it.

import { fail } from './wire.ts'

/** `size` is the bytes that exist. `least` is the block the shader declares; `bound` the binding it is to see where a
 *  dynamic offset leaves less of the buffer than that. */
export interface Use { at: string, buffer: GPUBuffer, offset: number, size: number, type: 'uniform' | 'storage' | 'read-only-storage', least?: number, bound?: number }

/** The uses that must read a copy, or 'clash': two writable ones over the same bytes, which WebGPU cannot have. */
export function aliasesOf (uses: Use[]): Use[] | 'clash' {
  const written = uses.filter(u => u.type === 'storage')
  const clash = written.some((a, i) => written.some((b, j) => j > i && a.buffer === b.buffer && a.offset < b.offset + b.size && b.offset < a.offset + a.size))
  if (clash) return 'clash'
  // A block that ends past its buffer has a copy too, with zeros after the bytes bound (robustBufferAccess): what a
  // dispatch writes there is copied back as far as the bytes go.
  return uses.filter(u => u.size < (u.least ?? 0) || u.size < (u.bound ?? 0) || (u.type !== 'storage' && written.some(w => w.buffer === u.buffer)))
}

const USAGE = { uniform: 'UNIFORM', storage: 'STORAGE', 'read-only-storage': 'STORAGE', indirect: 'INDIRECT' } as const

/** The connection's count of what it holds on the card (objects.ts). */
export interface Room { hold: (bytes: number) => boolean, release: (bytes: number) => void }

/** What a copy counts against its submit, and where a buffer goes that is destroyed after it. */
export interface Submit { log?: (text: string) => void, spend: (units: number) => void, scratch: (GPUBuffer | GPUTexture)[] }

/** The buffers the copies go into. Each copy is made just before the dispatch that reads it, so one serves them all.
 *  They are of sizes that are powers of two, so that a program's many sizes share a few, and they count as the
 *  connection's memory. */
export class Copies {
  private readonly made = new Map<string, GPUBuffer>()
  private held = 0
  private readonly device: GPUDevice
  private readonly room: Room

  constructor (device: GPUDevice, room: Room) {
    this.device = device
    this.room = room
  }

  /** Encodes the copy, and returns the binding that reads it. `place` tells apart the copies of one dispatch. */
  of (submit: Submit, encoder: GPUCommandEncoder, source: GPUBuffer, offset: number, size: number, type: keyof typeof USAGE, place: number, least = 0, bound = 0): { buffer: GPUBuffer, size: number } {
    const seen = Math.max(size, bound, Math.ceil(least / 16) * 16, 4)
    const kept = 2 ** Math.ceil(Math.log2(Math.max(seen, 16)))
    const length = Math.max(Math.ceil(seen / 16) * 16, Math.min(kept, this.device.limits.maxBufferSize))
    submit.spend(Math.max(1, length / 1024))
    if (length > 1 << 24) submit.log?.('more than 16 MiB read beside writes to the same buffer is copied for each draw or dispatch, which is slow: write into a buffer of its own')
    const key = `${place}|${length}|${type}`
    let gpu = this.made.get(key)
    if (gpu === undefined) {
      if (this.made.size >= 256) this.drop(submit.scratch)
      if (!this.room.hold(length)) {
        this.drop(submit.scratch)
        if (!this.room.hold(length)) fail('more than 2 GiB of buffers, images and shaders')
      }
      this.held += length
      this.made.set(key, gpu = this.device.createBuffer({ size: length, usage: GPUBufferUsage[USAGE[type]] | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC }))
    }
    if (seen > size) encoder.clearBuffer(gpu, 0, Math.ceil(seen / 4) * 4)
    if (size > 0) encoder.copyBufferToBuffer(source, offset, gpu, 0, size)
    return { buffer: gpu, size: seen }
  }

  /** Forgets every copy. With `after`, they are destroyed once the submit that may still read them has gone. */
  drop (after?: (GPUBuffer | GPUTexture)[]): void {
    for (const gpu of this.made.values()) {
      if (after === undefined) gpu.destroy()
      else after.push(gpu)
    }
    this.made.clear()
    this.room.release(this.held)
    this.held = 0
  }
}
