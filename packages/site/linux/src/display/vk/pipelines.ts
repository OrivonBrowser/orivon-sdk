// Pipelines. Vulkan leaves to the command buffer and to the descriptors what WebGPU fixes in the pipeline,
// so a pipeline has variants, made at the first draw that needs one: a negative viewport, a reversed depth range, an indexed strip,
// a depth bias, stencil masks, a texture that cannot be filtered, a swizzled view.

import { formatsOf, otherwise, signsOf, widthsOf } from './agree.ts'
import { coverageOf, STAND_IN } from './coverage.ts'
import type { Outputs } from './attachments.ts'
import { earlyOf, type Early } from './early.ts'
import { bytesOf } from './fits.ts'
import { BLEND, COMPARE, FACTOR, STENCIL, TOPOLOGY, VERTEX, FORMATS, type Format } from './formats.ts'
import { arraysOf, Layouts, storesOf, type Group, type Stage } from './layouts.ts'
import { NO_FLIP, REVERSE_Z, type Agreed, type EntryPoint, type Translated, type Translator } from './naga.ts'
import type { LayoutBinding, Objects } from './objects.ts'
import { fail, must, type Reader } from './wire.ts'

interface Source { code: Uint32Array, name: string, spec: [number, number][] }
interface Module { translated: Translated, entry: EntryPoint, module: GPUShaderModule }

/** What the descriptors bound at a draw ask of the pipeline: "group.binding" names. */
export interface Textures { unfilterable: ReadonlySet<string>, swizzles: ReadonlyMap<string, number>, stored: ReadonlyMap<string, number> }
export interface Draw extends Textures { flip: boolean, reversed: boolean, strip: GPUIndexFormat | undefined, bias: number[] | undefined, masks: number[] | undefined, /** Looks at the copy of the depth, or is the tests alone (early.ts). */ looks?: boolean, reference?: number | undefined, alone?: boolean, formats?: (GPUTextureFormat | undefined)[] }
export interface Made<P> { gpu: P, groups: Group[] }

export interface ComputePipeline { kind: 'compute', stores: number[], plain: Made<GPUComputePipeline>, variant: (t: Textures) => Made<GPUComputePipeline> }
export interface GraphicsPipeline {
  kind: 'graphics'
  /** The storage buffers its shaders write (layouts.ts storesOf). */
  stores: number[]
  /** The vertex bindings it reads, for what a draw may ask of them (fits.ts). */
  layouts: (GPUVertexBufferLayout | null)[]
  /** Which buffer each vertex slot reads, and from where (shifted). */
  feeds: Feed[]
  plain: Made<GPURenderPipeline>
  culled: boolean
  strip: boolean
  fan: boolean
  /** Whether the largest index begins another fan. */
  restart: boolean
  /** Whether the commands' depth bias and stencil masks are part of it. */
  biased: boolean
  masked: boolean
  alphaConstant: boolean
  /** Alpha to coverage with no colour attachment: the pass gets one that stands in (coverage.ts). */
  standIn: boolean
  samples: number
  /** Whether a shader reads gl_BaseVertex or gl_BaseInstance, which is 0 to it. */
  zeroBase: boolean
  /** What is to be made of tests that come before the shader. */
  early: Early | undefined
  /** Whether a draw may change the pass's depth or stencil. */
  deepens: boolean
  outputs: Outputs
  variant: (draw: Draw) => Made<GPURenderPipeline>
}
export type Pipeline = ComputePipeline | GraphicsPipeline

/** What a valid program may ask and WebGPU has not: the pipeline is refused and the connection goes on. */
function refuse (what: string): never {
  throw new Error(what)
}

const DUAL = 'dual source blending (VK_BLEND_FACTOR_SRC1_*, the dualSrcBlend feature)'
const VARIANTS = 64
export const NOTHING: GPUTextureFormat = 'depth16unorm'
export const PLAIN: Textures = { unfilterable: new Set(), swizzles: new Map(), stored: new Map() }

function keyOf (t: Textures): string {
  return t.unfilterable.size === 0 && t.swizzles.size === 0 && t.stored.size === 0 ? '' : `${[...t.unfilterable].sort().join()};${[...t.swizzles].sort().join()};${[...t.stored].sort().join()}`
}

/** The newest of at most VARIANTS made things. */
/** What could not be made, by the cache it would be in: a draw asks each frame, and translating again costs
 *  the Worker's only thread. */
const failed = new WeakMap<Map<string, unknown>, Map<string, Error>>()

