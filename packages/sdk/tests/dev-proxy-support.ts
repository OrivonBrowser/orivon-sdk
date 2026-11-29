// What the specs of the dev proxy share: a fake dev server on loopback (Node `http` and `net` only), the proxy in front of it,
// and a client that sends exactly the headers a spec asks for. Everything listens on 127.0.0.1 (or ::1) on a port the system
// picks, and is closed after the test that made it.
import { createHash } from 'node:crypto'
import { Agent, createServer, request } from 'node:http'
import type { IncomingHttpHeaders, IncomingMessage, Server, ServerResponse } from 'node:http'
import { connect, createServer as createNetServer } from 'node:net'
import type { Socket } from 'node:net'
import { afterEach } from 'vitest'
import { startDevProxy } from '../src/dev/proxy.ts'
import type { DevProxy } from '../src/dev/proxy.ts'

const closers: (() => Promise<void>)[] = []

afterEach(async () => {
  for (const close of closers.splice(0).reverse()) await close()
})

/** Something to close after the test, last made, first closed. */
export function later (close: () => Promise<void>): void {
  closers.push(close)
}

export interface Seen {
  method: string
  url: string
  headers: IncomingHttpHeaders
  rawHeaders: string[]
  /** Which connection of the server the request came on: two requests on one connection share it. */
  connection: number
}

export interface Connection {
  socket: Socket
  /** Settles when the connection is closed on both sides. */
  closed: Promise<void>
}

export interface Fake {
  port: number
  seen: Seen[]
  connections: Connection[]
  server: Server
  close: () => Promise<void>
}

export type Answer = (req: IncomingMessage, res: ServerResponse, seen: Seen) => void
export type Upgrade = (req: IncomingMessage, socket: Socket, head: Buffer) => void

export interface FakeOptions {
  host?: '127.0.0.1' | '::1'
  port?: number
  upgrade?: Upgrade
}

/** A dev server that answers each request with `answer`, and records what it was asked. */
export async function fake (answer: Answer, options: FakeOptions = {}): Promise<Fake> {
  const seen: Seen[] = []
  const connections: Connection[] = []
  const numbers = new Map<Socket, number>()
  const server = createServer((req, res) => {
    const row: Seen = { method: req.method ?? '', url: req.url ?? '', headers: req.headers, rawHeaders: req.rawHeaders, connection: numbers.get(req.socket) ?? -1 }
    seen.push(row)
    answer(req, res, row)
  })
  server.on('connection', (socket) => {
    numbers.set(socket, connections.length)
    connections.push({ socket, closed: new Promise((done) => socket.once('close', () => { done() })) })
  })
  if (options.upgrade !== undefined) server.on('upgrade', options.upgrade)
  await new Promise<void>((done, fail) => {
    server.once('error', fail)
    server.listen(options.port ?? 0, options.host ?? '127.0.0.1', done)
  })
  const address = server.address()
  const made: Fake = {
    port: typeof address === 'object' && address !== null ? address.port : 0,
    seen,
    connections,
    server,
    close: async () => {
      for (const connection of connections) connection.socket.destroy()
      await new Promise<void>((done) => { server.close(() => { done() }) })
    }
  }
  later(made.close)
  return made
}

export interface Fronted {
  dev: Fake
  proxy: DevProxy
  /** What the proxy logged. */
  lines: string[]
  /** The address a browser opens. */
  base: string
}

/** A fake dev server, and a proxy in front of it that answers `manifest`. */
export async function front (answer: Answer, manifest: () => Buffer | undefined = () => MANIFEST, options: FakeOptions = {}): Promise<Fronted> {
  const dev = await fake(answer, options)
  const lines: string[] = []
  const proxy = await startDevProxy({ upstream: new URL(`http://127.0.0.1:${String(dev.port)}`), port: 0, manifest, log: (line) => lines.push(line) })
  later(proxy.close)
  return { dev, proxy, lines, base: `http://127.0.0.1:${String(proxy.port)}` }
}

export const MANIFEST = Buffer.from('{"orivonApiVersion":1,"id":"com.example.dev","name":"Dev","version":"0.0.1","entry":"index.html"}')

/** What a browser sends when it opens a page, and what a script's request lacks. */
export const DOCUMENT = { 'sec-fetch-dest': 'document', accept: 'text/html,application/xhtml+xml,*/*;q=0.8', 'accept-encoding': 'gzip, br' }

export function pageWith (inline: string): string {
  return `<!doctype html><html><head><title>t</title></head><body><div id="app"></div><script>${inline}</script></body></html>`
}

export interface Got {
  status: number
  message: string
  headers: IncomingHttpHeaders
  rawHeaders: string[]
  body: Buffer
  text: () => string
}

export interface Ask {
  method?: string
  headers?: Record<string, string | string[]>
  body?: string | Buffer
  agent?: Agent
}

