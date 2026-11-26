// The hot-reload socket through the proxy: the upgrade is piped raw at the page's own port, so the 101, the frames and the closing
// are the dev server's own, and what the dev server sees (Host, Origin, every header as written) is what the browser sent.
import { randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { startDevProxy } from '../src/dev/proxy.ts'
import { accepted, accepting, closedOf, frontUpgrades, handshake, later, open, rawConnection, receive, unusedPort } from './dev-proxy-support.ts'
import type { Got, Opened } from './dev-proxy-support.ts'

const KEY = Buffer.from('0123456789abcdef').toString('base64')

const isOpened = (value: Opened | Got): value is Opened => 'socket' in value

async function opened (port: number, path: string, headers: Record<string, string> = {}): Promise<Opened> {
  const got = await open(port, path, headers)
  if (!isOpened(got)) throw new Error(`the upgrade was answered ${String(got.status)}`)
  later(async () => { got.socket.destroy() })
  return got
}

describe('a WebSocket through the proxy', () => {
  it('is answered with the dev server\'s 101, carries bytes both ways unchanged, and the dev server sees the Host, the Origin and every header as the browser wrote them', async () => {
    const greeting = randomBytes(5000)
    const fromBrowser = randomBytes(70_000)
    const { proxy, upgraded } = await frontUpgrades(accepting(greeting))
    const origin = `http://127.0.0.1:${String(proxy.port)}`
    const browser = await opened(proxy.port, '/?token=abc', { Origin: origin, 'Sec-WebSocket-Key': KEY, 'Sec-WebSocket-Protocol': 'vite-hmr', 'X-Mixed-Case': 'AbC' })
    expect(browser.status).toBe(101)
    expect(browser.headers['sec-websocket-accept']).toBe(accepted(KEY))
    expect(browser.headers['sec-websocket-protocol']).toBe('vite-hmr')
    browser.socket.write(fromBrowser)
    expect((await receive(browser.socket, greeting.length, browser.head)).equals(greeting)).toBe(true)
    const server = await upgraded(0)
    expect((await server.received(fromBrowser.length)).equals(fromBrowser)).toBe(true)
    expect(server.url).toBe('/?token=abc')
    expect(server.headers.host).toBe(`127.0.0.1:${String(proxy.port)}`)
    expect(server.headers.origin).toBe(origin)
    expect(server.headers.upgrade).toBe('websocket')
    expect(server.rawHeaders).toContain('X-Mixed-Case')
    expect(server.rawHeaders).toContain('Sec-WebSocket-Key')
  })

  it('carries what the browser wrote in the same read as its handshake', async () => {
    const { proxy, upgraded } = await frontUpgrades(accepting(Buffer.alloc(0)))
    const head = `GET /early HTTP/1.1\r\nHost: 127.0.0.1:${String(proxy.port)}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${KEY}\r\n\r\n`
    const socket = await rawConnection(proxy.port, `${head}EARLY-BYTES`)
    later(async () => { socket.destroy() })
    expect((await (await upgraded(0)).received(11)).toString('latin1')).toBe('EARLY-BYTES')
  })

  it('is a real WebSocket for a client that frames it: the message comes back', async () => {
    const { proxy } = await frontUpgrades((req, socket) => {
      socket.write(handshake(req))
      socket.on('data', (chunk: Buffer) => {
        const length = (chunk[1] ?? 0) & 0x7f
        const mask = chunk.subarray(2, 6)
        const payload = Buffer.from(chunk.subarray(6, 6 + length).map((byte, index) => byte ^ (mask[index % 4] ?? 0)))
        socket.write(Buffer.concat([Buffer.from([0x81, payload.length]), payload]))
      })
      socket.on('end', () => { socket.end() })
      socket.on('error', () => undefined)
    })
    const echoed = await new Promise<string>((done, fail) => {
      const socket = new WebSocket(`ws://127.0.0.1:${String(proxy.port)}/socket?token=abc`)
      socket.onopen = () => { socket.send('ping') }
      socket.onmessage = (event) => { socket.close(); done(String(event.data)) }
      socket.onerror = () => { fail(new Error('the socket failed')) }
    })
    expect(echoed).toBe('ping')
  })

  it('is answered as the dev server answered when it refuses the upgrade', async () => {
    const { proxy } = await frontUpgrades((req, socket) => {
      socket.end('HTTP/1.1 404 Not Found\r\nX-Reason: no-socket\r\nContent-Type: text/plain\r\nContent-Length: 4\r\nConnection: close\r\n\r\nnope')
    })
    const refused = await open(proxy.port, '/socket')
    if (isOpened(refused)) throw new Error('the upgrade was accepted')
    expect([refused.status, refused.headers['x-reason'], refused.text()]).toEqual([404, 'no-socket', 'nope'])
  })

  it('is closed on the dev server\'s side when the browser closes, and on the browser\'s side when the dev server closes', async () => {
    const { proxy, upgraded } = await frontUpgrades(accepting(Buffer.alloc(0)))
    const first = await opened(proxy.port, '/a')
    const firstServer = await upgraded(0)
    first.socket.destroy()
    await closedOf(firstServer.socket)

    const second = await opened(proxy.port, '/b')
    const secondServer = await upgraded(1)
    secondServer.socket.destroy()
    await closedOf(second.socket)
  })

  it('is a 502 with the error code when the dev server cannot be reached', async () => {
    const port = await unusedPort()
    const proxy = await startDevProxy({ upstream: new URL(`http://127.0.0.1:${String(port)}`), port: 0, manifest: () => undefined })
    later(proxy.close)
    const refused = await open(proxy.port, '/socket')
    if (isOpened(refused)) throw new Error('the upgrade was accepted')
    expect(refused.status).toBe(502)
    expect(refused.text()).toContain('ECONNREFUSED')
  })
})
