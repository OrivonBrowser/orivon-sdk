// What a draw sets on its render pass from the state Vulkan keeps apart, and what it reads and writes.

import { aliasesOf, type Use } from './alias.ts'
import { dynamicsOf, imagesOf, usesOf, type Bound } from './bind.ts'
import type { Group } from './layouts.ts'
import { cut, held } from './fits.ts'
import type { LayerClear } from './clear.ts'
import type { Buffer, Objects } from './objects.ts'
import type { Area } from './pass.ts'
import type { GraphicsPipeline, Pipeline } from './pipelines.ts'
import type { Touched } from './scope.ts'
import { fail, ProtocolError, type Reader } from './wire.ts'

export interface PassState {
  vertex: Map<number, { buffer: Buffer, offset: number }>
  index: { buffer: Buffer, offset: number, format: GPUIndexFormat } | undefined
  viewport: number[] | undefined
  scissor: number[] | undefined
  blend: number[]
  reference: number
  area: Area
  width: number
  height: number
}

export function setState (pass: GPURenderPassEncoder, pipeline: GraphicsPipeline, state: PassState): void {
  for (const f of pipeline.feeds) {
    const v = state.vertex.get(f.from)
    if (v !== undefined) pass.setVertexBuffer(f.slot, v.buffer.gpu, Math.min(v.buffer.gpu.size, v.offset + f.shift))
  }
  if (state.index !== undefined) pass.setIndexBuffer(state.index.buffer.gpu, state.index.format, state.index.offset)
  if (state.viewport !== undefined) {
    const [x = 0, y = 0, w = 0, h = 0, near = 0, far = 1] = state.viewport
    pass.setViewport(x, Math.min(y, y + h), w, Math.abs(h), Math.min(near, far), Math.max(near, far))
  }
  const [sx = 0, sy = 0, sw = state.width, sh = state.height] = state.scissor ?? []
  const left = Math.max(state.area.x, Math.min(sx, state.width))
  const top = Math.max(state.area.y, Math.min(sy, state.height))
  pass.setScissorRect(left, top, Math.max(0, Math.min(sx + sw, state.area.x + state.area.width) - left), Math.max(0, Math.min(sy + sh, state.area.y + state.area.height) - top))
  const [r = 0, g = 0, b = 0, a = 0] = state.blend
  pass.setBlendConstant(pipeline.alphaConstant ? [a, a, a, a] : [r, g, b, a])
  pass.setStencilReference(state.reference)
}

/** The buffers a draw reads and writes, or nothing where it writes one it also fetches from. */
export function touched (uses: Use[], pipeline: GraphicsPipeline, vertex: PassState['vertex'], index: PassState['index'], args: GPUBuffer[] = []): Touched | undefined {
  const written = new Set(uses.flatMap(u => u.type === 'storage' ? [u.buffer] : []))
  const fetched = pipeline.feeds.flatMap(f => vertex.get(f.from)?.buffer.gpu ?? [])
  if (index !== undefined) fetched.push(index.buffer.gpu)
  if (fetched.some(b => written.has(b))) return undefined
  return { read: [...fetched, ...args, ...uses.flatMap(u => u.type === 'storage' ? [] : [u.buffer])], written }
}

/** A variant the translator or WebGPU cannot make leaves its draws out, not the whole submit: a failed submit loses the device. */
export function variantOf<T> (make: () => T, log: (message: string) => void): T | undefined {
  try {
    return make()
  } catch (e) {
    if (!(e instanceof Error) || e instanceof ProtocolError) throw e
    log(e.message)
    return undefined
  }
}

/** What a dispatch wrote into a copy that stands for a short buffer goes back to the bytes that exist. */
export function copiedBack (shared: Use[], moved: Map<string, GPUBufferBinding> | undefined, encoder: () => GPUCommandEncoder): (() => void) | undefined {
  const short = shared.filter(u => u.type === 'storage')
  if (short.length === 0) return undefined
  return () => {
    for (const u of short) encoder().copyBufferToBuffer(moved?.get(u.at)?.buffer ?? fail('a copy that was not made'), 0, u.buffer, u.offset, u.size)
  }
}

export interface Point { pipeline: Pipeline | undefined, sets: (Bound | undefined)[], dirty: boolean }

