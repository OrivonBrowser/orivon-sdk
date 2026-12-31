// Shaders and programs.
import { OP } from './gen/ops.ts'
import type { Ctx, Say } from './group.ts'
import type { Args, Table } from './wire.ts'
import { forget } from './state.ts'

/** `shared` and `packed` blocks are laid out as the implementation likes, and the program asks where things are: std140,
 *  the one layout WebGL takes, is such a layout. */
export const std140 = (source: string): string =>
  source.replace(/\blayout\s*\(([^()]*)\)/g, (_, inside: string) => `layout(${inside.replace(/\b(shared|packed)\b/g, 'std140')})`)

/** A picture of another program's is one of 2D here, and so is its sampler: a shader that asks for GL_OES_EGL_image_external
 *  compiles, as GTK's own do whether they are drawn with or not. */
export const external = (source: string): string => !source.includes('GL_OES_EGL_image_external') ? source
  : source.replace(/^[ \t]*#[ \t]*extension[ \t]+GL_OES_EGL_image_external(?:_essl3)?\b[^\n]*$/gm, '').replace(/\bsamplerExternalOES\b/g, 'sampler2D')

/** The blocks a source declares and the memory layout it names for each: `shared` where it names none. */
export function layouts (source: string): Map<string, string> {
  const found = new Map<string, string>()
  let standard = 'shared'
  for (const m of source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ' ').matchAll(/(?:\blayout\s*\(([^()]*)\)\s*)?\buniform\s*(?:(\w+)\s*\{|;)/g)) {
    const named = /\b(shared|packed|std140)\b/.exec(m[1] ?? '')?.[1]
    if (m[2] === undefined) standard = named ?? standard; else found.set(m[2], named ?? standard)
  }
  return found
}
/** Why two stages that both declare a block cannot be linked: as std140 is written for either, WebGL would link them. */
export function disagree (sources: string[]): string | undefined {
  const seen = new Map<string, string>()
  for (const source of sources)
    for (const [block, layout] of layouts(source)) {
      const other = seen.get(block) ?? layout
      if (other !== layout) return `the uniform block ${block} is ${other} in one shader and ${layout} in the other`
      seen.set(block, layout)
    }
  return undefined
}
const asked = new WeakMap<WebGLShader, string>()
const refusals = new WeakMap<WebGLProgram, string>()
export const linkLog = (c: Ctx, program: WebGLProgram): string => refusals.get(program) ?? c.gl.getProgramInfoLog(program) ?? ''

/** Deleted while something holds them: WebGL no longer answers for these, OpenGL ES still does. */
export const doomed = new WeakSet<WebGLShader | WebGLProgram>()

export function programCalls (t: Table, contexts: () => Iterable<Ctx>, say: Say): void {
  const set = (op: number, n: number, run: (c: Ctx, a: Args) => void): void => { t[op] = { words: n, run } }
  set(OP.glCreateProgram, 2, (c, a) => { c.keep('program', a.u(0), c.gl.createProgram()) })
  set(OP.glCreateShader, 2, (c, a) => {
    const shader = c.gl.createShader(a.u(1))
    if (shader !== null) c.keep('shader', a.u(0), shader)
  })
  // While a program holds a deleted shader its name stays good. WebGL lists no deleted shader, so what a program
  // holds is kept here.
  const held = new WeakMap<WebGLProgram, Set<WebGLShader>>(), going = new Map<WebGLProgram, number>()
  const attached = (c: Ctx, shader: WebGLShader): boolean =>
    [...c.objects.program.values()].some(p => held.get(p as WebGLProgram)?.has(shader) === true)
  set(OP.glAttachShader, 2, (c, a) => {
    const program = c.program(a.u(0)), shader = c.shader(a.u(1))
    c.gl.attachShader(program, shader)
    held.set(program, (held.get(program) ?? new Set()).add(shader))
  })
  set(OP.glDetachShader, 2, (c, a) => {
    const program = c.program(a.u(0)), shader = c.shader(a.u(1))
    c.gl.detachShader(program, shader)
    held.get(program)?.delete(shader)
    if (doomed.has(shader) && !attached(c, shader)) c.objects.shader.delete(a.u(1))
  })
  set(OP.glDeleteShader, 1, (c, a) => {
    if (a.u(0) === 0) return
    const shader = c.shader(a.u(0))
    c.gl.deleteShader(shader)
    doomed.add(shader)
    if (!attached(c, shader)) c.objects.shader.delete(a.u(0))
  })
  const gone = (c: Ctx, name: number, program: WebGLProgram): void => {
    // A deleted shader that only this program held goes with it.
    const mine = held.get(program) ?? new Set<WebGLShader>()
    held.delete(program)
    for (const shader of mine) if (doomed.has(shader) && !attached(c, shader)) for (const [n, object] of c.objects.shader) if (object === shader) c.objects.shader.delete(n)
    c.objects.program.delete(name); c.group.programLocations.delete(program); going.delete(program)
  }
  set(OP.glDeleteProgram, 1, (c, a) => {
    if (a.u(0) === 0) return
    const program = c.program(a.u(0))
    // The one in use is only marked: its name stays good until another is used.
    const used = c.gl.getParameter(c.gl.CURRENT_PROGRAM) === program
    c.gl.deleteProgram(program)
    if (used) { doomed.add(program); going.set(program, a.u(0)) } else gone(c, a.u(0), program)
    forget([...contexts()].filter(x => x.shares(c, 'program')), [OP.glUseProgram], a.u(0))
  })
  set(OP.glUseProgram, 1, (c, a) => {
    c.gl.useProgram(c.programOrNull(a.u(0)))
    for (const [program, name] of going) if (name !== a.u(0) && c.objects.program.get(name) === program) gone(c, name, program)
  })
  set(OP.glShaderSource, 3, (c, a) => {
    const source = external(a.text(1)), given = std140(source)
    if (given !== source) say('glShaderSource: a shared or packed uniform block is laid out as std140, the one layout WebGL takes')
    const shader = c.shader(a.u(0))
    asked.set(shader, source)
    c.gl.shaderSource(shader, given)
  })
  set(OP.glLinkProgram, 1, (c, a) => {
    const program = c.program(a.u(0))
    const shaders = [...held.get(program) ?? []], why = disagree(shaders.map(s => asked.get(s) ?? ''))
    c.group.programLocations.delete(program)
    refusals.delete(program)
    if (why === undefined) { c.gl.linkProgram(program); return }
    // Linked with a stage missing, the program is what a failed link leaves.
    refusals.set(program, `error: ${why}\n`)
    const without = shaders[0] as WebGLShader
    c.gl.detachShader(program, without); c.gl.linkProgram(program); c.gl.attachShader(program, without)
  })
  set(OP.glBindAttribLocation, 4, (c, a) => { c.gl.bindAttribLocation(c.program(a.u(0)), a.u(1), a.text(2)) })
  set(OP.glTransformFeedbackVaryings, 4, (c, a) => {
    const names = a.text(2)
    c.gl.transformFeedbackVaryings(c.program(a.u(0)), names === '' ? [] : names.split('\n'), a.u(1))
  })
}

/** The number of a uniform's location: the elements of an array get numbers that follow each other. */
export function uniformLocation (c: Ctx, program: WebGLProgram, name: string): number {
  let mine = c.group.programLocations.get(program)
  if (mine === undefined) { mine = new Map(); c.group.programLocations.set(program, mine) }
  const known = mine.get(name)
  if (known !== undefined) return known
  const location = c.gl.getUniformLocation(program, name)
  if (location === null) return -1
  const base = name.replace(/\[\d+\]$/, '')
  const count = c.gl.getProgramParameter(program, c.gl.ACTIVE_UNIFORMS) as number
  for (let i = 0; i < count; i++) {
    const info = c.gl.getActiveUniform(program, i)
    if (info === null || info.name !== `${base}[0]`) continue
    for (let k = 0; k < info.size; k++) {
      const element = c.gl.getUniformLocation(program, `${base}[${k}]`)
      if (element === null) continue
      const at = c.group.locations.push(element) - 1
      mine.set(`${base}[${k}]`, at)
      if (k === 0) mine.set(base, at)
    }
    return mine.get(name) ?? -1
  }
  const at = c.group.locations.push(location) - 1
  mine.set(name, at)
  return at
}
