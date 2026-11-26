// What the proxy does when the dev server or the browser misbehaves, and what it does to end: a kept connection the dev server
// closes between two requests, a dev server that is down when a page is asked, a `localhost` of one family, and close().
import { request } from 'node:http'
import type { IncomingMessage } from 'node:http'
import { connect, createServer } from 'node:net'
import type { Socket } from 'node:net'
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { startDevProxy } from '../src/dev/proxy.ts'
import * as words from '../src/words.ts'
import { accepting, ask, closedOf, fake, front, frontUpgrades, gate, hasIpv6Loopback, keepingAgent, later, open, page, pageWith, unusedPort } from './dev-proxy-support.ts'
import type { Opened } from './dev-proxy-support.ts'

const HTML = { 'content-type': 'text/html; charset=utf-8' }
const IPV6 = await hasIpv6Loopback()

describe('a connection to the dev server that it closes', () => {
  it('between two requests: the second GET is asked again on a new connection and answered, and a POST is not repeated and fails once', async () => {
    const served = new Map<Socket, number>()
    const { dev, proxy, lines } = await front((req, res) => {
      const count = (served.get(req.socket) ?? 0) + 1
      served.set(req.socket, count)
      if (req.url === '/ok') { res.writeHead(201, { 'content-type': 'text/plain' }).end('created'); return }
      if (count > 1 || req.method === 'POST') { req.socket.destroy(); return }
      res.writeHead(200, { 'content-type': 'text/plain' }).end(`served ${req.url ?? ''}`)
    })
    const agent = keepingAgent()
    expect((await ask(proxy.port, '/a', { agent })).text()).toBe('served /a')
    const second = await ask(proxy.port, '/b', { agent })
    expect([second.status, second.text()]).toEqual([200, 'served /b'])
    expect(dev.seen.map((row) => [row.url, row.connection])).toEqual([['/a', 0], ['/b', 0], ['/b', 1]])

    const created = await ask(proxy.port, '/ok', { method: 'POST', body: 'once', agent })
    expect([created.status, created.text()]).toEqual([201, 'created'])
    const posted = await ask(proxy.port, '/post', { method: 'POST', body: 'once', agent })
    expect(posted.status).toBe(502)
    expect(posted.text()).toBe(words.devProxyUnreached(`127.0.0.1:${String(dev.port)}`, 'ECONNRESET'))
    expect(dev.seen.filter((row) => row.url === '/post')).toHaveLength(1)
    expect(lines).toEqual([words.devProxyUnreached(`127.0.0.1:${String(dev.port)}`, 'ECONNRESET')])
  })

  it('and never answers: a GET that is reset twice is a 502, not a loop', async () => {
    const { dev, proxy } = await front((req) => { req.socket.destroy() })
    const got = await ask(proxy.port, '/x')
    expect(got.status).toBe(502)
    expect(dev.seen).toHaveLength(2)
  })
})

describe('a dev server that ends an answer before its end', () => {
  it('is a 502 with the code when it was a page the proxy was reading', async () => {
    const { proxy } = await front((req, res) => {
      res.writeHead(200, { 'content-type': 'text/html', 'content-length': '5000' })
      res.write('<html>', () => { req.socket.destroy() })
    })
    const got = await page(proxy.port)
    expect([got.status, got.text()]).toEqual([502, expect.stringContaining('ECONNRESET')])
  })

  it('is an answer the browser sees cut short when it was streamed through', async () => {
    const { proxy } = await front((req, res) => {
      res.writeHead(200, { 'content-type': 'text/javascript', 'content-length': '5000' })
      res.write('export', () => { req.socket.destroy() })
    })
    await expect(ask(proxy.port, '/main.js')).rejects.toThrow()
  })

  it('is not asked again when the request has a body, whatever its method', async () => {
    const { dev, proxy } = await front((req) => { req.socket.destroy() })
    const got = await ask(proxy.port, '/x', { method: 'GET', body: 'a body', headers: { 'content-length': '6' } })
    expect(got.status).toBe(502)
    expect(dev.seen).toHaveLength(1)
  })
})

describe('a dev server that is down when a page is asked', () => {
  it('is a 502 with the error code, said once in the log, and then a page again when the dev server is up, with no restart of the proxy', async () => {
    const port = await unusedPort()
    const address = `127.0.0.1:${String(port)}`
    const lines: string[] = []
    const proxy = await startDevProxy({ upstream: new URL(`http://${address}`), port: 0, manifest: () => undefined, log: (line) => lines.push(line) })
    later(proxy.close)
    for (let tries = 0; tries < 2; tries += 1) {
      const down = await page(proxy.port)
      expect([down.status, down.headers['content-type'], down.text()]).toEqual([502, 'text/plain; charset=utf-8', words.devProxyUnreached(address, 'ECONNREFUSED')])
    }
    expect(lines).toEqual([words.devProxyUnreached(address, 'ECONNREFUSED')])
    await fake((req, res) => { res.writeHead(200, HTML).end(pageWith('x()')) }, { port })
    const up = await page(proxy.port)
    expect([up.status, up.text()]).toEqual([200, fitPage(pageWith('x()'), 'index.html').text])
    await page(proxy.port)
    expect(lines).toEqual([words.devProxyUnreached(address, 'ECONNREFUSED'), words.devProxyAnswers(address)])
  })

  it('is the same 502 through localhost, whose addresses are tried one after the other', async () => {
    const port = await unusedPort()
    const proxy = await startDevProxy({ upstream: new URL(`http://localhost:${String(port)}`), port: 0, manifest: () => undefined })
    later(proxy.close)
    const down = await page(proxy.port)
    expect([down.status, down.text()]).toEqual([502, words.devProxyUnreached(`localhost:${String(port)}`, 'ECONNREFUSED')])
  })

  it('is said again each time it goes down after it has answered', async () => {
    const dev = await fake((req, res) => { res.end('x') })
    const address = `127.0.0.1:${String(dev.port)}`
    const lines: string[] = []
    const proxy = await startDevProxy({ upstream: new URL(`http://${address}`), port: 0, manifest: () => undefined, log: (line) => lines.push(line) })
    later(proxy.close)
    await ask(proxy.port, '/')
    await dev.close()
    expect((await ask(proxy.port, '/')).status).toBe(502)
    expect(lines).toEqual([words.devProxyUnreached(address, 'ECONNREFUSED')])
  })
})

