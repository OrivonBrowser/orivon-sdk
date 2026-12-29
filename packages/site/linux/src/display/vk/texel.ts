// A uniform texel buffer is read by the shader as a texture 4096 texels wide (gpu/vk/naga), filled from the
// buffer in each submit that binds it.

import { BUFFER_VIEW_WIDTH, type BufferView } from './objects.ts'
import type { Frame } from './transfer.ts'

export function texels (frame: Frame, v: BufferView): GPUTextureView {
  const count = Math.floor(v.range / v.format.bytes)
  if (v.texture === undefined) {
    v.texture = frame.device.createTexture({ size: [BUFFER_VIEW_WIDTH, Math.max(1, Math.ceil(count / BUFFER_VIEW_WIDTH))], format: v.format.gpu, usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING })
    v.view = v.texture.createView()
  }
  if (!frame.filled.has(v)) {
    frame.filled.add(v)
    // Ahead of the pass being recorded: what this submit's own commands write to the buffer is not seen.
    const encoder = frame.device.createCommandEncoder()
    const whole = Math.floor(count / BUFFER_VIEW_WIDTH)
    const row = BUFFER_VIEW_WIDTH * v.format.bytes
    const from = { buffer: v.buffer.gpu, offset: v.offset, bytesPerRow: row, rowsPerImage: Math.max(1, whole) }
    if (whole > 0) encoder.copyBufferToTexture(from, { texture: v.texture }, [BUFFER_VIEW_WIDTH, whole])
    const rest = count - whole * BUFFER_VIEW_WIDTH
    if (rest > 0) encoder.copyBufferToTexture({ ...from, offset: v.offset + whole * row }, { texture: v.texture, origin: [0, whole] }, [rest, 1])
    frame.device.queue.submit([encoder.finish()])
  }
  return v.view as GPUTextureView
}
