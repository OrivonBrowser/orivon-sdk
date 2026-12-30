// Pointer lock and relative motion for games, gestures that a page never reports, and named cursors.
import {
  type WpCursorShapeDeviceV1Requests, type WpCursorShapeManagerV1Requests, type ZwpConfinedPointerV1Requests,
  type ZwpLockedPointerV1Requests, type ZwpPointerConstraintsV1Requests, type ZwpPointerGestureHoldV1Requests,
  type ZwpPointerGesturesV1Requests, type ZwpRelativePointerManagerV1Requests, type ZwpRelativePointerV1Requests,
  wpCursorShapeDeviceV1Error, zwpConfinedPointerV1Send, zwpLockedPointerV1Send, zwpPointerConstraintsV1Error, zwpRelativePointerV1Send,
} from './gen/input.js'
import { type Resource, dataOf } from './object.js'
import { Region } from './region.js'
import type { Rect } from '../../seams.js'
import type { Server } from './server.js'
import { Surface } from './surface.js'

/** `armed`: may start when the pointer is where it may be. A lock the browser took away waits for the next press. */
interface Constraint { resource: Resource, surface: Surface, lock: boolean, oneshot: boolean, active: boolean, done: boolean, armed: boolean, region: Rect[] | undefined }

const within = (v: number, from: number, length: number): number => Math.min(Math.max(v, from), from + Math.max(0, length - 1))

export class Constraints {
  private readonly all: Constraint[] = []

  private readonly server: Server
  constructor (server: Server) {
    this.server = server
  }

  locked (surface: Surface): boolean { return this.all.some(c => c.lock && c.active && c.surface === surface) }

  /** The nearest place to (x, y) where the confined `surface` may have the pointer, in its coordinates; undefined where it is not confined. */
  confine (surface: Surface, x: number, y: number): { x: number, y: number } | undefined {
    const found = this.all.find(c => !c.lock && c.active && c.surface === surface)
    if (found === undefined) return undefined
    const all = { x: 0, y: 0, ...surface.size }
    let best: { x: number, y: number } | undefined
    for (const rect of found.region ?? [all]) {
      const left = Math.max(rect.x, 0), top = Math.max(rect.y, 0)
      const at = { x: within(x, left, Math.min(rect.x + rect.width, all.width) - left), y: within(y, top, Math.min(rect.y + rect.height, all.height) - top) }
      if (best === undefined || Math.hypot(at.x - x, at.y - y) < Math.hypot(best.x - x, best.y - y)) best = at
    }
    return best ?? { x: within(x, 0, all.width), y: within(y, 0, all.height) }
  }

  /** Whether the pointer is on the constraint's surface, inside its region. */
  private inside (constraint: Constraint): boolean {
    const pointer = this.server.seat.pointer, focus = pointer.focus
    if (focus === undefined || focus.surface !== constraint.surface) return false
    const x = pointer.x - focus.originX, y = pointer.y - focus.originY
    return constraint.region?.some(r => x >= r.x && y >= r.y && x < r.x + r.width && y < r.y + r.height) ?? true
  }

  private try (constraint: Constraint): void {
    if (!constraint.active && !constraint.done && constraint.armed && this.inside(constraint)) this.start(constraint)
  }

  /** The pointer's focus moved to `surface`, or left the page. */
  focus (surface: Surface | undefined): void {
    for (const constraint of this.all) {
      if (constraint.active && constraint.surface !== surface) this.stop(constraint)
      else if (constraint.surface === surface) {
        constraint.armed = true
        this.try(constraint)
      }
    }
  }

  /** The pointer moved: it may now be where a waiting constraint asks. */
  moved (): void {
    for (const constraint of this.all) this.try(constraint)
  }

  /** The browser no longer holds the pointer: the lock ends, and a persistent one starts again at the next press. */
  lost (): void {
    for (const constraint of this.all) {
      if (!constraint.lock || !constraint.active) continue
      constraint.armed = false
      this.stop(constraint)
    }
  }

  /** A surface was destroyed under its constraint, which stays but never starts again. */
  surfaceGone (surface: Surface): void {
    for (const constraint of this.all) {
      if (constraint.surface !== surface) continue
      if (constraint.active) this.stop(constraint)
      constraint.done = true
    }
  }

  press (surface: Surface): void {
    for (const constraint of this.all) {
      if (constraint.surface !== surface) continue
      constraint.armed = true
      this.try(constraint)
    }
  }

  private start (constraint: Constraint): void {
    constraint.active = true
    if (!constraint.lock) { zwpConfinedPointerV1Send.confined(constraint.resource); return }
    zwpLockedPointerV1Send.locked(constraint.resource)
    this.server.shell.pointerLock?.(true)
  }

