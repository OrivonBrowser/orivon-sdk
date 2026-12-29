// Contexts, surfaces and frames: what EGL asks, and what a surface's framebuffer 0 stands for.
import { dropTwin } from './calls-buffers.ts'
import { OP } from './gen/ops.ts'
import { IS } from './get-kinds.ts'
import { charge, OUT_OF_MEMORY, release } from './memory.ts'
import { again } from '../again.ts'
import { Ctx, Group, LIMITS, NoContext, type Kind, type Surface } from './group.ts'
import { change, forget } from './state.ts'
import { BadRecord, madeArgs, type Args, type Table } from './wire.ts'

/** Where finished frames are kept for the Wayland server to pick up by their token. */
/** `token` is token_hi * 2^32 + token_lo: the connection's number and the program's frame count. */
export interface Frames {
  set: (token: number, bitmap: ImageBitmap) => void
  /** Set where the program can be held that is ahead of its commits: a promise when `conn` is to wait. */
  room?: (conn: number) => Promise<void> | undefined
  /** `told` hears whether anything the connection `high` draws is seen. */
  watch?: (high: number, told: (quiet: boolean) => void) => () => void
}

export interface Display {
  readonly dead: boolean
  readonly contexts: Map<number, Ctx>
  readonly surfaces: Map<number, Surface>
  readonly images: Map<number, { group: Group, texture: WebGLTexture }>
  current: Ctx | undefined
  readonly frames: Frames
  readonly conn: number
  answer: (word: number) => void
  /** Whether the program asks for errors in a running frame: looking for one waits for the card. */
  readonly asksErrors: boolean
  /** Tells the program of an error at its next glGetError, without it waiting. */
  late: (error: number) => void
  say: (what: string) => void
}

/** A promise holds the ring until the call is done. */
export type Plain = Array<{ words: number, run: (a: Args) => void | Promise<void> } | undefined>

const READ_FRAMEBUFFER = 0x8ca8, DRAW_FRAMEBUFFER = 0x8ca9

/** A framebuffer of the surface's own, for a surface that is not the canvas's drawing buffer. */
function backOf (surface: Surface, group: Group): NonNullable<Surface['back']> {
  const gl = group.gl, old = surface.back
  if (old !== undefined && old.group === group && old.width === surface.width && old.height === surface.height) return old
  if (old !== undefined) dropBack(surface)
  const w = Math.max(1, surface.width), h = Math.max(1, surface.height)
  // Colour and depth, four bytes each.
  if (!charge(group, surface, 'back', w * h * 8)) throw new Error('a surface is past the bound of the card\'s memory')
  const fbo = gl.createFramebuffer(), color = gl.createRenderbuffer(), depth = gl.createRenderbuffer()
  const bound = gl.getParameter(gl.RENDERBUFFER_BINDING) as WebGLRenderbuffer | null
  const draw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbo)
  gl.bindRenderbuffer(gl.RENDERBUFFER, color)
  gl.renderbufferStorage(gl.RENDERBUFFER, group.attributes.alpha ? gl.RGBA8 : gl.RGB8, w, h)
  gl.framebufferRenderbuffer(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color)
  if (group.attributes.depth || group.attributes.stencil) {
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth)
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8, w, h)
    gl.framebufferRenderbuffer(gl.DRAW_FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, depth)
  }
  gl.bindRenderbuffer(gl.RENDERBUFFER, bound)
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, draw)
  surface.back = { fbo, color, depth, width: surface.width, height: surface.height, group }
  return surface.back
}

function dropBack (surface: Surface): void {
  const b = surface.back
  if (b === undefined) return
  release(b.group, surface)
  b.group.gl.deleteFramebuffer(b.fbo); b.group.gl.deleteRenderbuffer(b.color); b.group.gl.deleteRenderbuffer(b.depth)
  delete surface.back
}

/** What framebuffer 0 is for `surface` in its group: the drawing buffer (null) or the surface's own. */
function zero (surface: Surface | undefined, group: Group): WebGLFramebuffer | null {
  if (surface === undefined || surface === group.primary) return null
  return backOf(surface, group).fbo
}

