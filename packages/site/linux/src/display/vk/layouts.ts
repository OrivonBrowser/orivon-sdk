// Bind group layouts, from what the shaders use and how the program's set layouts declare it. A descriptor
// binding N is bound at 2N in WGSL (its sampler at 2N + 1); the elements after the first of an array are
// bound from ARRAYS up, in the order the bindings stand.

import { isBefore } from './early.ts'
import type { Binding, EntryPoint, Translated } from './naga.ts'
import type { LayoutBinding } from './objects.ts'
import { fail, PUSH_BINDING, PUSH_BYTES } from './wire.ts'

export interface Entry { binding: number, type: Binding['type'], dynamic: boolean, vk: number, element: number, unfilterable: boolean, size: number, layout: GPUBindGroupLayoutEntry }
export interface Group { key: string, layout: GPUBindGroupLayout, entries: Entry[] }
export interface Stage { translated: Translated, entry: EntryPoint, visibility: number }

const ARRAYS = 512

/** (set, binding, first place of the elements after the first), as the translator is told. */
export function arraysOf (sets: LayoutBinding[][]): number[] {
  const out: number[] = []
  sets.forEach((bindings, set) => {
    let next = ARRAYS
    for (const b of bindings) {
      if (b.count < 2) continue
      if (b.binding * 2 >= ARRAYS || next + 2 * (b.count - 1) >= PUSH_BINDING) fail('arrays of descriptors with more places than WebGPU numbers')
      out.push(set, b.binding, next)
      next += 2 * (b.count - 1)
    }
  })
  return out
}

/** Which binding and element of the program's a WGSL binding stands for. */
export function placeOf (bindings: LayoutBinding[], wgsl: number): { declared: LayoutBinding, element: number } | undefined {
  if (wgsl < ARRAYS || !bindings.some(b => b.count > 1)) {
    const declared = bindings.find(b => b.binding === wgsl >> 1)
    return declared && { declared, element: 0 }
  }
  let next = ARRAYS
  for (const declared of bindings) {
    if (declared.count < 2) continue
    const end = next + 2 * (declared.count - 1)
    if (wgsl < end) return { declared, element: ((wgsl - next) >> 1) + 1 }
    next = end
  }
  return undefined
}

/** The storage buffers the stages write, as (set << 16 | the program's binding): the driver reads those back. */
export function storesOf (stages: Stage[], sets: LayoutBinding[][]): number[] {
  const out = new Set<number>()
  for (const { translated, entry } of stages) {
    for (const index of entry.written) {
      const b = translated.bindings[index]
      if (b === undefined || b.type !== 'storage') continue
      const place = placeOf(sets[b.group] ?? [], b.binding)
      if (place !== undefined) out.add((b.group << 16 | place.declared.binding) >>> 0)
    }
  }
  return [...out]
}

export class Layouts {
  private readonly device: GPUDevice
  private readonly made = new Map<string, GPUBindGroupLayout>()

  constructor (device: GPUDevice) {
    this.device = device
  }

  /** Makes a layout WebGPU may refuse. It tells so later and only by calling it invalid, so what was asked for and
   *  why it cannot be are said here. */
  private checked<T> (make: () => T, what: () => string): T {
    this.device.pushErrorScope('validation')
    const made = make()
    void this.device.popErrorScope().then(error => {
      if (error !== null) console.warn(`orivon vulkan: not supported: ${what()}: ${error.message}`)
    })
    return made
  }

  private group (entries: Entry[], set: number): Group {
    entries.sort((a, b) => a.binding - b.binding)
    const key = JSON.stringify(entries.map(e => [e.layout, e.size]))
    let layout = this.made.get(key)
    if (layout === undefined) {
      layout = this.checked(() => this.device.createBindGroupLayout({ entries: entries.map(e => e.layout) }), () => `the layout of descriptor set ${set} (${entries.map(named).join('; ')})`)
      this.made.set(key, layout)
    }
    return { key, layout, entries }
  }

