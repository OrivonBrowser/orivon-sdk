// What one connection holds, by the ids the program's driver gave.

import { FORMATS, type Format } from './formats.ts'
import { fail, must, type Reader } from './wire.ts'

export interface Buffer { gpu: GPUBuffer, size: number }
export interface Image { gpu: GPUTexture, format: Format, layers: number, mips: number, dim: '2d' | '3d', width: number, height: number, depth: number, samples: number }
export interface View { image: Image, desc: GPUTextureViewDescriptor, swizzle: number, attach?: GPUTextureView, sampled?: GPUTextureView, stored?: GPUTextureView }
export interface BufferView { buffer: Buffer, format: Format, offset: number, range: number, texture?: GPUTexture, view?: GPUTextureView }
export interface Sampler { gpu: GPUSampler, descriptor: GPUSamplerDescriptor, nearest?: GPUSampler, byTexels?: boolean }
export interface LayoutBinding { binding: number, type: number, count: number, stages: number }
export interface Write { view: View | undefined, texels: BufferView | undefined, buffer: Buffer | undefined, sampler: Sampler | undefined, offset: number, size: number }
export interface Set { layout: LayoutBinding[], writes: Map<number, Write>, groups: Map<string, GPUBindGroup> }
/** `ended`: the queries ended since they were reset, whose results are there to copy. */
export interface QueryPool { set: GPUQuerySet, count: number, results: number, ended: globalThis.Set<number> }

/** A swizzle that changes nothing: red from red, and so on. */
export const IDENTITY = 0 | 1 << 3 | 2 << 6 | 3 << 9
/** The key of one element of one binding in a set's writes. */
export const slot = (binding: number, element: number): number => binding * 2048 + element

const LIMIT = 100_000
/** What one connection may hold on the graphics card and in the Worker, counted as it asks for it. */
const MAX_BYTES = 2 ** 31
const BUFFER_VIEW_WIDTH = 4096
export const align = (n: number, to: number): number => Math.ceil(n / to) * to
export { BUFFER_VIEW_WIDTH }

export class Table<T> {
  private readonly map = new Map<number, T>()
  private readonly what: string

  constructor (what: string) {
    this.what = what
  }

  add (id: number, value: T): T {
    if (this.map.size >= LIMIT) fail(`more than ${LIMIT} of ${this.what}`)
    this.map.set(id, value)
    return value
  }

  get (id: number): T {
    return must(this.map.get(id), `${this.what} ${id}`)
  }

  take (id: number): T | undefined {
    const value = this.map.get(id)
    this.map.delete(id)
    return value
  }

  values (): IterableIterator<T> {
    return this.map.values()
  }
}

export class Objects {
  readonly buffers = new Table<Buffer>('buffer')
  readonly images = new Table<Image>('image')
  readonly views = new Table<View>('image view')
  readonly bufferViews = new Table<BufferView>('buffer view')
  readonly samplers = new Table<Sampler>('sampler')
  readonly layouts = new Table<LayoutBinding[]>('set layout')
  readonly pipelineLayouts = new Table<LayoutBinding[][]>('pipeline layout')
  readonly shaders = new Table<Uint32Array>('shader')
  readonly sets = new Table<Set>('descriptor set')
  readonly queryPools = new Table<QueryPool>('query pool')

  private readonly device: () => GPUDevice
  private readonly costs = new Map<number, number>()
  private bytes = 0
  /** Gives up what is only kept for the program (alias.ts), where its own objects want the room. */
  spare: (() => void) | undefined

  constructor (device: () => GPUDevice) {
    this.device = device
  }

  /** Counts `bytes` for a new object `id`. One of that id before it goes, and gives back what it held. */
  charge (id: number, bytes: number): void {
    if (this.costs.has(id)) this.destroy(id)
    if (this.bytes + bytes > MAX_BYTES) this.spare?.()
    const total = this.bytes + bytes
    if (!(total <= MAX_BYTES)) fail('more than 2 GiB of buffers, images and shaders')
    this.bytes = total
    this.costs.set(id, bytes)
  }

  /** Counts memory that is none of the program's objects; false where there is no room for it. */
  hold (bytes: number): boolean {
    if (!(this.bytes + bytes <= MAX_BYTES)) return false
    this.bytes += bytes
    return true
  }

  release (bytes: number): void { this.bytes -= bytes }

  buffer (r: Reader): void {
    const id = r.u32()
    const size = r.u64()
    const vk = r.u32()
    let usage = GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST
    // The translator makes a uniform block whose layout WGSL has not for one into a storage binding.
    const map: [number, number][] = [[0x10, GPUBufferUsage.UNIFORM | GPUBufferUsage.STORAGE], [0x20, GPUBufferUsage.STORAGE], [0x40, GPUBufferUsage.INDEX | GPUBufferUsage.STORAGE],
      [0x80, GPUBufferUsage.VERTEX], [0x100, GPUBufferUsage.INDIRECT]]
    for (const [bit, gpu] of map) if ((vk & bit) !== 0) usage |= gpu
    this.charge(id, size)
    this.buffers.add(id, { gpu: this.device().createBuffer({ size: align(Math.max(size, 4), 16), usage }), size })
  }

