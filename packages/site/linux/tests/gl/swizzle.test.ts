import { describe, expect, it } from 'vitest'
import { asLinked, handsOn, swizzled } from '../../src/display/gl/swizzle.ts'

describe('a shader whose function takes a sampler', () => {
  // Its samples keep the texture's own order, which is said once.
  it('is told from one that does not', () => {
    expect(handsOn('vec4 look(sampler2D s) { return texture(s, vec2(0.0)); }')).toBe(true)
    expect(handsOn('vec4 look(vec2 at, const in highp samplerCube s);')).toBe(true)
    expect(handsOn('vec4 look(const in highp samplerCube s, vec3 at);')).toBe(true)
    expect(handsOn('uniform sampler2D t;\nvoid main() { gl_FragColor = texture2D(t, vec2(0.5)); }')).toBe(false)
  })
})

describe('a program with a shader carried over to ESSL 3.00', () => {
  it('is linked again with both stages in it, and the calls under their new names are swizzled', () => {
    const [vertex, fragment] = asLinked([[1, 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }'], [2, '#version 300 es\nuniform sampler2D t; void main() { orivon_FragColor = orivon_texture2D(t, vec2(0.5)); }']], 2)
    expect(vertex?.[1]).toContain('#version 300 es')
    expect(swizzled(fragment?.[1] ?? '')).toContain('orivon_swizzle(orivon_texture2D(t, vec2(0.5)), orivon_swz_t)')
  })
})
