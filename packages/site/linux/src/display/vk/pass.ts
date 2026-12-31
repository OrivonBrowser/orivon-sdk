// The beginning of a pass: its attachments, the part of them it is kept to, and what it must be told of
// before it begins (queries and indexed fans among the commands in it).

import type { Written } from './bind.ts'
import type { Clear, Surfaces, Target } from './clear.ts'
import type { Format } from './formats.ts'
import type { Objects, QueryPool, View } from './objects.ts'
import { NOTHING } from './pipelines.ts'
import type { Frame } from './transfer.ts'
import { fail, type Reader } from './wire.ts'

export interface Area { x: number, y: number, width: number, height: number }
export interface Pass {
  descriptor: GPURenderPassDescriptor
  target: Target
  depth: View | undefined
  width: number
  height: number
  area: Area
  /** The level and layer of each image the pass writes, which no draw of it may read. */
  written: Written[]
  /** What a pass kept to a part of its attachments clears by drawing, once begun. */
  clears: Clear[]
  surfaces: Surfaces
  /** What is cleared of the layers past the first as the pass begins. */
  layered: Clear[]
  /** A resolve attachment of a format WebGPU does not resolve, which keeps what it held. */
  unresolved: boolean
}

const READ_ONLY = 0xffffffff

/** WebGPU takes no NaN and no infinity: the whole submit would be refused. */
/** WebGPU resolves float samples alone, and not 32-bit ones. */
export const resolvable = (format: Format): boolean => format.sample === 'float' && !format.gpu.endsWith('32float')

export const finite = (v: number): number => Number.isNaN(v) ? 0 : Math.max(-3.4028234e38, Math.min(3.4028234e38, v))

const at = (v: View): Written => ({ image: v.image, mip: v.desc.baseMipLevel ?? 0, layer: v.desc.baseArrayLayer ?? 0 })

/** The attachment of a pass that has none, which WebGPU cannot draw without. */
export function nothingOf (frame: Frame, samples: number): (width: number, height: number) => GPUTextureView {
  return (width, height) => {
    frame.spend(width * height * samples / 512)
    const texture = frame.device.createTexture({ size: [Math.max(1, width), Math.max(1, height)], format: NOTHING, sampleCount: samples, usage: GPUTextureUsage.RENDER_ATTACHMENT })
    frame.scratch.push(texture)
    return texture.createView()
  }
}

/** A query begun and ended with no pass between: a pass that draws nothing writes the 0, or the set would answer
 *  with what that number saw before. */
export function seenNothing (encoder: GPUCommandEncoder, view: GPUTextureView, set: GPUQuerySet, query: number): void {
  const pass = encoder.beginRenderPass({ colorAttachments: [], occlusionQuerySet: set, depthStencilAttachment: { view, depthLoadOp: 'clear', depthClearValue: 1, depthStoreOp: 'discard' } })
  pass.beginOcclusionQuery(query)
  pass.endOcclusionQuery()
  pass.end()
}

