import { afterEach, describe, expect, it, vi } from 'vitest'
import { Before, earlyOf, type Tests } from '../../src/display/vk/early.ts'
import { FORMATS, type Format } from '../../src/display/vk/formats.ts'
import { WORK } from '../../src/display/vk/limits.ts'
import type { EntryPoint } from '../../src/display/vk/naga.ts'
import type { View } from '../../src/display/vk/objects.ts'
import type { Frame } from '../../src/display/vk/transfer.ts'

const shader = (written: number[]): EntryPoint => ({ name: 'main', stage: 'fragment', workgroup: [0, 0, 0], used: written, written })
const tests = (over: Partial<Tests> = {}): Tests => ({ format: FORMATS.get(130) as Format, depth: true, writes: true, compare: 1, stencil: undefined, samples: 1, biased: false, ...over })

describe('tests that come before the shader', () => {
  it('ask nothing of a shader without them, nor where there is no test', () => {
    expect(earlyOf(shader([0]), undefined, tests())).toEqual({})
    expect(earlyOf(shader([0]), false, tests({ depth: false }))).toEqual({})
  })
  it('are looked ahead at by a shader that stores', () => {
    expect(earlyOf(shader([0]), false, tests()).early).toMatchObject({ looks: true, again: false, stencil: 0 })
    expect(earlyOf(shader([]), false, tests()).early).toMatchObject({ looks: false, again: false })
    expect(earlyOf(shader([0]), false, tests({ compare: 7 })).early).toMatchObject({ looks: false })
    expect(earlyOf(shader([0]), false, tests({ depth: false, stencil: [2, 2] })).early).toMatchObject({ looks: true, stencil: 2 })
  })
  it('are drawn again alone after a shader that discards', () => {
    expect(earlyOf(shader([]), true, tests()).early).toMatchObject({ looks: false, again: true })
    expect(earlyOf(shader([]), true, tests({ writes: false })).early).toMatchObject({ again: false })
  })
  it('are said where a shader cannot look at them', () => {
    expect(earlyOf(shader([0]), false, tests({ samples: 4 }))).toMatchObject({ early: { looks: false }, said: expect.stringMatching(/several samples/) as string })
    expect(earlyOf(shader([]), false, tests({ samples: 4 })).said).toBeUndefined()
  })
})

describe('the copy of the depth', () => {
  afterEach(() => { vi.unstubAllGlobals() })
  it('is made again for a quarter of what a submit may ask for, and then stays as it is: very many such draws do not end the connection', () => {
    vi.stubGlobal('GPUTextureUsage', { COPY_DST: 1, TEXTURE_BINDING: 2 })
    let left = WORK, copies = 0
    const said: string[] = []
    const frame = { device: { createTexture: () => ({}) }, scratch: [], log: (text: string) => { said.push(text) }, spend: (units: number) => { if ((left -= units) < 0) throw new Error('too much') } } as unknown as Frame
    const encoder = { copyTextureToTexture: () => { copies++ } } as unknown as GPUCommandEncoder
    const before = new Before()
    before.begin({ image: { gpu: { format: 'depth32float' }, width: 1920, height: 1080 }, desc: {} } as unknown as View)
    for (let draw = 0; draw < 1000; draw++) { before.stale = true; before.take(frame, encoder); expect(before.stale).toBe(false) }
    expect(copies).toBe(Math.floor(WORK / 4 / (1920 * 1080 / 512)))
    expect(said).toHaveLength(1)
  })
})
