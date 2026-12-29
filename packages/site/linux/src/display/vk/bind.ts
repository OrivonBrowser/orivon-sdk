// The bind groups of a draw or a dispatch, from the sets bound and the pipeline's layout.

import type { Shared } from './commands.ts'
import { slot, IDENTITY, type Set, type Write } from './objects.ts'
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

/** What the bound textures ask of the pipeline: which cannot be filtered, and which views swizzle. */
export function texturesOf (shared: Shared, groups: Group[], sets: (Bound | undefined)[]): Textures {
  let unfilterable: globalThis.Set<string> | undefined
  let swizzles: Map<string, number> | undefined
  const floats = shared.device.features.has('float32-filterable')
  groups.forEach((group, g) => {
    for (const e of group.entries) {
      if (e.type !== 'texture') continue
      const write = sets[g]?.set.writes.get(slot(e.vk, e.element))
      const view = write?.view
      if (view === undefined) continue
      const format = view.image.format
      if ((format.depth === true && view.desc.aspect !== 'stencil-only') || (!floats && format.gpu.endsWith('32float'))) (unfilterable ??= new globalThis.Set()).add(`${g}.${e.binding}`)
      if (view.swizzle !== IDENTITY) (swizzles ??= new Map()).set(`${g}.${e.binding}`, view.swizzle)
    }
  })
  return { unfilterable: unfilterable ?? new globalThis.Set(), swizzles: swizzles ?? new Map() }
}

export interface Binder {
  shared: Shared
  frame: Frame
  /** The push constants as they stand, in a buffer: asked for only where a shader reads them. */
  push: () => { gpu: GPUBuffer, offset: number }
}

/** False when a set the pipeline needs is not bound or not written. */
export function bind (b: Binder, pass: GPURenderPassEncoder | GPUComputePassEncoder, groups: Group[], sets: (Bound | undefined)[]): boolean {
  return groups.every((group, g) => {
    const bound = sets[g]
    const offsets: number[] = []
    let push: { gpu: GPUBuffer, offset: number } | undefined
    for (const entry of group.entries) {
      if (!entry.dynamic) continue
      if (g === 0 && entry.binding === PUSH_BINDING) {
        push = b.push()
        offsets.push(push.offset)
      } else offsets.push(bound === undefined ? 0 : offsetOf(bound, entry))
    }
    const made = groupOf(b, group, g, bound, push?.gpu)
    if (made === undefined) return false
    pass.setBindGroup(g, made, offsets)
    return true
  })
}

function resourceOf (b: Binder, e: Entry, write: Write | undefined): GPUBindingResource | undefined {
  const { objects } = b.shared
  if (write === undefined) return undefined
  if (e.type === 'sampler') return write.sampler && (e.unfilterable ? objects.nearest(write.sampler) : write.sampler.gpu)
  if (write.texels !== undefined) return texels(b.frame, write.texels)
  if (e.type === 'texture' || e.type === 'storage-texture') return write.view && objects.textureView(write.view, true)
  if (write.buffer === undefined) return undefined
  // WGSL rounds a uniform block's size up to 16; a program's buffer ends where the block does.
  const to = e.type === 'uniform' ? 16 : 4
  return { buffer: write.buffer.gpu, offset: write.offset, size: Math.min(Math.ceil(write.size / to) * to, write.buffer.gpu.size - write.offset) }
}

function groupOf (b: Binder, group: Group, g: number, bound: Bound | undefined, push: GPUBuffer | undefined): GPUBindGroup | undefined {
  const { device, ids, empty, pushOnly, counter } = b.shared
  if (group.entries.length === 0) {
    let none = empty.get(group.layout)
    if (none === undefined) empty.set(group.layout, none = device.createBindGroup({ layout: group.layout, entries: [] }))
    return none
  }
  if (push !== undefined && !ids.has(push)) ids.set(push, ++counter.value)
  const key = `${group.key}|${push === undefined ? '' : ids.get(push)}`
  const cache = bound?.set.groups ?? pushOnly
  // A texel buffer's texture is filled again in each submit that binds it.
  const fresh = group.entries.some(e => e.type === 'texture' && bound?.set.writes.get(slot(e.vk, e.element))?.texels !== undefined)
  const cached = fresh ? undefined : cache.get(key)
  if (cached !== undefined) return cached
  const entries: GPUBindGroupEntry[] = []
  for (const e of group.entries) {
    if (g === 0 && e.binding === PUSH_BINDING) {
      entries.push({ binding: e.binding, resource: { buffer: must(push, 'push buffer'), size: PUSH_BYTES } })
      continue
    }
    const resource = resourceOf(b, e, bound?.set.writes.get(slot(e.vk, e.element)))
    if (resource === undefined) {
      b.frame.log(`a draw with nothing written at set ${g} binding ${e.vk}`)
      return undefined
    }
    entries.push({ binding: e.binding, resource })
  }
  const made = device.createBindGroup({ layout: group.layout, entries })
  cache.set(key, made)
  return made
}
