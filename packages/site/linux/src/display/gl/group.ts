// What the Worker holds for a program: a WebGL2 context for each share group, and the program's own contexts with
// their objects by the program's names, whose state is put on that one context when they are made current.
import { Budget, PAGE, PROGRAM } from '../budget.ts'
import { extensionsFor } from './extensions.ts'
import { releaseAll } from './memory.ts'
import type { Saved } from './state.ts'

/** What the page's decoders hold together; the sum of this Worker alone until it is given the shared one. */
export let budget = new Budget()
export function useBudget (shared: Budget): void { budget = shared }

export const KINDS = ['buffer', 'texture', 'framebuffer', 'renderbuffer', 'shader', 'program', 'sampler', 'query', 'vertexArray', 'transformFeedback', 'sync'] as const
export type Kind = typeof KINDS[number]
/** Those a context keeps for itself: as on a driver, a name of one says nothing in a context that shares with it. */
const OWN: ReadonlySet<Kind> = new Set<Kind>(['framebuffer', 'vertexArray', 'query', 'transformFeedback'])
/** A program's objects by its names. The names of each kind are its own, from 1. */
export type Objects = Record<Kind, Map<number, object>>
/** The first of the buffer names the library takes for itself, a context's own (gpu/gl/internal.h, ORIVON_STREAM_ARRAY). */
export const STREAMS = 0x7fff0000

export interface Attributes { alpha: boolean, depth: boolean, stencil: boolean, samples: number }

export interface Back {
  fbo: WebGLFramebuffer, color: WebGLRenderbuffer, depth: WebGLRenderbuffer, width: number, height: number, group: Group
  /** Where a multisampled one is read from: made at the first read. */
  flat?: { fbo: WebGLFramebuffer, color: WebGLRenderbuffer }
}

export interface Surface {
  id: number, width: number, height: number, window: boolean
  /** Its own framebuffer where it is not the canvas's drawing buffer. */
  back?: Back
  /** The share group that last drew to it. */
  drawn?: Group
}

/** The browser gave no context, or one that is lost already: worth asking again. */
export class NoContext extends Error {}

/** `groups` is of one program: Chromium keeps four WebGL contexts in a Worker and takes the one drawn to least lately
 *  away for a fifth, for good. The page's own bound on them is in budget.ts. */
export const LIMITS = { groups: 4, contexts: 64, surfaces: 256, state: 4096 } as const

export class Group {
  readonly canvas: OffscreenCanvas
  readonly gl: WebGL2RenderingContext
  readonly attributes: Attributes
  readonly names = new WeakMap<object, number>()
  /** Uniform locations by the number the program knows them by. */
  readonly locations: WebGLUniformLocation[] = []
  readonly programLocations = new Map<WebGLProgram, Map<string, number>>()
  readonly extensions: string[] = []
  primary: Surface | undefined
  primaryBy: Ctx | undefined
  /** No surface is the drawing buffer: two contexts draw into two windows of this group, and the swap of one would overwrite
   *  the other, or the surfaces are multisampled, and WebGL copies nothing into a drawing buffer that is. */
  split: boolean
  /** The context whose state is on the WebGL context. */
  on: Ctx | undefined
  contexts = 0
  lost = false
  /** Queries between begin and end, and those whose result will come: only these are waited for. */
  readonly active = new Map<number, WebGLQuery>()
  readonly ended = new WeakSet<WebGLQuery>()
  /** Ended and not yet seen to have its result: glFinish waits for these. */
  readonly unread = new Set<WebGLQuery>()

  private static live = 0
  private over = false

  /** No further WebGL context can be had. */
  static get full (): boolean { return Group.live >= LIMITS.groups || (Group.live > 0 && budget.programFull('contexts')) }

  /** The group a further context that shares nothing goes into, where no WebGL context is left: one whose drawing buffer
   *  has what it asked for, else the first. Its objects stay its own. */
  static join (attributes: Attributes, groups: Iterable<Group>): Group | undefined {
    const all = [...new Set(groups)].filter(g => !g.lost)
    return all.find(g => (['alpha', 'depth', 'stencil', 'samples'] as const).every(k => g.attributes[k] >= attributes[k])) ?? all[0]
  }

  constructor (attributes: Attributes) {
    if (Group.live >= LIMITS.groups) throw new Error(`eglCreateContext: ${LIMITS.groups} WebGL contexts are in use, which is all a browser keeps for one program`)
    if (!budget.take('contexts', 1)) {
      throw new Error(budget.programFull('contexts')
        ? `eglCreateContext: the processes of this program hold ${PROGRAM.contexts} WebGL contexts, which is all one program gets`
        : `eglCreateContext: the programs of this page hold ${PAGE.contexts} WebGL contexts, which is all they get together`)
    }
    this.attributes = attributes
    this.split = attributes.samples > 0
    this.canvas = new OffscreenCanvas(1, 1)
    const gl = this.canvas.getContext('webgl2', {
      alpha: attributes.alpha, depth: attributes.depth, stencil: attributes.stencil, antialias: false,
      premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance',
    })
    if (gl === null || gl.isContextLost()) { budget.give('contexts', 1); throw new NoContext('WebGL2 is not available here, so there is no OpenGL ES') }
    this.gl = gl
    // WebGL turns an extension on only when it is asked for, and a program need not ask what it may use.
    extensionsFor(gl)
    this.canvas.addEventListener('webglcontextlost', () => { this.lost = true })
    Group.live++
  }

