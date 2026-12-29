// Pipelines. Vulkan leaves to the command buffer and to the descriptors what WebGPU fixes in the pipeline,
// so a pipeline has variants, made at the first draw that needs one: a negative viewport, a reversed depth range, an indexed strip,
// a depth bias, stencil masks, a texture that cannot be filtered, a swizzled view.

import { BLEND, COMPARE, FACTOR, STENCIL, TOPOLOGY, VERTEX, FORMATS } from './formats.ts'
import { arraysOf, Layouts, storesOf, type Group, type Stage } from './layouts.ts'
import { NO_FLIP, REVERSE_Z, type EntryPoint, type Translated, type Translator } from './naga.ts'
import type { LayoutBinding, Objects } from './objects.ts'
import { fail, must, type Reader } from './wire.ts'

interface Source { code: Uint32Array, name: string, spec: [number, number][] }
interface Module { translated: Translated, entry: EntryPoint, module: GPUShaderModule }

/** What the descriptors bound at a draw ask of the pipeline: "group.binding" names. */
export interface Textures { unfilterable: ReadonlySet<string>, swizzles: ReadonlyMap<string, number> }
export interface Draw extends Textures { flip: boolean, reversed: boolean, strip: GPUIndexFormat | undefined, bias: number[] | undefined, masks: number[] | undefined }
export interface Made<P> { gpu: P, groups: Group[] }

export interface ComputePipeline { kind: 'compute', stores: number[], plain: Made<GPUComputePipeline>, variant: (t: Textures) => Made<GPUComputePipeline> }
export interface GraphicsPipeline {
  kind: 'graphics'
  /** The storage buffers its shaders write (layouts.ts storesOf). */
  stores: number[]
  /** The vertex bindings it reads, for what a draw may ask of them (fits.ts). */
  layouts: (GPUVertexBufferLayout | null)[]
  plain: Made<GPURenderPipeline>
  culled: boolean
  strip: boolean
  fan: boolean
  /** Whether the commands' depth bias and stencil masks are part of it. */
  biased: boolean
  masked: boolean
  alphaConstant: boolean
  samples: number
  variant: (draw: Draw) => Made<GPURenderPipeline>
}
export type Pipeline = ComputePipeline | GraphicsPipeline

const VARIANTS = 64
export const NOTHING: GPUTextureFormat = 'depth16unorm'
export const PLAIN: Textures = { unfilterable: new Set(), swizzles: new Map() }

function keyOf (t: Textures): string {
  return t.unfilterable.size === 0 && t.swizzles.size === 0 ? '' : `${[...t.unfilterable].sort().join()};${[...t.swizzles].sort().join()}`
}

/** The newest of at most VARIANTS made things. */
function cached<T> (cache: Map<string, T>, key: string, make: () => T): T {
  let found = cache.get(key)
  if (found === undefined) {
    if (cache.size >= VARIANTS) cache.delete(cache.keys().next().value as string)
    cache.set(key, found = make())
  }
  return found
}

let saidConstant = false

