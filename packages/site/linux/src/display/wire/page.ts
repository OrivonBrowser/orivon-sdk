// The server as the page's side of the display Worker drives it (`DisplayServer` of the page).
import type { InputEvent } from '../../seams.js'
import { Server } from './server.js'
import type { Options, Port } from './types.js'

export interface PageSize { width: number, height: number, scale: number }

export interface WaylandDisplay {
  readonly server: Server
  /** `FromHost` messages of the program's Wayland socket arrive on `port`. */
  connect: (port: Port, program: number) => void
  ended: (program: number) => void
  input: (event: InputEvent) => void
  resize: (size: PageSize) => void
  visible: (on: boolean) => void
  fullscreen: (on: boolean) => void
  drop: (x: number, y: number, uris: string[], text?: Readonly<Record<string, string>>) => void
  close: () => void
}

export function waylandDisplay (options: Options, size: PageSize): WaylandDisplay {
  const server = new Server(options)
  server.resize(size.width, size.height, size.scale)
  return {
    server,
    connect: (port, program) => { server.connect(port, program) },
    ended: program => { server.ended(program) },
    input: event => { server.input(event) },
    resize: next => { server.resize(next.width, next.height, next.scale) },
    visible: on => { server.visible(on) },
    fullscreen: on => { server.fullscreen(on) },
    drop: (x, y, uris, text) => { server.drop(x, y, uris, text) },
    close: () => { server.close() },
  }
}
