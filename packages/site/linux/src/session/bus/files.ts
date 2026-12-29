// Descriptors that came with a connection's bytes, until the message that names them, and on to where it goes.

import type { PassedFile, SentFile, ToHost } from '../../seams.js'
import { limitsExceeded, notSupported } from './errors.js'

export const MAX_QUEUED = 64
/** The most that is copied for one message's memory files: a program says what size they are. */
export const MAX_COPIED = 1 << 26

/** A copy of what a memory file holds; what the program never mapped is zeros. */
export function readMemory (file: Extract<PassedFile, { kind: 'memory' }>): Uint8Array {
  const out = new Uint8Array(file.size)
  for (const view of file.views) {
    view.memory.grow(0)
    const length = Math.min(view.length, file.size - view.offset)
    if (view.offset < 0 || view.address < 0 || length <= 0 || view.address + length > view.memory.buffer.byteLength) continue
    out.set(new Uint8Array(view.memory.buffer, view.address, length), view.offset)
  }
  return out
}

export function forwardable (files: readonly PassedFile[]): SentFile[] {
  const size = files.reduce((sum, file) => sum + (file.kind === 'memory' ? file.size : 0), 0)
  if (!(size <= MAX_COPIED)) throw limitsExceeded('the memory files are too large to hand on')
  return files.map((file): SentFile => {
    if (file.kind === 'memory') return { kind: 'memory', bytes: readMemory(file) }
    if (file.kind === 'pipe') return { kind: 'pipe', end: file.end, port: file.port }
    throw notSupported('this descriptor cannot be passed on: only memory files and pipes can')
  })
}

/** Gives back what no message took on: the host forgets a memory file, and a pipe's end closes. */
export function release (files: readonly PassedFile[], post: (message: ToHost) => void, kept: ReadonlySet<PassedFile> = new Set()): void {
  for (const file of files) {
    if (file.kind === 'pipe') {
      if (kept.has(file)) continue
      // The end of the data where the bus would write, "nobody reads" where it would read.
      file.port.postMessage(file.end === 'write' ? null : false)
      file.port.close()
    } else post({ type: 'release', file: file.file })
  }
}
