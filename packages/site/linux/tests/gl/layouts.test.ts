import { describe, expect, it } from 'vitest'
import { disagree, external } from '../../src/display/gl/calls-program.ts'

describe('two shaders that declare one uniform block', () => {
  const block = (layout: string): string => `#version 300 es\n${layout} uniform Colours { vec4 a; } one;\nuniform vec4 plain;\nvoid main() {}`
  it('are not linked where they name another memory layout for it', () => {
    expect(disagree([block('layout(shared)'), block('layout(packed)')])).toContain('Colours')
    expect(disagree([block('layout(std140, column_major)'), block('')])).toContain('Colours')
  })
  it('are linked where they agree, by a default too', () => {
    expect(disagree([block(''), block('layout(shared)')])).toBeUndefined()
    expect(disagree([block('layout(std140) uniform;'), block('layout(std140)')])).toBeUndefined()
    expect(disagree([block('// layout(packed)\n'), block('/* uniform Colours { */')])).toBeUndefined()
  })
})

describe('a shader for pictures of other programs', () => {
  it('compiles as one for 2D pictures, its lines where they were', () => {
    expect(external('#version 300 es\n# extension GL_OES_EGL_image_external_essl3 : require\nuniform samplerExternalOES s;')).toBe('#version 300 es\n\nuniform sampler2D s;')
    expect(external('#extension GL_EXT_other : enable')).toBe('#extension GL_EXT_other : enable')
  })
})
