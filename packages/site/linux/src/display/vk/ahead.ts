// What a render pass needs made before it begins, found by looking through its commands: its query pool,
// the samples of its draws, and the index lists of its indexed triangle fans.

import type { Fans } from './fan.ts'
import type { Buffer, Objects, QueryPool } from './objects.ts'
import type { Pipeline } from './pipelines.ts'
import type { Frame } from './transfer.ts'
import { CMD, Reader } from './wire.ts'

type Index = { buffer: Buffer, offset: number, format: GPUIndexFormat } | undefined

export interface Ahead {
  queries: QueryPool | undefined
  /** The samples of the first draw of the pass: a pass with no attachment says none of its own. */
  samples: number
  /** The lists of the indexed fans of the pass, by where their draw stands in the stream. */
  lists: Map<number, GPUBuffer>
  /** Whether a draw of the pass needs the stand-in colour attachment. */
  standIn: boolean
}

export interface Seen { objects: Objects, pipelines: Map<number, Pipeline>, fans: Fans }

/** `spanning`: the pool of a query that was begun outside the pass. `spend` counts the fan indices of the submit. */
export function ahead (stream: Uint32Array, from: number, seen: Seen, frame: Frame, bound: { pipeline: Pipeline | undefined, index: Index, spanning: QueryPool | undefined }, spend: (indices: number) => void): Ahead {
  const found: Ahead = { queries: bound.spanning, samples: 1, lists: new Map(), standIn: false }
  let { pipeline, index } = bound
  let sampled = false
  for (let at = from; at + 2 <= stream.length;) {
    const op = (stream[at] ?? 0) & 0xffff
    const bytes = stream[at + 1] ?? 0
    // The next pass ends the look as well as this one's end: each command is looked ahead at once.
    if (op === CMD.endRendering || op === CMD.beginRendering || bytes < 8 || bytes % 8 !== 0 || at + bytes / 4 > stream.length) break
    const r = new Reader(stream.subarray(at + 2, at + bytes / 4))
    if (op === CMD.bindPipeline && r.u32() === 0) pipeline = seen.pipelines.get(r.u32())
    else if (op === CMD.draw || op === CMD.drawIndexed || op === CMD.drawIndirect) {
      if (pipeline?.kind === 'graphics' && !sampled) {
        found.samples = pipeline.samples
        sampled = true
      }
      if (pipeline?.kind === 'graphics' && pipeline.standIn) found.standIn = true
      if (op === CMD.drawIndexed && pipeline?.kind === 'graphics' && pipeline.fan && index !== undefined) {
        const [count, , first] = r.list(3) as [number, number, number]
        const wide = index.format === 'uint32'
        const start = index.offset / (wide ? 4 : 2) + first
        if (count >= 3) spend(count)
        if (count >= 3 && (start + count) * (wide ? 4 : 2) <= index.buffer.gpu.size) found.lists.set(at, seen.fans.indexed(frame.encoder(), index.buffer.gpu, start, count, wide, pipeline.restart, frame.scratch))
      }
    } else if (op === CMD.bindIndex) index = { buffer: seen.objects.buffers.get(r.u32()), offset: r.u64(), format: r.u32() === 1 ? 'uint32' : 'uint16' }
    else if (op === CMD.beginQuery) {
      const pool = seen.objects.queryPools.get(r.u32())
      found.queries ??= pool
    }
    at += bytes / 4
  }
  return found
}