export function cached<T> (cache: Map<string, T>, key: string, make: () => T): T {
  let found = cache.get(key)
  if (found !== undefined) return found
  let failures = failed.get(cache)
  const before = failures?.get(key)
  if (before !== undefined) throw before
  try {
    found = make()
  } catch (e) {
    if (e instanceof Error) {
      if (failures === undefined) failed.set(cache, failures = new Map())
      if (failures.size >= VARIANTS) failures.delete(failures.keys().next().value as string)
      failures.set(key, e)
    }
    throw e
  }
  // Room is made once there is something to keep: a failure throws none out.
  if (cache.size >= VARIANTS) cache.delete(cache.keys().next().value as string)
  cache.set(key, found)
  return found
}

const said = new Set<string>()
function once (what: string): void {
  if (!said.has(what)) console.warn(`orivon vulkan: not supported: ${what}`)
  said.add(what)
}

/** A WebGPU vertex slot: the program's binding that feeds it, and how far past that binding's offset it begins. */
export interface Feed { slot: number, from: number, shift: number }

/** Vulkan lets an attribute start past its binding's stride; WebGPU ends every one within it. Such attributes are
 *  moved back by whole strides and read through a slot of their own, the same buffer bound that much further on.
 *  Where no slot is free they stay, and the pipeline is refused. Changes `layouts`. */
export function shifted (layouts: (GPUVertexBufferLayout | null)[], most = 8): Feed[] {
  const feeds: Feed[] = []
  const own = layouts.length
  for (let from = 0; from < own; from++) {
    const layout = layouts[from]
    if (!layout) continue
    const stride = layout.arrayStride
    const groups = new Map<number, GPUVertexAttribute[]>()
    for (const a of layout.attributes) {
      const end = bytesOf(a.format)
      const whole = a.offset - a.offset % (stride || 1)
      const shift = stride === 0 || a.offset + end <= stride ? 0 : a.offset % stride + end <= stride ? whole : a.offset & ~3
      groups.set(shift, [...groups.get(shift) ?? [], { ...a, offset: a.offset - shift }])
    }
    const free = [...Array(most).keys()].filter(i => !layouts[i] && !(i < own && i > from))
    if (groups.size === 0 || groups.size - 1 > free.length) {
      feeds.push({ slot: from, from, shift: 0 })
      continue
    }
    for (const [n, [shift, attributes]] of [...groups].entries()) {
      const slot = n === 0 ? from : free[n - 1] as number
      while (layouts.length <= slot) layouts.push(null)
      layouts[slot] = { ...layout, attributes }
      feeds.push({ slot, from, shift })
    }
  }
  return feeds
}

/** WebGPU has one blend constant, a colour. Where colour channels ask only for its alpha, the alpha is set as the colour. */
export function constantAlpha (targets: { blend: boolean, src: number, dst: number }[]): boolean {
  const used = targets.filter(t => t.blend).flatMap(t => [t.src, t.dst])
  const alpha = used.some(k => k === 12 || k === 13)
  if (alpha && used.some(k => k === 10 || k === 11)) {
    once('VK_BLEND_FACTOR_CONSTANT_ALPHA and CONSTANT_COLOR on colour channels of one pipeline')
    return false
  }
  return alpha
}

/** The targets of a pipeline, made for the formats of the pass it is drawn in. One the pipeline does not write
 *  is there for the pass's sake. */
function retargeted (targets: (GPUColorTargetState | null)[], formats: (GPUTextureFormat | undefined)[]): (GPUColorTargetState | null)[] {
  return Array.from({ length: Math.max(targets.length, formats.length) }, (_, i) => {
    const t = targets[i], format = formats[i]
    if (t) return { ...t, format: format ?? t.format }
    return format === undefined ? null : { format, writeMask: 0 }
  })
}

export class Pipelines {
  private readonly device: GPUDevice
  private readonly objects: Objects
  private readonly translator: () => Promise<Translator>
  private readonly layouts: Layouts
  private readonly modules = new WeakMap<Uint32Array, Map<string, Module>>()

  constructor (device: GPUDevice, objects: Objects, translator: () => Promise<Translator>) {
    this.device = device
    this.objects = objects
    this.translator = translator
    this.layouts = new Layouts(device)
  }

  private nothing: GPUShaderModule | undefined

  private writesNothing (): GPUShaderModule {
    return (this.nothing ??= this.device.createShaderModule({ code: '@fragment fn nothing() {}' }))
  }

  private source (r: Reader, module: number): Source {
    const name = r.string(8)
    const spec = Array.from({ length: r.count(64) }, (): [number, number] => [r.u32(), r.u32()])
    return { code: module === 0 ? new Uint32Array() : this.objects.shaders.get(module), name, spec }
  }

