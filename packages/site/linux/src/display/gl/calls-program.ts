// Shaders and programs.
import { OP } from './gen/ops.ts'
import type { Ctx, Say } from './group.ts'
import type { Args, Table } from './wire.ts'
import { forget } from './state.ts'

/** `shared` and `packed` blocks are laid out as the implementation likes, and the program asks where things are: std140,
 *  the one layout WebGL takes, is such a layout. */
export const std140 = (source: string): string =>
  source.replace(/\blayout\s*\(([^()]*)\)/g, (_, inside: string) => `layout(${inside.replace(/\b(shared|packed)\b/g, 'std140')})`)

/** Deleted while something holds them: WebGL no longer answers for these, OpenGL ES still does. */
export const doomed = new WeakSet<WebGLShader | WebGLProgram>()

export function programCalls (t: Table, contexts: () => Iterable<Ctx>, say: Say): void {
  const set = (op: number, n: number, run: (c: Ctx, a: Args) => void): void => { t[op] = { words: n, run } }
  set(OP.glCreateProgram, 2, (c, a) => { c.group.keep('program', a.u(0), c.gl.createProgram()) })
  set(OP.glCreateShader, 2, (c, a) => {
    const shader = c.gl.createShader(a.u(1))
    if (shader !== null) c.group.keep('shader', a.u(0), shader)
  })
  // While a program holds a deleted shader its name stays good. WebGL lists no deleted shader, so what a program
  // holds is kept here.
  const held = new WeakMap<WebGLProgram, Set<WebGLShader>>(), going = new Map<number, WebGLProgram>()
  const attached = (c: Ctx, shader: WebGLShader): boolean =>
    [...c.group.objects.program.values()].some(p => held.get(p as WebGLProgram)?.has(shader) === true)
  set(OP.glAttachShader, 2, (c, a) => {
    const program = c.program(a.u(0)), shader = c.shader(a.u(1))
    c.gl.attachShader(program, shader)
    held.set(program, (held.get(program) ?? new Set()).add(shader))
  })
  set(OP.glDetachShader, 2, (c, a) => {
    const program = c.program(a.u(0)), shader = c.shader(a.u(1))
    c.gl.detachShader(program, shader)
    held.get(program)?.delete(shader)
    if (doomed.has(shader) && !attached(c, shader)) c.group.objects.shader.delete(a.u(1))
  })
  set(OP.glDeleteShader, 1, (c, a) => {
    if (a.u(0) === 0) return
    const shader = c.shader(a.u(0))
    c.gl.deleteShader(shader)
    doomed.add(shader)
    if (!attached(c, shader)) c.group.objects.shader.delete(a.u(0))
  })
  const gone = (c: Ctx, name: number, program: WebGLProgram): void => {
    // A deleted shader that only this program held goes with it.
    const mine = held.get(program) ?? new Set<WebGLShader>()
    held.delete(program)
    for (const shader of mine) if (doomed.has(shader) && !attached(c, shader)) for (const [n, object] of c.group.objects.shader) if (object === shader) c.group.objects.shader.delete(n)
    c.group.objects.program.delete(name); c.group.programLocations.delete(program); going.delete(name)
  }
  set(OP.glDeleteProgram, 1, (c, a) => {
    if (a.u(0) === 0) return
    const program = c.program(a.u(0))
    // The one in use is only marked: its name stays good until another is used.
    const used = c.gl.getParameter(c.gl.CURRENT_PROGRAM) === program
    c.gl.deleteProgram(program)
    if (used) { doomed.add(program); going.set(a.u(0), program) } else gone(c, a.u(0), program)
    forget(contexts(), [OP.glUseProgram], a.u(0))
  })
  set(OP.glUseProgram, 1, (c, a) => {
    c.gl.useProgram(c.programOrNull(a.u(0)))
    for (const [name, program] of going) if (name !== a.u(0) && c.group.objects.program.get(name) === program) gone(c, name, program)
  })
  set(OP.glShaderSource, 3, (c, a) => {
    const source = a.text(1), given = std140(source)
    if (given !== source) say('glShaderSource: a shared or packed uniform block is laid out as std140, the one layout WebGL takes')
    c.gl.shaderSource(c.shader(a.u(0)), given)
  })
  set(OP.glLinkProgram, 1, (c, a) => {
    const program = c.program(a.u(0))
    c.gl.linkProgram(program); c.group.programLocations.delete(program)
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
