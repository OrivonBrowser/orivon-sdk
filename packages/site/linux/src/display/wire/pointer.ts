// wl_pointer: focus by what lies under the pointer, the implicit grab of a pressed button, and the
// grabs that move and resize windows.
import type { InputEvent } from '../../seams.js'
import { type WlPointerRequests, wlPointerError, wlPointerSend } from './gen/core.js'
import type { Client } from './client.js'
import { type Resource, dataOf } from './object.js'
import type { Server } from './server.js'
import { Surface } from './surface.js'
import type { Framed, Toplevel } from './toplevel.js'
import { TITLE_HEIGHT, type Window } from './windows.js'

type Of<T> = Extract<InputEvent, { type: T }>
/** A renderer may say which edges a grip moves, and that a point of the title is its maximize button. */
type Hit = NonNullable<ReturnType<Server['renderer']['hit']>> & { edges?: number, button?: 'maximize' }

interface Focus { surface: Surface, originX: number, originY: number }
type Grab =
  | { kind: 'move', toplevel: Framed, x: number, y: number }
  | { kind: 'resize', toplevel: Framed, edges: number, x: number, y: number, width: number, height: number }
  | { kind: 'close', toplevel: Framed }

/** DOM button numbers to the kernel's codes; a code is taken as it is. */
const button = (n: number): number => [0x110, 0x112, 0x111, 0x113, 0x114][n] ?? n
const EDGE_CURSOR: Record<number, string> = { 1: 'ns-resize', 2: 'ns-resize', 4: 'ew-resize', 8: 'ew-resize', 5: 'nwse-resize', 6: 'nesw-resize', 9: 'nesw-resize', 10: 'nwse-resize' }

export class Pointer {
  private readonly objects: Resource[] = []
  focus: Focus | undefined
  x = 0
  y = 0
  /** The serial of the newest enter, which a cursor request must name. */
  enterSerial = 0
  readonly buttons = new Set<number>()
  private grab: Grab | undefined
  private inside = false
  private lastTitle = { time: -1000, window: 0 }

  private readonly server: Server
  constructor (server: Server) {
    this.server = server
  }

  add (resource: Resource): void {
    this.objects.push(resource)
    resource.implement<WlPointerRequests>({
      setCursor: (serial, target, hotspotX, hotspotY) => {
        const surface = target === null ? null : dataOf(target, Surface)
        if (this.focus?.surface.resource.client !== resource.client || serial !== this.enterSerial) return
        this.server.cursor.surface(surface, hotspotX, hotspotY, () => resource.error(wlPointerError.role, 'the surface has another role'))
      },
      release: () => {},
    }, this)
    resource.onDestroy(() => { this.objects.splice(this.objects.indexOf(resource), 1) })
    const focus = this.focus
    if (focus !== undefined && focus.surface.resource.client === resource.client) {
      wlPointerSend.enter(resource, this.enterSerial, focus.surface.resource, this.x - focus.originX, this.y - focus.originY)
      wlPointerSend.frame(resource)
    }
  }

  of (surface: Surface): Resource[] { return this.objects.filter(p => p.client === surface.resource.client) }

  private frame (surface: Surface): void {
    for (const pointer of this.of(surface)) wlPointerSend.frame(pointer)
  }

  /** Gives the focus to `next`, or to nothing. */
  enter (next: Focus | undefined): void {
    const before = this.focus
    if (before?.surface === next?.surface) {
      this.focus = next
      return
    }
    this.focus = next
    if (before !== undefined && before.surface.resource.alive) {
      const serial = this.server.serial()
      for (const pointer of this.of(before.surface)) wlPointerSend.leave(pointer, serial, before.surface.resource)
      this.frame(before.surface)
    }
    if (next !== undefined) {
      this.enterSerial = this.server.serial()
      for (const pointer of this.of(next.surface)) wlPointerSend.enter(pointer, this.enterSerial, next.surface.resource, this.x - next.originX, this.y - next.originY)
      this.frame(next.surface)
      this.server.hold.mark(next.surface.resource.client)
    }
    this.server.constraints.focus(next?.surface)
  }

  private under (): { hit: Hit | undefined, surface: Surface | undefined } {
    const hit = this.inside ? this.server.renderer.hit(this.x, this.y) : undefined
    return { hit, surface: hit === undefined ? undefined : this.server.surfaces.get(hit.surface) }
  }