  private module (translate: Translator, source: Source, flags: number, arrays: number[], swizzles: ReadonlyMap<string, number>, agreed: Agreed = {}): Module {
    let made = this.modules.get(source.code)
    if (made === undefined) this.modules.set(source.code, made = new Map())
    const swizzled = [...swizzles].flatMap(([at, s]) => [...at.split('.').map(Number), s])
    return cached(made, JSON.stringify([source.name, source.spec, flags, arrays, swizzled, agreed]), () => {
      const translated = translate(source.code, source.spec, flags, arrays, swizzled, agreed)
      const entry = must(translated.entries.find(e => e.name === source.name), `entry point ${source.name}`)
      const module = this.device.createShaderModule({ code: translated.wgsl })
      // What the browser's compiler refuses is told only here: the pipeline's error says no more than "invalid".
      void module.getCompilationInfo().then(info => {
        const first = info.messages.find(m => m.type === 'error')
        if (first !== undefined) console.warn(`orivon vulkan: not supported: shader: line ${first.lineNum}: ${first.message}; ${translated.wgsl.split('\n')[first.lineNum - 1]?.trim() ?? ''}`)
      })
      return { translated, entry, module }
    })
  }

  async compute (r: Reader): Promise<ComputePipeline> {
    const layout = this.objects.pipelineLayouts.get(r.u32())
    const source = this.source(r, r.u32())
    const translate = await this.translator()
    const describe = (t: Textures): { descriptor: GPUComputePipelineDescriptor, groups: Group[], stores: number[] } => {
      const { translated, entry, module } = this.module(translate, source, 0, arraysOf(layout), t.swizzles, formatsOf(t.stored))
      const stages: Stage[] = [{ translated, entry, visibility: GPUShaderStage.COMPUTE }]
      const built = this.layouts.build(stages, layout, t.unfilterable)
      return { descriptor: { layout: built.layout, compute: { module, entryPoint: source.name } }, groups: built.groups, stores: storesOf(stages, layout) }
    }
    const first = describe(PLAIN)
    const plain = { gpu: await this.device.createComputePipelineAsync(first.descriptor), groups: first.groups }
    const variants = new Map<string, Made<GPUComputePipeline>>([['', plain]])
    return {
      kind: 'compute',
      stores: first.stores,
      plain,
      variant: t => cached(variants, keyOf(t), () => {
        const d = describe(t)
        return { gpu: this.device.createComputePipeline(d.descriptor), groups: d.groups }
      }),
    }
  }