describe('an upstream address', () => {
  it('that is not http is refused when the proxy starts, with a sentence', async () => {
    await expect(startDevProxy({ upstream: new URL('https://localhost:5173'), port: 0, manifest: () => undefined })).rejects.toThrow(words.devProxyNotHttp('https://localhost:5173'))
  })

  it.skipIf(!IPV6)('may be an IPv6 literal, and its path is ignored: a request keeps its own', async () => {
    const dev = await fake((req, res) => { res.end(req.url ?? '') }, { host: '::1' })
    const proxy = await startDevProxy({ upstream: new URL(`http://[::1]:${String(dev.port)}/ignored/`), port: 0, manifest: () => undefined })
    later(proxy.close)
    expect((await ask(proxy.port, '/asked')).text()).toBe('/asked')
  })

  it('that is localhost is reached whichever family the dev server listens on, though this computer\'s localhost may name one only', async () => {
    const families: ('127.0.0.1' | '::1')[] = IPV6 ? ['127.0.0.1', '::1'] : ['127.0.0.1']
    for (const host of families) {
      const dev = await fake((req, res) => { res.writeHead(200, HTML).end(pageWith('x()')) }, { host })
      const proxy = await startDevProxy({ upstream: new URL(`http://localhost:${String(dev.port)}`), port: 0, manifest: () => undefined })
      later(proxy.close)
      const got = await page(proxy.port)
      expect([host, got.status, got.text()]).toEqual([host, 200, fitPage(pageWith('x()'), 'index.html').text])
    }
  })

  it.skipIf(!IPV6)('that is localhost carries a WebSocket to a dev server on ::1 as well', async () => {
    const { proxy } = await frontUpgrades(accepting(Buffer.alloc(0)), { host: '::1', throughLocalhost: true })
    const browser = await open(proxy.port, '/socket')
    expect((browser as Opened).status).toBe(101)
    later(async () => { (browser as Opened).socket.destroy() })
  })
})

describe('close()', () => {
  it('ends the listener, the connections it keeps, the answers still running and the piped upgrades, and the port can be bound again at once', async () => {
    const running = gate()
    const { dev, proxy, upgraded } = await frontUpgrades(accepting(Buffer.alloc(0)), {
      answer: (req, res) => {
        if (req.url !== '/events') { res.writeHead(200, { 'content-type': 'text/plain' }).end('x'); return }
        res.writeHead(200, { 'content-type': 'text/event-stream' })
        res.write('data: one\n\n')
        running.release()
      }
    })
    const agent = keepingAgent()
    await ask(proxy.port, '/idle', { agent })
    const stream = await new Promise<IncomingMessage>((done, fail) => {
      request({ host: '127.0.0.1', port: proxy.port, path: '/events', agent: false }, done).on('error', fail).end()
    })
    const streamEnded = new Promise<void>((done) => { stream.on('close', () => { done() }); stream.on('error', () => undefined) })
    await running.open
    const browser = (await open(proxy.port, '/socket')) as Opened
    const server = await upgraded(0)

    const port = proxy.port
    await proxy.close()
    await Promise.all([streamEnded, closedOf(browser.socket), closedOf(server.socket), ...dev.connections.map((connection) => connection.closed)])
    const refused = await new Promise<string>((done) => { connect({ host: '127.0.0.1', port }).once('error', (error: NodeJS.ErrnoException) => { done(error.code ?? '') }).once('connect', () => { done('connected') }) })
    expect(refused).toBe('ECONNREFUSED')
    await new Promise<void>((done, fail) => {
      const again = createServer()
      again.once('error', fail)
      again.listen(port, '127.0.0.1', () => { again.close(() => { done() }) })
    })
  })

  it('may be asked twice', async () => {
    const { proxy } = await front((req, res) => { res.end('x') })
    await proxy.close()
    await proxy.close()
  })

  it('leaves the proxy listening on 127.0.0.1 and nowhere else', async () => {
    const { proxy } = await front((req, res) => { res.end('x') })
    const reach = (host: string): Promise<string> => new Promise((done) => {
      connect({ host, port: proxy.port }).once('connect', function (this: Socket) { this.destroy(); done('connected') }).once('error', (error: NodeJS.ErrnoException) => { done(error.code ?? '') })
    })
    expect(await reach('127.0.0.1')).toBe('connected')
    if (IPV6) expect(await reach('::1')).toBe('ECONNREFUSED')
    if (process.platform === 'linux') expect(await reach('127.0.0.2')).toBe('ECONNREFUSED')
  })
})
