// A swapchain's images are textures of the context; presenting one copies it to a canvas of the swapchain's
// own and hands the frame over as a bitmap.

import type { Image, Objects } from './objects.ts'
import { fail, VK, type Reader } from './wire.ts'

/** Where finished frames are kept for the Wayland server: `token` is the connection's number * 2^32 + the frame. */
export interface Frames { set: (token: number, bitmap: ImageBitmap) => void, room?: (conn: number) => Promise<void> | undefined }

interface Swapchain { canvas: OffscreenCanvas, context: GPUCanvasContext, images: Image[] }

export class Swapchains {
  private readonly chains = new Map<number, Swapchain>()
  private readonly device: GPUDevice
  private readonly objects: Objects
  private readonly frames: Frames
  private readonly conn: number

  constructor (device: GPUDevice, objects: Objects, frames: Frames, conn: number) {
    this.device = device
    this.objects = objects
    this.frames = frames
    this.conn = conn
  }

  create (r: Reader): number {
    const [id, format, width, height, opaque] = r.list(5) as [number, number, number, number, number]
    const ids = r.list(r.count(8))
    if (width < 1 || height < 1 || width > this.device.limits.maxTextureDimension2D || height > this.device.limits.maxTextureDimension2D) return VK.initFailed
    const gpu: Partial<Record<number, GPUTextureFormat>> = { 37: 'rgba8unorm', 43: 'rgba8unorm-srgb', 44: 'bgra8unorm', 50: 'bgra8unorm-srgb' }
    const name = gpu[format]
    if (name === undefined) return VK.initFailed
    if (this.chains.size >= 16 && !this.chains.has(id)) fail('more than 16 swapchains')
    for (const image of ids) this.objects.charge(image, width * height * 4)
    const canvas = new OffscreenCanvas(width, height)
    const context = canvas.getContext('webgpu')
    if (context === null) return VK.initFailed
    context.configure({ device: this.device, format: name.replace('-srgb', '') as GPUTextureFormat, usage: GPUTextureUsage.COPY_DST, alphaMode: opaque !== 0 ? 'opaque' : 'premultiplied' })
    const images = ids.map(image => this.objects.images.add(image, {
      gpu: this.device.createTexture({ size: [width, height], format: name, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING }),
      format: { gpu: name, bytes: 4, block: 1, sample: 'float' },
      layers: 1,
      mips: 1,
      dim: '2d',
      width,
      height,
      depth: 1,
      samples: 1,
    }))
    this.chains.set(id, { canvas, context, images })
    return VK.success
  }

  /** `frame` is the program's count: the token it names to the Wayland server is made of it. */
  present (r: Reader): void {
    const chain = this.chains.get(r.u32()) ?? fail('no such swapchain')
    const image = chain.images[r.u32()] ?? fail('no such swapchain image')
    const frame = r.u32()
    const encoder = this.device.createCommandEncoder()
    encoder.copyTextureToTexture({ texture: image.gpu }, { texture: chain.context.getCurrentTexture() }, [chain.canvas.width, chain.canvas.height])
    this.device.queue.submit([encoder.finish()])
    this.frames.set(this.conn * 0x100000000 + frame, chain.canvas.transferToImageBitmap())
  }

  destroy (id: number): void {
    this.chains.get(id)?.context.unconfigure()
    this.chains.delete(id)
  }
}
