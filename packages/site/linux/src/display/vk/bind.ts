// The bind groups of a draw or a dispatch, from the sets bound and the pipeline's layout.

import type { Use } from './alias.ts'
import { storedAs } from './agree.ts'
import { unlike } from './fits.ts'
import { overlaps, type Range } from './scope.ts'
import type { Shared } from './commands.ts'
import { isBefore, type Before } from './early.ts'
import { slot, IDENTITY, type Image, type Set, type Write } from './objects.ts'
import type { Group, Entry } from './layouts.ts'
import type { Textures } from './pipelines.ts'
import { texels } from './texel.ts'
import type { Frame } from './transfer.ts'
import { must, PUSH_BINDING, PUSH_BYTES } from './wire.ts'

export interface Bound { set: Set, offsets: number[] }

const dynamic = (type: number): boolean => type === 8 || type === 9
export const dynamicsOf = (set: Set): number => set.layout.reduce((n, b) => n + (dynamic(b.type) ? b.count : 0), 0)

/** Where among a set's dynamic offsets one element's stands: by binding, then element. */
function offsetOf (bound: Bound, entry: Entry): number {
  let at = 0
  for (const b of bound.set.layout) {
    if (b.binding >= entry.vk) break
    if (dynamic(b.type)) at += b.count
  }
  return bound.offsets[at + entry.element] ?? 0
}

export type Written = Range

/** The levels and layers the bound images of one kind reach: 'sampled' is all that is only read. */
export function imagesOf (groups: Group[], sets: (Bound | undefined)[], kind: 'sampled' | 'stored'): Written[] {
  return groups.flatMap((group, g) => group.entries.flatMap((e): Written[] => {
    const access = e.layout?.storageTexture?.access
    const stored = access === 'write-only' || access === 'read-write'
    const sampled = e.type === 'texture' || access === 'read-only'
    if (kind === 'stored' ? !stored : !sampled) return []
    const view = sets[g]?.set.writes.get(slot(e.vk, e.element))?.view
    if (view === undefined) return []
    const { baseMipLevel = 0, mipLevelCount = 1, baseArrayLayer = 0, arrayLayerCount = 1, aspect } = view.desc
    return [{ image: view.image, mip: baseMipLevel, mips: mipLevelCount, layer: baseArrayLayer, layers: arrayLayerCount, aspect: aspect === 'stencil-only' ? 'stencil' : view.image.format?.depth === true ? 'depth' : view.image.format?.stencil === true ? 'stencil' : undefined }]
  }))
}

/** Why WebGPU would refuse a draw or a dispatch for its images, if it would: a level and layer written as storage
 *  is neither read nor bound for writing a second time, and one the pass draws to is not read. */
export function imageClash (groups: Group[], sets: (Bound | undefined)[], attached: Written[] = []): string | undefined {
  const sampled = imagesOf(groups, sets, 'sampled'), stored = imagesOf(groups, sets, 'stored')
  const meets = (a: Written[], b: Written[]): boolean => a.some(x => b.some(y => overlaps(x, y)))
  if (meets(sampled, attached)) return 'reads an attachment its pass writes'
  if (meets(stored, attached)) return 'writes as storage an image its pass draws to'
  if (meets(stored, sampled)) return 'reads an image level it also writes'
  if (stored.some((x, i) => stored.some((y, j) => j > i && overlaps(x, y)))) return 'writes one image level through two bindings'
  return undefined
}

/** Whether a texture of a draw is what its pass writes (an input attachment also written, a feedback loop):
 *  WebGPU refuses the whole submit for it. Another level or layer of the same image may be read. */
export function feedsBack (groups: Group[], sets: (Bound | undefined)[], written: Written[]): boolean {
  return imagesOf(groups, sets, 'sampled').some(r => written.some(w => overlaps(r, w)))
}

/** The levels and layers a dispatch writes as storage images. */
export const storedImages = (groups: Group[], sets: (Bound | undefined)[]): Written[] => imagesOf(groups, sets, 'stored')

