// What OpenGL ES 2 allows and WebGL does not take of ESSL 1.00 is compiled as ESSL 3.00, and with such a shader the
// other one of its program: GL_OES_standard_derivatives (dFdx, dFdy, fwidth), which a WebGL2 context has not, and a
// loop or an array index that WebGL's narrow rule for ESSL 1.00 refuses.
import { OP } from './gen/ops.ts'
import type { Ctx } from './group.ts'
import type { Table } from './wire.ts'
import { ready } from './essl3-source.ts'

/** The program's own text of a shader that WebGL was given another. */
const written = new WeakMap<WebGLShader, string>()
export const sourceOf = (gl: WebGL2RenderingContext, shader: WebGLShader): string => written.get(shader) ?? gl.getShaderSource(shader) ?? ''

const EXTENSION = /^[ \t]*#[ \t]*extension[ \t]+GL_OES_standard_derivatives[ \t]*:[ \t]*(?:enable|require|warn)\b/m
export const wantsDerivatives = (source: string): boolean => EXTENSION.test(source) && !/^[ \t]*#[ \t]*version[ \t]+3/m.test(source)

/** ESSL 1.00's texture functions, by ESSL 3.00's. A uniform may be called `texture`: it is declared after these. */
const SAMPLES: Array<[string, string, string, string]> = [
  ['texture2D', 'texture', 'sampler2D', 'vec2'], ['textureCube', 'texture', 'samplerCube', 'vec3'],
  ['texture2DProj', 'textureProj', 'sampler2D', 'vec3'], ['texture2DProj', 'textureProj', 'sampler2D', 'vec4'],
]
const LOD: Array<[string, string, string, string]> = [
  ['texture2DLod', 'textureLod', 'sampler2D', 'vec2'], ['textureCubeLod', 'textureLod', 'samplerCube', 'vec3'],
  ['texture2DProjLod', 'textureProjLod', 'sampler2D', 'vec3'], ['texture2DProjLod', 'textureProjLod', 'sampler2D', 'vec4'],
]
const GRAD: Array<[string, string, string, string]> = [
  ['texture2DGradEXT', 'textureGrad', 'sampler2D', 'vec2'], ['textureCubeGradEXT', 'textureGrad', 'samplerCube', 'vec3'],
  ['texture2DProjGradEXT', 'textureProjGrad', 'sampler2D', 'vec3'], ['texture2DProjGradEXT', 'textureProjGrad', 'sampler2D', 'vec4'],
]

