// wl_data_device_manager and the primary selection, and the link to the clipboard outside.
import type { ClipboardLink, PassedFile } from '../../seams.js'
import type { Client } from './client.js'
import { Drag } from './drag.js'
import {
  type WlDataDeviceManagerRequests, type WlDataDeviceRequests, type WlDataOfferRequests, type WlDataSourceRequests,
  wlDataDevice, wlDataDeviceSend, wlDataDeviceError, wlDataOffer, wlDataOfferSend, wlDataOfferError, wlDataSourceSend, wlDataSourceError,
} from './gen/core.js'
import {
  type ZwpPrimarySelectionDeviceManagerV1Requests, type ZwpPrimarySelectionDeviceV1Requests, type ZwpPrimarySelectionOfferV1Requests,
  type ZwpPrimarySelectionSourceV1Requests, zwpPrimarySelectionDeviceV1Send, zwpPrimarySelectionOfferV1, zwpPrimarySelectionOfferV1Send, zwpPrimarySelectionSourceV1Send,
} from './gen/input.js'
import { type Resource, dataOf } from './object.js'
import { writeAll } from './paste.js'
import { type Offered, Selection, Source, port, sourceOf } from './selection.js'
import type { Server } from './server.js'
import { Surface } from './surface.js'

/** What programs ask for when they mean text, by the names X11 left behind. */
const TEXT = ['text/plain;charset=utf-8', 'text/plain', 'UTF8_STRING', 'STRING', 'TEXT']
const MAX_PASTE = 64 << 20

export class Data {
  readonly clipboard: Selection
  readonly primary: Selection
  private readonly drags: Drag
  private outsideSeen: ClipboardLink['outside']

  private readonly server: Server
  private readonly link: ClipboardLink | undefined
  constructor (server: Server, link: ClipboardLink | undefined) {
    this.server = server
    this.link = link
    this.clipboard = new Selection({ announce: (device, offered) => { this.announce(device, offered) } })
    this.primary = new Selection({ announce: (device, offered) => { this.announcePrimary(device, offered) } })
    this.drags = new Drag(server, client => this.clipboard.devicesOf(client))
    this.clipboard.watch(offered => {
      if (offered !== undefined) this.link?.offered([...offered.types], type => this.read(offered, type))
    })
  }

  /** The keyboard focus moves: what is outside may have changed meanwhile. */
  focus (client: Client | undefined): void {
    this.outside()
    this.clipboard.focus(client)
    this.primary.focus(client)
  }

  /** Takes the clipboard of the computer when it is a new one. */
  outside (): void {
    const found = this.link?.outside
    if (found === this.outsideSeen) return
    this.outsideSeen = found
    if (found === undefined) return
    const text = found.types.find(t => t.startsWith('text/plain'))
    const types = [...new Set([...found.types, ...(text === undefined ? [] : TEXT)])]
    this.clipboard.set({
      types,
      send: (type, to) => {
        const real = found.types.includes(type) ? type : text
        if (real === undefined) { to.postMessage(null); return }
        found.read(real).then(
          bytes => { this.write(to, bytes, `pasting ${type}`) },
          (error: unknown) => { this.server.report(`pasting ${type} failed: ${String(error)}`); to.postMessage(null) })
      },
      cancel: () => {},
    }, false)
  }

  private write (to: MessagePort, bytes: Uint8Array, what: string): void {
    writeAll(to, bytes, why => { this.server.report(`${what} was cut short: ${why}`) })
  }

  private read (offered: Offered, type: string): Promise<Uint8Array> {
    // Nothing is not the same as an empty text, which would be written over what the person has.
    if (offered instanceof Source && !offered.resource.alive) return Promise.reject(new Error('the program that copied is gone'))
    const channel = new MessageChannel()
    return new Promise((resolve, reject) => {
      const parts: Uint8Array[] = []
      let size = 0
      // Ten seconds with nothing written: however long the whole takes, a program that goes on writing is not cut.
      const idle = (): ReturnType<typeof setTimeout> => setTimeout(() => { finish(new Error('the program did not finish writing the clipboard')) }, 10000)
      let timer = idle()
      const finish = (error?: Error): void => {
        clearTimeout(timer)
        // The writer learns that no one reads any more.
        if (error !== undefined) channel.port1.postMessage(false)
        channel.port1.close()
        if (error !== undefined) { reject(error); return }
        const all = new Uint8Array(size)
        let at = 0
        for (const part of parts) { all.set(part, at); at += part.byteLength }
        resolve(all)
      }
      channel.port1.onmessage = ({ data }: { data: unknown }) => {
        if (!(data instanceof Uint8Array)) { finish(); return }
        clearTimeout(timer)
        timer = idle()
        parts.push(data)
        size += data.byteLength
        // The writer holds its program until the bytes are said to be taken.
        channel.port1.postMessage(data.byteLength)
        if (size > MAX_PASTE) finish(new Error('the clipboard is larger than 64 MB'))
      }
      offered.send(type, channel.port2)
    })
  }

  /** Whether the program is the one the person is working in: only that one sets a selection, opens a menu that grabs or passes the focus on. */
  allowed (serial: number, client: Client): boolean {
    return this.server.wasPressed(serial, client) || this.server.seat.keyboard.entered?.surface.resource.client === client
  }

