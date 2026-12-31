// A wide line is one pixel wide in WebGL, and the program is told once.
import { describe, expect, it } from 'vitest'
import { bufferCalls } from '../../src/display/gl/calls-buffers.ts'
import { OP } from '../../src/display/gl/gen/ops.ts'
import type { Table } from '../../src/display/gl/wire.ts'

describe('glLineWidth', () => {
  it('says a width over 1 is not drawn, and passes it on', async () => {
    const passed: number[] = []
    const said: string[] = []
    const t = [] as unknown as Table
    t[OP.glLineWidth] = { words: 1, run: (_c, a) => { passed.push(a.f(0)) } }
    bufferCalls(t, (what) => { said.push(what) })
    for (const width of [1, 5]) await t[OP.glLineWidth]?.run({} as never, { f: () => width } as never)
    expect(passed).toEqual([1, 5])
    expect(said).toEqual(['glLineWidth over 1: WebGL draws every line one pixel wide'])
  })
})
