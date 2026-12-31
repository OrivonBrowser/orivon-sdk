// Drag and drop between surfaces: the pointer's events become the data device's while it lasts.
import type { Client } from './client.js'
import { type WlDataOfferRequests, wlDataDeviceSend, wlDataOffer, wlDataOfferSend, wlDataOfferError, wlDataSourceSend } from './gen/core.js'
import type { Resource } from './object.js'
import { type Offered, type Source, port } from './selection.js'
import type { Server } from './server.js'
import type { Surface } from './surface.js'
import { steady } from '../../steady.js'

/** A program's source, or what was dropped on the page from outside (no resource). */
type Dragged = Offered & { actions: number, resource?: Resource }

interface Under { hit: { x: number, y: number, part: string } | undefined, surface: Surface | undefined }
interface Target { surface: Surface, offers: Resource[], accepted: string | null, actions: number, preferred: number, chosen: number, dropped: boolean, finished: boolean }

export class Drag {
  private going: { source: Dragged | undefined, origin: Client | undefined, dropped?: () => void } | undefined
  private target: Target | undefined
  /** The action the person asks for with a key held: Shift moves, Control copies. */
  private forced = 0

  private readonly server: Server
  private readonly devices: (client: Client) => Resource[]
  constructor (server: Server, devices: (client: Client) => Resource[]) {
    this.server = server
    this.devices = devices
  }

  get active (): boolean { return this.going !== undefined }

  start (source: Source | undefined, origin: Surface, icon: Surface | null, serial: number, error: () => Error): void {
    const pointer = this.server.seat.pointer
    const finger = this.server.seat.touch.finger(serial)
    if (finger === undefined ? !pointer.holds(serial, origin.resource.client) : !this.server.wasPressed(serial, origin.resource.client)) {
      source?.cancel()
      return
    }
    this.server.cursor.icon(icon, error)
    pointer.enter(undefined)
    if (finger !== undefined) this.server.seat.touch.drag(finger)
    this.going = { source, origin: origin.resource.client }
    this.forced = 0
    // A key held before the drag began counts, not only one pressed during it.
    this.modifiers(this.server.seat.keyboard.depressed)
    // The pointer may have gone on since the press: what is under it is told now, not at its next move. It is entered,
    // then moved over: a program answers the move with what it takes.
    if (finger !== undefined) return
    const now = steady(performance.now()) >>> 0
    this.motion(now, pointer.under())
    this.motion(now, pointer.under())
  }

  modifiers (depressed: number): void {
    this.forced = (depressed & 1) !== 0 ? 2 : (depressed & 4) !== 0 ? 1 : 0
    const source = this.going?.source
    if (this.target === undefined || source === undefined || this.target.dropped) return
    this.choose(this.target, source)
    this.ready()
  }

  motion (time: number, under: Under): void {
    const going = this.going
    if (going === undefined) return
    let surface = under.hit?.part === 'client' ? under.surface : undefined
    // A drag without a source stays within its program.
    if (going.source === undefined && surface?.resource.client !== going.origin) surface = undefined
    const hit = under.hit
    if (surface !== this.target?.surface) {
      this.leave()
      if (surface !== undefined && hit !== undefined) this.enter(surface, hit.x, hit.y)
      return
    }
    if (surface !== undefined && hit !== undefined) for (const device of this.devices(surface.resource.client)) wlDataDeviceSend.motion(device, time, hit.x, hit.y)
  }

  private enter (surface: Surface, x: number, y: number): void {
    const source = this.going?.source
    const target: Target = { surface, offers: [], accepted: null, actions: 0, preferred: 0, chosen: 0, dropped: false, finished: false }
    this.target = target
    const serial = this.server.serial()
    for (const device of this.devices(surface.resource.client)) {
      let offer: Resource | null = null
      if (source !== undefined) {
        offer = device.client.createServer(wlDataOffer, device.version)
        this.implement(offer, target, source)
        target.offers.push(offer)
        wlDataDeviceSend.dataOffer(device, offer)
        for (const type of source.types) wlDataOfferSend.offer(offer, type)
        wlDataOfferSend.sourceActions(offer, source.actions)
      }
      wlDataDeviceSend.enter(device, serial, surface.resource, x, y, offer)
    }
  }

