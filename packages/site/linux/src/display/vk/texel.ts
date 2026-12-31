// A uniform texel buffer is read by the shader as a texture 4096 texels wide (gpu/vk/naga), filled from the
// buffer in each submit that binds it, and again after commands of the submit have written buffers. A row more tells a
// shader that asks how many texels the last filled row has: texel k of it is not 0 where bit k of that number is set.

import type { Bound } from './bind.ts'
import type { Group } from './layouts.ts'
import { slot, BUFFER_VIEW_WIDTH, type BufferView } from './objects.ts'
import type { Frame } from './transfer.ts'

export function texels (frame: Frame, v: BufferView): GPUTextureView {
  if (!frame.filled.has(v)) {
    // Ahead of everything this submit does: its commands have written nothing yet (commands.ts).
    const encoder = frame.device.createCommandEncoder()
    fill(frame, encoder, v)
    frame.device.queue.submit([encoder.finish()])
  }
  return v.view as GPUTextureView
}

const COUNT_BITS = 13

/** Bytes that are no zero in any format a texel buffer may have, nor "no number" in a float one. */
const bits = (count: number, bytes: number): Uint8Array<ArrayBuffer> =>
  Uint8Array.from({ length: COUNT_BITS * bytes }, (_, i) => (count >> Math.floor(i / bytes)) & 1 ? 0x3c : 0)

/** Encodes the copy of the view's bytes, as they are at that place of `encoder`, into its texture. */
export function fill (frame: Frame, encoder: GPUCommandEncoder, v: BufferView): void {
  const count = Math.floor(v.range / v.format.bytes)
  if (v.texture === undefined) {
    const rows = Math.max(1, Math.ceil(count / BUFFER_VIEW_WIDTH))
    const told = rows < frame.device.limits.maxTextureDimension2D
    v.texture = frame.device.createTexture({ size: [BUFFER_VIEW_WIDTH, told ? rows + 1 : rows], format: v.format.gpu, usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING })
    v.view = v.texture.createView()
    if (!told) frame.log('textureSize of a texel buffer as long as the card allows: it is wrong')
    else frame.device.queue.writeTexture({ texture: v.texture, origin: [0, rows] }, bits(count - (rows - 1) * BUFFER_VIEW_WIDTH, v.format.bytes), {}, [COUNT_BITS, 1])
  }
  frame.filled.add(v)
  const whole = Math.floor(count / BUFFER_VIEW_WIDTH)
  const row = BUFFER_VIEW_WIDTH * v.format.bytes
  const from = { buffer: v.buffer.gpu, offset: v.offset, bytesPerRow: row, rowsPerImage: Math.max(1, whole) }
  if (whole > 0) encoder.copyBufferToTexture(from, { texture: v.texture }, [BUFFER_VIEW_WIDTH, whole])
  const rest = count - whole * BUFFER_VIEW_WIDTH
  if (rest > 0) encoder.copyBufferToTexture({ ...from, offset: v.offset + whole * row }, { texture: v.texture, origin: [0, whole] }, [rest, 1])
}

/** The texel buffers a draw or a dispatch is about to read that are not filled as they now stand. */
export function stale (frame: Frame, groups: Group[], sets: (Bound | undefined)[]): BufferView[] {
  return [...new Set(groups.flatMap((group, g) => group.entries.flatMap(e => {
    const view = e.type === 'texture' ? sets[g]?.set.writes.get(slot(e.vk, e.element))?.texels : undefined
    return view === undefined || frame.filled.has(view) ? [] : [view]
  })))]
}
