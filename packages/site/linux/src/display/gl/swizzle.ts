// Texture swizzle of OpenGL ES 3.0, which WebGL lacks, done in the shader. A program costs nothing until it draws
// with a swizzled texture; then it is linked again with each sample of a sampler passed through its swizzle, its
// uniform values and the numbers the program knows them by kept.
import { OP } from './gen/ops.ts'
import { headEnd, toEssl3 } from './derivatives.ts'
import type { Ctx, Say } from './group.ts'
import type { Table } from './wire.ts'

const FIRST = 0x8e42, IDENTITY = [0x1903, 0x1904, 0x1905, 0x1906]
const CODE = new Map([[0x1903, 0], [0x1904, 1], [0x1905, 2], [0x1906, 3], [0, 4], [1, 5]])
/** sampler2D, sampler3D, samplerCube, sampler2DArray: the target and the binding of each. */
const SAMPLER: Record<number, [number, number]> = { 0x8b5e: [0x0de1, 0x8069], 0x8b5f: [0x806f, 0x806a], 0x8b60: [0x8513, 0x8514], 0x8dc1: [0x8c1a, 0x8c1d] }
const BINDING: Record<number, number> = { 0x0de1: 0x8069, 0x806f: 0x806a, 0x8513: 0x8514, 0x8c1a: 0x8c1d }

const swizzles = new WeakMap<WebGLTexture, number[]>()
const sources = new WeakMap<WebGLProgram, Array<[number, string]>>()
const upgraded = new WeakSet<WebGLProgram>()
/** The unit each sampler of a program reads, until it is told another: asking WebGL waits for the card's process. */
const units = new WeakMap<WebGLProgram, Map<string, number>>()
/** Contexts in which some texture has a swizzle: the rest pay nothing. */
const used = new WeakSet<WebGL2RenderingContext>()

export function swizzleOf (gl: WebGL2RenderingContext, target: number, pname: number): number | undefined {
  if (pname < FIRST || pname > FIRST + 3) return undefined
  const texture = gl.getParameter(BINDING[target] ?? 0x8069) as WebGLTexture | null
  return (texture === null ? undefined : swizzles.get(texture))?.[pname - FIRST] ?? IDENTITY[pname - FIRST]
}

/** The index just past the parenthesis that closes the one at `open`. */
function past (text: string, open: number): number {
  for (let i = open, depth = 0; i < text.length; i++) {
    if (text[i] === '(') depth++
    else if (text[i] === ')' && --depth === 0) return i + 1
  }
  return -1
}

const SAMPLED = 'sampler(?:2D|3D|Cube|2DArray)'
/** Sampler uniforms by the dozen: an element of an array keeps the order of its texture. */
export const inArrays = (source: string): boolean => new RegExp(`\\buniform\\s+(?:(?:lowp|mediump|highp)\\s+)?${SAMPLED}\\s+\\w+\\s*\\[`).test(source)

/** The places of the commas that part the arguments between `open` and `end`, with both ends. */
function parts (text: string, open: number, end: number): number[] {
  const at = [open]
  for (let i = open + 1, depth = 0; i < end - 1; i++) {
    const c = text[i]
    if (c === '(' || c === '[') depth++
    else if (c === ')' || c === ']') depth--
    else if (c === ',' && depth === 0) at.push(i)
  }
  return [...at, end - 1]
}

/** Functions that take samplers get the swizzle of each beside it: which arguments, by name and count, and the names inside. */
function handOn (source: string): { text: string, inside: string[] } {
  const takes = new Map<string, number[]>(), inside = new Set<string>()
  let text = source
  const header = new RegExp(`\\b(\\w+)\\s*\\(([^(){};]*\\b${SAMPLED}\\b[^(){};]*)\\)(?=\\s*[{;])`, 'g')
  const put = (at: number, what: string): void => { text = text.slice(0, at) + what + text.slice(at) }
  for (const m of [...source.matchAll(header)].reverse()) {
    if ((m[1] as string).startsWith('orivon_')) continue
    const open = source.indexOf('(', m.index), commas = parts(source, open, m.index + m[0].length), which: number[] = []
    for (let k = commas.length - 2; k >= 0; k--) {
      const one = new RegExp(`\\b${SAMPLED}\\b\\s*(\\w*)\\s*$`).exec(source.slice((commas[k] as number) + 1, commas[k + 1]))
      if (one === null) continue
      which.push(k)
      if (one[1] !== '') inside.add(one[1] as string)
      put(commas[k + 1] as number, `, highp ivec4${one[1] === '' ? '' : ` orivon_swz_${one[1]}`}`)
    }
    takes.set(`${m[1]} ${commas.length - 1}`, which)
  }
  return { text: calls(text, takes), inside: [...inside] }
}

