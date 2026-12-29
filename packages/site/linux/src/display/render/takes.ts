// Whether a frame made on another of the browser's graphics devices arrives in the context that composes
// (display/vk/frame.ts): the way every frame of a program goes.
import { arrived } from '../vk/frame.js'

export function takes (gl: WebGL2RenderingContext, bitmap: ImageBitmap): boolean | undefined {
  if (gl.isContextLost()) return undefined
  const texture = gl.createTexture(), target = gl.createFramebuffer()
  const bound = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap)
  gl.bindFramebuffer(gl.FRAMEBUFFER, target)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
  const pixel = new Uint8Array(4)
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  gl.bindTexture(gl.TEXTURE_2D, bound)
  gl.deleteFramebuffer(target)
  gl.deleteTexture(texture)
  return arrived(pixel)
}