  /** Gives the WebGL context back. */
  end (): void {
    if (this.over) return
    this.over = true
    Group.live--
    budget.give('contexts', 1)
    releaseAll(this)
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
  }

  name (object: unknown): number { return typeof object === 'object' && object !== null ? this.names.get(object) ?? 0 : 0 }
}

/** Tells the console what is done in WebGL's place; each text once a connection. */
export type Say = (what: string) => void

export class Ctx {
  readonly id: number
  readonly group: Group
  readonly version: number
  readonly state: Saved = new Map()
  draw: Surface | undefined
  read: Surface | undefined
  /** What the program calls vertex array 0: arrays are a context's own. */
  readonly defaultVertexArray: WebGLVertexArrayObject
  seen = false
  /** Errors of calls refused here, before WebGL saw them. */
  error = 0
  readonly objects: Objects
  private readonly streams = new Map<number, object>()

  /** `sharing` is the context it shares objects with. */
  constructor (id: number, group: Group, version: number, sharing?: Ctx) {
    this.id = id; this.group = group; this.version = version
    this.objects = Object.fromEntries(KINDS.map(k => [k, (OWN.has(k) ? undefined : sharing?.objects[k]) ?? new Map<number, object>()])) as Objects
    this.defaultVertexArray = group.gl.createVertexArray()
  }

  get gl (): WebGL2RenderingContext { return this.group.gl }

  keep (kind: Kind, name: number, object: object): void {
    this.objects[kind].set(name, object)
    this.group.names.set(object, name)
  }

  /** Whether a name of `kind` is the same object in both. */
  shares (other: Ctx, kind: Kind): boolean { return this.objects[kind] === other.objects[kind] }

  /** What ends with the context: its own objects, and the shared ones where none of `left` has them. */
  ending (left: readonly Ctx[]): Array<[Kind, object]> {
    const kinds = KINDS.filter(kind => !left.some(other => other.shares(this, kind)))
    return [...kinds.flatMap(kind => Array.from(this.objects[kind].values(), (o): [Kind, object] => [kind, o])), ...Array.from(this.streams.values(), (o): [Kind, object] => ['buffer', o])]
  }

  fail (error: number): void { if (this.error === 0) this.error = error }

  /** The object of a name, made at its first use as OpenGL ES does; null for 0. */
  private made<T extends object> (kind: Kind, name: number, make: () => T): T | null {
    if (name === 0) return null
    const stream = kind === 'buffer' && name >= STREAMS
    let object = (stream ? this.streams : this.objects[kind]).get(name) as T | undefined
    if (object !== undefined) return object
    object = make()
    if (stream) this.streams.set(name, object); else this.keep(kind, name, object)
    return object
  }

  buffer (n: number): WebGLBuffer | null { return this.made('buffer', n, () => this.gl.createBuffer()) }
  texture (n: number): WebGLTexture | null { return this.made('texture', n, () => this.gl.createTexture()) }

  /** OpenGL ES has a texture 0 of each target, which programs may fill; WebGL has none, so the context keeps them. */
  private readonly zeros = new Map<number, WebGLTexture>()
  bindTexture (target: number, name: number): void {
    let texture = this.texture(name)
    const gl = this.gl
    // A target there is none of goes to WebGL with nothing, and keeps nothing.
    if (texture === null && (target === gl.TEXTURE_2D || target === gl.TEXTURE_CUBE_MAP || target === gl.TEXTURE_3D || target === gl.TEXTURE_2D_ARRAY)) {
      texture = this.zeros.get(target) ?? this.gl.createTexture()
      this.zeros.set(target, texture)
    }
    gl.bindTexture(target, texture)
  }
  framebuffer (n: number): WebGLFramebuffer | null { return n === 0 ? null : this.made('framebuffer', n, () => this.gl.createFramebuffer()) }
  renderbuffer (n: number): WebGLRenderbuffer | null { return this.made('renderbuffer', n, () => this.gl.createRenderbuffer()) }
  sampler (n: number): WebGLSampler | null { return this.made('sampler', n, () => this.gl.createSampler()) }
  query (n: number): WebGLQuery | null { return this.made('query', n, () => this.gl.createQuery()) }
  vertexArray (n: number): WebGLVertexArrayObject { return this.made('vertexArray', n, () => this.gl.createVertexArray()) ?? this.defaultVertexArray }
  transformFeedback (n: number): WebGLTransformFeedback | null { return this.made('transformFeedback', n, () => this.gl.createTransformFeedback()) }

  // Shaders and programs are made only by their create calls: a name that is none is an error.
  private have<T extends object> (kind: 'shader' | 'program', n: number): T {
    const object = this.objects[kind].get(n) as T | undefined
    if (object === undefined) {
      this.fail(this.objects[kind === 'shader' ? 'program' : 'shader'].has(n) ? 0x0502 : 0x0501)
      throw new NoObject()
    }
    return object
  }
  shader (n: number): WebGLShader { return this.have('shader', n) }
  program (n: number): WebGLProgram { return this.have('program', n) }
  programOrNull (n: number): WebGLProgram | null { return n === 0 ? null : this.program(n) }
  location (n: number): WebGLUniformLocation | null {
    if (n === -1) return null
    const l = this.group.locations[n]
    if (l === undefined) { this.fail(0x0502); throw new NoObject() }
    return l
  }
}

/** A call on a name that is no object: its error is recorded and the call is not made. */
export class NoObject extends Error {}