function resizeCanvas (group: Group, width: number, height: number): void {
  const w = Math.max(1, width), h = Math.max(1, height)
  // Two buffers of colour and one of depth.
  if (!charge(group, group.canvas, 'screen', w * h * 12)) {
    group.on?.fail(OUT_OF_MEMORY)
    return
  }
  if (group.canvas.width !== w) group.canvas.width = w
  if (group.canvas.height !== h) group.canvas.height = h
}

/** The drawing buffer stops being any surface's: what is in it of the frame being drawn goes to that surface's own. */
function split (group: Group): void {
  const old = group.primary
  group.split = true
  group.primary = group.primaryBy = undefined
  if (old === undefined) return
  const gl = group.gl, back = backOf(old, group), scissor = gl.isEnabled(gl.SCISSOR_TEST)
  const read = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null
  const draw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null
  gl.disable(gl.SCISSOR_TEST)
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, back.fbo)
  gl.blitFramebuffer(0, 0, old.width, old.height, 0, 0, old.width, old.height, gl.COLOR_BUFFER_BIT, gl.NEAREST)
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, read); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, draw)
  if (scissor) gl.enable(gl.SCISSOR_TEST)
}

/** Framebuffer 0, where the context has it bound, is that of its surfaces now. */
function rebind (c: Ctx): void {
  const gl = c.gl
  for (const [target, surface] of [[DRAW_FRAMEBUFFER, c.draw], [READ_FRAMEBUFFER, c.read]] as const) {
    const bound = c.state.get(OP.glBindFramebuffer * 0x400000 + target)?.words[1] ?? 0
    if (bound === 0) gl.bindFramebuffer(target, zero(surface, c.group))
  }
}