  /** Looks again at what is under the pointer. */
  refresh (): void {
    // While a menu grabs, its program alone has the pointer, on whichever surface it is over, a button held or not.
    const menu = this.server.seat.popups.top?.resource.client
    if ((this.buttons.size > 0 && menu === undefined) || this.grab !== undefined || this.server.data.dragging) return
    const { hit, surface } = this.under()
    if (hit !== undefined && surface !== undefined && hit.part === 'client' && (menu === undefined || menu === surface.resource.client)) {
      this.enter({ surface, originX: this.x - hit.x, originY: this.y - hit.y })
      return
    }
    this.enter(undefined)
    const window = surface === undefined ? undefined : this.server.windows.windowOf(surface)
    this.server.cursor.shell(hit?.part === 'edge' && window !== undefined ? EDGE_CURSOR[hit.edges ?? this.edges(window)] ?? 'default' : 'default')
  }

  private edges (window: Window): number {
    const { width, height } = window.geometry
    const top = window.y - (window.decorated ? TITLE_HEIGHT : 0)
    return (this.y < top + 8 ? 1 : this.y > window.y + height - 8 ? 2 : 0) | (this.x < window.x + 8 ? 4 : this.x > window.x + width - 8 ? 8 : 0)
  }

  /** Where the browser last had the pointer, which a confined one may differ from. */
  private raw: { x: number, y: number } = { x: 0, y: 0 }

  event (event: Of<'pointer'>): void {
    const dx = event.x - this.raw.x, dy = event.y - this.raw.y
    this.raw = { x: event.x, y: event.y }
    const focus = this.focus
    const kept = focus === undefined ? undefined : this.server.constraints.confine(focus.surface, event.x - focus.originX, event.y - focus.originY)
    if (kept !== undefined && event.kind === 'leave') return
    this.x = kept === undefined || focus === undefined ? event.x : kept.x + focus.originX
    this.y = kept === undefined || focus === undefined ? event.y : kept.y + focus.originY
    this.inside = event.kind !== 'leave'
    const time = event.time >>> 0
    if (event.kind === 'move' && this.focus !== undefined) this.server.relative.motion(this.focus.surface, time, dx, dy)
    this.server.cursor.moved()
    if (event.kind === 'down') this.down(event)
    else if (event.kind === 'up' || event.kind === 'cancel') this.up(event)
    else if (this.grab !== undefined) this.drag()
    else if (this.server.data.dragging) this.server.data.dragMotion(time, this.under())
    else if (this.buttons.size === 0 || this.server.seat.popups.top !== undefined) {
      const same = this.focus?.surface
      this.refresh()
      if (event.kind === 'move' && same !== undefined && same === this.focus?.surface) this.motion(time)
    } else this.motion(time)
  }

  private motion (time: number): void {
    const focus = this.focus
    if (focus === undefined || this.server.constraints.locked(focus.surface)) return
    for (const pointer of this.of(focus.surface)) wlPointerSend.motion(pointer, time, this.x - focus.originX, this.y - focus.originY)
    this.frame(focus.surface)
    this.server.hold.mark(focus.surface.resource.client)
  }

  private down (event: Of<'pointer'>): void {
    const code = button(event.button)
    if (this.buttons.size === 0) this.refresh()
    const { hit, surface } = this.under()
    const first = this.buttons.size === 0
    if (first && this.server.dismissOutside(hit?.part === 'client' ? surface : undefined)) return
    this.buttons.add(code)
    const window = surface === undefined ? undefined : this.server.windows.windowOf(surface)
    if (first && window !== undefined) this.server.activateByClick(window)
    const toplevel = window === undefined ? undefined : this.server.toplevelOf(window)
    if (first && hit !== undefined && hit.part !== 'client' && window !== undefined && toplevel !== undefined) {
      if (hit.part === 'close') this.grab = { kind: 'close', toplevel }
      else if (hit.part === 'edge') this.beginResize(toplevel, hit.edges ?? this.edges(window))
      else if (hit.button === 'maximize') toplevel.setState(!toplevel.maximized, toplevel.fullscreen)
      else if (event.time - this.lastTitle.time < 400 && this.lastTitle.window === window.id) toplevel.setState(!toplevel.maximized, toplevel.fullscreen)
      else {
        this.lastTitle = { time: event.time, window: window.id }
        this.grab = { kind: 'move', toplevel, x: this.x - window.x, y: this.y - window.y }
      }
      return
    }
    this.send(code, event.time >>> 0, 1)
  }

  private send (code: number, time: number, state: number): void {
    const focus = this.focus
    if (focus === undefined) return
    const serial = this.server.serial()
    if (state === 1) this.server.pressed(serial, focus.surface.resource.client)
    for (const pointer of this.of(focus.surface)) wlPointerSend.button(pointer, serial, time, code, state)
    this.frame(focus.surface)
    this.server.hold.mark(focus.surface.resource.client)
  }

