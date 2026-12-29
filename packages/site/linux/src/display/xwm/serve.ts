// The X window managers of the display, joined with the Wayland server: one service for each program that may start an X
// server, the canvas and the clipboard told to all of them.
import type { ClipboardLink } from '../../seams.js'
import type { Server } from '../wire/server.js'
import { clipboardHub } from './clipboard.js'
import { serveWindowManager, type XwmPort, type XwmService } from './port.js'

export interface XwmServices {
  /** What the Wayland server takes as its clipboard. */
  readonly clipboard: ClipboardLink
  /** `$ORIVON_XWM` of the program `program`. */
  connect: (port: XwmPort, program: number) => void
  ended: (program: number) => void
  canvasResized: () => void
  clipboardChanged: () => void
}

/** `link` for the X programs of `program`: as with a Wayland program, only the one the person is working in sets what they have copied. */
export function whileInFront (link: ClipboardLink, server: () => Server, program: number): ClipboardLink {
  return {
    offered (types, read) {
      const client = server().seat.keyboard.entered?.surface.resource.client
      if (client !== undefined && server().programOf(client) === program) link.offered(types, read)
    },
    get outside () { return link.outside }
  }
}

export function xwmServices (page: ClipboardLink, server: () => Server, report: (text: string) => void): XwmServices {
  const services = new Map<number, XwmService>()
  const managers = (): Array<{ canvasResized: () => void, outsideChanged: () => void }> => [...services.values()].flatMap(service => [...service.managers.values()])
  const hub = clipboardHub(page, () => { for (const manager of managers()) manager.outsideChanged() }, () => { server().data.outside() })
  return {
    clipboard: hub.wayland,
    connect (port, program) {
      const service: XwmService = serveWindowManager(port, connection => ({
        ...server().xwayland.shell(program, () => {
          const manager = service.managers.get(connection)
          if (manager === undefined) throw new Error('the window manager is gone')
          return manager
        }),
        clipboard: whileInFront(hub.x, server, program)
      }), report)
      services.set(program, service)
    },
    ended (program) {
      for (const manager of services.get(program)?.managers.values() ?? []) manager.end()
      services.delete(program)
    },
    canvasResized () { for (const manager of managers()) manager.canvasResized() },
    clipboardChanged () {
      server().data.outside()
      for (const manager of managers()) manager.outsideChanged()
    }
  }
}
