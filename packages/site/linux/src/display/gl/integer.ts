// glClear while an integer colour buffer is drawn to: OpenGL ES clears depth, stencil and the other colour buffers
// and leaves that one's values undefined; WebGL2 refuses the whole call. Only a program that made integer storage pays.
import { OP } from './gen/ops.ts'
import type { Ctx } from './group.ts'
import type { Table } from './wire.ts'

/** R8I to RG32UI, RGBA32UI to RGB8I, RGB10_A2UI. */
const isInteger = (f: number): boolean => (f >= 0x8231 && f <= 0x823c) || (f >= 0x8d70 && f <= 0x8d8f) || f === 0x906f

export function clear (gl: WebGL2RenderingContext, mask: number): void {
  if ((mask & gl.COLOR_BUFFER_BIT) === 0 || gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) === null) { gl.clear(mask); return }
  const others: number[] = []
  let integer = false
  const count = gl.getParameter(gl.MAX_DRAW_BUFFERS) as number
  for (let i = 0; i < count; i++) {
    const at = gl.getParameter(gl.DRAW_BUFFER0 + i) as number
    if (at === gl.NONE || at === gl.BACK) continue
    if (gl.getFramebufferAttachmentParameter(gl.DRAW_FRAMEBUFFER, at, gl.FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE) === gl.NONE) continue
    const type = gl.getFramebufferAttachmentParameter(gl.DRAW_FRAMEBUFFER, at, gl.FRAMEBUFFER_ATTACHMENT_COMPONENT_TYPE) as number
    if (type === gl.INT || type === gl.UNSIGNED_INT) integer = true
    else others.push(i)
  }
  if (!integer) { gl.clear(mask); return }
  const colour = gl.getParameter(gl.COLOR_CLEAR_VALUE) as Float32Array
  for (const i of others) gl.clearBufferfv(gl.COLOR, i, colour)
  if ((mask & ~gl.COLOR_BUFFER_BIT) !== 0) gl.clear(mask & ~gl.COLOR_BUFFER_BIT)
}

export function integerCalls (t: Table): void {
  const made = new WeakSet<WebGL2RenderingContext>()
  // The internal format is the word named of each call that makes storage.
  for (const [op, word] of [[OP.glTexImage2D, 2], [OP.glTexImage3D, 2], [OP.glTexStorage2D, 2], [OP.glTexStorage3D, 2],
    [OP.glRenderbufferStorage, 1], [OP.glRenderbufferStorageMultisample, 2]] as const) {
    const entry = t[op]
    if (entry !== undefined) t[op] = { words: entry.words, run: (c, a) => { if (isInteger(a.u(word))) made.add(c.gl); return entry.run(c, a) } }
  }
  t[OP.glClear] = { words: 1, run: (c: Ctx, a) => { if (made.has(c.gl)) clear(c.gl, a.u(0)); else c.gl.clear(a.u(0)) } }
}
