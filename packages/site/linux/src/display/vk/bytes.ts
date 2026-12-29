// A buffer copy whose offsets or size are not multiples of 4, which WebGPU's copy refuses: a compute shader
// makes each word of the destination from the source's bytes and what the word held.

import type { Frame } from './transfer.ts'

const CODE = `
struct P { src: u32, dst: u32, size: u32 }
@group(0) @binding(0) var<storage, read> src: array<u32>;
@group(0) @binding(1) var<storage, read_write> dst: array<u32>;
@group(0) @binding(2) var<uniform> p: P;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&dst)) { return; }
  var word = dst[id.x];
  for (var b = 0u; b < 4u; b++) {
    let at = id.x * 4u + b;
    if (at < p.dst || at >= p.dst + p.size) { continue; }
    let s = p.src + at - p.dst;
    let byte = (src[s / 4u] >> ((s % 4u) * 8u)) & 0xffu;
    word = (word & ~(0xffu << (b * 8u))) | (byte << (b * 8u));
  }
  dst[id.x] = word;
}`

export class ByteCopy {
  private readonly device: GPUDevice
  private pipeline: GPUComputePipeline | undefined

  constructor (device: GPUDevice) {
    this.device = device
  }

  copy (frame: Frame, src: GPUBuffer, from: number, dst: GPUBuffer, to: number, size: number): void {
    if (size === 0) return
    const [first, start] = [from - from % 4, to - to % 4]
    const read = Math.ceil((from + size) / 4) * 4 - first
    const write = Math.ceil((to + size) / 4) * 4 - start
    // 64 words a workgroup, and 65535 workgroups a dispatch.
    if (write > 64 * 65535 * 4) return frame.log('a copy of more than 16 MiB from or to an offset that is not a multiple of 4')
    if (first + read > src.size || start + write > dst.size) return frame.log('a copy past the end of its buffer')
    frame.spend((read + write) / 1024)
    this.pipeline ??= this.device.createComputePipeline({ layout: 'auto', compute: { module: this.device.createShaderModule({ code: CODE }) } })
    const make = (bytes: number, usage: number): GPUBuffer => {
      const buffer = this.device.createBuffer({ size: bytes, usage })
      frame.scratch.push(buffer)
      return buffer
    }
    const input = make(read, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST)
    const output = make(write, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC)
    const params = this.device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM, mappedAtCreation: true })
    new Uint32Array(params.getMappedRange()).set([from - first, to - start, size])
    params.unmap()
    frame.scratch.push(params)
    const encoder = frame.encoder()
    encoder.copyBufferToBuffer(src, first, input, 0, read)
    encoder.copyBufferToBuffer(dst, start, output, 0, write)
    const pass = encoder.beginComputePass()
    pass.setPipeline(this.pipeline)
    pass.setBindGroup(0, this.device.createBindGroup({ layout: this.pipeline.getBindGroupLayout(0), entries: [input, output, params].map((buffer, binding) => ({ binding, resource: { buffer } })) }))
    pass.dispatchWorkgroups(Math.ceil(write / 256))
    pass.end()
    encoder.copyBufferToBuffer(output, 0, dst, start, write)
  }
}
