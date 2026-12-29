// The smaller protocols around windows: decoration, activation, foreign parents, idle inhibition and
// what Xwayland asks for.
import {
  type OrgKdeKwinServerDecorationManagerRequests, type OrgKdeKwinServerDecorationRequests, type XdgActivationTokenV1Requests,
  type XdgActivationV1Requests, type ZxdgDecorationManagerV1Requests,
  type ZxdgExportedV2Requests, type ZxdgExporterV2Requests, type ZxdgImportedV2Requests, type ZxdgImporterV2Requests,
  orgKdeKwinServerDecorationManagerSend, orgKdeKwinServerDecorationSend, xdgActivationTokenV1Send,
  zxdgExportedV2Send, zxdgImportedV2Send, zxdgToplevelDecorationV1Error,
} from './gen/shell.js'
import { type ZwpIdleInhibitManagerV1Requests, type ZwpIdleInhibitorV1Requests } from './gen/surface.js'
import { type Resource, dataOf } from './object.js'
import type { Server } from './server.js'
import { Surface } from './surface.js'
import { Toplevel } from './toplevel.js'
import type { Window } from './windows.js'

export function xdgDecoration (resource: Resource): void {
  const taken = new Set<Toplevel>()
  resource.implement<ZxdgDecorationManagerV1Requests>({
    destroy: () => {},
    getToplevelDecoration: (id, target) => {
      const toplevel = dataOf(target, Toplevel)
      if (taken.has(toplevel)) throw resource.error(zxdgToplevelDecorationV1Error.alreadyConstructed, 'the toplevel has one')
      taken.add(toplevel)
      id.onDestroy(() => { taken.delete(toplevel) })
      toplevel.decorationObject(id)
    },
  })
}

export function kdeDecoration (resource: Resource): void {
  resource.implement<OrgKdeKwinServerDecorationManagerRequests>({
    create: (id, target) => {
      const surface = dataOf(target, Surface)
      id.implement<OrgKdeKwinServerDecorationRequests>({
        release: () => {},
        requestMode: mode => {
          // 2 is server side.
          surface.serverDecorated = mode === 2
          surface.toplevel?.decorate(mode === 2)
          orgKdeKwinServerDecorationSend.mode(id, mode)
        },
      })
      // 1 is client side: a program draws what it draws on Linux unless it asks otherwise.
      orgKdeKwinServerDecorationSend.mode(id, 1)
    },
  })
  orgKdeKwinServerDecorationManagerSend.defaultMode(resource, 1)
}

export class Activation {
  /** Each live token, with the program it was given to. */
  private readonly tokens = new Map<string, number>()
  /** Tokens named for a surface that is not yet a window. */
  private readonly early = new WeakMap<Surface, number>()
  private readonly exported = new Map<string, Window>()
  private next = 0

  private readonly server: Server
  constructor (server: Server) {
    this.server = server
  }

  private name (kind: string): string { return `${kind}-${++this.next}-${Math.floor(Math.random() * 2 ** 32).toString(16)}` }

  manager (resource: Resource): void {
    resource.implement<XdgActivationV1Requests>({
      destroy: () => {},
      getActivationToken: id => {
        let pressed = 0
        id.implement<XdgActivationTokenV1Requests>({
          setSerial: serial => { pressed = serial },
          setAppId: () => {},
          setSurface: () => {},
          commit: () => {
            const token = this.name('token')
            // A token of a program the person is not working in is given and does nothing.
            if (this.server.data.allowed(pressed, id.client)) this.tokens.set(token, this.server.programOf(id.client))
            if (this.tokens.size > 256) this.tokens.delete(this.tokens.keys().next().value ?? '')
            xdgActivationTokenV1Send.done(id, token)
          },
          destroy: () => {},
        })
      },
      activate: (token, target) => {
        const surface = dataOf(target, Surface)
        const window = this.server.windows.windowOf(surface)
        const owner = this.tokens.get(token)
        if (owner === undefined) return
        this.tokens.delete(token)
        if (window === undefined) this.early.set(surface, owner)
        else if (this.mayHandOn(owner)) this.server.activateByClick(window)
      },
    })
  }

  /** A token counts while the program it was given to still has the keyboard. */
  private mayHandOn (owner: number): boolean {
    const held = this.server.seat.keyboard.window
    return held === undefined || this.server.programOf(held.surface.resource.client) === owner
  }

  /** The program whose token was named for `surface` before it was a window, once. */
  takeFor (surface: Surface): number | undefined {
    const owner = this.early.get(surface)
    this.early.delete(surface)
    return owner
  }

  exporter (resource: Resource): void {
    resource.implement<ZxdgExporterV2Requests>({
      destroy: () => {},
      exportToplevel: (id, target) => {
        const window = this.server.windows.windowOf(dataOf(target, Surface))
        const handle = this.name('window')
        if (window !== undefined) this.exported.set(handle, window)
        id.implement<ZxdgExportedV2Requests>({ destroy: () => {} })
        id.onDestroy(() => { this.exported.delete(handle) })
        zxdgExportedV2Send.handle(id, handle)
      },
    })
  }

  importer (resource: Resource): void {
    resource.implement<ZxdgImporterV2Requests>({
      destroy: () => {},
      importToplevel: (id, handle) => {
        const parent = this.exported.get(handle)
        id.implement<ZxdgImportedV2Requests>({
          destroy: () => {},
          setParentOf: target => {
            const window = this.server.windows.windowOf(dataOf(target, Surface))
            if (window === undefined || parent === undefined || window.role !== 'toplevel' || !this.server.windows.adopt(window, parent)) return
            this.server.windows.raise(window)
          },
        })
        if (parent === undefined) zxdgImportedV2Send.destroyed(id)
      },
    })
  }
}

export class Idle {
  private count = 0

  private readonly server: Server
  constructor (server: Server) {
    this.server = server
  }

  manager (resource: Resource): void {
    resource.implement<ZwpIdleInhibitManagerV1Requests>({
      destroy: () => {},
      createInhibitor: id => {
        id.implement<ZwpIdleInhibitorV1Requests>({ destroy: () => {} })
        if (this.count++ === 0) this.server.shell.wakeLock?.(true)
        id.onDestroy(() => { if (--this.count === 0) this.server.shell.wakeLock?.(false) })
      },
    })
  }
}
