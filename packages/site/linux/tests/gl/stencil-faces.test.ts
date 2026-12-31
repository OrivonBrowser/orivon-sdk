import { describe, expect, it } from 'vitest'
import { drawByFace } from '../../src/display/gl/stencil-faces.js'

const names = { ALWAYS: 0x207, FRONT: 0x404, BACK: 0x405, FRONT_AND_BACK: 0x408, CULL_FACE: 0xb44, CULL_FACE_MODE: 0xb45, STENCIL_FUNC: 1, STENCIL_REF: 2, STENCIL_VALUE_MASK: 3, STENCIL_WRITEMASK: 4, STENCIL_BACK_FUNC: 5, STENCIL_BACK_REF: 6, STENCIL_BACK_VALUE_MASK: 7, STENCIL_BACK_WRITEMASK: 8, TRANSFORM_FEEDBACK_ACTIVE: 9, TRANSFORM_FEEDBACK_PAUSED: 10 }

function context (cull: boolean, capturing = false): { gl: WebGL2RenderingContext, calls: string[], draw: () => void } {
  const calls: string[] = []
  const values: Record<number, number | boolean> = { 1: 0x207, 2: 1, 3: 0xff, 4: 0xff, 5: 0x207, 6: 2, 7: 0xff, 8: 0x0f, 9: capturing, 10: false, 0xb45: 0x404 }
  const gl = {
    ...names,
    getParameter: (n: number) => values[n],
    isEnabled: () => cull,
    enable: () => { calls.push('cull on') },
    disable: () => { calls.push('cull off') },
    cullFace: (f: number) => { calls.push(`cull ${f}`) },
    stencilFuncSeparate: (face: number, _: number, ref: number) => { calls.push(`func ${face} ${ref}`) },
    stencilMaskSeparate: (face: number, mask: number) => { calls.push(`mask ${face} ${mask}`) }
  }
  return { gl: gl as unknown as WebGL2RenderingContext, calls, draw: () => { calls.push('draw') } }
}

describe('a draw whose front and back stencil values differ', () => {
  it('is made once for each face, with that face\'s values on both, and leaves the state as it was', () => {
    const { gl, calls, draw } = context(false)
    expect(drawByFace(gl, 4, draw)).toBe(true)
    expect(calls).toEqual(['cull on', 'cull 1029', 'func 1032 1', 'mask 1032 255', 'draw', 'cull 1028', 'func 1032 2', 'mask 1032 15', 'draw', 'cull off', 'cull 1028', 'func 1028 1', 'mask 1028 255', 'func 1029 2', 'mask 1029 15'])
  })
  it('is one draw where the program culls a face, and for lines', () => {
    const front = context(true)
    drawByFace(front.gl, 4, front.draw)
    expect(front.calls.slice(0, 3)).toEqual(['func 1032 2', 'mask 1032 15', 'draw'])
    const lines = context(false)
    drawByFace(lines.gl, 1, lines.draw)
    expect(lines.calls.filter(c => c === 'draw')).toHaveLength(1)
  })
  it('is left alone while vertices are captured', () => {
    const { gl, calls, draw } = context(false, true)
    expect(drawByFace(gl, 4, draw)).toBe(false)
    expect(calls).toEqual([])
  })
})