  async graphics (r: Reader): Promise<GraphicsPipeline> {
    const layout: LayoutBinding[][] = this.objects.pipelineLayouts.get(r.u32())
    const stages = [0, 1].map(() => {
      const module = r.u32()
      const source = this.source(r, module)
      return module === 0 ? undefined : source
    })
    const vertex = stages[0] ?? fail('a pipeline without a vertex shader')
    const fragment = stages[1]
    const bindings = Array.from({ length: r.count(16) }, () => ({ binding: r.u32(), stride: r.u32(), rate: r.u32() }))
    const attributes = Array.from({ length: r.count(32) }, () => ({ location: r.u32(), binding: r.u32(), format: r.u32(), offset: r.u32() }))
    const buffers: (GPUVertexBufferLayout | null)[] = []
    for (const b of bindings) {
      if (b.binding >= this.device.limits.maxVertexBuffers) refuse(`vertex binding ${b.binding}, past the ${this.device.limits.maxVertexBuffers} WebGPU has`)
      while (buffers.length <= b.binding) buffers.push(null)
      buffers[b.binding] = {
        arrayStride: b.stride,
        stepMode: b.rate === 1 ? 'instance' : 'vertex',
        attributes: attributes.filter(a => a.binding === b.binding).map(a => ({ shaderLocation: a.location, offset: a.offset, format: VERTEX.get(a.format) ?? refuse(`vertex format ${a.format}`) })),
      }
    }
    const feeds = shifted(buffers, this.device.limits.maxVertexBuffers)
    const assembly = r.u32()
    const topologyVk = assembly & 0xff
    const fan = topologyVk === 5
    const topology = fan ? 'triangle-list' : TOPOLOGY[topologyVk] ?? refuse('adjacency and patch topologies')
    const cull = r.u32()
    const front: GPUFrontFace = r.u32() === 0 ? 'ccw' : 'cw'
    const biasOn = r.u32() !== 0
    const fixedBias = [r.f32(), r.f32(), r.f32()]
    const unclipped = r.u32() !== 0
    const discard = r.u32() !== 0
    const samples = r.u32()
    const mask = r.u32()
    const coverage = r.u32() !== 0
    const depthVk = r.u32()
    const test = r.u32() !== 0
    const write = r.u32() !== 0
    const compare = r.u32()
    const stencilOn = r.u32() !== 0
    let front_: GPUStencilFaceState = {}
    let back: GPUStencilFaceState = {}
    let readMask = 0xffffffff
    let writeMask = 0xffffffff
    if (stencilOn) {
      const face = (): [GPUStencilFaceState, number, number] => {
        const [failOp, passOp, depthFail, cmp, cmpMask, wMask] = r.list(6) as [number, number, number, number, number, number]
        return [{ failOp: STENCIL[failOp] ?? 'keep', passOp: STENCIL[passOp] ?? 'keep', depthFailOp: STENCIL[depthFail] ?? 'keep', compare: COMPARE[cmp] ?? 'always' }, cmpMask, wMask]
      };
      [front_, readMask, writeMask] = face()
      back = face()[0]
    }
    const blends: { blend: boolean, src: number, dst: number }[] = []
    const colors: (Format | undefined)[] = []
    const targets: (GPUColorTargetState | null)[] = Array.from({ length: r.count(8) }, () => {
      const [vk, blend, src, dst, op, srcA, dstA, opA, colorMask] = r.list(9) as [number, number, number, number, number, number, number, number, number]
      colors.push(FORMATS.get(vk))
      if (vk === 0) return null
      const part = (s: number, d: number, o: number): GPUBlendComponent => {
        const operation = BLEND[o] ?? 'add'
        const one = operation === 'min' || operation === 'max'
        return { operation, srcFactor: one ? 'one' : FACTOR[s] ?? refuse(DUAL), dstFactor: one ? 'one' : FACTOR[d] ?? refuse(DUAL) }
      }
      blends.push({ blend: blend !== 0 && op < 3, src, dst })
      return { format: (FORMATS.get(vk) ?? refuse(`colour attachment format ${vk}`)).gpu, writeMask: colorMask & 0xf, ...(blend !== 0 ? { blend: { color: part(src, dst, op), alpha: part(srcA, dstA, opA) } } : {}) }
    })

    const triangles = topology.startsWith('triangle')
    const format = depthVk === 0 ? undefined : FORMATS.get(depthVk) ?? refuse(`depth attachment format ${depthVk}`)
    const depthStencil = (bias: number[], masks: number[]): GPUDepthStencilState | undefined => format && {
      format: format.gpu,
      depthWriteEnabled: format.depth === true && test && write,
      depthCompare: format.depth === true && test ? COMPARE[compare] ?? 'always' : 'always',
      // A depth format with no stencil ignores the stencil state, as Vulkan has it.
      ...(stencilOn && format.stencil === true ? { stencilFront: front_, stencilBack: back, stencilReadMask: masks[0] ?? readMask, stencilWriteMask: masks[1] ?? writeMask } : {}),
      ...(biasOn && triangles ? { depthBias: Math.round(bias[0] ?? 0), depthBiasClamp: bias[1] ?? 0, depthBiasSlopeScale: bias[2] ?? 0 } : {}),
    }
    // WebGPU draws to something: a pipeline of no attachment at all draws to a depth nobody reads (pass.ts).
    const bare = format === undefined && targets.every(t => t === null)
    const { covers, standIn } = coverageOf(coverage, samples, colors[0], fragment !== undefined && !discard)
    if (standIn) {
      colors[0] = STAND_IN
      targets[0] = { format: STAND_IN.gpu, writeMask: 0 }
    }
    const translate = await this.translator()
    const arrays = arraysOf(layout)
    const signs = signsOf(colors)
    let early: Early | undefined
    const describe = (d: Draw): { descriptor: GPURenderPipelineDescriptor, groups: Group[], fragment: Module | undefined, stores: number[], zeroBase: boolean } => {
      const flags = (d.flip ? 0 : NO_FLIP) | (d.reversed ? REVERSE_Z : 0)
      const looks = d.looks === true && early !== undefined ? early.flags : 0
      const formats = formatsOf(d.stored)
      let vs = this.module(translate, vertex, flags, arrays, d.swizzles, formats)
      const fs = fragment === undefined || discard ? undefined : this.module(translate, fragment, flags | looks, arrays, d.swizzles, { ...formats, widths: widthsOf(vs.entry), signs, ...(looks !== 0 && (early?.stencil ?? 0) > 0 ? { stencil: [early?.stencil ?? 0, d.masks?.[0] ?? readMask, d.reference ?? 0] } : {}) })
      const reads = fs === undefined ? [] : otherwise(vs.entry, fs.entry)
      if (reads.length > 0) vs = this.module(translate, vertex, flags, arrays, d.swizzles, { ...formats, reads })
      const used: Stage[] = [{ ...vs, visibility: GPUShaderStage.VERTEX }, ...(fs ? [{ ...fs, visibility: GPUShaderStage.FRAGMENT }] : [])]
      const built = this.layouts.build(used, layout, d.unfilterable)
      const descriptor: GPURenderPipelineDescriptor = {
        layout: built.layout,
        vertex: { module: vs.module, entryPoint: vertex.name, buffers },
        primitive: { topology, cullMode: cull === 1 ? 'front' : cull === 2 ? 'back' : 'none', frontFace: front, unclippedDepth: unclipped && this.device.features.has('depth-clip-control'), ...(d.strip !== undefined ? { stripIndexFormat: d.strip } : {}) },
        multisample: { count: samples, mask: mask >>> 0, alphaToCoverageEnabled: covers && d.alone !== true },
      }
      const depth: GPUDepthStencilState | undefined = bare ? { format: NOTHING, depthCompare: 'always', depthWriteEnabled: false } : depthStencil(d.bias ?? fixedBias, d.masks ?? [])
      // The tests that follow change the stencil, once: here they are only made.
      if (depth !== undefined && early?.again === true && d.alone !== true && stencilOn && format?.stencil === true) {
        const only = (face?: GPUStencilFaceState): GPUStencilFaceState => ({ compare: face?.compare ?? 'always' })
        Object.assign(depth, { depthWriteEnabled: false, stencilFront: only(depth.stencilFront), stencilBack: only(depth.stencilBack) })
      }
      if (depth !== undefined) descriptor.depthStencil = depth
      const made = d.formats === undefined ? targets : retargeted(targets, d.formats)
      if (fs !== undefined && fragment !== undefined && d.alone !== true) descriptor.fragment = { module: fs.module, entryPoint: fragment.name, targets: made }
      // WebGPU holds a pipeline to the colour attachments of its pass: one with no fragment shader (a depth prepass)
      // has a shader that writes nothing to them.
      else if (made.some(t => t !== null)) descriptor.fragment = { module: this.writesNothing(), entryPoint: 'nothing', targets: made.map(t => t && { format: t.format, writeMask: 0 }) }
      return { descriptor, groups: built.groups, fragment: fs, stores: storesOf(used, layout), zeroBase: used.some(u => u.translated.zeroBase === true) }
    }
    const variantKey = (d: Draw): string => `${d.flip},${d.reversed},${d.strip ?? ''},${biasOn ? d.bias?.join() ?? '' : ''},${stencilOn ? d.masks?.join() ?? '' : ''},${keyOf(d)},${d.formats?.join() ?? ''},${d.looks === true && (early?.stencil ?? 0) > 0 ? `${d.reference}` : d.looks === true},${d.alone === true}`
    const usual: Draw = { ...PLAIN, flip: true, reversed: false, strip: undefined, bias: fixedBias, masks: stencilOn ? [readMask, writeMask] : undefined }
    let first = describe(usual)
    const found = earlyOf(first.fragment?.entry, first.fragment?.translated.early?.discards, { format, depth: test, writes: test && write, compare, stencil: stencilOn ? [front_, back].map(f => COMPARE.indexOf(f.compare ?? 'always')) as [number, number] : undefined, samples, biased: biasOn })
    early = found.early
    if (found.said !== undefined) once(found.said)
    // Known only now: the tests of the first variant may be otherwise for it.
    if (early?.again === true) first = describe(usual)
    const plain = { gpu: await this.device.createRenderPipelineAsync(first.descriptor), groups: first.groups }
    const variants = new Map([[variantKey(usual), plain]])
    return {
      kind: 'graphics',
      stores: first.stores,
      zeroBase: first.zeroBase,
      early,
      deepens: (format?.depth === true && test && write) || (stencilOn && format?.stencil === true),
      layouts: buffers,
      feeds,
      plain,
      // With the rasterizer discarded nothing is drawn; vertex shaders write no storage in WebGPU, so nothing is lost.
      culled: cull === 3 || discard,
      strip: topology.endsWith('strip'),
      fan,
      restart: (assembly & 0x100) !== 0,
      biased: biasOn && triangles,
      masked: stencilOn,
      alphaConstant: constantAlpha(blends),
      standIn,
      samples,
      outputs: { colors, depth: format?.gpu, samples },
      variant: draw => cached(variants, variantKey(draw), () => {
        const d = describe(draw)
        return { gpu: this.device.createRenderPipeline(d.descriptor), groups: d.groups }
      }),
    }
  }
}