/** An agent that keeps its connections open between requests; closed after the test. */
export function keepingAgent (): Agent {
  const agent = new Agent({ keepAlive: true })
  later(async () => { agent.destroy() })
  return agent
}

/** One request, with the headers as given; the whole answer read. */
export function ask (port: number, path: string, how: Ask = {}): Promise<Got> {
  return new Promise((done, fail) => {
    const req = request({ host: '127.0.0.1', port, path, method: how.method ?? 'GET', headers: how.headers ?? {}, agent: how.agent ?? false }, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (chunk: Buffer) => chunks.push(chunk))
      res.on('error', fail)
      res.on('end', () => {
        const body = Buffer.concat(chunks)
        done({ status: res.statusCode ?? 0, message: res.statusMessage ?? '', headers: res.headers, rawHeaders: res.rawHeaders, body, text: () => body.toString('utf8') })
      })
    })
    req.on('error', fail)
    req.end(how.body)
  })
}

/** A page's request, as a browser makes it. */
export const page = (port: number, path = '/', headers: Record<string, string> = {}): Promise<Got> => ask(port, path, { headers: { ...DOCUMENT, ...headers } })

/** The addresses of the files a fitted page names: `./name` in a `src`. */
export function sources (text: string): string[] {
  return [...text.matchAll(/src="\.\/([^"]+)"/g)].map((found) => decodeURIComponent(found[1] ?? ''))
}

/** A port that nothing listens on. */
export async function unusedPort (): Promise<number> {
  const server = createNetServer()
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const address = server.address()
  const port = typeof address === 'object' && address !== null ? address.port : 0
  await new Promise<void>((done) => { server.close(() => { done() }) })
  return port
}

/** Whether this computer lets a program listen on ::1. */
export async function hasIpv6Loopback (): Promise<boolean> {
  const server = createNetServer()
  const ok = await new Promise<boolean>((done) => {
    server.once('error', () => { done(false) })
    server.listen(0, '::1', () => { done(true) })
  })
  if (ok) await new Promise<void>((done) => { server.close(() => { done() }) })
  return ok
}

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'
export const accepted = (key: string): string => createHash('sha1').update(`${key}${GUID}`).digest('base64')

/** The 101 answer to a WebSocket handshake, as a dev server writes it. */
export function handshake (req: IncomingMessage): string {
  const protocol = req.headers['sec-websocket-protocol']
  return `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accepted(String(req.headers['sec-websocket-key']))}\r\n${protocol === undefined ? '' : `Sec-WebSocket-Protocol: ${protocol}\r\n`}\r\n`
}

export interface Opened {
  status: number
  headers: IncomingHttpHeaders
  /** What came after the answer's last header in the same read. */
  head: Buffer
  socket: Socket
}