/** Each call of those functions hands on the swizzle of the sampler it hands on. */
function calls (source: string, takes: Map<string, number[]>): string {
  let text = source
  const names = [...new Set([...takes.keys()].map(k => k.split(' ')[0] as string))]
  if (names.length === 0) return text
  for (const m of [...text.matchAll(new RegExp(`\\b(${names.join('|')})\\s*\\(`, 'g'))].reverse()) {
    const open = m.index + m[0].length - 1, end = past(text, open)
    if (end < 0) continue
    const commas = parts(text, open, end)
    for (const k of takes.get(`${m[1]} ${commas.length - 1}`) ?? []) {
      const given = text.slice((commas[k] as number) + 1, commas[k + 1]).trim()
      // A header has been given its own already.
      if (/\bsampler/.test(given)) break
      text = `${text.slice(0, commas[k + 1])}, ${/^\w+$/.test(given) ? `orivon_swz_${given}` : 'ivec4(0, 1, 2, 3)'}${text.slice(commas[k + 1])}`
    }
  }
  return text
}

/** Each sample of a float sampler goes through the swizzle of its texture, in functions that are handed one too. */
export function swizzled (source: string): string {
  // A long one is left as it is: the search below grows with the square of the length.
  if (source.length > 1 << 16) { console.warn('orivon-gl: not supported: GL_TEXTURE_SWIZZLE under a shader of more than 64 KiB'); return source }
  const uniforms: string[] = []
  for (const m of source.matchAll(new RegExp(`\\buniform\\s+(?:(?:lowp|mediump|highp)\\s+)?${SAMPLED}\\s+([^;]+);`, 'g')))
    for (const name of (m[1] as string).split(',')) if (/^\s*\w+\s*$/.test(name)) uniforms.push(name.trim())
  const { text: handed, inside } = handOn(source)
  let text = handed
  for (const name of new Set([...uniforms, ...inside])) {
    const call = new RegExp(`\\b(?:(?:orivon_)?texture(?:2D|3D|Cube)?(?:Proj)?(?:Lod|Grad)?(?:Offset)?(?:EXT)?|texelFetch(?:Offset)?)\\s*\\(\\s*${name}\\b`, 'g')
    for (const m of [...text.matchAll(call)].reverse()) {
      // The functions this decoder wrote in are called through a swizzle, and hold none.
      if (text.slice(text.lastIndexOf('\n', m.index) + 1).startsWith('highp vec4 orivon_')) continue
      const open = text.indexOf('(', m.index), end = past(text, open)
      if (end > 0) text = `${text.slice(0, m.index)}orivon_swizzle(${text.slice(m.index, end)}, orivon_swz_${name})${text.slice(end)}`
    }
  }
  if (text === source) return source
  const pick = (c: string): string => `s.${c} == 0 ? v.r : s.${c} == 1 ? v.g : s.${c} == 2 ? v.b : s.${c} == 3 ? v.a : float(s.${c} == 5)`
  const head = [...new Set(uniforms)].map(n => `uniform highp ivec4 orivon_swz_${n};`)
  head.push(`highp vec4 orivon_swizzle (highp vec4 v, highp ivec4 s) { return vec4(${['x', 'y', 'z', 'w'].map(pick).join(', ')}); }`)
  const lines = text.split('\n')
  lines.splice(headEnd(lines), 0, ...head)
  return lines.join('\n')
}

type Value = Float32Array | Int32Array | Uint32Array | number | boolean | boolean[]