/** What the bound textures ask of the pipeline: which cannot be filtered, and which views swizzle. */
export function texturesOf (shared: Shared, groups: Group[], sets: (Bound | undefined)[]): Textures {
  let unfilterable: globalThis.Set<string> | undefined
  let swizzles: Map<string, number> | undefined
  let stored: Map<string, number> | undefined
  const floats = shared.device.features.has('float32-filterable')
  groups.forEach((group, g) => {
    for (const e of group.entries) {
      if (e.type !== 'texture' && e.type !== 'storage-texture') continue
      const write = sets[g]?.set.writes.get(slot(e.vk, e.element))
      const view = write?.view
      if (view === undefined) continue
      const format = view.image.format
      if (e.layout.storageTexture !== undefined) {
        const own = storedAs(view.desc.format ?? format.gpu, e.layout.storageTexture.format)
        if (own !== undefined) (stored ??= new Map()).set(`${g}.${e.binding}`, own)
        continue
      }
      if ((format.depth === true && view.desc.aspect !== 'stencil-only') || (!floats && format.gpu.endsWith('32float'))) (unfilterable ??= new globalThis.Set()).add(`${g}.${e.binding}`)
      if (view.swizzle !== IDENTITY) (swizzles ??= new Map()).set(`${g}.${e.binding}`, view.swizzle)
    }
  })
  return { unfilterable: unfilterable ?? new globalThis.Set(), swizzles: swizzles ?? new Map(), stored: stored ?? new Map() }
}

export interface Binder {
  shared: Shared
  frame: Frame
  /** The push constants as they stand, in a buffer: asked for only where a shader reads them. */
  push: () => { gpu: GPUBuffer, offset: number }
}

/** The buffers a draw or a dispatch binds, and the bytes of each. */
export function usesOf (groups: Group[], sets: (Bound | undefined)[]): Use[] {
  return groups.flatMap((group, g) => group.entries.flatMap((e): Use[] => {
    const bound = sets[g]
    const type = e.type
    const write = bound?.set.writes.get(slot(e.vk, e.element))
    if (type !== 'uniform' && type !== 'storage' && type !== 'read-only-storage') return []
    // The push constants have a buffer of their own.
    if (bound === undefined || write?.buffer === undefined || (g === 0 && e.binding === PUSH_BINDING)) return []
    const range = rangeOf(e, write)
    // A dynamic offset may leave less of the buffer than the binding takes: the bytes that exist are what is used.
    const offset = Math.min(range.offset + (e.dynamic ? offsetOf(bound, e) : 0), range.buffer.size)
    const size = Math.min(range.size, range.buffer.size - offset)
    return [{ at: `${g}.${e.binding}`, buffer: range.buffer, offset, size, type, least: e.size, ...(size < range.size ? { bound: range.size } : {}) }]
  }))
}

/** False when a set the pipeline needs is not bound or not written. `moved` names, by "group.binding", the buffers
 *  read from a copy that stands for the bytes (alias.ts); `before` is the depth and stencil before the draw (early.ts). */
export function bind (b: Binder, pass: GPURenderPassEncoder | GPUComputePassEncoder, groups: Group[], sets: (Bound | undefined)[], moved?: ReadonlyMap<string, GPUBufferBinding>, before?: Before): boolean {
  return groups.every((group, g) => {
    const bound = sets[g]
    const offsets: number[] = []
    let push: { gpu: GPUBuffer, offset: number } | undefined
    for (const entry of group.entries) {
      if (!entry.dynamic) continue
      if (g === 0 && entry.binding === PUSH_BINDING) {
        push = b.push()
        offsets.push(push.offset)
      } else offsets.push(bound === undefined || moved?.has(`${g}.${entry.binding}`) === true ? 0 : offsetOf(bound, entry))
    }
    const made = groupOf(b, group, g, bound, push?.gpu, moved, before)
    if (made === undefined) return false
    pass.setBindGroup(g, made, offsets)
    return true
  })
}

