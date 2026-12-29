// The bus on a real Unix socket of this computer, so that Linux's own D-Bus clients can talk to it. Node passes no
// descriptors over a socket, so this one says so to whoever asks.

import { createServer, type Server, type Socket } from 'node:net'
import type { FromHost, ToHost } from '../../src/seams.js'
import type { Bus, BusPort } from '../../src/session/bus/bus.js'

export async function listen (bus: Bus, path: string): Promise<Server> {
  const sockets = new Map<number, Socket>()
  let next = 1
  const port: BusPort = {
    onmessage: null,
    postMessage: (message: ToHost) => {
      if (message.type === 'data') sockets.get(message.connection)?.write(message.bytes)
      else if (message.type === 'close') sockets.get(message.connection)?.end()
    }
  }
  bus.serve(port, false)
  const tell = (data: FromHost): void => port.onmessage?.({ data })
  const server = createServer((socket) => {
    const connection = next++
    sockets.set(connection, socket)
    tell({ type: 'open', connection, pid: 1000 + connection })
    socket.on('data', (chunk: Buffer) => tell({ type: 'data', connection, bytes: new Uint8Array(chunk), files: [] }))
    socket.on('error', () => {})
    socket.on('close', () => { sockets.delete(connection); tell({ type: 'close', connection }) })
  })
  await new Promise<void>((resolve) => server.listen(path, resolve))
  return server
}
