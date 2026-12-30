// vkCmdCopyBufferToImage into a 32-bit float depth: WebGPU copies to none, so the texels go to a texture a shader
// reads, and a draw writes them as the fragment's depth.

import type { Image } from './objects.ts'
import type { Frame } from './transfer.ts'

const WRITE = `
@group(0) @binding(0) var t: texture_2d<f32>;
@group(0) @binding(1) var<uniform> at: vec2i;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) p: vec4f) -> @builtin(frag_depth) f32 { return textureLoad(t, vec2i(p.xy) - at, 0).r; }`

const pipelines = new WeakMap<GPUDevice, Map<GPUTextureFormat, GPURenderPipeline>>()

function pipeline (device: GPUDevice, format: GPUTextureFormat): GPURenderPipeline {
  let of = pipelines.get(device)
  if (of === undefined) pipelines.set(device, of = new Map())
  let made = of.get(format)
  if (made !== undefined) return made
  const module = device.createShaderModule({ code: WRITE })
  made = device.createRenderPipeline({ layout: 'auto', vertex: { module }, fragment: { module, targets: [] }, depthStencil: { format, depthCompare: 'always', depthWriteEnabled: true } })
  of.set(format, made)
  return made
}

export interface Slice { mip: number, layer: number, x: number, y: number, width: number, height: number }

/** Draws one layer's rectangle of depth from the r32float `from`, whose first texel is the rectangle's. */
export function writeDepth (frame: Frame, image: Image, from: GPUTexture, to: Slice): void {
  const made = pipeline(frame.device, image.format.gpu)
  const at = frame.device.createBuffer({ size: 8, usage: GPUBufferUsage.UNIFORM, mappedAtCreation: true })
  new Int32Array(at.getMappedRange()).set([to.x, to.y])
  at.unmap()
  frame.scratch.push(at)
  const view = image.gpu.createView({ dimension: '2d', baseMipLevel: to.mip, mipLevelCount: 1, baseArrayLayer: to.layer, arrayLayerCount: 1 })
  const attachment: GPURenderPassDepthStencilAttachment = { view, depthLoadOp: 'load', depthStoreOp: 'store' }
  if (image.format.stencil === true) Object.assign(attachment, { stencilLoadOp: 'load', stencilStoreOp: 'store' })
  const pass = frame.encoder().beginRenderPass({ colorAttachments: [], depthStencilAttachment: attachment })
  pass.setPipeline(made)
  pass.setBindGroup(0, frame.device.createBindGroup({ layout: made.getBindGroupLayout(0), entries: [{ binding: 0, resource: from.createView() }, { binding: 1, resource: { buffer: at } }] }))
  pass.setViewport(to.x, to.y, to.width, to.height, 0, 1)
  pass.draw(3)
  pass.end()
}