/** WebGPU has one blend constant, a colour. Where colour channels ask only for its alpha, the alpha is set as the colour. */
export function constantAlpha (targets: { blend: boolean, src: number, dst: number }[]): boolean {
  const used = targets.filter(t => t.blend).flatMap(t => [t.src, t.dst])
  const alpha = used.some(k => k === 12 || k === 13)
  if (alpha && used.some(k => k === 10 || k === 11)) {
    if (!saidConstant) console.warn('orivon vulkan: not supported: VK_BLEND_FACTOR_CONSTANT_ALPHA and CONSTANT_COLOR on colour channels of one pipeline')
    saidConstant = true
    return false
  }
  return alpha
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

  private source (r: Reader, module: number): Source {
    const name = r.string(8)
    const spec = Array.from({ length: r.count(64) }, (): [number, number] => [r.u32(), r.u32()])
    return { code: module === 0 ? new Uint32Array() : this.objects.shaders.get(module), name, spec }
  }

  private module (translate: Translator, source: Source, flags: number, arrays: number[], swizzles: ReadonlyMap<string, number>): Module {
    let made = this.modules.get(source.code)
    if (made === undefined) this.modules.set(source.code, made = new Map())
    const swizzled = [...swizzles].flatMap(([at, s]) => [...at.split('.').map(Number), s])
    return cached(made, JSON.stringify([source.name, source.spec, flags, arrays, swizzled]), () => {
      const translated = translate(source.code, source.spec, flags, arrays, swizzled)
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
      const { translated, entry, module } = this.module(translate, source, 0, arraysOf(layout), t.swizzles)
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
      if (b.binding >= this.device.limits.maxVertexBuffers) fail(`vertex binding ${b.binding}`)
      while (buffers.length <= b.binding) buffers.push(null)
      buffers[b.binding] = {
        arrayStride: b.stride,
        stepMode: b.rate === 1 ? 'instance' : 'vertex',
        attributes: attributes.filter(a => a.binding === b.binding).map(a => ({ shaderLocation: a.location, offset: a.offset, format: must(VERTEX.get(a.format), `vertex format ${a.format}`) })),
      }
    }
    const topologyVk = r.u32()
    const fan = topologyVk === 5
    const topology = fan ? 'triangle-list' : must(TOPOLOGY[topologyVk], 'topology (adjacency and patches are not in WebGPU)')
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
    const targets: (GPUColorTargetState | null)[] = Array.from({ length: r.count(8) }, () => {
      const [vk, blend, src, dst, op, srcA, dstA, opA, colorMask] = r.list(9) as [number, number, number, number, number, number, number, number, number]
      if (vk === 0) return null
      const part = (s: number, d: number, o: number): GPUBlendComponent => {
        const operation = BLEND[o] ?? 'add'
        const one = operation === 'min' || operation === 'max'
        return { operation, srcFactor: one ? 'one' : FACTOR[s] ?? fail('a blend factor WebGPU has not'), dstFactor: one ? 'one' : FACTOR[d] ?? fail('a blend factor WebGPU has not') }
      }
      blends.push({ blend: blend !== 0 && op < 3, src, dst })
      return { format: must(FORMATS.get(vk), `format ${vk}`).gpu, writeMask: colorMask & 0xf, ...(blend !== 0 ? { blend: { color: part(src, dst, op), alpha: part(srcA, dstA, opA) } } : {}) }
    })

    const triangles = topology.startsWith('triangle')
    const format = depthVk === 0 ? undefined : must(FORMATS.get(depthVk), `format ${depthVk}`)
    const depthStencil = (bias: number[], masks: number[]): GPUDepthStencilState | undefined => format && {
      format: format.gpu,
      depthWriteEnabled: format.depth === true && test && write,
      depthCompare: format.depth === true && test ? COMPARE[compare] ?? 'always' : 'always',
      // A depth format with no stencil ignores the stencil state, as Vulkan has it.
      ...(stencilOn && format.stencil === true ? { stencilFront: front_, stencilBack: back, stencilReadMask: masks[0] ?? readMask, stencilWriteMask: masks[1] ?? writeMask } : {}),
      ...(biasOn && triangles ? { depthBias: Math.round(bias[0] ?? 0), depthBiasClamp: bias[1] ?? 0, depthBiasSlopeScale: bias[2] ?? 0 } : {}),
    }
    const translate = await this.translator()
    const arrays = arraysOf(layout)
    const describe = (d: Draw): { descriptor: GPURenderPipelineDescriptor, groups: Group[], stores: number[] } => {
      const flags = (d.flip ? 0 : NO_FLIP) | (d.reversed ? REVERSE_Z : 0)
      const vs = this.module(translate, vertex, flags, arrays, d.swizzles)
      const fs = fragment === undefined || discard ? undefined : this.module(translate, fragment, flags, arrays, d.swizzles)
      const used: Stage[] = [{ ...vs, visibility: GPUShaderStage.VERTEX }, ...(fs ? [{ ...fs, visibility: GPUShaderStage.FRAGMENT }] : [])]
      const built = this.layouts.build(used, layout, d.unfilterable)
      const descriptor: GPURenderPipelineDescriptor = {
        layout: built.layout,
        vertex: { module: vs.module, entryPoint: vertex.name, buffers },
        primitive: { topology, cullMode: cull === 1 ? 'front' : cull === 2 ? 'back' : 'none', frontFace: front, unclippedDepth: unclipped && this.device.features.has('depth-clip-control'), ...(d.strip !== undefined ? { stripIndexFormat: d.strip } : {}) },
        multisample: { count: samples, mask: mask >>> 0, alphaToCoverageEnabled: coverage },
      }
      // WebGPU draws to something: a pipeline of no attachment at all draws to a depth nobody reads (pass.ts).
      const bare = format === undefined && targets.every(t => t === null)
      const depth: GPUDepthStencilState | undefined = bare ? { format: NOTHING, depthCompare: 'always', depthWriteEnabled: false } : depthStencil(d.bias ?? fixedBias, d.masks ?? [])
      if (depth !== undefined) descriptor.depthStencil = depth
      if (fs !== undefined && fragment !== undefined) descriptor.fragment = { module: fs.module, entryPoint: fragment.name, targets }
      return { descriptor, groups: built.groups, stores: storesOf(used, layout) }
    }
    const variantKey = (d: Draw): string => `${d.flip},${d.reversed},${d.strip ?? ''},${biasOn ? d.bias?.join() ?? '' : ''},${stencilOn ? d.masks?.join() ?? '' : ''},${keyOf(d)}`
    const usual: Draw = { ...PLAIN, flip: true, reversed: false, strip: undefined, bias: fixedBias, masks: stencilOn ? [readMask, writeMask] : undefined }
    const first = describe(usual)
    const plain = { gpu: await this.device.createRenderPipelineAsync(first.descriptor), groups: first.groups }
    const variants = new Map([[variantKey(usual), plain]])
    return {
      kind: 'graphics',
      stores: first.stores,
      layouts: buffers,
      plain,
      culled: cull === 3 || (discard && format === undefined && targets.length === 0),
      strip: topology.endsWith('strip'),
      fan,
      biased: biasOn && triangles,
      masked: stencilOn,
      alphaConstant: constantAlpha(blends),
      samples,
      variant: draw => cached(variants, variantKey(draw), () => {
        const d = describe(draw)
        return { gpu: this.device.createRenderPipeline(d.descriptor), groups: d.groups }
      }),
    }
  }
}
