// The buffer the push constants of one submit are written into.

import { PUSH_SLOT } from './layouts.ts'
import { fail, must } from './wire.ts'

/** Push constants of one submit: each change takes a slot of a buffer written once, before the submit. */
export class PushRing {
  private readonly chunks: { gpu: GPUBuffer, data: Uint8Array<ArrayBuffer> }[] = []
  private readonly device: GPUDevice
  private used = 0

  constructor (device: GPUDevice) { this.device = device }

  put (data: Uint8Array): { gpu: GPUBuffer, offset: number } {
    const per = 256
    const at = this.used++
    let chunk = this.chunks[Math.floor(at / per)]
    if (chunk === undefined) {
      if (this.chunks.length >= 256) fail('too many push constant changes in one submit')
      chunk = { gpu: this.device.createBuffer({ size: per * PUSH_SLOT, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }), data: new Uint8Array(per * PUSH_SLOT) }
      this.chunks.push(chunk)
    }
    const offset = (at % per) * PUSH_SLOT
    chunk.data.set(data, offset)
    return { gpu: chunk.gpu, offset }
  }

  /** Sends what was put, and starts again. A queue write waits its turn behind what was submitted before. */
  write (): void {
    for (let i = 0; i * 256 < this.used; i++) {
      const chunk = must(this.chunks[i], 'push chunk')
      this.device.queue.writeBuffer(chunk.gpu, 0, chunk.data, 0, Math.min(256, this.used - i * 256) * PUSH_SLOT)
    }
    this.used = 0
  }
}