/** A WebSocket handshake through `port`; the answer when it is a 101, the refusal as it came otherwise. */
export function open (port: number, path: string, headers: Record<string, string> = {}): Promise<Opened | Got> {
  return new Promise((done, fail) => {
    const req = request({
      host: '127.0.0.1',
      port,
      path,
      agent: false,
      headers: { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': Buffer.from('0123456789abcdef').toString('base64'), ...headers }
    })
    req.on('upgrade', (res, socket, head) => { done({ status: res.statusCode ?? 0, headers: res.headers, head, socket }) })
    req.on('response', (res) => {
      const chunks: Buffer[] = []
      res.on('data', (chunk: Buffer) => chunks.push(chunk))
      res.on('end', () => {
        const body = Buffer.concat(chunks)
        done({ status: res.statusCode ?? 0, message: res.statusMessage ?? '', headers: res.headers, rawHeaders: res.rawHeaders, body, text: () => body.toString('utf8') })
      })
    })
    req.on('error', fail)
    req.end()
  })
}

/** A raw connection to `port` that has sent `bytes`. */
export function rawConnection (port: number, bytes: string | Buffer): Promise<Socket> {
  return new Promise((done, fail) => {
    const socket = connect({ host: '127.0.0.1', port }, () => { socket.write(bytes); done(socket) })
    socket.once('error', fail)
  })
}

/** The bytes a socket yields until it holds `length` of them. */
export function receive (socket: Socket, length: number, already: Buffer = Buffer.alloc(0)): Promise<Buffer> {
  return new Promise((done, fail) => {
    let held = already
    const check = (): void => {
      if (held.length < length) return
      socket.off('data', onData)
      done(held)
    }
    const onData = (chunk: Buffer): void => { held = Buffer.concat([held, chunk]); check() }
    socket.on('data', onData)
    socket.once('error', fail)
    socket.once('close', () => { if (held.length < length) fail(new Error(`the socket closed after ${String(held.length)} of ${String(length)} bytes`)) })
    check()
  })
}

/** A promise settled by the test that holds `release`. */
export function gate (): { open: Promise<void>, release: () => void } {
  let release: () => void = () => undefined
  const open = new Promise<void>((done) => { release = done })
  return { open, release }
}

export function closedOf (socket: Socket): Promise<void> {
  return new Promise((done) => {
    if (socket.destroyed) done()
    else socket.once('close', () => { done() })
  })
}

export interface Upgraded {
  url: string
  headers: IncomingHttpHeaders
  rawHeaders: string[]
  socket: Socket
  /** The bytes the dev server has had from the browser, once there are `length` of them. */
  received: (length: number) => Promise<Buffer>
}

export interface Behind {
  dev: Fake
  proxy: DevProxy
  /** The nth upgrade the dev server is given, as soon as it is. */
  upgraded: (index: number) => Promise<Upgraded>
}

export interface UpgradeOptions {
  /** How the dev server answers an ordinary request; by default with nothing. */
  answer?: Answer
  /** The family the dev server listens on. */
  host?: '127.0.0.1' | '::1'
  /** The proxy is given `localhost` as the dev server's address instead of the one it listens on. */
  throughLocalhost?: boolean
}

/** A dev server that treats each upgrade as `behaviour` says, and the proxy in front of it. */
export async function frontUpgrades (behaviour: (req: IncomingMessage, socket: Socket) => void, how: UpgradeOptions = {}): Promise<Behind> {
  const list: Upgraded[] = []
  const waiting: { index: number, done: (upgraded: Upgraded) => void }[] = []
  const dev = await fake(how.answer ?? ((req, res) => { res.end() }), {
    ...(how.host === undefined ? {} : { host: how.host }),
    upgrade: (req, socket, head) => {
      let held = head
      const wanting: { length: number, done: (bytes: Buffer) => void }[] = []
      const settle = (): void => {
        for (const want of wanting.filter((one) => held.length >= one.length)) {
          wanting.splice(wanting.indexOf(want), 1)
          want.done(held)
        }
      }
      socket.on('data', (chunk: Buffer) => { held = Buffer.concat([held, chunk]); settle() })
      const upgraded: Upgraded = {
        url: req.url ?? '',
        headers: req.headers,
        rawHeaders: req.rawHeaders,
        socket,
        received: (length) => new Promise((done) => { wanting.push({ length, done }); settle() })
      }
      list.push(upgraded)
      for (const waiter of waiting.filter((one) => one.index < list.length)) waiter.done(list[waiter.index] as Upgraded)
      behaviour(req, socket)
    }
  })
  const proxy = await startDevProxy({ upstream: new URL(`http://${how.throughLocalhost === true ? 'localhost' : '127.0.0.1'}:${String(dev.port)}`), port: 0, manifest: () => undefined })
  later(proxy.close)
  return {
    dev,
    proxy,
    upgraded: (index) => new Promise((done) => {
      const found = list[index]
      if (found !== undefined) done(found)
      else waiting.push({ index, done })
    })
  }
}

/** A dev server that accepts the upgrade, sends `greeting` right behind its 101, and closes when the browser does. */
export const accepting = (greeting: Buffer): ((req: IncomingMessage, socket: Socket) => void) => (req, socket) => {
  socket.write(Buffer.concat([Buffer.from(handshake(req)), greeting]))
  socket.on('end', () => { socket.end() })
  socket.on('error', () => undefined)
}

/** What a server answers to `bytes` written to a connection of its own, read until the server closes it. */
export function exchange (port: number, bytes: string): Promise<string> {
  return new Promise((done, fail) => {
    const chunks: Buffer[] = []
    const socket = connect({ host: '127.0.0.1', port }, () => { socket.write(bytes) })
    socket.on('data', (chunk: Buffer) => chunks.push(chunk))
    socket.once('error', fail)
    socket.once('close', () => { done(Buffer.concat(chunks).toString('latin1')) })
  })
}

/** A posted body so large that a dev server which answers on the request's head has not read it when it answers. */
export const BODY_SIZE = 32 * 1024 * 1024

export interface Reply {
  status: number
  text: string
}

/**
 * A POST of `size` bytes, sent as a client does that goes on sending while it reads: the answer read to the end, a connection closed under it taken
 * for no error. The client never closes its own side: a server that sees that closes the connection before it answers.
 */
export function postBody (port: number, site: string, size = BODY_SIZE): Promise<Reply> {
  return new Promise((done) => {
    const socket = connect(port, '127.0.0.1')
    const got: Buffer[] = []
    socket.on('data', (chunk) => got.push(chunk))
    socket.on('error', () => undefined)
    socket.on('close', () => {
      const text = Buffer.concat(got).toString('latin1')
      done({ status: Number(/^HTTP\/1\.1 (\d+)/.exec(text)?.[1] ?? 0), text: text.split('\r\n\r\n').slice(1).join('\r\n\r\n') })
    })
    socket.write(`POST /api/upload HTTP/1.1\r\nHost: 127.0.0.1:${String(port)}\r\n${site}Content-Type: application/x-www-form-urlencoded\r\nContent-Length: ${String(size)}\r\nConnection: close\r\n\r\n`)
    socket.write(Buffer.alloc(size, 0x61))
  })
}
