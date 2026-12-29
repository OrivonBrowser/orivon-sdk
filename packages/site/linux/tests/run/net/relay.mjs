// The network of a run: a stand-in for what a browser gives a site. Each TCP connection and UDP socket of the page is one
// WebSocket to this relay, which reaches the loopback alone: a datagram goes there whatever address it names, and a reply
// from a port carries the address last written to on that port. With `lan`, what the page opens for the network is
// opened on this computer's first card and its own addresses are reached, so that a program of this computer and a page
// meet on a card, as DHT needs; a port is then held for the loopback and for the card apart, as a real computer's is.
// The name `bootstrap.test` is then the first card's address.
import { createSocket } from 'node:dgram'
import { createRequire } from 'node:module'
import { createServer, connect } from 'node:net'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'

const HOST = '127.0.0.1'
// What the other end may send before this one has read it: past it, the socket is paused.
const AHEAD = 4 << 20

export async function relay ({ lan = false } = {}) {
  const cards = lan ? Object.values(networkInterfaces()).flat().filter((one) => one?.family === 'IPv4' && !one.internal).map((one) => one.address) : []
  // Where a connection or datagram naming `address` goes: nowhere but this computer.
  const here = (address) => cards.includes(address) ? address : HOST
  // RELAY_LOG=1: each connection and each first datagram from a port to a port, with its time.
  const told = new Set()
  const log = (line) => { if (process.env.RELAY_LOG === '1' && !told.has(line) && told.size < 1000) { told.add(line); console.error(`relay ${String(Date.now())} ${line}`) } }
  const require = createRequire(import.meta.url)
  const { WebSocketServer } = require(join(process.env.SHIM ?? '', 'node_modules/ws'))
  const waiting = new Map()
  const servers = new Set()
  let next = 1
  const wss = new WebSocketServer({ host: HOST, port: 0, maxPayload: 1 << 24 })
  await new Promise((resolve) => wss.once('listening', resolve))

  const carry = (ws, socket) => {
    const told = () => ws.send(JSON.stringify({ localAddress: socket.localAddress, localPort: socket.localPort, remoteAddress: socket.remoteAddress, remotePort: socket.remotePort }))
    if (socket.connecting) socket.once('connect', told); else told()
    socket.on('data', (data) => {
      ws.send(data, () => { if (ws.bufferedAmount < AHEAD) socket.resume() })
      if (ws.bufferedAmount >= AHEAD) socket.pause()
    })
    socket.on('end', () => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ end: true })) })
    socket.on('error', (error) => { ws.close(4000, String(error.code ?? 'reset')) })
    socket.on('close', () => { ws.close(1000) })
    ws.on('message', (data, binary) => {
      if (binary) socket.write(data)
      else if (JSON.parse(String(data)).end === true) socket.end()
    })
    ws.on('close', () => { socket.destroy() })
  }

  // A binary message is four bytes of IPv4 address, two of port, then the datagram.
  const datagrams = (ws, port, at) => {
    const udp = createSocket('udp4')
    const named = new Map()
    udp.on('message', (data, from) => {
      const head = Buffer.alloc(6)
      head.set(named.get(from.port) ?? from.address.split('.').map(Number), 0)
      head.writeUInt16BE(from.port, 4)
      if (ws.readyState === ws.OPEN && ws.bufferedAmount < AHEAD) ws.send(Buffer.concat([head, data]))
    })
    udp.on('error', (error) => { ws.close(4000, String(error.code ?? 'io')) })
    udp.bind(port, at, () => { ws.send(JSON.stringify({ localPort: udp.address().port })) })
    ws.on('message', (data) => {
      if (data.length < 6) return
      const to = data.readUInt16BE(4)
      if (to === 0) return
      named.set(to, [...data.subarray(0, 4)])
      log(`udp ${String(udp.address().port)} to ${[...data.subarray(0, 4)].join('.')}:${String(to)}`)
      udp.send(data.subarray(6), to, at === HOST ? HOST : (cards.includes([...data.subarray(0, 4)].join('.')) ? [...data.subarray(0, 4)].join('.') : at), () => {})
    })
    ws.on('close', () => { udp.close() })
  }

  wss.on('connection', (ws, request) => {
    const url = new URL(request.url ?? '/', 'http://x')
    log(`asked ${url.pathname}${url.search}`)
    const port = Number(url.searchParams.get('port'))
    const at = url.searchParams.get('scope') === 'network' ? cards[0] ?? HOST : HOST
    if (url.pathname === '/connect') {
      const host = url.searchParams.get('host')
      if (here(host) !== host) { ws.close(4000, 'denied'); return }
      log(`connect ${host}:${String(port)}`)
      carry(ws, connect({ host, port, allowHalfOpen: true }))
    } else if (url.pathname === '/listen') {
      const server = createServer({ allowHalfOpen: true }, (socket) => {
        const id = next++
        socket.pause()
        socket.on('error', () => {})
        waiting.set(id, socket)
        ws.send(JSON.stringify({ connection: id }))
      })
      servers.add(server)
      server.on('error', (error) => { ws.close(4000, String(error.code ?? 'io')) })
      server.listen(port, at, () => { ws.send(JSON.stringify({ localPort: server.address().port })) })
      ws.on('close', () => { server.close(); servers.delete(server) })
    } else if (url.pathname === '/lookup') {
      if (url.searchParams.get('name') !== 'bootstrap.test' || cards.length === 0) { ws.close(4000, 'notFound'); return }
      ws.send(JSON.stringify({ remoteAddress: cards[0] }))
    } else if (url.pathname === '/udp') {
      datagrams(ws, port, at)
    } else if (url.pathname === '/take') {
      const socket = waiting.get(Number(url.searchParams.get('id')))
      if (socket === undefined) { ws.close(4000, 'closed'); return }
      waiting.delete(Number(url.searchParams.get('id')))
      carry(ws, socket)
      socket.resume()
    } else ws.close(4000, 'invalid')
  })

  return {
    url: `ws://${HOST}:${wss.address().port}`,
    close () {
      for (const ws of wss.clients) ws.terminate()
      for (const server of servers) server.close()
      for (const socket of waiting.values()) socket.destroy()
      wss.close()
    }
  }
}
