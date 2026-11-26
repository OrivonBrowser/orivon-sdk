// Who may use the proxy: a request is for 127.0.0.1, localhost or [::1] (any port, any letter case), and a WebSocket is opened by a
// page the proxy served or by a tool that sends no Origin. A page on another site, whose name has been pointed at this computer,
// is neither: it gets a 403 and nothing of the dev server, the manifest or a kept file.
import { describe, expect, it } from 'vitest'
import * as words from '../src/words.ts'
import { accepting, ask, DOCUMENT, exchange, front, frontUpgrades, later, open, page, pageWith, sources } from './dev-proxy-support.ts'
import type { Got, Opened } from './dev-proxy-support.ts'

const HTML = { 'content-type': 'text/html; charset=utf-8' }
const isOpened = (value: Opened | Got): value is Opened => 'socket' in value

const ALLOWED = ['127.0.0.1', '127.0.0.1:4780', 'localhost', 'localhost:5173', 'LocalHost:80', 'LOCALHOST', '[::1]', '[::1]:4780']
const REFUSED = [
  'evil.example', 'evil.example:4780', 'localhost.evil.example', '127.0.0.1.evil.example', 'xlocalhost', 'localhost.', 'localhost.:4780',
  '127.0.0.2', '127.0.0.1.', '0.0.0.0', '[::2]', '[::ffff:127.0.0.1]', '::1', 'localhost:', 'localhost:abc', '127.0.0.1:99999999999a', 'localhost, evil.example'
]

describe('the Host of a request', () => {
  it.each(ALLOWED)('may be %s: the dev server is asked, with the Host as it was sent', async (host) => {
    const { proxy, dev } = await front((req, res) => { res.writeHead(200, { 'content-type': 'text/plain' }).end('the dev server') })
    const got = await ask(proxy.port, '/x', { headers: { Host: host } })
    expect([got.status, got.text()]).toEqual([200, 'the dev server'])
    expect(dev.seen[0]?.headers.host).toBe(host)
  })

  it.each(REFUSED)('is refused when it is %j: a 403 with a sentence, and nothing of the dev server, the manifest or a kept file', async (host) => {
    const { proxy, dev, lines } = await front((req, res) => { res.writeHead(200, HTML).end(pageWith('x()')) })
    const kept = sources((await page(proxy.port)).text())[0] ?? ''
    const asked = dev.seen.length
    const sentence = words.devProxyForeignHost(host)
    for (const path of ['/', '/x', '/.well-known/orivon.json', `/${kept}`]) {
      const got = await ask(proxy.port, path, { headers: { ...DOCUMENT, Host: host } })
      expect([got.status, got.headers['content-type'], got.text()], path).toEqual([403, 'text/plain; charset=utf-8', sentence])
    }
    const head = await ask(proxy.port, '/', { method: 'HEAD', headers: { Host: host } })
    expect([head.status, head.body.length]).toEqual([403, 0])
    const posted = await ask(proxy.port, '/x', { method: 'POST', body: 'a body', headers: { Host: host } })
    expect(posted.status).toBe(403)
    expect(dev.seen).toHaveLength(asked)
    expect(lines).toEqual([sentence])
  })

  it('is said once for each host that is refused, not at each request', async () => {
    const { proxy, lines } = await front((req, res) => { res.end('x') })
    for (const host of ['evil.example', 'evil.example', 'other.example', 'evil.example', 'other.example']) await ask(proxy.port, '/', { headers: { Host: host } })
    expect(lines).toEqual([words.devProxyForeignHost('evil.example'), words.devProxyForeignHost('other.example')])
  })

  it('is refused when the request has none (HTTP/1.0), and when it has two', async () => {
    const { proxy, dev, lines } = await front((req, res) => { res.end('x') })
    const none = await exchange(proxy.port, 'GET / HTTP/1.0\r\n\r\n')
    expect(none).toMatch(/^HTTP\/1\.1 403 Forbidden\r\n/)
    expect(none.endsWith(`\r\n\r\n${words.devProxyNoHost}`)).toBe(true)
    const two = await exchange(proxy.port, `GET / HTTP/1.1\r\nHost: 127.0.0.1:${String(proxy.port)}\r\nHost: evil.example\r\nConnection: close\r\n\r\n`)
    const sentence = words.devProxyForeignHost(`127.0.0.1:${String(proxy.port)}, evil.example`)
    expect(two).toMatch(/^HTTP\/1\.1 403 Forbidden\r\n/)
    expect(two.endsWith(`\r\n\r\n${sentence}`)).toBe(true)
    expect(dev.seen).toEqual([])
    expect(lines).toEqual([words.devProxyNoHost, sentence])
  })
})

