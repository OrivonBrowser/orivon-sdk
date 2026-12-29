/// <reference types="@webgpu/types" />
// Whether a frame gets through from a device to WebGL: the way every picture a program presents goes. An
// adapter the browser does not compose on can answer for everything and still fail here.

const SIDE = 64
const WAIT_MS = 5000

/** The promise's value, or a throw once it has taken too long. */
export async function within<T> (promise: Promise<T>, what: string, ms = WAIT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_resolve, reject) => { timer = setTimeout(() => { reject(new Error(`${what} did not answer`)) }, ms) })
  try {
    return await Promise.race([promise, late])
  } finally {
    clearTimeout(timer)
  }
}

/** The colour every probe draws, and whether a pixel read back is it. */
export const arrived = (pixel: Uint8Array): boolean => (pixel[0] as number) < 64 && (pixel[1] as number) > 192 && (pixel[2] as number) > 192

/** Takes the frame into a WebGL2 context and says whether its colour arrived; nothing where no context can tell. */
export type Take = (bitmap: ImageBitmap) => Promise<boolean | undefined>

/** A context of this Worker's own, for a host with none that composes. A browser takes tens of milliseconds to make it. */
export const ownContext: Take = async bitmap => {
  const gl = new OffscreenCanvas(1, 1).getContext('webgl2')
  if (gl === null) { bitmap.close(); return undefined }
  const texture = gl.createTexture(), target = gl.createFramebuffer()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap)
  bitmap.close()
  gl.bindFramebuffer(gl.FRAMEBUFFER, target)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
  const pixel = new Uint8Array(4)
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
  // A Worker has few contexts, and the program's own need them.
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  return arrived(pixel)
}

/** Draws one colour as a swapchain does and reads it back. Answers why the frame did not get through, if it did not. */
export async function frameThrough (device: GPUDevice, take: Take = ownContext): Promise<string | undefined> {
  // Where there is no canvas nothing is ever presented.
  if (typeof OffscreenCanvas === 'undefined') return undefined
  let lost: string | undefined
  void device.lost.then(({ message, reason }) => { lost = `the device was lost: ${message || reason}` })
  try {
    const canvas = new OffscreenCanvas(SIDE, SIDE)
    const context = canvas.getContext('webgpu')
    if (context === null) return 'no WebGPU canvas'
    device.pushErrorScope('out-of-memory')
    device.pushErrorScope('validation')
    context.configure({ device, format: 'bgra8unorm', alphaMode: 'opaque', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_DST })
    const encoder = device.createCommandEncoder()
    encoder.beginRenderPass({ colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 1, 1, 1] }] }).end()
    device.queue.submit([encoder.finish()])
    const bitmap = canvas.transferToImageBitmap()
    const got = await within(take(bitmap), 'the display')
    const errors = [await within(device.popErrorScope(), 'the card'), await within(device.popErrorScope(), 'the card')]
    await within(device.queue.onSubmittedWorkDone(), 'the card')
    // A loss that the work above brought on is told by now, one turn later.
    await new Promise(resolve => { setTimeout(resolve, 0) })
    context.unconfigure()
    const error = errors.find(e => e !== null)
    if (lost !== undefined) return lost
    if (error !== undefined && error !== null) return error.message
    if (got === false) return 'the picture did not arrive in WebGL'
    return undefined
  } catch (e) {
    return lost ?? (e instanceof Error ? e.message : String(e))
  }
}