  image (r: Reader): void {
    const [id, type, vk, width, height, depth, mips, layers, samples, use, flags] = r.list(11) as [number, number, number, number, number, number, number, number, number, number, number]
    const format = must(FORMATS.get(vk), `format ${vk}`)
    // WebGPU refuses more, but copies and clears are walked by these numbers, refused or not.
    if (width > 16384 || height > 16384 || depth > 2048 || layers > 2048 || mips > 15 || samples > 16) fail('an image larger than there is')
    this.charge(id, Math.ceil(width * height * Math.max(depth, layers) * samples * format.bytes / (format.block * format.block) * (mips > 1 ? 4 / 3 : 1)))
    // A 1D image is a 2D one of one row: the translator reads every 1D image so.
    const dim = type === 2 ? '3d' : '2d'
    let usage = GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING
    const renderable = format.block === 1 && !format.gpu.endsWith('snorm') && format.gpu !== 'rgb9e5ufloat' && format.gpu !== 'rg11b10ufloat'
    if ((use & (0x10 | 0x20)) !== 0 || samples > 1 || (renderable && (use & 0x2) !== 0)) usage |= GPUTextureUsage.RENDER_ATTACHMENT
    if ((use & 0x8) !== 0) usage |= GPUTextureUsage.STORAGE_BINDING
    const gpu = this.device().createTexture({
      size: { width, height, depthOrArrayLayers: dim === '3d' ? depth : layers },
      format: format.gpu,
      usage,
      mipLevelCount: mips,
      sampleCount: samples,
      dimension: dim,
      viewFormats: (flags & 0x8) !== 0 && /^(rgba|bgra)8unorm(-srgb)?$/.test(format.gpu)
        ? [(format.gpu.endsWith('-srgb') ? format.gpu.slice(0, -5) : `${format.gpu}-srgb`) as GPUTextureFormat]
        : [],
    })
    this.images.add(id, { gpu, format, layers, mips, dim, width, height, depth, samples })
  }

  view (r: Reader): void {
    const [id, imageId, type, vk, aspect, baseMip, mips, baseLayer, layers, swizzle] = r.list(10) as [number, number, number, number, number, number, number, number, number, number]
    const image = this.images.get(imageId)
    const format = must(FORMATS.get(vk), `format ${vk}`)
    const dims: GPUTextureViewDimension[] = ['1d', '2d', '3d', 'cube', '2d-array', '2d-array', 'cube-array']
    let dimension = must(dims[type], 'view type')
    if (dimension === '1d') dimension = '2d'
    this.views.add(id, {
      image,
      swizzle,
      desc: {
        format: format.gpu,
        dimension,
        baseMipLevel: baseMip,
        mipLevelCount: mips,
        baseArrayLayer: baseLayer,
        arrayLayerCount: image.dim === '3d' ? 1 : layers,
        aspect: !format.depth && !format.stencil ? 'all' : aspect === 4 ? 'stencil-only' : aspect === 2 ? 'depth-only' : 'all',
      },
    })
  }

  /** The view as an attachment (all its aspects) or as a shader reads it (one). */
  textureView (view: View, sampled: boolean): GPUTextureView {
    // An attachment of WebGPU is one layer: of a view of several, the first is drawn into.
    if (!sampled) return (view.attach ??= view.image.gpu.createView({ ...view.desc, ...(view.image.dim === '2d' ? { dimension: '2d' as const, arrayLayerCount: 1 } : {}), aspect: 'all' }))
    const { depth, stencil } = view.image.format
    const aspect = view.desc.aspect === 'all' && (depth === true || stencil === true) ? depth === true ? 'depth-only' : 'stencil-only' : view.desc.aspect ?? 'all'
    // One aspect of a depth and stencil texture is viewed by that aspect's own format: none named says so.
    const { format, ...desc } = view.desc
    return (view.sampled ??= view.image.gpu.createView({ ...desc, ...(aspect === 'all' && format !== undefined ? { format } : {}), aspect }))
  }

  /** The view as a storage image. A view of several levels reads and writes its first; WebGPU takes one level. */
  storageView (view: View): GPUTextureView {
    if ((view.desc.mipLevelCount ?? 1) === 1) return this.textureView(view, true)
    return (view.stored ??= view.image.gpu.createView({ ...view.desc, mipLevelCount: 1, aspect: 'all' }))
  }