describe('the Origin of a WebSocket', () => {
  it('may be absent, or the proxy\'s own page at any of the three names: the dev server then sees the Host and the Origin as sent', async () => {
    const { proxy, upgraded } = await frontUpgrades(accepting(Buffer.alloc(0)))
    const port = String(proxy.port)
    const origins = [undefined, `http://127.0.0.1:${port}`, `http://localhost:${port}`, `http://[::1]:${port}`, `HTTP://LocalHost:${port}`]
    for (const [index, origin] of origins.entries()) {
      const hosts = [`127.0.0.1:${port}`, `localhost:${port}`]
      const browser = await open(proxy.port, '/?token=abc', { Host: hosts[index % 2] ?? '', ...(origin === undefined ? {} : { Origin: origin }) })
      if (!isOpened(browser)) throw new Error(`${String(origin)} was answered ${String(browser.status)}`)
      later(async () => { browser.socket.destroy() })
      const server = await upgraded(index)
      expect(server.headers.origin).toBe(origin)
      expect(server.headers.host).toBe(hosts[index % 2])
    }
  })

  it.each([
    ['another site', 'http://evil.example'],
    ['another site at the proxy\'s port', 'http://evil.example:{port}'],
    ['https', 'https://127.0.0.1:{port}'],
    ['another port', 'http://127.0.0.1:1'],
    ['no port', 'http://127.0.0.1'],
    ['null', 'null'],
    ['a path', 'http://127.0.0.1:{port}/page'],
    ['two origins', 'http://127.0.0.1:{port}, http://evil.example'],
    ['a name that only starts like a loopback one', 'http://localhost.evil.example:{port}'],
    ['localhost with a dot', 'http://localhost.:{port}'],
    ['the empty origin', '']
  ])('is refused when it is %s: a 403 with a sentence, and no connection to the dev server', async (name, template) => {
    const { proxy, dev } = await frontUpgrades(accepting(Buffer.alloc(0)))
    const origin = template.replace('{port}', String(proxy.port))
    const refused = await open(proxy.port, '/?token=abc', { Origin: origin })
    if (isOpened(refused)) throw new Error('the upgrade was accepted')
    expect([refused.status, refused.headers['content-type'], refused.text()]).toEqual([403, 'text/plain; charset=utf-8', words.devProxyForeignOrigin(origin)])
    expect(dev.connections).toHaveLength(0)
  })

  it('is refused when the Host is foreign too, with the sentence about the Host, and said once for each origin', async () => {
    const { proxy, dev } = await frontUpgrades(accepting(Buffer.alloc(0)))
    const refused = await open(proxy.port, '/', { Host: 'evil.example', Origin: `http://127.0.0.1:${String(proxy.port)}` })
    if (isOpened(refused)) throw new Error('the upgrade was accepted')
    expect([refused.status, refused.text()]).toEqual([403, words.devProxyForeignHost('evil.example')])
    expect(dev.connections).toHaveLength(0)
  })

  it('is said once for each origin that is refused', async () => {
    const lines: string[] = []
    const { startDevProxy } = await import('../src/dev/proxy.ts')
    const proxy = await startDevProxy({ upstream: new URL('http://127.0.0.1:1'), port: 0, manifest: () => undefined, log: (line) => lines.push(line) })
    later(proxy.close)
    for (const origin of ['http://evil.example', 'http://evil.example', 'http://other.example']) await open(proxy.port, '/', { Origin: origin })
    expect(lines).toEqual([words.devProxyForeignOrigin('http://evil.example'), words.devProxyForeignOrigin('http://other.example')])
  })
})
