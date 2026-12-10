import net from 'node:net'

export function start () {
  net.createServer((socket) => socket.end('ok')).listen({ port: 9090, host: '127.0.0.1' })
}