  bufferView (r: Reader): void {
    const [id, buffer, vk] = r.list(3) as [number, number, number]
    const offset = r.u64()
    const range = r.u64()
    const of = this.buffers.get(buffer)
    const format = must(FORMATS.get(vk), `format ${vk}`)
    if (offset % 4 !== 0 || offset + range > of.gpu.size || range < format.bytes) fail('a buffer view past its buffer')
    this.charge(id, range) // the texture it is read through
    this.bufferViews.add(id, { buffer: of, format, offset, range })
  }

  sampler (r: Reader): void {
    const id = r.u32()
    const [mag, min, mip, u, v, w, compareOn, compare] = r.list(8) as [number, number, number, number, number, number, number, number]
    const minLod = r.f32()
    const maxLod = r.f32()
    const anisotropy = r.u32()
    const byTexels = r.u32() !== 0
    const mode = (n: number): GPUAddressMode => n === 0 ? 'repeat' : n === 1 ? 'mirror-repeat' : 'clamp-to-edge'
    const filter = (n: number): GPUFilterMode => n === 1 ? 'linear' : 'nearest'
    const linear = mag === 1 && min === 1 && mip === 1
    const functions: GPUCompareFunction[] = ['never', 'less', 'equal', 'less-equal', 'greater', 'not-equal', 'greater-equal', 'always']
    const descriptor: GPUSamplerDescriptor = {
      magFilter: filter(mag),
      minFilter: filter(min),
      mipmapFilter: filter(mip),
      addressModeU: mode(u),
      addressModeV: mode(v),
      addressModeW: mode(w),
      lodMinClamp: Math.max(0, minLod),
      lodMaxClamp: Math.max(0, maxLod, minLod),
      maxAnisotropy: linear ? Math.max(1, Math.min(16, anisotropy)) : 1,
      ...(compareOn !== 0 ? { compare: must(functions[compare], 'compare') } : {}),
    }
    this.samplers.add(id, { gpu: this.device().createSampler(descriptor), descriptor, byTexels })
  }

  /** The sampler as one that filters nothing, for a texture that cannot be filtered. */
  nearest (sampler: Sampler): GPUSampler {
    return (sampler.nearest ??= this.device().createSampler({ ...sampler.descriptor, magFilter: 'nearest', minFilter: 'nearest', mipmapFilter: 'nearest', maxAnisotropy: 1 }))
  }

  setLayout (r: Reader): void {
    const id = r.u32()
    const n = r.count(256)
    const bindings = Array.from({ length: n }, () => ({ binding: r.u32(), type: r.u32(), count: r.u32(), stages: r.u32() }))
    if (bindings.some(b => b.count > 1024)) fail('an array of too many descriptors')
    this.layouts.add(id, bindings.sort((a, b) => a.binding - b.binding))
  }

  pipelineLayout (r: Reader): void {
    const id = r.u32()
    const ids = r.list(r.count(4))
    this.pipelineLayouts.add(id, ids.map(set => set === 0 ? [] : this.layouts.get(set)))
  }

  set (r: Reader): void {
    const [id, layout] = r.list(2) as [number, number]
    this.sets.add(id, { layout: this.layouts.get(layout), writes: new Map(), groups: new Map() })
  }

  writeSet (r: Reader): void {
    const [id, binding, element, type, what, sampler] = r.list(6) as [number, number, number, number, number, number]
    const offset = r.u64()
    const size = r.u64()
    const set = this.sets.get(id)
    const isBuffer = type >= 6 && type <= 9
    const texels = type === 4 || type === 5
    if (element >= 1024) fail('a descriptor past its array')
    set.writes.set(slot(binding, element), {
      view: !isBuffer && !texels && what !== 0 ? this.views.get(what) : undefined,
      texels: texels ? this.bufferViews.get(what) : undefined,
      buffer: isBuffer ? this.buffers.get(what) : undefined,
      sampler: sampler !== 0 ? this.samplers.get(sampler) : set.writes.get(slot(binding, element))?.sampler,
      offset,
      size,
    })
    set.groups.clear()
  }

  queryPool (r: Reader): void {
    const [id, count, results] = r.list(3) as [number, number, number]
    if (count < 1 || count > 4096) fail('a query pool of a wrong size')
    this.charge(id, count * 16)
    this.queryPools.add(id, { set: this.device().createQuerySet({ type: 'occlusion', count }), count, results, ended: new globalThis.Set() })
  }

  destroy (id: number): void {
    // Ids are one space: the object is in one table.
    this.bytes -= this.costs.get(id) ?? 0
    this.costs.delete(id)
    this.buffers.take(id)?.gpu.destroy()
    this.images.take(id)?.gpu.destroy()
    this.bufferViews.take(id)?.texture?.destroy()
    this.queryPools.take(id)?.set.destroy()
    this.views.take(id)
    this.samplers.take(id)
    this.layouts.take(id)
    this.pipelineLayouts.take(id)
    this.shaders.take(id)
    this.sets.take(id)
  }
}
