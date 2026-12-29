// What WebGPU refuses a whole submit for, and programs do on drivers that let it pass: a draw that reads past a
// buffer, a vertex binding with nothing bound, a dispatch of more groups than there may be. Each is cut to what
// fits, or left out, so that one mistake costs its own triangles and not the device.

export interface Bound { size: number, offset: number }
export interface Slots { layouts: readonly (GPUVertexBufferLayout | null)[], vertex: ReadonlyMap<number, Bound> }

/** Bytes of one attribute, from the format's name ('float32x3', 'unorm8x4-bgra', 'unorm10-10-10-2'). */
export function bytesOf (format: GPUVertexFormat): number {
  if (format.startsWith('unorm10')) return 4
  const [, bits = '32', many = '1'] = /(8|16|32)(?:x([234]))?/.exec(format) ?? []
  return Number(bits) / 8 * Number(many)
}

/** How many vertices, or instances, the buffers of one step mode hold; Infinity where none says. 0 where a buffer
 *  that the pipeline reads is not bound. */
export function held ({ layouts, vertex }: Slots, step: GPUVertexStepMode): number {
  let most = Infinity
  layouts.forEach((layout, slot) => {
    const attributes = [...layout?.attributes ?? []]
    if (layout === null || attributes.length === 0 || (layout.stepMode ?? 'vertex') !== step) return
    const bound = vertex.get(slot)
    const last = Math.max(...attributes.map(a => a.offset + bytesOf(a.format)))
    const room = bound === undefined ? -1 : bound.size - bound.offset - last
    if (room < 0) most = 0
    else if (layout.arrayStride > 0) most = Math.min(most, Math.floor(room / layout.arrayStride) + 1)
  })
  return most
}

/** `count` from `first`, cut to the `most` there is. */
export const cut = (count: number, first: number, most: number): number => Math.max(0, Math.min(count, most - first))