  private up (event: Of<'pointer'>): void {
    const code = button(event.button)
    if (!this.buttons.delete(code)) return
    const grab = this.grab, cancelled = event.kind === 'cancel'
    if (cancelled) this.server.data.cancelDrag()
    if (grab === undefined && !this.server.data.dragging) this.send(code, event.time >>> 0, 0)
    if (this.buttons.size > 0) return
    this.grab = undefined
    if (this.server.data.dragging) this.server.data.drop()
    if (grab?.kind === 'close' && !cancelled && this.under().hit?.part === 'close') grab.toplevel.close()
    if (grab?.kind === 'resize') grab.toplevel.endResize()
    this.refresh()
  }

  private drag (): void {
    const grab = this.grab
    const window = grab?.toplevel.window
    if (grab === undefined || window === undefined) return
    if (grab.kind === 'move') {
      // The pointer goes on beyond the canvas; enough of the window stays on it to be taken hold of again.
      const { width, height } = this.server.output, keep = Math.min(100, window.geometry.width)
      const x = Math.min(Math.max(this.x - grab.x, keep - window.geometry.width), width - keep)
      this.server.windows.move(window, x, Math.max(window.decorated ? TITLE_HEIGHT : 0, Math.min(this.y - grab.y, height - (window.decorated ? 0 : 40))))
      grab.toplevel.moved?.()
    }
    else if (grab.kind === 'resize') {
      const width = grab.width + (grab.edges & 4 ? grab.x - this.x : grab.edges & 8 ? this.x - grab.x : 0)
      const height = grab.height + (grab.edges & 1 ? grab.y - this.y : grab.edges & 2 ? this.y - grab.y : 0)
      const size = grab.toplevel.clamp(width, height)
      const before = grab.toplevel.resizing
      if (before !== undefined && before.width === size.width && before.height === size.height) return
      grab.toplevel.resizeTo({ ...size, left: (grab.edges & 4) !== 0, top: (grab.edges & 1) !== 0 })
    }
  }

  private beginResize (toplevel: Framed, edges: number): void {
    const window = toplevel.window
    if (window === undefined || toplevel.filling || edges === 0) return
    this.grab = { kind: 'resize', toplevel, edges, x: this.x, y: this.y, ...{ width: window.geometry.width, height: window.geometry.height } }
    toplevel.resizing = { width: window.geometry.width, height: window.geometry.height, left: (edges & 4) !== 0, top: (edges & 1) !== 0 }
    toplevel.configure()
  }

  /** Whether the button that is down was pressed on this client, by the serial it was told: an old press of another moment does not count. */
  holds (serial: number, client: Client): boolean {
    return this.buttons.size > 0 && this.focus?.surface.resource.client === client && this.server.wasPressed(serial, client)
  }

  /** A program's own title bar was pressed: the pointer is taken from it until the button is up. */
  startMove (toplevel: Toplevel, serial: number): void {
    const window = toplevel.window
    if (window === undefined || toplevel.filling || !this.holds(serial, toplevel.resource.client)) return
    this.grab = { kind: 'move', toplevel, x: this.x - window.x, y: this.y - window.y }
    this.enter(undefined)
  }

  startResize (toplevel: Toplevel, serial: number, edges: number): void {
    if (!this.holds(serial, toplevel.resource.client)) return
    this.beginResize(toplevel, edges)
    if (this.grab !== undefined) {
      this.enter(undefined)
      this.server.cursor.shell(EDGE_CURSOR[edges] ?? 'default')
    }
  }

  wheel (event: Of<'wheel'>): void {
    this.x = event.x
    this.y = event.y
    this.inside = true
    if (this.buttons.size === 0) this.refresh()
    const focus = this.focus
    if (focus === undefined) return
    const time = event.time >>> 0
    for (const pointer of this.of(focus.surface)) {
      // 0 is a wheel, 2 a continuous device such as a touchpad.
      wlPointerSend.axisSource(pointer, event.steps ? 0 : 2)
      for (const [axis, amount] of [[0, event.dy], [1, event.dx]] as const) {
        if (amount === 0) continue
        if (event.steps) {
          if (pointer.version >= 8) wlPointerSend.axisValue120(pointer, axis, Math.round(amount * 120))
          else wlPointerSend.axisDiscrete(pointer, axis, Math.round(amount) || Math.sign(amount))
        }
        wlPointerSend.axisRelativeDirection(pointer, axis, 0)
        wlPointerSend.axis(pointer, time, axis, event.steps ? amount * 15 : amount)
      }
      wlPointerSend.frame(pointer)
    }
    this.server.hold.mark(focus.surface.resource.client)
  }

  windowGone (window: Window): void {
    if (this.grab?.toplevel.window === window || this.grab?.toplevel.window === undefined) this.grab = undefined
    if (this.focus !== undefined && this.server.windows.windowOf(this.focus.surface) === undefined) this.enter(undefined)
  }

  surfaceGone (surface: Surface): void {
    if (this.focus?.surface === surface) this.focus = undefined
  }
}