  /** `unfilterable`: "group.binding" of the textures that may not be filtered, and so nor their sampler. */
  build (stages: Stage[], sets: LayoutBinding[][], unfilterable: ReadonlySet<string>): { groups: Group[], layout: GPUPipelineLayout } {
    const all: Map<number, Entry>[] = [new Map(), new Map(), new Map(), new Map()]
    for (const { translated, entry, visibility } of stages) {
      for (const index of entry.used) {
        const b = translated.bindings[index] ?? fail('a shader without its binding')
        const group = all[b.group] ?? fail(`descriptor set ${b.group}`)
        const known = group.get(b.binding)
        if (known !== undefined) {
          known.layout.visibility |= visibility
          known.size = Math.max(known.size, b.size ?? 0)
          continue
        }
        const push = b.group === 0 && b.binding === PUSH_BINDING
        // Neither is a descriptor of the program's.
        const own = push || isBefore(b.group, b.binding)
        const place = own ? undefined : placeOf(sets[b.group] ?? [], b.binding)
        if (!own && place === undefined) fail(`the shader uses set ${b.group} binding ${b.binding >> 1}, which the pipeline layout has not`)
        const type = place?.declared.type
        const dynamic = push || type === 8 || type === 9
        // An integer texture is never filtered, and WebGPU wants its sampler bound as one that does not.
        const read = b.type === 'sampler' ? (b.with ?? []).map(i => translated.bindings[i]) : [b]
        const integer = b.type === 'sampler' && read.some(t => t?.sample === 'uint' || t?.sample === 'sint')
        const plain = integer || read.some(t => t !== undefined && unfilterable.has(`${t.group}.${t.binding}`))
        group.set(b.binding, {
          binding: b.binding,
          type: b.type,
          dynamic,
          vk: place?.declared.binding ?? (own ? -1 : 0),
          element: place?.element ?? 0,
          unfilterable: plain,
          size: b.size ?? 0,
          layout: { ...describe(b, dynamic, push, plain), binding: b.binding, visibility },
        })
      }
    }
    let count = all.length
    while (count > 0 && all[count - 1]?.size === 0) count--
    const groups = all.slice(0, count).map((g, set) => this.group([...g.values()], set))
    const layout = this.checked(() => this.device.createPipelineLayout({ bindGroupLayouts: groups.map(g => g.layout) }),
      () => `the pipeline layout (${groups.map((g, set) => `set ${set}: ${g.entries.map(named).join('; ')}`).join(' / ')})`)
    return { groups, layout }
  }
}

/** A binding as the program knows it: its number there, what it is and the stages that use it. */
function named (e: Entry): string {
  const stages = ['vertex', 'fragment', 'compute'].filter((_, i) => (e.layout.visibility & (1 << i)) !== 0).join(' and ')
  const storage = e.layout.storageTexture
  const kind = storage !== undefined ? `${storage.access ?? 'write-only'} storage image of ${storage.format}` : e.type.replace('read-only-storage', 'readonly storage buffer').replace(/^(storage|uniform)$/, '$1 buffer')
  return `${e.binding === PUSH_BINDING ? 'the push constants' : `binding ${e.vk}${e.element > 0 ? `[${e.element}]` : ''}`}: ${kind} in ${stages}`
}

function describe (b: Binding, dynamic: boolean, push: boolean, plain: boolean): Omit<GPUBindGroupLayoutEntry, 'binding' | 'visibility'> {
  switch (b.type) {
    case 'uniform':
    case 'storage':
    case 'read-only-storage':
      return { buffer: { type: b.type, hasDynamicOffset: dynamic, ...(push ? { minBindingSize: 0 } : {}) } }
    case 'sampler':
      return { sampler: { type: b.comparison === true ? 'comparison' : plain ? 'non-filtering' : 'filtering' } }
    case 'texture':
      return { texture: { sampleType: (plain || b.multi === true) && (b.sample ?? 'float') === 'float' ? 'unfilterable-float' : b.sample ?? 'float', viewDimension: b.dim ?? '2d', multisampled: b.multi === true } }
    case 'storage-texture':
      return { storageTexture: { access: b.access ?? 'write-only', format: b.format ?? 'rgba8unorm', viewDimension: b.dim ?? '2d' } }
    default:
      return fail('a kind of binding WebGPU has not')
  }
}

export const PUSH_SLOT = Math.max(256, PUSH_BYTES)