export function toEssl3 (source: string, fragment: boolean): string {
  const made = ready(source)
  let text = made.text
    .replace(/^[ \t]*#[ \t]*version[^\n]*$/m, '')
    .replace(/^[ \t]*#[ \t]*extension[ \t]+GL_(?:OES_standard_derivatives|EXT_draw_buffers|EXT_frag_depth|EXT_shader_texture_lod)\b[^\n]*$/gm, '')
    .replace(/^([ \t]*#[ \t]*)ifdef[ \t]+GL_(?:OES_standard_derivatives|EXT_draw_buffers|EXT_frag_depth|EXT_shader_texture_lod)\b/gm, '$1if 1')
    .replace(/^([ \t]*#[ \t]*)ifndef[ \t]+GL_(?:OES_standard_derivatives|EXT_draw_buffers|EXT_frag_depth|EXT_shader_texture_lod)\b/gm, '$1if 0')
    .replace(/\bdefined[ \t]*\(?[ \t]*GL_(?:OES_standard_derivatives|EXT_draw_buffers|EXT_frag_depth|EXT_shader_texture_lod)\b[ \t]*\)?/g, '1')
    .replace(/\b__VERSION__\b/g, '100')
    .replace(/\battribute\b/g, 'in')
    .replace(/\bvarying\b/g, fragment ? 'in' : 'out')
    .replace(/\b(texture(?:2D|Cube)(?:Proj)?(?:Lod|Grad)?)(?:EXT)?\b/g, (_, name: string) => `orivon_${name}`)
    .replace(/\bgl_FragDepthEXT\b/g, 'gl_FragDepth')
  if (fragment) text = text.replace(/\binvariant\s+(?=in\b)/g, '')
  const head: string[] = []
  head.push(...made.head)
  const wrap = (list: typeof SAMPLES, extra: string, pass: string): void => {
    for (const [old, now, sampler, at] of list) {
      const name = `orivon_${old.replace(/EXT$/, '')}`
      if (text.includes(name)) head.push(`highp vec4 ${name} (highp ${sampler} s, highp ${at} c${extra}) { return ${now}(s, c${pass}); }`)
    }
  }
  wrap(SAMPLES, '', '')
  if (fragment) wrap(SAMPLES, ', highp float b', ', b')
  wrap(LOD, ', highp float l', ', l')
  const d = (list: typeof GRAD): void => {
    for (const [old, now, sampler, at] of list) {
      const name = `orivon_${old.replace(/EXT$/, '')}`, by = sampler === 'samplerCube' ? 'vec3' : 'vec2'
      if (text.includes(name)) head.push(`highp vec4 ${name} (highp ${sampler} s, highp ${at} c, highp ${by} x, highp ${by} y) { return ${now}(s, c, x, y); }`)
    }
  }
  d(GRAD)
  if (/\bgl_FragColor\b/.test(text)) { text = text.replace(/\bgl_FragColor\b/g, 'orivon_FragColor'); head.push('layout(location = 0) out mediump vec4 orivon_FragColor;') }
  if (/\bgl_FragData\b/.test(text)) {
    const used = [...text.matchAll(/\bgl_FragData\s*\[\s*(\d+)\s*\]/g)].map(m => Number(m[1]))
    const size = used.length === [...text.matchAll(/\bgl_FragData\b/g)].length ? Math.max(...used) + 1 : 4
    text = text.replace(/\bgl_FragData\b/g, 'orivon_FragData')
    head.push(`layout(location = 0) out mediump vec4 orivon_FragData[${size}];`)
  }
  const lines = text.split('\n')
  lines.splice(headEnd(lines), 0, ...head)
  return ['#version 300 es', ...lines].join('\n')
}

/** Where what is added goes: after the lines that must come first, and outside every `#if` that may not be taken. */
export function headEnd (lines: string[]): number {
  let at = 0, depth = 0, passed = false
  lines.forEach((line, i) => {
    const word = /^\s*#\s*(\w+)/.exec(line)?.[1]
    if (word === 'if' || word === 'ifdef' || word === 'ifndef') depth++
    else if (word === 'endif') { depth--; if (depth === 0 && passed) { at = i + 1; passed = false } }
    else if (word === 'extension' || word === 'version') { if (depth === 0) at = i + 1; else passed = true }
  })
  return at
}

const is100 = (source: string): boolean => !/^[ \t]*#[ \t]*version[ \t]+3/m.test(source)

/** What the browser's compiler says of a loop or an index outside the narrow rule. */
const NARROW = /Index expression can only contain const or loop symbols|[Ll]oop index|[Ll]oop condition|This type of loop is not allowed|Missing (?:init declaration|condition|expression)|Invalid (?:init declaration|condition|expression|relational operator|operator)|Expected an? (?:integer|float|loop)|initialize loop index/

/** A shader refused for that alone is compiled once more as ESSL 3.00; refused there too, it is the program's own again. */
export function compile (gl: WebGL2RenderingContext, shader: WebGLShader, call: () => void): void {
  call()
  // Asking for the result waits for the compiler: only a shader that could be carried over is asked.
  const source = gl.getShaderSource(shader) ?? ''
  if (written.has(shader) || !is100(source) || gl.getShaderParameter(shader, gl.COMPILE_STATUS) === true) return
  if (!NARROW.test(gl.getShaderInfoLog(shader) ?? '')) return
  gl.shaderSource(shader, toEssl3(source, gl.getShaderParameter(shader, gl.SHADER_TYPE) === gl.FRAGMENT_SHADER))
  call()
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS) === true) { written.set(shader, source); return }
  gl.shaderSource(shader, source)
  call()
}

/** Links a program some of whose shaders were carried over: the others are carried over in shaders of their own. */
function link (gl: WebGL2RenderingContext, program: WebGLProgram, relink: () => void): void {
  const attached = gl.getAttachedShaders(program) ?? []
  const others = attached.some(s => written.has(s)) ? attached.filter(s => !written.has(s) && is100(gl.getShaderSource(s) ?? '')) : []
  // One the program has deleted ends when it is detached: its copy stays in its place.
  const doomed = others.map(shader => gl.getShaderParameter(shader, gl.DELETE_STATUS) === true)
  const made = others.map(shader => {
    const type = gl.getShaderParameter(shader, gl.SHADER_TYPE) as number, copy = gl.createShader(type) as WebGLShader
    gl.shaderSource(copy, toEssl3(gl.getShaderSource(shader) ?? '', type === gl.FRAGMENT_SHADER))
    gl.compileShader(copy)
    gl.detachShader(program, shader)
    gl.attachShader(program, copy)
    return copy
  })
  relink()
  made.forEach((copy, i) => {
    if (doomed[i] !== true) gl.detachShader(program, copy)
    gl.deleteShader(copy)
  })
  others.forEach((shader, i) => { if (doomed[i] !== true) gl.attachShader(program, shader) })
}

export function derivativeCalls (t: Table): void {
  const wrap = (op: number, run: (c: Ctx, a: { u: (i: number) => number, text: (i: number) => string }, call: () => void | Promise<void>) => void | Promise<void>): void => {
    const entry = t[op]
    if (entry !== undefined) t[op] = { words: entry.words, run: (c, a) => run(c, a, () => entry.run(c, a)) }
  }
  wrap(OP.glShaderSource, (c, a, call) => {
    const shader = c.shader(a.u(0)), source = a.text(1)
    written.delete(shader)
    if (!wantsDerivatives(source)) return call()
    written.set(shader, source)
    c.gl.shaderSource(shader, toEssl3(source, c.gl.getShaderParameter(shader, c.gl.SHADER_TYPE) === c.gl.FRAGMENT_SHADER))
  })
  wrap(OP.glCompileShader, (c, a, call) => {
    compile(c.gl, c.shader(a.u(0)), () => { void call() })
  })
  wrap(OP.glLinkProgram, (c, a, call) => {
    const program = c.group.objects.program.get(a.u(0)) as WebGLProgram | undefined
    if (program === undefined) return call()
    link(c.gl, program, () => { void call() })
  })
}