function put (gl: WebGL2RenderingContext, type: number, l: WebGLUniformLocation, v: Value): void {
  const list = (typeof v === 'number' || typeof v === 'boolean' ? [Number(v)] : Array.from(v as ArrayLike<number | boolean>, Number))
  const size = list.length
  const matrix: Record<number, string> = { 0x8b5a: '2', 0x8b5b: '3', 0x8b5c: '4', 0x8b65: '2x3', 0x8b66: '2x4', 0x8b67: '3x2', 0x8b68: '3x4', 0x8b69: '4x2', 0x8b6a: '4x3' }
  const m = matrix[type]
  if (m !== undefined) { (gl as unknown as Record<string, (l: WebGLUniformLocation, t: boolean, v: number[]) => void>)[`uniformMatrix${m}fv`]?.call(gl, l, false, list); return }
  const floats = type === 0x1406 || (type >= 0x8b50 && type <= 0x8b52), unsigned = type === 0x1405 || (type >= 0x8dc6 && type <= 0x8dc8)
  const name = `uniform${size}${floats ? 'f' : unsigned ? 'ui' : 'i'}v`
  ;(gl as unknown as Record<string, (l: WebGLUniformLocation, v: number[]) => void>)[name]?.call(gl, l, list)
}

/** The sources that were linked: beside a shader carried over to ESSL 3.00 the other stage was carried over too. */
export function asLinked (list: Array<[number, string]>, fragment: number): Array<[number, string]> {
  const third = (source: string): boolean => /^[ \t]*#[ \t]*version[ \t]+3/m.test(source)
  if (!list.some(([, source]) => third(source))) return list
  return list.map(([type, source]) => [type, third(source) ? source : toEssl3(source, type === fragment)])
}

/** Links `program`, which is in use, again from the swizzling sources. */
function upgrade (c: Ctx, program: WebGLProgram): void {
  const gl = c.gl, mine = sources.get(program)
  upgraded.add(program)
  if (mine === undefined) return
  const kept: Array<[string, number, Value]> = []
  for (let i = 0; i < (gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number); i++) {
    const info = gl.getActiveUniform(program, i)
    if (info === null) continue
    for (let k = 0; k < info.size; k++) {
      const name = info.size > 1 || info.name.endsWith('[0]') ? info.name.replace(/\[0\]$/, `[${k}]`) : info.name
      const at = gl.getUniformLocation(program, name)
      if (at !== null) kept.push([name, info.type, gl.getUniform(program, at) as Value])
    }
  }
  const blocks = Array.from({ length: gl.getProgramParameter(program, gl.ACTIVE_UNIFORM_BLOCKS) as number },
    (_, i) => [gl.getActiveUniformBlockName(program, i) ?? '', gl.getActiveUniformBlockParameter(program, i, gl.UNIFORM_BLOCK_BINDING) as number] as const)
  for (let i = 0; i < (gl.getProgramParameter(program, gl.ACTIVE_ATTRIBUTES) as number); i++) {
    const info = gl.getActiveAttrib(program, i)
    if (info !== null && !info.name.startsWith('gl_')) gl.bindAttribLocation(program, gl.getAttribLocation(program, info.name), info.name)
  }
  const before = gl.getAttachedShaders(program) ?? []
  // Those the program has deleted end when they are detached, and are not put back.
  const alive = before.filter(shader => gl.getShaderParameter(shader, gl.DELETE_STATUS) !== true)
  for (const shader of before) gl.detachShader(program, shader)
  const made = mine.map(([type, source]) => {
    const shader = gl.createShader(type) as WebGLShader
    gl.shaderSource(shader, swizzled(source))
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    return shader
  })
  gl.linkProgram(program)
  for (const shader of made) { gl.detachShader(program, shader); gl.deleteShader(shader) }
  for (const shader of alive) gl.attachShader(program, shader)
  if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true) {
    // As it was before: a program in use whose uniforms stop is worse than a swizzle not made.
    console.warn('orivon-gl: GL_TEXTURE_SWIZZLE could not be written into this program')
    gl.linkProgram(program)
  }
  gl.useProgram(program)
  for (const [name, type, value] of kept) { const at = gl.getUniformLocation(program, name); if (at !== null) put(gl, type, at, value) }
  for (const [name, binding] of blocks) gl.uniformBlockBinding(program, gl.getUniformBlockIndex(program, name), binding)
  for (const [name, n] of c.group.programLocations.get(program) ?? []) {
    const at = gl.getUniformLocation(program, name)
    if (at !== null) c.group.locations[n] = at
  }
}

