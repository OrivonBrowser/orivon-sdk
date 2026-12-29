// A pipeline bound in a pass with other attachments, which WebGPU takes no draw of.
import { describe, expect, it } from 'vitest'
import { fitted, type Outputs } from '../../src/display/vk/attachments.ts'
import type { Target } from '../../src/display/vk/clear.ts'
import { FORMATS, type Format } from '../../src/display/vk/formats.ts'

const [rgba, rgbaUint, bgra, depth] = [37, 41, 44, 126].map(vk => FORMATS.get(vk) as Format) as [Format, Format, Format, Format]
const made: Outputs = { colors: [rgba], depth: depth.gpu, samples: 1 }
const pass = (colors: (Format | undefined)[], d: Format | null = depth, samples = 1): Target => ({ colors, depth: d ?? undefined, samples })

describe('a pipeline and the pass it draws in', () => {
  it('of the same attachments is bound as it is', () => {
    expect(fitted(made, pass([rgba]))).toBe('same')
    expect(fitted(made, pass([rgba, undefined]))).toBe('same')
  })
  it('of another colour format is made again for it', () => {
    expect(fitted(made, pass([bgra]))).toEqual([bgra.gpu])
  })
  it('that cannot be made to fit is left out', () => {
    expect(fitted(made, pass([rgbaUint]))).toBe('cannot')
    expect(fitted(made, pass([rgba, rgba]))).toBe('cannot')
    expect(fitted(made, pass([rgba], null))).toBe('cannot')
    expect(fitted(made, pass([rgba], depth, 4))).toBe('cannot')
  })
  it('of a pass with no attachment at all is left as it is', () => {
    expect(fitted({ colors: [], depth: undefined, samples: 4 }, pass([], null))).toBe('same')
  })
})
