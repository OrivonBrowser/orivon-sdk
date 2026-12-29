// Finds the bytes of a memory file in the program's memory.
import type { MemoryView } from '../../seams.js'

/** The memory as it is now: it can have grown, and a buffer taken before does not show that. */
function bytesOf (memory: WebAssembly.Memory): ArrayBufferLike {
  memory.grow(0)
  return memory.buffer
}

/** Where [start, start + length) of the file lies, if one view holds all of it. */
export function span (views: readonly MemoryView[], start: number, length: number): { buffer: ArrayBufferLike, address: number } | undefined {
  for (const view of views) {
    if (start < view.offset || start + length > view.offset + view.length) continue
    const buffer = bytesOf(view.memory)
    const address = view.address + (start - view.offset)
    if (address >= 0 && address + length <= buffer.byteLength) return { buffer, address }
  }
  return undefined
}

/** Copies [start, start + target.length) of the file, piece by piece. What no view holds reads as zeros. */
export function gather (views: readonly MemoryView[], start: number, target: Uint8Array): void {
  target.fill(0)
  for (const view of views) {
    const from = Math.max(start, view.offset)
    const to = Math.min(start + target.length, view.offset + view.length)
    if (to <= from) continue
    const buffer = bytesOf(view.memory)
    const address = view.address + (from - view.offset)
    const length = Math.min(to - from, buffer.byteLength - address)
    if (address >= 0 && length > 0) target.set(new Uint8Array(buffer, address, length), from - start)
  }
}
