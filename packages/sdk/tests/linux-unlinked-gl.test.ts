// A program that opens a graphics library by name with none linked is told what to link.
import { describe, expect, it } from 'vitest'

describe('a program that opens libGL or libEGL while running', () => {
  it('is named with its flag only where nothing answers for it', async () => {
    const { unlinkedGl } = await import(new URL('../../site/linux/serve/needs.js', import.meta.url).href) as { unlinkedGl: (program: Buffer) => string[] }
    expect(unlinkedGl(Buffer.from('dlopen libEGL.so.1\0libGL.so.1\0'))).toEqual(['-lGL', '-lEGL'])
    expect(unlinkedGl(Buffer.from('libEGL.so.1\0libwayland-egl\0'))).toEqual([])
    expect(unlinkedGl(Buffer.from('no graphics here'))).toEqual([])
  })
})