  private announce (device: Resource, offered: Offered | undefined): void {
    if (offered === undefined) { wlDataDeviceSend.selection(device, null); return }
    const offer = device.client.createServer(wlDataOffer, device.version)
    offer.implement<WlDataOfferRequests>({
      accept: () => {},
      receive: (type, fd) => { this.receive(offer.client, offered, type, fd) },
      destroy: () => {},
      // Only a drag is finished or has actions.
      finish: () => { throw offer.error(wlDataOfferError.invalidFinish, 'the offer is no drag') },
      setActions: actions => { if ((actions & ~7) !== 0) throw offer.error(wlDataOfferError.invalidActionMask, `actions ${actions}`) },
    })
    wlDataDeviceSend.dataOffer(device, offer)
    for (const type of offered.types) wlDataOfferSend.offer(offer, type)
    wlDataDeviceSend.selection(device, offer)
  }

  private receive (client: Client, offered: Offered, type: string, fd: PassedFile): void {
    const to = port(fd)
    if (to !== undefined) offered.send(type, to)
    else client.discard(fd)
  }

  private announcePrimary (device: Resource, offered: Offered | undefined): void {
    if (offered === undefined) { zwpPrimarySelectionDeviceV1Send.selection(device, null); return }
    const offer = device.client.createServer(zwpPrimarySelectionOfferV1, device.version)
    offer.implement<ZwpPrimarySelectionOfferV1Requests>({
      receive: (type, fd) => { this.receive(offer.client, offered, type, fd) },
      destroy: () => {},
    })
    zwpPrimarySelectionDeviceV1Send.dataOffer(device, offer)
    for (const type of offered.types) zwpPrimarySelectionOfferV1Send.offer(offer, type)
    zwpPrimarySelectionDeviceV1Send.selection(device, offer)
  }

  manager (resource: Resource): void {
    resource.implement<WlDataDeviceManagerRequests>({
      createDataSource: id => {
        const source = new Source(id,
          (type, to) => { wlDataSourceSend.send(id, type, { kind: 'pipe', end: 'write', port: to }) },
          () => { wlDataSourceSend.cancelled(id) })
        id.implement<WlDataSourceRequests>({
          offer: type => { source.offer(type) },
          destroy: () => {},
          setActions: actions => {
            if ((actions & ~7) !== 0) throw id.error(wlDataSourceError.invalidActionMask, `actions ${actions}`)
            if (source.actionsSet) throw id.error(wlDataSourceError.invalidActionMask, 'the actions were set before')
            source.actionsSet = true
            source.actions = actions
          },
        }, source)
        id.onDestroy(() => { this.clipboard.gone(source); this.drags.gone(source) })
      },
      getDataDevice: id => {
        id.implement<WlDataDeviceRequests>({
          startDrag: (source, origin, icon, serial) => {
            const made = sourceOf(source)
            if (made?.used === true) throw id.error(wlDataDeviceError.usedSource ?? 1, 'the source was used before')
            if (made !== undefined) made.used = true
            this.drags.start(made, dataOf(origin, Surface), icon === null ? null : dataOf(icon, Surface), serial,
              () => id.error(wlDataDeviceError.role, 'the icon surface has another role'))
          },
          setSelection: (source, serial) => {
            const made = sourceOf(source)
            if (made?.actionsSet === true) throw made.resource.error(wlDataSourceError.invalidSource, 'a source for dragging is no selection')
            if (!this.allowed(serial, id.client)) return
            // A program sets its current source again after adding a type (GTK does, for SAVE_TARGETS): only another use is an error.
            if (made?.used === true && this.clipboard.current !== made) throw id.error(wlDataDeviceError.usedSource ?? 1, 'the source was used before')
            if (made !== undefined) made.used = true
            this.clipboard.set(made, true)
          },
          release: () => {},
        })
        this.clipboard.addDevice(id)
      },
    })
  }

  primaryManager (resource: Resource): void {
    resource.implement<ZwpPrimarySelectionDeviceManagerV1Requests>({
      createSource: id => {
        const source = new Source(id,
          (type, to) => { zwpPrimarySelectionSourceV1Send.send(id, type, { kind: 'pipe', end: 'write', port: to }) },
          () => { zwpPrimarySelectionSourceV1Send.cancelled(id) })
        id.implement<ZwpPrimarySelectionSourceV1Requests>({ offer: type => { source.offer(type) }, destroy: () => {} }, source)
        id.onDestroy(() => { this.primary.gone(source) })
      },
      getDevice: id => {
        id.implement<ZwpPrimarySelectionDeviceV1Requests>({
          setSelection: (source, serial) => { if (this.allowed(serial, id.client)) this.primary.set(sourceOf(source), false) },
          destroy: () => {},
        })
        this.primary.addDevice(id)
      },
      destroy: () => {},
    })
  }

  /** What the person dragged in from outside the page, by MIME type. */
  dropOutside (offers: ReadonlyMap<string, string>, under: Parameters<Drag['motion']>[1], done: () => void): void {
    if (offers.size === 0) return
    this.drags.external({
      types: [...offers.keys()],
      send: (type, to) => { this.write(to, new TextEncoder().encode(offers.get(type) ?? ''), 'dropping') },
      cancel: () => {},
    }, under, done)
  }

  modifiers (depressed: number): void { this.drags.modifiers(depressed) }
  get dragging (): boolean { return this.drags.active }
  dragMotion (time: number, under: Parameters<Drag['motion']>[1]): void { this.drags.motion(time, under) }
  drop (): void { this.drags.drop() }
  cancelDrag (): void { this.drags.cancel() }
}
