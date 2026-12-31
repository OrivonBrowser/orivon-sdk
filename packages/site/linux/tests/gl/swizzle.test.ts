import { describe, expect, it } from 'vitest'
import { asLinked, inArrays, swizzled } from '../../src/display/gl/swizzle.ts'

describe('a shader whose function takes a sampler', () => {
  it('hands the swizzle on beside it, through a prototype and a second function', () => {
    const made = swizzled(['uniform sampler2D grey, mask;', 'vec4 look(sampler2D, vec2 at);', 'vec4 twice(vec2 at, const in highp sampler2D s) { return look(s, at * 2.0); }',
      'vec4 look(sampler2D t, vec2 at) { return texture2D(t, at); }', 'void main() { gl_FragColor = twice(vec2(0.5, 0.1), grey) + look(mask, vec2(1.0)); }'].join('\n'))
    expect(made).toContain('vec4 look(sampler2D, highp ivec4, vec2 at);')
    expect(made).toContain('vec4 look(sampler2D t, highp ivec4 orivon_swz_t, vec2 at) { return orivon_swizzle(texture2D(t, at), orivon_swz_t); }')
    expect(made).toContain('twice(vec2 at, const in highp sampler2D s, highp ivec4 orivon_swz_s) { return look(s, orivon_swz_s, at * 2.0); }')
    expect(made).toContain('twice(vec2(0.5, 0.1), grey, orivon_swz_grey) + look(mask, orivon_swz_mask, vec2(1.0))')
    expect(made).toContain('uniform highp ivec4 orivon_swz_grey;')
    expect(made).not.toContain('uniform highp ivec4 orivon_swz_t;')
  })
  it('leaves the functions written in here alone, also where a name is the same', () => {
    const own = 'highp vec4 orivon_texture2D (highp sampler2D s, highp vec2 c) { return texture(s, c); }'
    const made = swizzled(`${own}\nuniform sampler2D u;\nvec4 look(sampler2D s) { return orivon_texture2D(s, vec2(0.0)); }\nvoid main() { o = look(u); }`)
    expect(made).toContain(own)
    expect(made).toContain('return orivon_swizzle(orivon_texture2D(s, vec2(0.0)), orivon_swz_s);')
  })
  it('hands on the order of an element of an array as it is, which is told apart', () => {
    const source = 'uniform sampler2D many[2];\nvec4 look(sampler2D s) { return texture(s, vec2(0.0)); }\nvoid main() { o = look(many[1]); }'
    expect(swizzled(source)).toContain('look(many[1], ivec4(0, 1, 2, 3))')
    expect(inArrays(source)).toBe(true)
    expect(inArrays('uniform sampler2D one;')).toBe(false)
  })
})

describe('a program with a shader carried over to ESSL 3.00', () => {
  it('is linked again with both stages in it, and the calls under their new names are swizzled', () => {
    const [vertex, fragment] = asLinked([[1, 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }'], [2, '#version 300 es\nuniform sampler2D t; void main() { orivon_FragColor = orivon_texture2D(t, vec2(0.5)); }']], 2)
    expect(vertex?.[1]).toContain('#version 300 es')
    expect(swizzled(fragment?.[1] ?? '')).toContain('orivon_swizzle(orivon_texture2D(t, vec2(0.5)), orivon_swz_t)')
  })
})