function resourceOf (b: Binder, e: Entry, write: Write | undefined): GPUBindingResource | undefined {
  const { objects } = b.shared
  if (write === undefined) return undefined
  if (e.type === 'sampler' && write.sampler?.byTexels === true) {
    b.frame.log('not supported: sampling through a sampler of unnormalizedCoordinates: the draw is left out')
    return undefined
  }
  if (e.type === 'sampler') return write.sampler && (e.unfilterable ? objects.nearest(write.sampler) : write.sampler.gpu)
  if (write.texels !== undefined) return texels(b.frame, write.texels)
  if (e.type === 'texture' || e.type === 'storage-texture') {
    const why = write.view && unlike(write.view, e.layout)
    if (why !== undefined) {
      b.frame.log(`${why} is left out with its draw`)
      return undefined
    }
    return write.view && (e.type === 'storage-texture' ? objects.storageView(write.view) : objects.textureView(write.view, true))
  }
  if (write.buffer === undefined) return undefined
  return rangeOf(e, write)
}

/** The bytes bound. WGSL rounds a uniform block's size up to 16, and a block that holds a vector of three or
 *  four to 16 too, where a program's range ends with the last member: the buffers are made long enough (objects.ts). */
export function rangeOf (e: Entry, write: Write): { buffer: GPUBuffer, offset: number, size: number } {
  const { gpu } = must(write.buffer, 'buffer')
  const to = e.type === 'uniform' ? 16 : 4
  return { buffer: gpu, offset: write.offset, size: Math.min(Math.max(Math.ceil(write.size / to) * to, e.size), gpu.size - write.offset) }
}

function groupOf (b: Binder, group: Group, g: number, bound: Bound | undefined, push: GPUBuffer | undefined, moved?: ReadonlyMap<string, GPUBufferBinding>, before?: Before): GPUBindGroup | undefined {
  const { device, ids, empty, pushOnly, counter } = b.shared
  if (group.entries.length === 0) {
    let none = empty.get(group.layout)
    if (none === undefined) empty.set(group.layout, none = device.createBindGroup({ layout: group.layout, entries: [] }))
    return none
  }
  if (push !== undefined && !ids.has(push)) ids.set(push, ++counter.value)
  const copies = group.entries.map(e => isBefore(g, e.binding) ? before?.view(e.binding) : moved?.get(`${g}.${e.binding}`))
  const key = `${group.key}|${push === undefined ? '' : ids.get(push)}`
  const cache = bound?.set.groups ?? pushOnly
  // A texel buffer's texture is filled again in each submit that binds it. A group that reads a copy is not kept: it
  // would keep a copy alive that was dropped.
  const fresh = copies.some(c => c !== undefined) || group.entries.some(e => e.type === 'texture' && bound?.set.writes.get(slot(e.vk, e.element))?.texels !== undefined)
  const cached = fresh ? undefined : cache.get(key)
  if (cached !== undefined) return cached
  const entries: GPUBindGroupEntry[] = []
  for (const [i, e] of group.entries.entries()) {
    if (g === 0 && e.binding === PUSH_BINDING) {
      entries.push({ binding: e.binding, resource: { buffer: must(push, 'push buffer'), size: PUSH_BYTES } })
      continue
    }
    const write = bound?.set.writes.get(slot(e.vk, e.element))
    const copy = copies[i]
    const resource = copy === undefined ? resourceOf(b, e, write) : copy
    if (resource === undefined) {
      if (write === undefined) b.frame.log(`a draw with nothing written at set ${g} binding ${e.vk}`)
      return undefined
    }
    entries.push({ binding: e.binding, resource })
  }
  const made = device.createBindGroup({ layout: group.layout, entries })
  if (!copies.some(c => c !== undefined)) cache.set(key, made)
  return made
}
