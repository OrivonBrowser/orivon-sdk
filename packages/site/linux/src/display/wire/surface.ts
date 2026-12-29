// wl_surface: double buffered state, commit, and what the renderer is told of it.
import type { Content, Rect } from '../../seams.js'
import { bufferDamage, collect, contentSize } from './damage.js'
import { type WlSurfaceRequests, wlCallbackSend, wlSurfaceError, wlSurfaceSend } from './gen/core.js'
import { wpPresentationFeedbackSend } from './gen/surface.js'
import { ProtocolError, type Resource, dataOf } from './object.js'
import { Region } from './region.js'
import type { Server } from './server.js'
import { Buffer } from './shm.js'
import type { Subsurface } from './subsurface.js'
import type { Toplevel } from './toplevel.js'
import type { XdgSurface } from './xdg.js'
import { checkViewport } from './viewport.js'

export interface Size { width: number, height: number }

export interface Pending {
  attached: boolean
  buffer: Buffer | null
  damage: Rect[]        // surface units
  bufferDamage: Rect[]  // buffer pixels
  frames: Resource[]
  feedbacks: Resource[]
  opaque?: Rect[]
  input?: Rect[] | null
  scale?: number
  transform?: number
  source?: Rect | null
  destination?: Size | null
  offset: { x: number, y: number }
}

export const emptyPending = (): Pending => ({ attached: false, buffer: null, damage: [], bufferDamage: [], frames: [], feedbacks: [], offset: { x: 0, y: 0 } })

/** Folds `later` into `into`, as two commits of a synchronized subsurface are one. */
export function merge (into: Pending, later: Pending): Pending {
  const out: Pending = { ...into, ...later }
  if (!later.attached) { out.attached = into.attached; out.buffer = into.buffer }
  else if (into.attached && into.buffer !== later.buffer && into.buffer !== null) into.buffer.release()
  // A child that commits while its parent never does adds to this without end.
  out.damage = [...into.damage]
  out.bufferDamage = [...into.bufferDamage]
  for (const rect of later.damage) collect(out.damage, rect)
  for (const rect of later.bufferDamage) collect(out.bufferDamage, rect)
  out.frames = [...into.frames, ...later.frames]
  out.feedbacks = [...into.feedbacks, ...later.feedbacks]
  out.offset = { x: into.offset.x + later.offset.x, y: into.offset.y + later.offset.y }
  return out
}

/** What a surface is for. It is set once and never changes its name. */
export interface Role {
  readonly name: string
  /** Before the state is applied: where a role refuses it. */
  check?: (pending: Pending) => void
  /** After the state is applied. */
  committed: (pending: Pending) => void
}

export class Surface {
  readonly id: number
  pending = emptyPending()
  role: Role | undefined
  private roleName: string | undefined
  buffer: Buffer | null = null
  /** The graphics connection whose frames it shows. */
  drawnBy: number | undefined
  /** Pixels of `buffer`, as counted against the program. */
  private shows = 0
  scale = 1
  transform = 0
  source: Rect | null = null
  destination: Size | null = null
  opaque: Rect[] = []
  input: Rect[] | null = null
  size: Size = { width: 0, height: 0 }
  sub: Subsurface | undefined
  toplevel: Toplevel | undefined
  xdg: XdgSurface | undefined
  viewport: Resource | undefined
  /** The decoration mode a program asked for before it had a toplevel. */
  serverDecorated = false
  below: Subsurface[] = []
  above: Subsurface[] = []
  frames: Resource[] = []
  feedbacks: Resource[] = []
  /** The window units per buffer pixel the program was last told to draw for. */
  preferredScale = 0
  private entered: Resource[] = []
  private readonly destroyed: (() => void)[] = []

