// The same BC1 read with no Vulkan in between: WebGPU on SwiftShader answers textureLoad of a block compressed texture
// with zeros in a compute shader, however the texture was filled. ORIVON names a browser checkout with playwright in it,
// CHROMIUM a Chromium. Prints the eight texels read, which should be four red and then four blue.
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
const { chromium } = await import(pathToFileURL(join(process.env.ORIVON, 'node_modules/playwright/index.mjs')).href)
const b = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--no-sandbox', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader'] })
const p = await b.newPage()
await p.route('**/*', r => r.fulfill({ contentType: 'text/html', body: '<p>' }))
await p.goto('http://localhost/')
console.log(await p.evaluate(async () => {
  const d = await (await navigator.gpu.requestAdapter()).requestDevice({ requiredFeatures: ['texture-compression-bc'] })
  const out = []
  for (const mode of ['writeTexture', 'writeTexture+idle', 'copyBufferToTexture']) {
    // BC1, 8x4: block 0 solid red, block 1 solid blue
    const data = new Uint8Array([0x00, 0xf8, 0x00, 0xf8, 0, 0, 0, 0, 0x1f, 0x00, 0x1f, 0x00, 0, 0, 0, 0])
    const t = d.createTexture({ size: [8, 4], format: 'bc1-rgba-unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC })
    if (mode === 'copyBufferToTexture') {
      const s = d.createBuffer({ size: 256, usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST }); d.queue.writeBuffer(s, 0, data)
      const e = d.createCommandEncoder(); e.copyBufferToTexture({ buffer: s, bytesPerRow: 256 }, { texture: t }, [8, 4]); d.queue.submit([e.finish()])
    } else d.queue.writeTexture({ texture: t }, data, { bytesPerRow: 16 }, [8, 4])
    if (mode.endsWith('idle')) await d.queue.onSubmittedWorkDone()
    const m = d.createShaderModule({ code: `@group(0) @binding(0) var t: texture_2d<f32>; @group(0) @binding(1) var<storage, read_write> o: array<vec4f>;
      @compute @workgroup_size(1) fn main() { for (var i = 0; i < 8; i++) { o[i] = textureLoad(t, vec2i(i, i / 3), 0); } }` })
    const pl = d.createComputePipeline({ layout: 'auto', compute: { module: m } })
    const o = d.createBuffer({ size: 128, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }), r = d.createBuffer({ size: 128, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST })
    const e = d.createCommandEncoder(), c = e.beginComputePass()
    c.setPipeline(pl); c.setBindGroup(0, d.createBindGroup({ layout: pl.getBindGroupLayout(0), entries: [{ binding: 0, resource: t.createView() }, { binding: 1, resource: { buffer: o } }] })); c.dispatchWorkgroups(1); c.end()
    e.copyBufferToBuffer(o, 0, r, 0, 128); d.queue.submit([e.finish()]); await r.mapAsync(GPUMapMode.READ)
    const f = new Float32Array(r.getMappedRange())
    out.push(mode + ': ' + Array.from({ length: 8 }, (_, k) => Array.from(f.slice(4 * k, 4 * k + 4), v => +v.toFixed(2)).join(',')).join(' | '))
  }
  return out.join('\n')
}))
await b.close()
