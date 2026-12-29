// The window manager's service: the path $ORIVON_XWM of the display. Each connection is one Xwayland's `-wm` descriptor,
// handed over by the launcher that started it (libs/xwayland/xsession.c), and gets a window manager of its own.
import type { FromHost, ToHost } from '../../seams.js'
import { WindowManager } from './manager.js'
import type { XwmShell } from './shell.js'

/** More Xwayland servers than this on one page is a runaway program. */
const MAX_SERVERS = 16

export interface XwmPort {
  postMessage: (message: ToHost) => void
  onmessage: ((event: MessageEvent) => void) | null
}

export interface XwmService {
  readonly managers: ReadonlyMap<number, WindowManager>
}

/** `shellFor` gives each server's manager its view of the display (the X ids of two servers overlap). */
export function serveWindowManager (port: XwmPort, shellFor: (connection: number, pid: number) => XwmShell, report: (text: string) => void): XwmService {
  const managers = new Map<number, WindowManager>()
  port.onmessage = ({ data }) => {
    const message = data as FromHost
    if (message.type === 'open') {
      if (managers.size >= MAX_SERVERS) { port.postMessage({ type: 'close', connection: message.connection }); return }
      const connection = message.connection
      const wm = new WindowManager({
        send: bytes => { port.postMessage({ type: 'data', connection, bytes: bytes.slice(), files: [] }) },
        close: () => { port.postMessage({ type: 'close', connection }) },
      }, shellFor(connection, message.pid))
      managers.set(connection, wm)
      wm.start().catch(error => { report(`window manager: ${error instanceof Error ? error.message : String(error)}`) })
    } else if (message.type === 'data') {
      managers.get(message.connection)?.receive(message.bytes)
      port.postMessage({ type: 'taken', connection: message.connection, bytes: message.bytes.length })
    } else if (message.type === 'close') {
      managers.get(message.connection)?.end()
      managers.delete(message.connection)
    }
  }
  return { managers }
}
