// The beginning of a pass: its attachments, the part of them it is kept to, and what it must be told of
// before it begins (queries and indexed fans among the commands in it).

import type { Clear, Target } from './clear.ts'
import type { Objects, QueryPool, View } from './objects.ts'
import type { Reader } from './wire.ts'

export interface Area { x: number, y: number, width: number, height: number }
export interface Pass {
  descriptor: GPURenderPassDescriptor
  target: Target
  width: number
  height: number
  area: Area
  /** What a pass kept to a part of its attachments clears by drawing, once begun. */
  clears: Clear[]
}

export function readPass (r: Reader, objects: Objects, nothing: (width: number, height: number) => GPUTextureView): Pass {
  const [width, height, ax, ay, aw, ah] = r.list(6) as [number, number, number, number, number, number]
  const x = Math.min(Math.max(ax | 0, 0), width)
  const y = Math.min(Math.max(ay | 0, 0), height)
  const area = { x, y, width: Math.min(aw, width - x), height: Math.min(ah, height - y) }
  // WebGPU loads, clears and discards whole attachments.
  const part = area.width < width || area.height < height
  const clears: Clear[] = []
  const views: (View | undefined)[] = []
  const colors = Array.from({ length: r.count(8) }, (_, index): GPURenderPassColorAttachment | null => {
    const [id, resolve, load, store, a, b, c, d] = r.list(8) as [number, number, number, number, number, number, number, number]
    const view = id === 0 ? undefined : objects.views.get(id)
    views.push(view)
    if (view === undefined) return null
    const words = new Uint32Array([a, b, c, d])
    const value = view.image.format.sample === 'uint' ? words : view.image.format.sample === 'sint' ? new Int32Array(words.buffer) : new Float32Array(words.buffer)
    if (part && load === 1) clears.push({ aspect: 1, index, value: words })
    return {
      view: objects.textureView(view, false),
      ...(resolve !== 0 ? { resolveTarget: objects.textureView(objects.views.get(resolve), false) } : {}),
      loadOp: load === 0 || part ? 'load' : 'clear',
      storeOp: store === 0 || part ? 'store' : 'discard',
      clearValue: [...value] as [number, number, number, number],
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
    if (view.image.format.depth === true) {
      attachment.depthLoadOp = load === 0 || part ? 'load' : 'clear'
      attachment.depthStoreOp = store === 0 || store === 1000301000 || part ? 'store' : 'discard'
      attachment.depthClearValue = Math.min(1, Math.max(0, clear))
    }
    if (view.image.format.stencil === true) {
      attachment.stencilLoadOp = stencilLoad === 0 || part ? 'load' : 'clear'
      attachment.stencilStoreOp = stencilStore === 0 || part ? 'store' : 'discard'
      attachment.stencilClearValue = stencil
    }
    const aspect = (view.image.format.depth === true && load === 1 ? 2 : 0) | (view.image.format.stencil === true && stencilLoad === 1 ? 4 : 0)
    if (part && aspect !== 0) clears.push({ aspect, index: 0, value: new Uint32Array([clearBits, stencil]) })
    descriptor.depthStencilAttachment = attachment
  }
  if (depthView === undefined && views.every(v => v === undefined)) {
    descriptor.depthStencilAttachment = { view: nothing(area.x + area.width, area.y + area.height), depthLoadOp: 'clear', depthClearValue: 1, depthStoreOp: 'discard' }
  }
  return {
    descriptor,
    width,
    height,
    area,
    clears,
    target: {
      colors: views.map(v => v?.image.format),
      depth: depthView?.image.format,
      samples: (views.find(v => v !== undefined) ?? depthView)?.image.samples ?? 1,
    },
  }
}

export interface Queries { pool: QueryPool, id: number }
