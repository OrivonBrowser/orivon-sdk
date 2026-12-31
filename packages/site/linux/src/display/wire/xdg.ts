// xdg_wm_base and xdg_surface: configure and ack in order, then what the surface becomes.
import { type XdgSurfaceRequests, type XdgWmBaseRequests, xdgSurfaceError, xdgSurfaceSend, xdgWmBaseError, xdgWmBaseSend } from './gen/shell.js'
import { type Resource, dataOf } from './object.js'
import { Popup } from './popup.js'
import { Positioner } from './positioner.js'
import type { Server } from './server.js'
import { type Pending, Surface } from './surface.js'
import { Toplevel } from './toplevel.js'
import type { Window } from './windows.js'

export class XdgSurface {
  child: Toplevel | Popup | undefined
  window: Window | undefined
  private serials: number[] = []
  /** The newest serial no longer kept: a program that is behind may still acknowledge it and those before. */
  private forgotten = 0
  private acked = false
  private initial = false
  geometry: { x: number, y: number, width: number, height: number } | undefined
  /** The window's size at its last commit: a program that sets no geometry has a new size before this one is looked at. */
  private last = { width: 0, height: 0 }
  private nextGeometry: XdgSurface['geometry']

  readonly server: Server
  readonly resource: Resource
  readonly surface: Surface
  private readonly base: Resource
  constructor (server: Server, resource: Resource, surface: Surface, base: Resource) {
    this.server = server
    this.resource = resource
    this.surface = surface
    this.base = base
    surface.xdg = this
    resource.implement<XdgSurfaceRequests>({
      destroy: () => {
        if (this.child !== undefined) throw resource.error(xdgSurfaceError.defunctRoleObject, 'the role object is still there')
      },
      getToplevel: id => { this.take(id, () => new Toplevel(this, id)) },
      getPopup: (id, parent, positioner) => {
        const rules = dataOf(positioner, Positioner).complete()
        if (rules === undefined) throw base.error(xdgWmBaseError.invalidPositioner, 'the positioner is not complete')
        if (parent === null) throw base.error(xdgWmBaseError.invalidPopupParent, 'a popup needs a parent')
        const over = dataOf(parent, XdgSurface)
        this.take(id, () => new Popup(this, id, over, rules))
      },
      setWindowGeometry: (x, y, width, height) => {
        if (this.child === undefined) throw resource.error(xdgSurfaceError.notConstructed, 'no role yet')
        if (width <= 0 || height <= 0) throw resource.error(xdgSurfaceError.invalidSize, `a geometry of ${width}x${height}`)
        this.nextGeometry = { x, y, width, height }
      },
      ackConfigure: serial => {
        if (this.child === undefined) throw resource.error(xdgSurfaceError.notConstructed, 'no role yet')
        const at = this.serials.indexOf(serial)
        if (at < 0 && serial > this.forgotten) throw resource.error(xdgSurfaceError.invalidSerial, `serial ${serial} was never sent`)
        if (at < 0) return
        this.serials.splice(0, at + 1)
        this.acked = true
        if (this.child instanceof Toplevel) this.child.acknowledged(serial)
      },
    }, this)
    resource.onDestroy(() => { this.unmap(); surface.xdg = undefined })
  }

  ping (serial: number): void { xdgWmBaseSend.ping(this.base, serial) }

  private take (id: Resource, make: () => Toplevel | Popup): void {
    if (this.child !== undefined) throw this.resource.error(xdgSurfaceError.alreadyConstructed, 'it has a role object')
    const name = id.iface.name
    const role = {
      name,
      check: (pending: Pending) => {
        if (pending.attached && pending.buffer !== null && !this.acked) {
          throw this.resource.error(xdgSurfaceError.unconfiguredBuffer, 'a buffer before the first configure was acknowledged')
        }
      },
      committed: () => { this.committed() },
    }
    this.surface.setRole(name, role, () => this.base.error(xdgWmBaseError.role, 'the surface has another role'))
    this.child = make()
  }

  /** The role object is destroyed: the surface loses its window. */
  childGone (): void {
    this.unmap()
    this.child = undefined
    this.surface.role = undefined
  }

  /** Ends a configure sequence. */
  configure (): number {
    const serial = this.server.serial()
    this.serials.push(serial)
    if (this.serials.length > 64) this.forgotten = this.serials.shift() ?? 0
    xdgSurfaceSend.configure(this.resource, serial)
    return serial
  }

  get configured (): boolean { return this.initial }

  private committed (): void {
    const child = this.child
    if (child === undefined) return
    if (this.nextGeometry !== undefined) this.geometry = this.nextGeometry
    if (this.surface.buffer === null) {
      if (this.window !== undefined) this.unmap()
      else if (!this.initial) {
        this.initial = true
        child.firstConfigure()
      }
      return
    }
    if (this.window === undefined) {
      this.window = child.map()
      if (this.window === undefined) return
      if (this.geometry !== undefined) this.window.set = this.geometry
      this.server.windows.add(this.window)
      this.surface.shown()
      child.mapped(this.window)
      this.last = this.window.geometry
    } else {
      const before = this.last
      if (this.geometry !== undefined) this.window.set = this.geometry
      child.updated(this.window, before)
      this.last = this.window.geometry
      this.server.windows.changed()
    }
  }

  private unmap (): void {
    const window = this.window
    this.window = undefined
    this.initial = false
    this.acked = false
    this.forgotten = this.serials.at(-1) ?? this.forgotten
    this.serials = []
    if (window === undefined) return
    this.child?.unmapped(window)
    this.server.windows.remove(window)
    this.server.seat.windowGone(window)
  }
}

export function wmBase (server: Server, resource: Resource): void {
  resource.implement<XdgWmBaseRequests>({
    destroy: () => {},
    createPositioner: id => { new Positioner(id) },
    getXdgSurface: (id, target) => {
      const surface = dataOf(target, Surface)
      // One xdg_surface for a surface: a second one would take its place under the first one's role.
      if (surface.xdg !== undefined || (surface.role !== undefined && !surface.role.name.startsWith('xdg_'))) throw resource.error(xdgWmBaseError.role, 'the surface has a role')
      if (surface.buffer !== null) throw resource.error(xdgWmBaseError.invalidSurfaceState, 'the surface has a buffer already')
      new XdgSurface(server, id, surface, resource)
    },
    pong: serial => { server.hold.pong(serial); server.textHold.pong(serial) },
  })
}