/** vkCmdBindDescriptorSets, for the graphics or the compute bind point as the command says. */
export function bindSets (r: Reader, objects: Objects, graphics: Point, compute: Point): void {
  const point = r.u32() === 1 ? compute : graphics
  r.u32()
  const first = r.u32()
  const count = r.count(4)
  const offsetCount = r.count(32)
  const ids = r.list(count)
  const offsets = r.list(offsetCount)
  let taken = 0
  ids.forEach((id, i) => {
    if (id === 0) return
    const set = objects.sets.get(id)
    point.sets[first + i] = { set, offsets: offsets.slice(taken, taken += dynamicsOf(set)) }
  })
  point.dirty = true
}

/** Gives `count` from `first` cut to what the bound buffers hold, with one line where it was more. */
export function cutter (pipeline: GraphicsPipeline, vertex: PassState['vertex'], log: (message: string) => void) {
  return (count: number, first: number, what: 'vertex' | 'instance' | 'index', most?: number): number => {
    const bound = pipeline.feeds.flatMap(f => { const v = vertex.get(f.from); return v === undefined ? [] : [[f.slot, { size: v.buffer.gpu.size, offset: v.offset + f.shift }] as const] })
    const slots = { layouts: pipeline.layouts, vertex: new Map(bound) }
    const unbound = what === 'index' && held(slots, 'vertex') === 0
    const fits = unbound ? 0 : cut(count, first, most ?? held(slots, what === 'instance' ? 'instance' : 'vertex'))
    if (fits < count) log(`a draw that reads past its ${what} buffer, or has none bound, is cut to what is there`)
    return fits
  }
}

/** The clears and rectangles of vkCmdClearAttachments, the rectangles cut to the pass. */
export function readClears (r: Reader, width: number, height: number) {
  const clears = Array.from({ length: r.count(9) }, () => ({ aspect: r.u32(), index: r.u32(), value: new Uint32Array(r.list(4)) }))
  const rects: [number, number, number, number][] = []
  const layered: LayerClear[] = []
  for (let i = 0, n = r.count(64); i < n; i++) {
    const [x, y, w, h, first, count] = r.list(6) as [number, number, number, number, number, number]
    const left = Math.min(x, width)
    const top = Math.min(y, height)
    const rect: [number, number, number, number] = [left, top, Math.min(w, width - left), Math.min(h, height - top)]
    if (first === 0 && count > 0) rects.push(rect)
    if (first + count > 1) layered.push({ clears, rect, first, count })
  }
  return { clears, rects, layered }
}

/** A draw that a shader reading its bases as 0 would get wrong is left out, and said. */
export function basedAt (point: Point, log: (message: string) => void, vertex: number, instance: number): boolean {
  if (!(point.pipeline as GraphicsPipeline).zeroBase || (vertex === 0 && instance === 0)) return false
  log('not supported: a draw past the first vertex or instance with a shader that reads gl_BaseVertex or gl_BaseInstance (WGSL has neither; Direct3D shaders do with SV_VertexID)')
  return true
}

/** What a draw binds: the ranges that must be read from a copy, whether it writes the buffer `args` its own draw
 *  is read from, and what its pass then holds it to have read and written. */
export function drawUses (groups: Group[], sets: (Bound | undefined)[], pipeline: GraphicsPipeline, vertex: PassState['vertex'], index: PassState['index'], args?: GPUBuffer): { uses: Use[], shared: Use[] | 'clash', own: boolean, used: Touched | undefined, unmoved: (moved: ReadonlyMap<string, unknown>) => Touched | undefined } {
  const uses = usesOf(groups, sets)
  const own = args !== undefined && uses.some(u => u.type === 'storage' && u.buffer === args)
  const read = args === undefined || own ? [] : [args]
  const images = { sampled: imagesOf(groups, sets, 'sampled'), stored: imagesOf(groups, sets, 'stored') }
  const buffers = touched(uses, pipeline, vertex, index, read)
  return {
    uses,
    shared: aliasesOf(uses),
    own,
    used: buffers && { ...buffers, ...images },
    // What is read from a copy is not read from the buffer.
    unmoved: moved => touched(uses.filter(u => !moved.has(u.at)), pipeline, vertex, index, read),
  }
}
