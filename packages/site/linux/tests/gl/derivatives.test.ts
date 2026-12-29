// A shader of OpenGL ES 2 that enables derivatives, carried over to ESSL 3.00.
import { describe, expect, it } from 'vitest'
import { compile, headEnd, toEssl3, wantsDerivatives } from '../../src/display/gl/derivatives.ts'

const FRAGMENT = `#ifdef GL_OES_standard_derivatives
#extension GL_OES_standard_derivatives : enable
#endif
precision mediump float;
uniform sampler2D texture;
varying vec2 uv;
void main() { gl_FragColor = texture2D(texture, uv) * fwidth(uv.x); }`

describe('OES_standard_derivatives', () => {
  it('adds after the lines that must come first, outside an #if that may not be taken', () => {
    expect(headEnd(['#version 300 es', '#ifdef GL_X', '#extension GL_X : enable', '#endif', 'precision mediump float;'])).toBe(4)
    expect(headEnd(['#extension GL_A : enable', 'uniform float u;'])).toBe(1)
    expect(headEnd(['#if 0', '#endif', 'void main() {}'])).toBe(0)
  })

  it('writes otherwise what 3.00 refuses of a 1.00 shader', () => {
    const made = toEssl3(`uniform vec2 size; uniform float sample_;
vec2 px = 1.0 / size, one = vec2(1.0);
float half_ = 0.5 * sample_;
float round(float x) { return floor(x + 0.5); }
vec3 pow(vec3 v, float p) { return v * p; }
void main() { vec4 sample = vec4(round(pow(2.0, 2.0))); gl_FragColor = sample; }`, true)
    expect(made).toContain('vec4 orivon_w_sample =')
    expect(made).toContain('float orivon_own_round(float x)')
    expect(made).toContain('orivon_own_pow (highp float p0, highp float p1) { return pow(p0, p1); }')
    expect(made).not.toContain('orivon_own_pow (vec3 p0, float p1)')
    expect(made).toContain('orivon_own_round(orivon_own_pow(2.0, 2.0))')
    expect(made).toContain('float half_;')
    expect(made).toContain('vec2 px, one = vec2(1.0);')
    expect(made).toContain('void main() { px = 1.0 / size; half_ = 0.5 * sample_;')
  })

  it('is what asks for ESSL 3.00, and only of ESSL 1.00', () => {
    expect(wantsDerivatives(FRAGMENT)).toBe(true)
    expect(wantsDerivatives('precision mediump float;\nvoid main() {}')).toBe(false)
    expect(wantsDerivatives(`#version 300 es\n${FRAGMENT}`)).toBe(false)
  })

  it('carries the fragment shader over', () => {
    const made = toEssl3(FRAGMENT, true)
    expect(made.startsWith('#version 300 es\n')).toBe(true)
    expect(made).not.toContain('GL_OES_standard_derivatives')
    expect(made).toContain('in vec2 uv;')
    expect(made).toContain('orivon_FragColor = orivon_texture2D(texture, uv)')
    expect(made.indexOf('highp vec4 orivon_texture2D')).toBeLessThan(made.indexOf('uniform sampler2D texture;'))
  })

  it('carries the other shader over with it', () => {
    const made = toEssl3('attribute vec2 p; varying vec2 uv; void main() { uv = p; gl_Position = vec4(p, 0.0, 1.0); }', false)
    expect(made).toContain('in vec2 p; out vec2 uv;')
  })

  it('writes several draw buffers as far as they are written', () => {
    expect(toEssl3('void main() { gl_FragData[0] = vec4(1.0); gl_FragData[1] = vec4(0.0); }', true)).toContain('orivon_FragData[2];')
  })
})

/** A compiler that refuses ESSL 1.00 with what `log` says, and takes ESSL 3.00 unless `never`. */
function compiler (log: string, never = false): { gl: WebGL2RenderingContext, shader: WebGLShader, source: () => string } {
  let text = 'void main() { while (false) {} }'
  let ok = false
  const gl = {
    COMPILE_STATUS: 1, SHADER_TYPE: 2, FRAGMENT_SHADER: 3,
    getShaderParameter: (_: unknown, name: number) => name === 1 ? ok : 3,
    getShaderSource: () => text, getShaderInfoLog: () => log, shaderSource: (_: unknown, s: string) => { text = s },
    compileShader: () => { ok = !never && text.startsWith('#version 300 es') },
  }
  return { gl: gl as unknown as WebGL2RenderingContext, shader: {}, source: () => text }
}

describe('a loop or index the browser takes only of ESSL 3.00', () => {
  const build = (log: string, never = false): string => {
    const { gl, shader, source } = compiler(log, never)
    compile(gl, shader, () => { gl.compileShader(shader) })
    return source()
  }

  it('is compiled again as ESSL 3.00', () => {
    expect(build("ERROR: 0:14: 'i' : Index expression can only contain const or loop symbols")).toMatch(/^#version 300 es/)
    expect(build("ERROR: 0:1: 'while' : This type of loop is not allowed")).toMatch(/^#version 300 es/)
    expect(build("ERROR: 0:1: 'for' : Loop index cannot be compared with non-constant expression")).toMatch(/^#version 300 es/)
  })

  it('leaves the program its own shader where the error is another, or stays', () => {
    expect(build("ERROR: 0:1: 'nothing' : undeclared identifier")).toBe('void main() { while (false) {} }')
    expect(build("ERROR: 0:1: 'while' : This type of loop is not allowed", true)).toBe('void main() { while (false) {} }')
  })
})
