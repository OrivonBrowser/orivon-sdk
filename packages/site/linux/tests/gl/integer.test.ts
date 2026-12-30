import { describe, expect, it } from 'vitest'
import { clear } from '../../src/display/gl/integer.js'

const DEPTH = 0x100, COLOUR = 0x4000, A0 = 0x8ce0, A1 = 0x8ce1

/** A framebuffer of two colour attachments of the component types named; what was cleared is listed. */
function target (types: number[]): { gl: WebGL2RenderingContext, cleared: string[] } {
  const cleared: string[] = []
  const names = { COLOR_BUFFER_BIT: COLOUR, DRAW_FRAMEBUFFER_BINDING: 1, MAX_DRAW_BUFFERS: 2, DRAW_BUFFER0: 100, NONE: 0, BACK: 0x405, DRAW_FRAMEBUFFER: 3, FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE: 4, FRAMEBUFFER_ATTACHMENT_COMPONENT_TYPE: 5, INT: 6, UNSIGNED_INT: 7, COLOR_CLEAR_VALUE: 8, COLOR: 9 }
  const gl = {
    ...names,
    getParameter: (n: number) => n === 1 ? {} : n === 2 ? 2 : n === 8 ? new Float32Array(4) : n === 100 ? A0 : A1,
    getFramebufferAttachmentParameter: (_: number, at: number, n: number) => n === 4 ? 0x1702 : types[at - A0],
    clear: (mask: number) => { cleared.push(`clear ${mask}`) },
    clearBufferfv: (_: number, i: number) => { cleared.push(`buffer ${i}`) },
  }
  return { gl: gl as unknown as WebGL2RenderingContext, cleared }
}

describe('glClear over an integer colour buffer', () => {
  it('clears the other colour buffers and depth, never the integer one', () => {
    const { gl, cleared } = target([0x8c17, 7])
    clear(gl, COLOUR | DEPTH)
    expect(cleared).toEqual(['buffer 0', `clear ${DEPTH}`])
  })
  it('is one call where no buffer is of integers', () => {
    const { gl, cleared } = target([0x8c17, 0x8c17])
    clear(gl, COLOUR | DEPTH)
    expect(cleared).toEqual([`clear ${COLOUR | DEPTH}`])
  })
})
