// vkCmdClearAttachments: WebGPU clears a whole attachment when a pass begins, so a rectangle of it
// inside the pass is drawn.

import type { Format } from './formats.ts'
import type { Frame } from './transfer.ts'

export interface Target { colors: (Format | undefined)[], depth: Format | undefined, samples: number }
export interface Clear { aspect: number, index: number, value: Uint32Array }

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
