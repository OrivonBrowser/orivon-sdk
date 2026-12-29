// The smaller protocols around windows: decoration, activation, foreign parents, idle inhibition and
// what Xwayland asks for.
import {
  type OrgKdeKwinServerDecorationManagerRequests, type OrgKdeKwinServerDecorationRequests, type XdgActivationTokenV1Requests,
  type XdgActivationV1Requests, type ZxdgDecorationManagerV1Requests,
  type ZxdgExportedV2Requests, type ZxdgExporterV2Requests, type ZxdgImportedV2Requests, type ZxdgImporterV2Requests,
  orgKdeKwinServerDecorationManagerSend, orgKdeKwinServerDecorationSend, xdgActivationTokenV1Send,
  zxdgExportedV2Send, zxdgImportedV2Send, zxdgToplevelDecorationV1Error, xdgActivationTokenV1Error, zxdgExporterV2Error,
  zxdgImportedV2Error,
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
  private readonly exported = new Map<string, Export>()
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
        let pressed = 0, used = false
        const once = (): void => { if (used) throw id.error(xdgActivationTokenV1Error.alreadyUsed, 'the token was committed') }
        id.implement<XdgActivationTokenV1Requests>({
          setSerial: serial => { once(); pressed = serial },
          setAppId: () => { once() },
          setSurface: () => { once() },
          commit: () => {
            once()
            used = true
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
        const surface = dataOf(target, Surface)
        if (surface.toplevel === undefined) throw resource.error(zxdgExporterV2Error.invalidSurface, 'only a toplevel is exported')
        const handle = this.name('window')
        this.exported.set(handle, { surface, imports: new Set() })
        id.implement<ZxdgExportedV2Requests>({ destroy: () => {} })
        id.onDestroy(() => { this.withdraw(handle) })
        zxdgExportedV2Send.handle(id, handle)
      },
    })
  }

  importer (resource: Resource): void {
    resource.implement<ZxdgImporterV2Requests>({
      destroy: () => {},
      importToplevel: (id, handle) => {
        const found = this.exported.get(handle)
        const imported: Import = { resource: id, children: new Set() }
        found?.imports.add(imported)
        id.implement<ZxdgImportedV2Requests>({
          destroy: () => {},
          setParentOf: target => {
            const surface = dataOf(target, Surface)
            if (surface.toplevel === undefined) throw id.error(zxdgImportedV2Error.invalidSurface, 'only a toplevel gets a parent')
            const window = this.server.windows.windowOf(surface)
            const parent = this.exported.get(handle)
            const over = parent === undefined ? undefined : this.server.windows.windowOf(parent.surface)
            if (window === undefined || over === undefined || !this.server.windows.adopt(window, over)) return
            imported.children.add(window)
            this.server.windows.raise(window)
          },
        })
        id.onDestroy(() => { found?.imports.delete(imported) })
        if (found === undefined) zxdgImportedV2Send.destroyed(id)
      },
    })
  }

  /** A window is gone: a handle that names it is withdrawn. */
  windowGone (window: Window): void {
    for (const [handle, { surface }] of this.exported) if (window.surface === surface) this.withdraw(handle)
  }

  /** The importers are told, and the dialogs they hung on the window stand on their own again. */
  private withdraw (handle: string): void {
    const found = this.exported.get(handle)
    if (found === undefined) return
    this.exported.delete(handle)
    for (const { resource, children } of found.imports) {
      for (const child of children) if (child.parent?.surface === found.surface) child.parent = undefined
      zxdgImportedV2Send.destroyed(resource)
    }
    this.server.windows.changed()
  }
}

interface Import { resource: Resource, children: Set<Window> }
interface Export { surface: Surface, imports: Set<Import> }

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
