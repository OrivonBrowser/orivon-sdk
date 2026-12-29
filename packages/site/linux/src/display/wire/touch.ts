// wl_touch: each finger stays with the surface it went down on.
import type { InputEvent } from '../../seams.js'
import { type WlTouchRequests, wlTouchSend } from './gen/core.js'
import type { Resource } from './object.js'
import type { Server } from './server.js'
import type { Surface } from './surface.js'
import { TouchPointer } from './touch-pointer.js'

/** `slot` is the id the program is told: small and used again, as on Linux, where the browser's only grows. */
interface Finger { slot: number, surface: Surface, originX: number, originY: number, serial: number, dragging?: boolean }

export class Touch {
  private readonly objects: Resource[] = []
  private readonly fingers = new Map<number, Finger>()

  private readonly emulated: TouchPointer

  private readonly server: Server
  constructor (server: Server) {
    this.server = server
    this.emulated = new TouchPointer(server)
  }

  /** The finger a drag may start from: the one whose press has this serial. */
  finger (serial: number): number | undefined {
    for (const [id, finger] of this.fingers) if (finger.serial === serial) return id
    return undefined
  }

  /** A drag took this finger: its program's touch sequence ends, and the finger moves the drag. */
  drag (id: number): void {
    const finger = this.fingers.get(id)
    if (finger === undefined) return
    finger.dragging = true
    this.cancel(finger)
  }

  /** wl_touch.cancel ends every point of its program, not one. */
  private cancel (finger: Finger): void {
    for (const touch of this.of(finger)) wlTouchSend.cancel(touch)
    for (const [id, other] of this.fingers) if (other !== finger && other.dragging !== true && other.surface.resource.client === finger.surface.resource.client) this.fingers.delete(id)
  }

  private free (): number {
    const taken = new Set(Array.from(this.fingers.values(), f => f.slot))
    let slot = 0
    while (taken.has(slot)) slot++
    return slot
  }

  add (resource: Resource): void {
    this.objects.push(resource)
    resource.implement<WlTouchRequests>({ release: () => {} }, this)
    resource.onDestroy(() => { this.objects.splice(this.objects.indexOf(resource), 1) })
  }

  private of (finger: Finger): Resource[] { return this.objects.filter(t => t.client === finger.surface.resource.client) }

  private under (x: number, y: number): { hit: ReturnType<Server['renderer']['hit']>, surface: Surface | undefined } {
    const hit = this.server.renderer.hit(x, y)
    return { hit, surface: hit === undefined ? undefined : this.server.surfaces.get(hit.surface) }
  }

  event (event: Extract<InputEvent, { type: 'touch' }>): void {
    if (this.emulated.has(event.id) || (event.kind === 'down' && this.emulated.busy)) { this.emulated.event(event); return }
    if (event.kind === 'down') {
      const { hit, surface } = this.under(event.x, event.y)
      // The title bar and the edges are the shell's; a program with no wl_touch knows only the pointer.
      if (hit !== undefined && surface !== undefined && this.fingers.size === 0 && (hit.part !== 'client' || !this.objects.some(t => t.client === surface.resource.client))) {
        this.emulated.event(event)
        return
      }
      this.server.dismissOutside(surface)
      if (hit === undefined || surface === undefined || hit.part !== 'client' || this.fingers.size >= 32) return
      const serial = this.server.serial()
      const finger = { slot: this.free(), surface, originX: event.x - hit.x, originY: event.y - hit.y, serial }
      this.fingers.set(event.id, finger)
      const window = this.server.windows.windowOf(surface)
      if (window !== undefined) this.server.activateByClick(window)
      this.server.pressed(serial, surface.resource.client)
      for (const touch of this.of(finger)) {
        wlTouchSend.down(touch, serial, event.time >>> 0, surface.resource, finger.slot, hit.x, hit.y)
        wlTouchSend.frame(touch)
      }
      return
    }
    const finger = this.fingers.get(event.id)
    if (finger === undefined) return
    if (finger.dragging === true) {
      if (event.kind === 'move') this.server.data.dragMotion(event.time >>> 0, this.under(event.x, event.y))
      else {
        if (event.kind === 'up') this.server.data.drop()
        else this.server.data.cancelDrag()
        this.fingers.delete(event.id)
      }
      return
    }
    if (event.kind === 'cancel') this.cancel(finger)
    else {
      for (const touch of this.of(finger)) {
        if (event.kind === 'move') wlTouchSend.motion(touch, event.time >>> 0, finger.slot, event.x - finger.originX, event.y - finger.originY)
        else wlTouchSend.up(touch, this.server.serial(), event.time >>> 0, finger.slot)
        wlTouchSend.frame(touch)
      }
    }
    if (event.kind !== 'move') this.fingers.delete(event.id)
  }

  surfaceGone (surface: Surface): void {
    for (const [id, finger] of this.fingers) if (finger.surface === surface) this.fingers.delete(id)
  }
}