function beforeDraw (c: Ctx, say: Say): void {
  const gl = c.gl, program = gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram | null
  if (program === null) return
  const active = gl.getParameter(gl.ACTIVE_TEXTURE) as number
  const found: Array<[string, number[]]> = []
  let any = false, known = units.get(program)
  if (known === undefined) units.set(program, known = new Map())
  for (let i = 0; i < (gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number); i++) {
    const info = gl.getActiveUniform(program, i), sampler = info === null ? undefined : SAMPLER[info.type]
    if (info === null || sampler === undefined || info.size !== 1) continue
    const at = gl.getUniformLocation(program, info.name)
    if (at === null) continue
    let unit = known.get(info.name)
    if (unit === undefined) known.set(info.name, unit = gl.getUniform(program, at) as number)
    gl.activeTexture(gl.TEXTURE0 + unit)
    const texture = gl.getParameter(sampler[1]) as WebGLTexture | null
    const s = (texture === null ? undefined : swizzles.get(texture)) ?? IDENTITY
    any ||= s.some((v, k) => v !== IDENTITY[k])
    found.push([info.name, s])
  }
  gl.activeTexture(active)
  if (!upgraded.has(program)) {
    if (!any) return
    say('glTexParameter(GL_TEXTURE_SWIZZLE_*): WebGL has no swizzle: the program is linked again with it in the shader')
    if (sources.get(program)?.some(([, source]) => inArrays(source)) === true) say('glTexParameter(GL_TEXTURE_SWIZZLE_*): the textures of an array of samplers keep their own order')
    upgrade(c, program)
  }
  for (const [name, s] of found) {
    const at = gl.getUniformLocation(program, `orivon_swz_${name}`)
    if (at !== null) gl.uniform4iv(at, s.map(v => CODE.get(v) ?? 0))
  }
}

export function swizzleCalls (t: Table, say: Say): void {
  const wrap = (op: number, run: (c: Ctx, a: { u: (i: number) => number, i: (i: number) => number, f: (i: number) => number }, call: () => void | Promise<void>) => void | Promise<void>): void => {
    const entry = t[op]
    if (entry !== undefined) t[op] = { words: entry.words, run: (c, a) => run(c, a, () => entry.run(c, a)) }
  }
  for (const [op, float] of [[OP.glTexParameteri, false], [OP.glTexParameterf, true]] as const)
    wrap(op, (c, a, call) => {
      const pname = a.u(1)
      if (pname < FIRST || pname > FIRST + 3) return call()
      const value = float ? a.f(2) : a.i(2), texture = c.gl.getParameter(BINDING[a.u(0)] ?? 0x8069) as WebGLTexture | null
      if (!CODE.has(value)) { c.fail(c.gl.INVALID_ENUM); return }
      if (texture === null || (value === IDENTITY[pname - FIRST] && !swizzles.has(texture))) return
      const s = swizzles.get(texture) ?? [...IDENTITY]
      s[pname - FIRST] = value
      swizzles.set(texture, s)
      used.add(c.gl)
    })
  wrap(OP.glLinkProgram, (c, a, call) => {
    const program = c.objects.program.get(a.u(0)) as WebGLProgram | undefined
    void call()
    if (program === undefined) return
    upgraded.delete(program); units.delete(program)
    sources.set(program, asLinked((c.gl.getAttachedShaders(program) ?? []).map(s => [c.gl.getShaderParameter(s, c.gl.SHADER_TYPE) as number, c.gl.getShaderSource(s) ?? '']), c.gl.FRAGMENT_SHADER))
  })
  for (const op of [OP.glUniform1i, OP.glUniform1iv])
    wrap(op, (c, _, call) => { if (used.has(c.gl)) units.delete(c.gl.getParameter(c.gl.CURRENT_PROGRAM) as WebGLProgram); return call() })
  for (const op of [OP.glDrawArrays, OP.glDrawArraysInstanced, OP.glDrawElements, OP.glDrawElementsInstanced])
    wrap(op, (c, _, call) => { if (used.has(c.gl)) beforeDraw(c, say); return call() })
}
