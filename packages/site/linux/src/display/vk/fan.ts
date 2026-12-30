// Triangle fans, which WebGPU has not, drawn as lists through an index buffer: triangle i of a fan is its
// vertices i + 1, i + 2 and 0. With primitive restart the largest index begins another fan.

const INDEXED = `
struct P { first: u32, count: u32, wide: u32, unused: u32 }
@group(0) @binding(0) var<storage, read> src: array<u32>;
@group(0) @binding(1) var<storage, read_write> dst: array<u32>;
@group(0) @binding(2) var<uniform> p: P;
fn at(i: u32) -> u32 {
  if (p.wide != 0u) { return src[i]; }
  return (src[i / 2u] >> (16u * (i & 1u))) & 0xffffu;
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i + 2u >= p.count) { return; }
  dst[3u * i] = at(p.first + i + 1u);
  dst[3u * i + 1u] = at(p.first + i + 2u);
  dst[3u * i + 2u] = at(p.first);
}`

// Where each fan begins depends on the indices before: one invocation reads them in order. The places left over in
// the list stay zero, triangles of no size.
const RESTARTED = INDEXED.slice(0, INDEXED.indexOf('@compute')) + `
@compute @workgroup_size(1) fn main() {
  let restart = select(0xffffu, 0xffffffffu, p.wide != 0u);
  var start = 0u;
  var made = 0u;
  for (var i = 0u; i < p.count; i++) {
    let v = at(p.first + i);
    if (v == restart) { start = i + 1u; continue; }
    if (i < start + 2u) { continue; }
    dst[made] = at(p.first + i - 1u);
    dst[made + 1u] = v;
    dst[made + 2u] = at(p.first + start);
    made += 3u;
  }
}`

export class Fans {
  private readonly device: GPUDevice
  private plain: { gpu: GPUBuffer, vertices: number } | undefined
  private readonly pipelines: (GPUComputePipeline | undefined)[] = []

  constructor (device: GPUDevice) {
    this.device = device
  }

  /** The indices of a fan of `vertices` vertices from 0: a draw gives its first as the base vertex. */
  list (vertices: number): GPUBuffer {
    if (this.plain !== undefined && this.plain.vertices >= vertices) return this.plain.gpu
    const size = Math.max(vertices, 256, (this.plain?.vertices ?? 0) * 2)
    const gpu = this.device.createBuffer({ size: (size - 2) * 12, usage: GPUBufferUsage.INDEX, mappedAtCreation: true })
    const out = new Uint32Array(gpu.getMappedRange())
    for (let i = 0; i + 2 < size; i++) out.set([i + 1, i + 2, 0], i * 3)
    gpu.unmap()
    // Submits still to run hold the old one: it goes when the last of them has.
    this.plain = { gpu, vertices: size }
    return gpu
  }

  /** The list of an indexed fan, made on the card by `encoder`. */
  indexed (encoder: GPUCommandEncoder, source: GPUBuffer, first: number, count: number, wide: boolean, restart: boolean, scratch: (GPUBuffer | GPUTexture)[]): GPUBuffer {
    const pipeline = (this.pipelines[restart ? 1 : 0] ??= this.device.createComputePipeline({ layout: 'auto', compute: { module: this.device.createShaderModule({ code: restart ? RESTARTED : INDEXED }) } }))
    const out = this.device.createBuffer({ size: (count - 2) * 12, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.INDEX })
    const uniform = this.device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM, mappedAtCreation: true })
    new Uint32Array(uniform.getMappedRange()).set([first, count, wide ? 1 : 0])
    uniform.unmap()
    scratch.push(out, uniform)
    const pass = encoder.beginComputePass()
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, this.device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [source, out, uniform].map((buffer, binding) => ({ binding, resource: { buffer } })) }))
    pass.dispatchWorkgroups(restart ? 1 : Math.ceil((count - 2) / 64))
    pass.end()
    return out
  }
}
