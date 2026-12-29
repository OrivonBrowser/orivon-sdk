// The program's memory, read and written only while it waits for the record that names the address.

import { fail } from './wire.ts'

export class ProgramMemory {
  readonly memory: WebAssembly.Memory

  constructor (memory: WebAssembly.Memory) {
    this.memory = memory
  }

  private check (address: number, bytes: number): ArrayBufferLike {
    // grow(0) makes `buffer` cover what the program has grown to.
    this.memory.grow(0)
    const buffer = this.memory.buffer
    if (address <= 0 || bytes < 0 || address + bytes > buffer.byteLength) fail(`${bytes} bytes at ${address} are outside the program`)
    return buffer
  }

  bytes (address: number, bytes: number): Uint8Array<ArrayBuffer> {
    return new Uint8Array(this.check(address, bytes), address, bytes) as Uint8Array<ArrayBuffer>
  }

  words (address: number, words: number): Uint32Array {
    return new Uint32Array(this.check(address, words * 4), address, words).slice()
  }
}