export function readPass (r: Reader, objects: Objects, nothing: (width: number, height: number) => GPUTextureView): Pass {
  const [width, height, ax, ay, aw, ah] = r.list(6) as [number, number, number, number, number, number]
  const x = Math.min(Math.max(ax | 0, 0), width)
  const y = Math.min(Math.max(ay | 0, 0), height)
  const area = { x, y, width: Math.min(aw, width - x), height: Math.min(ah, height - y) }
  // WebGPU loads, clears and discards whole attachments.
  const part = area.width < width || area.height < height
  const clears: Clear[] = []
  const layered: Clear[] = []
  const views: (View | undefined)[] = []
  let unresolved = false
  const counts = r.u32(), ncolor = counts & 0xff, layers = counts >>> 8
  if (ncolor > 8) fail('a render pass of more than 8 colour attachments')
  const colors = Array.from({ length: ncolor }, (_, index): GPURenderPassColorAttachment | null => {
    const [id, resolve, load, store, a, b, c, d] = r.list(8) as [number, number, number, number, number, number, number, number]
    const view = id === 0 ? undefined : objects.views.get(id)
    views.push(view)
    if (view === undefined) return null
    const words = new Uint32Array([a, b, c, d])
    const value = view.image.format.sample === 'uint' ? words : view.image.format.sample === 'sint' ? new Int32Array(words.buffer) : new Float32Array(words.buffer)
    if (part && load === 1) clears.push({ aspect: 1, index, value: words })
    if (load === 1) layered.push({ aspect: 1, index, value: words })
    const averaged = resolve === 0 || resolvable(view.image.format)
    if (!averaged) unresolved = true
    // A 2D view of a 3D image is one slice of it, which WebGPU names at the attachment and not in the view.
    const slice = view.image.dim === '3d' ? view.desc.baseArrayLayer ?? 0 : undefined
    return {
      ...(slice === undefined ? { view: objects.textureView(view, false) } : { view: (view.attach ??= view.image.gpu.createView({ format: view.desc.format as GPUTextureFormat, dimension: '3d', baseMipLevel: view.desc.baseMipLevel ?? 0, mipLevelCount: 1 })), depthSlice: slice }),
      ...(resolve !== 0 && averaged ? { resolveTarget: objects.textureView(objects.views.get(resolve), false) } : {}),
      loadOp: load === 0 || part ? 'load' : 'clear',
      // Kept whatever the program says: the pass may be ended and gone on with (scope.ts).
      storeOp: 'store',
      // Given only where it is used: a program leaves anything in the clear value of an attachment it does not clear.
      ...(load === 0 || part ? {} : { clearValue: [...value].map(finite) as [number, number, number, number] }),
    }
  })
  const depth = r.u32()
  const descriptor: GPURenderPassDescriptor = { colorAttachments: colors }
  let depthView: View | undefined
  if (depth !== 0) {
    const [load, store, clearBits, stencilLoad, stencilStore, stencil] = r.list(6) as [number, number, number, number, number, number]
    const view = depthView = objects.views.get(depth)
    const clear = new Float32Array(new Uint32Array([clearBits]).buffer)[0] ?? 0
    const attachment: GPURenderPassDepthStencilAttachment = { view: objects.textureView(view, false) }
    if (view.image.format.depth !== true && view.image.format.gpu.startsWith('depth')) attachment.depthReadOnly = true
    // A read-only aspect (its store: READ_ONLY) has no load and store operations.
    const depthOnly = store === READ_ONLY, stencilOnly = stencilStore === READ_ONLY
    if (depthOnly && view.image.format.depth === true) attachment.depthReadOnly = true
    if (stencilOnly && view.image.format.stencil === true) attachment.stencilReadOnly = true
    if (view.image.format.depth === true && !depthOnly) {
      attachment.depthLoadOp = load === 0 || part ? 'load' : 'clear'
      attachment.depthStoreOp = 'store'
      attachment.depthClearValue = Math.min(1, Math.max(0, finite(clear)))
    }
    if (view.image.format.stencil === true && !stencilOnly) {
      attachment.stencilLoadOp = stencilLoad === 0 || part ? 'load' : 'clear'
      attachment.stencilStoreOp = 'store'
      attachment.stencilClearValue = stencil
    }
    const aspect = (view.image.format.depth === true && load === 1 && !depthOnly ? 2 : 0) | (view.image.format.stencil === true && stencilLoad === 1 && !stencilOnly ? 4 : 0)
    if (part && aspect !== 0) clears.push({ aspect, index: 0, value: new Uint32Array([clearBits, stencil]) })
    if (aspect !== 0) layered.push({ aspect, index: 0, value: new Uint32Array([clearBits, stencil]) })
    descriptor.depthStencilAttachment = attachment
  }
  if (depthView === undefined && views.every(v => v === undefined)) {
    descriptor.depthStencilAttachment = { view: nothing(area.x + area.width, area.y + area.height), depthLoadOp: 'clear', depthClearValue: 1, depthStoreOp: 'discard' }
  }
  const target = {
    colors: views.map(v => v?.image.format),
    depth: depthView?.image.format,
    samples: (views.find(v => v !== undefined) ?? depthView)?.image.samples ?? 1,
  }
  return {
    descriptor,
    depth: depthView,
    width,
    height,
    area,
    clears,
    layered,
    surfaces: { colors: views, depth: depthView, target, layers, width, height },
    unresolved,
    written: [
      ...views.flatMap(v => v === undefined ? [] : [at(v)]),
      // Each aspect on its own: a draw may sample the depth it tests against while the pass writes its stencil.
      ...(depthView?.image.format.depth === true && descriptor.depthStencilAttachment?.depthReadOnly !== true ? [{ ...at(depthView), aspect: 'depth' as const }] : []),
      ...(depthView?.image.format.stencil === true && descriptor.depthStencilAttachment?.stencilReadOnly !== true ? [{ ...at(depthView), aspect: 'stencil' as const }] : []),
    ],
    target,
  }
}