  private stop (constraint: Constraint): void {
    constraint.active = false
    constraint.done = constraint.oneshot
    if (!constraint.resource.alive) return
    if (!constraint.lock) { zwpConfinedPointerV1Send.unconfined(constraint.resource); return }
    this.server.seat.pointer.unlocked()
    zwpLockedPointerV1Send.unlocked(constraint.resource)
    this.server.shell.pointerLock?.(false)
  }

  private add (manager: Resource, id: Resource, target: Resource, lifetime: number, lock: boolean, region: Resource | null): Constraint {
    const surface = dataOf(target, Surface)
    if (this.all.some(c => c.surface === surface)) throw manager.error(zwpPointerConstraintsV1Error.alreadyConstrained, 'the surface is constrained')
    const constraint: Constraint = { resource: id, surface, lock, oneshot: lifetime === 1, active: false, done: false, armed: true, region: region === null ? undefined : dataOf(region, Region).rects() }
    this.all.push(constraint)
    id.onDestroy(() => {
      if (constraint.active && lock) {
        this.server.seat.pointer.unlocked()
        this.server.shell.pointerLock?.(false)
      }
      this.all.splice(this.all.indexOf(constraint), 1)
    })
    this.try(constraint)
    return constraint
  }

  manager (resource: Resource): void {
    resource.implement<ZwpPointerConstraintsV1Requests>({
      destroy: () => {},
      lockPointer: (id, surface, _pointer, region, lifetime) => {
        const constraint = this.add(resource, id, surface, lifetime, true, region)
        id.implement<ZwpLockedPointerV1Requests>({ destroy: () => {}, setCursorPositionHint: () => {}, setRegion: next => { constraint.region = next === null ? undefined : dataOf(next, Region).rects() } })
      },
      // A page cannot hold the person's pointer without locking it, so what is kept inside is what the program sees: the
      // pointer stays at the edge it left by.
      confinePointer: (id, surface, _pointer, region, lifetime) => {
        const constraint = this.add(resource, id, surface, lifetime, false, region)
        id.implement<ZwpConfinedPointerV1Requests>({ destroy: () => {}, setRegion: next => { constraint.region = next === null ? undefined : dataOf(next, Region).rects() } })
      },
    })
  }
}

export class Relative {
  private readonly objects: Resource[] = []

  /** Whether the surface's program was told: a wl_pointer.frame has to follow. */
  motion (surface: Surface, time: number, dx: number, dy: number): boolean {
    const micros = time * 1000
    const told = this.objects.filter(r => r.client === surface.resource.client)
    for (const resource of told) zwpRelativePointerV1Send.relativeMotion(resource, Math.floor(micros / 2 ** 32), micros >>> 0, dx, dy, dx, dy)
    return told.length > 0
  }

  manager (resource: Resource): void {
    resource.implement<ZwpRelativePointerManagerV1Requests>({
      destroy: () => {},
      getRelativePointer: id => {
        id.implement<ZwpRelativePointerV1Requests>({ destroy: () => {} })
        this.objects.push(id)
        id.onDestroy(() => { this.objects.splice(this.objects.indexOf(id), 1) })
      },
    })
  }
}

export function gestures (resource: Resource): void {
  const quiet = (id: Resource): void => { id.implement<ZwpPointerGestureHoldV1Requests>({ destroy: () => {} }) }
  resource.implement<ZwpPointerGesturesV1Requests>({ getSwipeGesture: quiet, getPinchGesture: quiet, getHoldGesture: quiet, release: () => {} })
}

/** wp_cursor_shape_device_v1.shape, from 1. The names are CSS's with an underscore. */
const SHAPES = ['default', 'context-menu', 'help', 'pointer', 'progress', 'wait', 'cell', 'crosshair', 'text', 'vertical-text', 'alias', 'copy', 'move',
  'no-drop', 'not-allowed', 'grab', 'grabbing', 'e-resize', 'n-resize', 'ne-resize', 'nw-resize', 's-resize', 'se-resize', 'sw-resize', 'w-resize',
  'ew-resize', 'ns-resize', 'nesw-resize', 'nwse-resize', 'col-resize', 'row-resize', 'all-scroll', 'zoom-in', 'zoom-out', 'copy', 'move']

export function cursorShape (server: Server, resource: Resource): void {
  const device = (id: Resource): void => {
    id.implement<WpCursorShapeDeviceV1Requests>({
      destroy: () => {},
      setShape: (serial, shape) => {
        const css = SHAPES[shape - 1]
        if (css === undefined) throw id.error(wpCursorShapeDeviceV1Error.invalidShape, `shape ${shape}`)
        const pointer = server.seat.pointer
        if (pointer.focus?.surface.resource.client === id.client && serial === pointer.enterSerial) server.cursor.shell(css)
      },
    })
  }
  resource.implement<WpCursorShapeManagerV1Requests>({ destroy: () => {}, getPointer: device, getTabletToolV2: device })
}