  readonly server: Server
  readonly resource: Resource
  constructor (server: Server, resource: Resource) {
    this.server = server
    this.resource = resource
    this.id = server.nextSurface++
    server.surfaces.set(this.id, this)
    resource.implement<WlSurfaceRequests>({
      destroy: () => {
        if (this.roleName?.startsWith('xdg_') === true && this.role !== undefined && server.windows.windowOf(this) !== undefined) {
          throw resource.error(wlSurfaceError.defunctRoleObject ?? 0, 'the surface is destroyed before its role')
        }
      },
      attach: (buffer, x, y) => {
        if (resource.version >= 5 && (x !== 0 || y !== 0)) throw resource.error(wlSurfaceError.invalidOffset, 'attach takes no offset; use offset')
        this.pending.attached = true
        this.pending.buffer = buffer === null ? null : dataOf(buffer, Buffer)
        if (resource.version < 5) this.pending.offset = { x, y }
        this.pending.buffer?.load()
      },
      damage: (x, y, width, height) => { collect(this.pending.damage, { x, y, width, height }) },
      damageBuffer: (x, y, width, height) => { collect(this.pending.bufferDamage, { x, y, width, height }) },
      frame: callback => {
        callback.implement({})
        this.pending.frames.push(callback)
        if (this.pending.frames.length > 64) throw resource.error(0, 'too many frame callbacks')
      },
      setOpaqueRegion: region => { this.pending.opaque = region === null ? [] : dataOf(region, Region).rects() },
      setInputRegion: region => { this.pending.input = region === null ? null : dataOf(region, Region).rects() },
      setBufferScale: scale => {
        if (scale < 1 || scale > 16) throw resource.error(wlSurfaceError.invalidScale, `buffer scale ${scale}`)
        this.pending.scale = scale
      },
      setBufferTransform: transform => {
        if (transform < 0 || transform > 7) throw resource.error(wlSurfaceError.invalidTransform, `buffer transform ${transform}`)
        this.pending.transform = transform
      },
      offset: (x, y) => { this.pending.offset = { x, y } },
      commit: () => { this.commit() },
    }, this)
    resource.onDestroy(() => { this.destroy() })
  }

  onDestroy (run: () => void): void { this.destroyed.push(run) }

  /** Whether the surface was ever given this role. */
  is (name: string): boolean { return this.roleName === name }

  setRole (name: string, role: Role, error: () => Error): void {
    if (this.role !== undefined || (this.roleName !== undefined && this.roleName !== name)) throw error()
    this.roleName = name
    this.role = role
  }

  get mapped (): boolean { return this.buffer !== null && (this.sub === undefined || this.sub.parent.mapped) }

  private commit (): void {
    const pending = this.pending
    this.pending = emptyPending()
    this.role?.check?.(pending)
    if (this.sub?.synchronized() === true) {
      this.sub.cached = this.sub.cached === undefined ? pending : merge(this.sub.cached, pending)
      return
    }
    const cached = this.sub?.cached
    if (this.sub !== undefined) this.sub.cached = undefined
    this.apply(cached === undefined ? pending : merge(cached, pending))
  }

  apply (state: Pending): void {
    let uploading: Buffer | null = null
    if (state.attached) {
      const old = this.buffer
      if (state.buffer !== old) {
        this.count(state.buffer === null ? 0 : state.buffer.width * state.buffer.height)
        this.buffer = state.buffer
        state.buffer?.busy()
        old?.unused(this.server.unseen.is(this.id) ? (release) => { this.server.unseen.later(this.id, release) } : undefined)
        this.drawnBy = state.buffer?.drawnBy
      }
      uploading = state.buffer
    }
    this.scale = state.scale ?? this.scale
    this.transform = state.transform ?? this.transform
    if (state.source !== undefined) this.source = state.source
    if (state.destination !== undefined) this.destination = state.destination
    if (state.opaque !== undefined) this.opaque = state.opaque
    if (state.input !== undefined) this.input = state.input
    checkViewport(this)
    const before = this.size
    this.size = this.buffer === null ? { width: 0, height: 0 } : contentSize(this.buffer, this)
    const resized = before.width !== this.size.width || before.height !== this.size.height
    this.frames.push(...state.frames)
    for (const old of this.feedbacks.splice(0)) wpPresentationFeedbackSend.discarded(old)
    this.feedbacks.push(...state.feedbacks)
    this.role?.committed(state)
    this.applyChildren()
    this.publish(resized ? [this.whole()] : this.damageOf(state), uploading)
  }