export function eglCalls (t: Table, plain: Plain, display: Display): void {
  const contexts = again()
  const scalar = (op: number, n: number, run: (c: Ctx, a: Args) => void): void => { t[op] = { words: n, run } }
  const set = (op: number, n: number, run: (a: Args) => void | Promise<void>): void => { plain[op] = { words: n, run } }

  scalar(OP.glBindFramebuffer, 2, (c, a) => {
    const target = a.u(0), name = a.u(1)
    const known = target === DRAW_FRAMEBUFFER || target === READ_FRAMEBUFFER || target === c.gl.FRAMEBUFFER
    if (name !== 0 || !known) { c.gl.bindFramebuffer(target, c.framebuffer(name)); return }
    if (target !== READ_FRAMEBUFFER) c.gl.bindFramebuffer(DRAW_FRAMEBUFFER, zero(c.draw, c.group))
    if (target !== DRAW_FRAMEBUFFER) c.gl.bindFramebuffer(READ_FRAMEBUFFER, zero(c.read, c.group))
  })
  // WebGL2 always restarts a strip at the highest index: the switch for it has nothing to do.
  const RESTART = 0x8d69
  scalar(OP.glEnable, 1, (c, a) => { if (a.u(0) !== RESTART) c.gl.enable(a.u(0)) })
  scalar(OP.glDisable, 1, (c, a) => { if (a.u(0) !== RESTART) c.gl.disable(a.u(0)) })

  // Where framebuffer 0 is a surface's own, it still takes no attachments from the program.
  const own = (c: Ctx, target: number): boolean => {
    const bound = c.gl.getParameter(target === READ_FRAMEBUFFER ? c.gl.READ_FRAMEBUFFER_BINDING : c.gl.DRAW_FRAMEBUFFER_BINDING) as unknown
    if (bound === null || (bound !== c.draw?.back?.fbo && bound !== c.read?.back?.fbo)) return false
    c.fail(c.gl.INVALID_OPERATION)
    return true
  }
  scalar(OP.glFramebufferTexture2D, 5, (c, a) => { if (!own(c, a.u(0))) c.gl.framebufferTexture2D(a.u(0), a.u(1), a.u(2), c.texture(a.u(3)), a.i(4)) })
  scalar(OP.glFramebufferRenderbuffer, 4, (c, a) => { if (!own(c, a.u(0))) c.gl.framebufferRenderbuffer(a.u(0), a.u(1), a.u(2), c.renderbuffer(a.u(3))) })
  scalar(OP.glFramebufferTextureLayer, 5, (c, a) => { if (!own(c, a.u(0))) c.gl.framebufferTextureLayer(a.u(0), a.u(1), c.texture(a.u(2)), a.i(3), a.i(4)) })
  scalar(OP.glReadBuffer, 1, (c, a) => {
    const mode = a.u(0), own = c.gl.getParameter(c.gl.READ_FRAMEBUFFER_BINDING) === c.read?.back?.fbo && c.read?.back !== undefined
    c.gl.readBuffer(own && mode === c.gl.BACK ? c.gl.COLOR_ATTACHMENT0 : mode)
  })

  set(OP.CreateContext, 7, a => {
    const id = a.u(0), share = a.u(1), version = a.u(2)
    const shared = share === 0 ? undefined : display.contexts.get(share)?.group
    if (display.contexts.has(id) || display.contexts.size >= LIMITS.contexts) {
      display.say('eglCreateContext: too many contexts, or one that there is already')
      display.answer(0)
      return
    }
    const attributes = { alpha: a.u(3) !== 0, depth: a.u(4) !== 0, stencil: a.u(5) !== 0, samples: a.u(6) }
    const made = (group: Group): void => {
      // The program may have gone while a context was waited for: nothing would ever end this one.
      if (display.dead) { if (group !== shared && group !== joined) group.end(); return }
      display.contexts.set(id, new Ctx(id, group, version))
      group.contexts++
      display.answer(1)
    }
    const refused = (error: unknown): void => {
      display.say(String(error))
      display.answer(0)
    }
    const joined = shared === undefined && Group.full ? Group.join(attributes, [...display.contexts.values()].map(c => c.group)) : undefined
    if (joined !== undefined) {
      const lacks = (['alpha', 'depth', 'stencil', 'samples'] as const).filter(k => joined.attributes[k] < attributes[k])
      display.say(`eglCreateContext: a browser keeps ${LIMITS.groups} WebGL contexts for one program, so a further one shares the objects of an earlier one${lacks.length === 0 ? '' : `, and has no ${lacks.join(', no ')} buffer of its own: tests against it pass`}`)
    }
    try {
      made(shared ?? joined ?? new Group(attributes))
    } catch (error) {
      if (!(error instanceof NoContext)) { refused(error); return }
      let first: NoContext | undefined = error
      return contexts(() => {
        // The first try has been made.
        if (first !== undefined) { first = undefined; return undefined }
        try { return new Group(attributes) } catch (e) { if (e instanceof NoContext) return undefined; throw e }
      }).then(group => { if (group === undefined) refused(error); else made(group) }, refused)
    }
  })
  set(OP.DestroyContext, 1, a => {
    const c = display.contexts.get(a.u(0))
    if (c === undefined) return
    display.contexts.delete(c.id)
    c.group.gl.deleteVertexArray(c.defaultVertexArray)
    if (display.current === c) display.current = undefined
    // Its state stays noted as what is on the WebGL context, for the next one made current to replace.
    if (--c.group.contexts === 0) c.group.end()
  })

  set(OP.SurfaceSize, 4, a => {
    const id = a.u(0), width = Math.min(a.u(1), 16384), height = Math.min(a.u(2), 16384)
    let s = display.surfaces.get(id)
    if (s === undefined) {
      if (display.surfaces.size < LIMITS.surfaces) display.surfaces.set(id, { id, width, height, window: a.u(3) !== 0 })
      return
    }
    if (s.width === width && s.height === height) return
    s.width = width; s.height = height
    const c = display.current
    for (const other of new Set([...display.contexts.values()].map(x => x.group))) if (other.primary === s) resizeCanvas(other, width, height)
    if (c !== undefined && (c.draw === s || c.read === s)) rebind(c)
  })
  set(OP.DestroySurface, 1, a => {
    const s = display.surfaces.get(a.u(0))
    if (s === undefined) return
    display.surfaces.delete(s.id)
    dropBack(s)
    for (const c of display.contexts.values()) if (c.group.primary === s) c.group.primary = undefined
  })

  set(OP.MakeCurrent, 3, a => {
    const c = display.contexts.get(a.u(0))
    display.current = c
    if (c === undefined) return
    const group = c.group, draw = display.surfaces.get(a.u(1)), read = display.surfaces.get(a.u(2))
    const moved = c.draw !== draw || c.read !== read
    c.draw = draw; c.read = read
    if (draw !== undefined) {
      if (draw.drawn !== undefined && draw.drawn !== group && draw.drawn.contexts > 0) display.say('two contexts that do not share objects draw to one surface: each has a picture of its own, for WebGL shares none between them')
      draw.drawn = group
    }
    // The first surface is the drawing buffer itself; a window takes it from a pbuffer, whose picture is then lost.
    if (draw !== undefined && draw.window && group.primary?.window === true && draw !== group.primary && group.primaryBy !== c) split(group)
    if (draw !== undefined && !group.split && (group.primary === undefined || (draw.window && !group.primary.window))) {
      group.primary = draw
      group.primaryBy = c
      dropBack(draw)
      resizeCanvas(group, draw.width, draw.height)
    }
    const before = group.on
    group.on = c
    if (before !== undefined && before !== c) change(before, c, t)
    // Vertex array 0 is this context's own: WebGL's, bound until now, is nobody's.
    if (before !== c) c.gl.bindVertexArray(c.vertexArray(c.state.get(OP.glBindVertexArray * 0x400000)?.words[0] ?? 0))
    if (before !== c || moved) rebind(c)
    if (!c.seen && draw !== undefined) {
      c.seen = true
      const size = Uint32Array.of(0, 0, draw.width, draw.height)
      void t[OP.glViewport]?.run(c, madeArgs(size)); void t[OP.glScissor]?.run(c, madeArgs(size))
    }
  })

  t[OP.Swap] = { words: 2, run: (c, a) => {
    const s = display.surfaces.get(a.u(0)), group = c.group, gl = c.gl
    // The event that says so may still be on its way.
    group.lost ||= gl.isContextLost()
    if (group.lost) display.say('the graphics card was lost, and with it what this program drew with: start it again')
    if (s === undefined || group.lost) { display.answer(0); return }
    if (s !== group.primary) {
      // The first window's picture is in the drawing buffer, which this swap takes: from now on it has one of its own.
      if (group.primary?.window === true) { split(group); rebind(c) }
      // Copied onto the drawing buffer, which is then taken: the one pass a second window costs.
      const back = backOf(s, group), scissor = gl.isEnabled(gl.SCISSOR_TEST)
      const read = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null
      const draw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null
      resizeCanvas(group, s.width, s.height)
      gl.disable(gl.SCISSOR_TEST)
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, back.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null)
      gl.blitFramebuffer(0, 0, s.width, s.height, 0, 0, s.width, s.height, gl.COLOR_BUFFER_BIT, gl.NEAREST)
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, read); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, draw)
      if (scissor) gl.enable(gl.SCISSOR_TEST)
    } else resizeCanvas(group, s.width, s.height)
    // WebGL's drawing buffer is shown bottom row last, so the bitmap is top row first with no pass of its own.
    display.frames.set(display.conn * 2 ** 32 + a.u(1), group.canvas.transferToImageBitmap())
    // Once a frame: the errors of its draws, which the program does not wait for.
    const error = !display.asksErrors ? 0 : c.error !== 0 ? c.error : gl.getError()
    if (error !== 0) { c.error = 0; display.late(error) }
    display.answer(1)
    // The record is done, and the program let go on, once the display has caught up.
    return display.frames.room?.(display.conn)
  } }

  scalar(OP.glBeginQuery, 2, (c, a) => {
    const target = a.u(0), query = c.query(a.u(1)) as WebGLQuery
    c.gl.beginQuery(target, query)
    if (query !== null && c.group.active.size < 8 && !c.group.active.has(target)) { c.group.active.set(target, query); c.group.ended.delete(query) }
  })
  scalar(OP.glEndQuery, 1, (c, a) => {
    c.gl.endQuery(a.u(0))
    const query = c.group.active.get(a.u(0))
    if (query === undefined) return
    c.group.ended.add(query); c.group.active.delete(a.u(0))
    if (c.group.unread.size < 4096) c.group.unread.add(query)
  })

  scalar(OP.FenceCreate, 1, (c, a) => {
    const sync = c.gl.fenceSync(c.gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    if (sync !== null) c.group.keep('sync', a.u(0), sync)
  })

  const DELETE: Record<number, [Kind, (gl: WebGL2RenderingContext, o: never) => object | undefined | void, number[]]> = {
    [IS.BUFFER]: ['buffer', (gl, o) => { const twin = dropTwin(gl, o); gl.deleteBuffer(o); return twin }, [OP.glBindBuffer, OP.glBindBufferBase, OP.glBindBufferRange]],
    [IS.TEXTURE]: ['texture', (gl, o) => { gl.deleteTexture(o) }, [OP.glBindTexture]],
    [IS.FRAMEBUFFER]: ['framebuffer', (gl, o) => { gl.deleteFramebuffer(o) }, [OP.glBindFramebuffer]],
    [IS.RENDERBUFFER]: ['renderbuffer', (gl, o) => { gl.deleteRenderbuffer(o) }, [OP.glBindRenderbuffer]],
    [IS.SAMPLER]: ['sampler', (gl, o) => { gl.deleteSampler(o) }, [OP.glBindSampler]],
    [IS.QUERY]: ['query', (gl, o) => { gl.deleteQuery(o) }, []],
    [IS.VERTEX_ARRAY]: ['vertexArray', (gl, o) => { gl.deleteVertexArray(o) }, [OP.glBindVertexArray]],
    [IS.TRANSFORM_FEEDBACK]: ['transformFeedback', (gl, o) => { gl.deleteTransformFeedback(o) }, [OP.glBindTransformFeedback]],
    [IS.SYNC]: ['sync', (gl, o) => { gl.deleteSync(o) }, []],
  }
  // A texture an EGLImage was made of goes with the last name or image of it.
  const shared = new WeakSet<object>()
  const held = (group: Group, texture: object): boolean =>
    shared.has(texture) && ([...group.objects.texture.values()].includes(texture) || [...display.images.values()].some(i => i.texture === texture))
  scalar(OP.DeleteNamed, 3, (c, a) => {
    const entry = DELETE[a.u(0)]
    if (entry === undefined) return
    const given = a.bytes(1)
    if (given.length > 4096) throw new BadRecord('more than 1024 names in one record')
    const [kind, remove, ops] = entry, bytes = given.slice()
    const names = new Uint32Array(bytes.buffer, 0, bytes.length >>> 2)
    const mine = [...display.contexts.values()].filter(x => x.group === c.group)
    for (const name of names) {
      const object = c.group.objects[kind].get(name)
      if (object === undefined) continue
      c.group.objects[kind].delete(name)
      if (!held(c.group, object)) {
        // A buffer's second copy holds a share of the card's memory of its own once it has been made longer.
        const twin = remove(c.gl, object as never)
        release(c.group, object)
        if (twin !== undefined) release(c.group, twin)
      }
      forget(mine, ops, name)
      // Framebuffer 0 takes the place of a deleted one that was bound.
      if (kind === 'framebuffer') rebind(c)
    }
  })

  set(OP.ImageCreate, 3, a => {
    const c = display.contexts.get(a.u(1)), texture = c?.group.objects.texture.get(a.u(2)) as WebGLTexture | undefined
    if (c === undefined || texture === undefined) { display.say('eglCreateImage: that context has no such texture'); return }
    shared.add(texture)
    display.images.set(a.u(0), { group: c.group, texture })
  })
  set(OP.ImageDestroy, 1, a => {
    const image = display.images.get(a.u(0))
    display.images.delete(a.u(0))
    if (image !== undefined && !held(image.group, image.texture)) { image.group.gl.deleteTexture(image.texture); release(image.group, image.texture) }
  })
  scalar(OP.ImageTarget, 2, (c, a) => {
    const image = display.images.get(a.u(1)), target = a.u(0)
    if (image === undefined) { c.fail(c.gl.INVALID_VALUE); return }
    if (image.group !== c.group) { display.say('an EGLImage is shown only by contexts that share with the one it came from'); c.fail(c.gl.INVALID_OPERATION); return }
    // The bound name is the image's texture from now on.
    const name = c.group.name(c.gl.getParameter(c.gl.TEXTURE_BINDING_2D))
    if (name === 0) { c.fail(c.gl.INVALID_OPERATION); return }
    const before = c.group.objects.texture.get(name) as WebGLTexture
    c.group.objects.texture.set(name, image.texture)
    c.gl.bindTexture(target, image.texture)
    if (!held(c.group, before)) { c.gl.deleteTexture(before); release(c.group, before) }
  })
}