  private implement (offer: Resource, target: Target, source: Dragged): void {
    // Given up after the drop, unfinished: the source is told, or it would wait for ever.
    offer.onDestroy(() => {
      // A program with two data devices has an offer on each: the other may still be reading.
      target.offers = target.offers.filter(other => other !== offer)
      if (target.offers.length > 0) return
      if (!target.dropped || target.finished || source.resource?.alive !== true) return
      target.finished = true
      if (offer.version < 3) wlDataSourceSend.dndFinished(source.resource)
      else source.cancel()
    })
    offer.implement<WlDataOfferRequests>({
      accept: (_serial, type) => {
        if (this.target !== target) return
        target.accepted = type
        if (source.resource !== undefined) wlDataSourceSend.target(source.resource, type)
        this.ready()
      },
      receive: (type, fd) => {
        const to = port(fd)
        if (to !== undefined) source.send(type, to)
        else offer.client.discard(fd)
      },
      destroy: () => {},
      finish: () => {
        if (!target.dropped) throw offer.error(wlDataOfferError.invalidFinish, 'nothing was dropped yet')
        if (target.accepted === null) throw offer.error(wlDataOfferError.invalidFinish, 'nothing was accepted')
        target.finished = true
        if (source.resource !== undefined) wlDataSourceSend.dndFinished(source.resource)
      },
      setActions: (actions, preferred) => {
        if ((actions & ~7) !== 0) throw offer.error(wlDataOfferError.invalidActionMask, `actions ${actions}`)
        if (preferred !== 0 && ((preferred & (preferred - 1)) !== 0 || (preferred & actions) === 0)) throw offer.error(wlDataOfferError.invalidAction, `preferred ${preferred} of ${actions}`)
        target.actions = actions
        target.preferred = preferred
        this.choose(target, source)
        this.ready()
      },
    })
  }

  private choose (target: Target, source: Dragged): void {
    const both = source.actions & target.actions
    const forced = (both & this.forced) !== 0 ? this.forced : 0
    const chosen = forced || ((both & target.preferred) !== 0 ? target.preferred : both & -both)
    if (chosen === target.chosen) return
    target.chosen = chosen
    for (const offer of target.offers) wlDataOfferSend.action(offer, chosen)
    if (source.resource !== undefined) wlDataSourceSend.action(source.resource, chosen)
  }

  private leave (): void {
    const target = this.target
    this.target = undefined
    if (target === undefined || !target.surface.resource.alive) return
    for (const device of this.devices(target.surface.resource.client)) wlDataDeviceSend.leave(device)
    const source = this.going?.source
    if (source?.resource?.alive === true) wlDataSourceSend.target(source.resource, null)
  }

  drop (): void {
    const going = this.going
    if (going === undefined) return
    const target = this.target
    const source = going.source
    const taken = target !== undefined && (source === undefined || (target.accepted !== null && ((source.resource?.version ?? 3) < 3 || target.chosen !== 0)))
    if (taken) {
      target.dropped = true
      for (const device of this.devices(target.surface.resource.client)) wlDataDeviceSend.drop(device)
      if (source?.resource !== undefined) wlDataSourceSend.dndDropPerformed(source.resource)
      // As a compositor does when its grab ends: the pointer is no longer over the target, whose offer stays good.
      for (const device of this.devices(target.surface.resource.client)) wlDataDeviceSend.leave(device)
    } else {
      this.leave()
      source?.cancel()
    }
    going.dropped?.()
    this.going = undefined
    this.target = undefined
    this.server.cursor.icon(null, () => new Error('unused'))
  }

  /**
   * A drop from outside the page: the surface under it is entered at once, and dropped on as soon as
   * its program has said it takes it, or given up after a second.
   */
  external (offered: Offered, under: Under, done: () => void = () => {}): void {
    if (this.going !== undefined || under.surface === undefined) return
    this.going = { source: { ...offered, actions: 1 }, origin: undefined }
    this.forced = 0
    this.motion(0, under)
    // Some toolkits answer a move, not the entry (GTK 3): the pointer "moves" where it is until the drop or the end.
    let time = 0
    const moving = setInterval(() => { this.motion(time += 50, under) }, 50)
    const timer = setTimeout(() => { this.drop() }, 1000)
    // The pointer is over the window after a drop on Linux, and a program may wait for its events before it reads (mpv).
    this.going.dropped = () => { clearTimeout(timer); clearInterval(moving); setTimeout(done, 100) }
  }

  private ready (): void {
    const target = this.target
    if (this.going?.dropped === undefined || target === undefined || target.accepted === null) return
    if (target.chosen !== 0 || (target.offers[0]?.version ?? 3) < 3) queueMicrotask(() => { this.drop() })
  }

  /** The browser took the finger away. */
  cancel (): void {
    if (this.going === undefined) return
    this.leave()
    this.going.source?.cancel()
    this.going.dropped?.()
    this.going = undefined
    this.server.cursor.icon(null, () => new Error('unused'))
  }

  gone (source: Source): void {
    if (this.going?.source !== source) return
    this.leave()
    this.going.dropped?.()
    this.going = undefined
    this.server.cursor.icon(null, () => new Error('unused'))
  }
}
