// vkCmdClearAttachments: WebGPU clears a whole attachment when a pass begins, so a rectangle of it
// inside the pass is drawn.

import type { Format } from './formats.ts'
import type { View } from './objects.ts'
import type { Frame } from './transfer.ts'

/** `spare`: the first colour attachment is a stand-in that is not the program's (coverage.ts). */
export interface Target { colors: (Format | undefined)[], depth: Format | undefined, samples: number, spare?: boolean }
export interface Clear { aspect: number, index: number, value: Uint32Array }
/** What a clear of the layers past the first is drawn to: the pass's attachments and how many layers it has. */
export interface Surfaces { colors: (View | undefined)[], depth: View | undefined, target: Target, layers: number, width: number, height: number }
export interface LayerClear { clears: Clear[], rect: number[], first: number, count: number }

const shader = (location: number, sample: Format['sample']): string => `
struct P { color: vec4u, depth: f32 }
@group(0) @binding(0) var<uniform> p: P;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, p.depth, 1.0);
}
@fragment fn fs() -> @location(${location}) vec4<${sample === 'uint' ? 'u32' : sample === 'sint' ? 'i32' : 'f32'}> {
  return ${sample === 'uint' ? 'p.color' : sample === 'sint' ? 'vec4i(p.color)' : 'bitcast<vec4f>(p.color)'};
}`

export class Clearer {
  private readonly device: GPUDevice
  private readonly pipelines = new Map<string, GPURenderPipeline>()

  constructor (device: GPUDevice) {
    this.device = device
  }

  private pipeline (target: Target, color: number | undefined, depth: boolean, stencil: boolean): GPURenderPipeline {
    const key = JSON.stringify([target.colors.map(f => f?.gpu), target.depth?.gpu, target.samples, color, depth, stencil])
    let made = this.pipelines.get(key)
    if (made !== undefined) return made
    const location = color ?? target.colors.findIndex(f => f !== undefined)
    const module = this.device.createShaderModule({ code: shader(Math.max(0, location), target.colors[location]?.sample ?? 'float') })
    const face: GPUStencilFaceState = { passOp: stencil ? 'replace' : 'keep' }
    const descriptor: GPURenderPipelineDescriptor = { layout: 'auto', vertex: { module }, multisample: { count: target.samples } }
    if (location >= 0) descriptor.fragment = { module, targets: target.colors.map((f, i) => f === undefined ? null : { format: f.gpu, writeMask: i === color ? 0xf : 0 }) }
    if (target.depth !== undefined) {
      descriptor.depthStencil = { format: target.depth.gpu, depthCompare: 'always', depthWriteEnabled: depth, stencilFront: face, stencilBack: face }
    }
    made = this.device.createRenderPipeline(descriptor)
    this.pipelines.set(key, made)
    return made
  }

  draw (frame: Frame, pass: GPURenderPassEncoder, target: Target, clears: Clear[], rects: number[][], width: number, height: number): void {
    for (const c of clears) {
      const color = (c.aspect & 1) !== 0 ? c.index : undefined
      if (color !== undefined && target.colors[color] === undefined) continue
      // For depth and stencil the value's first word is the depth, the second the stencil.
      const depth = (c.aspect & 2) !== 0 && target.depth?.depth === true
      const stencil = (c.aspect & 4) !== 0 && target.depth?.stencil === true
      const uniform = this.device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM, mappedAtCreation: true })
      const words = new Uint32Array(uniform.getMappedRange())
      words.set(c.value)
      words[4] = color === undefined ? c.value[0] ?? 0 : 0
      uniform.unmap()
      frame.scratch.push(uniform)
      const pipeline = this.pipeline(target, color, depth, stencil)
      pass.setPipeline(pipeline)
      pass.setBindGroup(0, this.device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: uniform } }] }))
      pass.setViewport(0, 0, width, height, 0, 1)
      if (stencil) pass.setStencilReference(c.value[1] ?? 0)
      for (const [x = 0, y = 0, w = 0, h = 0] of rects) {
        pass.setScissorRect(x, y, w, h)
        pass.draw(3)
      }
    }
  }
}

/** Clears the layers past the first. No draw reaches them (no shader here picks a layer), so each is cleared in a
 *  pass of its own, apart from the one that draws. */
export function clearLayers (frame: Frame, clearer: Clearer, to: Surfaces, list: LayerClear[]): void {
  const layer = (view: View, z: number): GPURenderPassColorAttachment['view'] => view.image.dim === '3d'
    ? view.image.gpu.createView({ format: view.desc.format as GPUTextureFormat, dimension: '3d', baseMipLevel: view.desc.baseMipLevel ?? 0, mipLevelCount: 1 })
    : view.image.gpu.createView({ ...view.desc, dimension: '2d', baseArrayLayer: (view.desc.baseArrayLayer ?? 0) + z, arrayLayerCount: 1, aspect: 'all' })
  const layersOf = (view: View): number => view.image.dim === '3d' ? Math.max(1, view.image.depth >> (view.desc.baseMipLevel ?? 0)) - (view.desc.baseArrayLayer ?? 0) : view.desc.arrayLayerCount ?? 1
  const most = Math.min(to.layers, ...[...to.colors, to.depth].flatMap(v => v === undefined ? [] : [layersOf(v)]))
  for (const { clears, rect, first, count } of list) {
    for (let z = Math.max(1, first); z < Math.min(first + count, most); z++) {
      frame.spend(to.width * to.height * to.target.samples / 512)
      const descriptor: GPURenderPassDescriptor = {
        colorAttachments: to.colors.map(v => v === undefined ? null : { view: layer(v, z), loadOp: 'load', storeOp: 'store', ...(v.image.dim === '3d' ? { depthSlice: (v.desc.baseArrayLayer ?? 0) + z } : {}) }),
      }
      if (to.depth !== undefined) {
        const { depth, stencil } = to.depth.image.format
        descriptor.depthStencilAttachment = { view: layer(to.depth, z), ...(depth === true ? { depthLoadOp: 'load', depthStoreOp: 'store' } : {}), ...(stencil === true ? { stencilLoadOp: 'load', stencilStoreOp: 'store' } : {}) }
      }
      const pass = frame.encoder().beginRenderPass(descriptor)
      clearer.draw(frame, pass, to.target, clears, [rect], to.width, to.height)
      pass.end()
    }
  }
}