  private applyChildren (): void {
    for (const sub of [...this.below, ...this.above]) sub.position = sub.pendingPosition
    for (const sub of [...this.below, ...this.above]) {
      const cached = sub.cached
      if (cached !== undefined && sub.synchronized()) {
        sub.cached = undefined
        sub.surface.apply(cached)
      }
    }
  }

  private count (pixels: number): void {
    if (!this.resource.client.budget.show(this.shows, pixels)) throw new ProtocolError(1, 2, 'the surfaces show more pixels than the display holds')
    this.shows = pixels
  }

  private whole (): Rect { return { x: 0, y: 0, width: this.buffer?.width ?? 0, height: this.buffer?.height ?? 0 } }

  private damageOf (state: Pending): Rect[] {
    if (this.buffer === null) return []
    return bufferDamage(state.damage, state.bufferDamage, this.buffer, this)
  }

  /** Tells the renderer what the surface is now. `uploading` is released once it was read. */
  publish (damage: Rect[], uploading: Buffer | null = null): void {
    const content: Content | undefined = this.buffer?.content()
    const state = {
      id: this.id, content, damage, scale: this.scale, transform: this.transform, size: this.size,
      input: this.input ?? undefined, opaque: this.opaque,
      below: this.below.filter(s => s.surface.buffer !== null).map(s => ({ surface: s.surface.id, ...s.position })),
      above: this.above.filter(s => s.surface.buffer !== null).map(s => ({ surface: s.surface.id, ...s.position })),
    }
    const held = uploading
    held?.uploadStarted()
    this.server.renderer.surface(this.source === null ? state : { ...state, source: this.source }, () => { held?.uploaded() })
    if (held !== null && this.server.unseen.is(this.id)) this.server.unseen.committedTo(this.id)
    if (this.drawnBy !== undefined) this.server.unseen.tell(this.drawnBy)
  }

  /** wl_surface.enter and the preferred scale, when the surface is first shown. */
  shown (): void {
    const outputs = this.server.output.resourcesOf(this.resource.client).filter(o => !this.entered.includes(o))
    for (const output of outputs) wlSurfaceSend.enter(this.resource, output)
    this.entered.push(...outputs)
    const scale = this.server.output.scale
    if (scale !== this.preferredScale) {
      this.preferredScale = scale
      wlSurfaceSend.preferredBufferScale(this.resource, Math.ceil(scale))
      wlSurfaceSend.preferredBufferTransform(this.resource, 0)
    }
    this.server.fractional.tell(this)
  }

  /** A frame was drawn with this surface in it. */
  frame (time: number): void {
    for (const callback of this.frames.splice(0)) wlCallbackSend.done(callback, time >>> 0)
    for (const feedback of this.feedbacks.splice(0)) this.server.output.presented(feedback, time)
  }

  private destroy (): void {
    for (const run of this.destroyed.splice(0)) run()
    this.buffer?.unused()
    this.buffer = null
    this.count(0)
    this.sub?.orphan()
    for (const sub of [...this.below, ...this.above]) sub.orphan()
    for (const callback of this.frames.splice(0)) callback.destroy()
    this.server.surfaces.delete(this.id)
    this.server.seat.surfaceGone(this)
    const window = this.server.windows.windowOf(this)
    if (window !== undefined && window.surface === this) {
      this.server.windows.remove(window)
      this.server.seat.windowGone(window)
    }
    this.server.renderer.drop(this.id)
    this.server.windows.changed()
  }
}

