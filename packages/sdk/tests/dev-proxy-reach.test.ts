// How the proxy reaches a dev server that listens on one loopback family: a connection that timed out before any byte went out is
// asked again once, and a new connection goes first to the address where the dev server answered, then to the others. The lookup the
// proxy is given names the addresses and fails when a spec says so; nothing waits for a clock, and nothing is sent beyond this computer.
import { request } from 'node:http'
import type { LookupAddress } from 'node:dns'
import type { LookupFunction } from 'node:net'
import { describe, expect, it } from 'vitest'
import { startDevProxy } from '../src/dev/proxy.ts'
import type { DevProxy } from '../src/dev/proxy.ts'
import * as words from '../src/words.ts'
import { accepting, ask, fake, gate, hasIpv6Loopback, later, open, unusedPort } from './dev-proxy-support.ts'
import type { Answer, Opened } from './dev-proxy-support.ts'

const IPV6 = await hasIpv6Loopback()
const V4: LookupAddress = { address: '127.0.0.1', family: 4 }
const V6: LookupAddress = { address: '::1', family: 6 }

/** What a connection ends in when no address answered within its window. */
const timedOut = (): NodeJS.ErrnoException => Object.assign(new Error('connect ETIMEDOUT'), { code: 'ETIMEDOUT' })

interface Names {
  lookup: LookupFunction
  /** How many times the proxy asked for an address. */
  calls: () => number
  /** Settles at the first ask. */
  asked: Promise<void>
}

/** `localhost` as a computer names it: `order` for each ask, except the first `failures`, which end in a timeout, and every one waits for `held` when it is given. */
function names (order: LookupAddress[], failures = 0, held?: Promise<void>): Names {
  let calls = 0
  let first: () => void = () => undefined
  const asked = new Promise<void>((done) => { first = done })
  const lookup: LookupFunction = (_host, options, callback) => {
    calls += 1
    first()
    const failing = calls <= failures
    const answer = (): void => {
      if (failing) callback(timedOut(), '')
      else if (options.all === true) callback(null, order)
      else callback(null, order[0]?.address ?? '', order[0]?.family)
    }
    if (held === undefined) answer()
    else void held.then(answer)
  }
  return { lookup, calls: () => calls, asked }
}

/** A proxy to the dev server at `localhost` on `port`, whose addresses are what `lookup` says. */
async function through (port: number, lookup: LookupFunction, log?: (line: string) => void): Promise<DevProxy> {
  const proxy = await startDevProxy({ upstream: new URL(`http://localhost:${String(port)}`), port: 0, manifest: () => undefined, lookup, ...(log === undefined ? {} : { log }) })
  later(proxy.close)
  return proxy
}

const says = (text: string): Answer => (_req, res) => { res.writeHead(200, { 'content-type': 'text/plain' }).end(text) }

/** A request on a connection of its own, which the proxy never keeps: it is a new connection to the dev server. */
const post = async (port: number): Promise<string> => (await ask(port, '/', { method: 'POST', body: 'x' })).text()

/** Lets what is already queued run, I/O included. */
async function turns (count: number): Promise<void> {
  for (let turn = 0; turn < count; turn += 1) await new Promise<void>((done) => { setImmediate(done) })
}

describe('a first connection to the dev server that timed out', () => {
  it.skipIf(!IPV6)('is asked again once, so a page of a dev server on ::1 only is answered', async () => {
    const dev = await fake(says('from ::1'), { host: '::1' })
    const named = names([V6, V4], 1)
    const proxy = await through(dev.port, named.lookup)
    const got = await ask(proxy.port, '/')
    expect([got.status, got.text()]).toEqual([200, 'from ::1'])
    expect(named.calls()).toBe(2)
    expect(dev.seen).toHaveLength(1)
  })

  it('is asked again once, so a page of a dev server on 127.0.0.1 only is answered', async () => {
    const dev = await fake(says('from 127.0.0.1'), { host: '127.0.0.1' })
    const named = names([V6, V4], 1)
    const proxy = await through(dev.port, named.lookup)
    const got = await ask(proxy.port, '/')
    expect([got.status, got.text()]).toEqual([200, 'from 127.0.0.1'])
    expect(named.calls()).toBe(2)
    expect(dev.seen).toHaveLength(1)
  })

  it('is not asked a third time: two timeouts are a 502 that names the code, said once in the log', async () => {
    const dev = await fake(says('never'))
    const named = names([V4], 2)
    const lines: string[] = []
    const proxy = await through(dev.port, named.lookup, (line) => lines.push(line))
    const got = await ask(proxy.port, '/')
    const address = `localhost:${String(dev.port)}`
    expect([got.status, got.text()]).toEqual([502, words.devProxyUnreached(address, 'ETIMEDOUT')])
    expect(named.calls()).toBe(2)
    expect(dev.seen).toEqual([])
    expect(lines).toEqual([words.devProxyUnreached(address, 'ETIMEDOUT')])
  })

  it('is not asked again when the request has a body, which was read once', async () => {
    const dev = await fake(says('never'))
    const named = names([V4], 1)
    const proxy = await through(dev.port, named.lookup)
    const got = await ask(proxy.port, '/', { method: 'POST', body: 'once' })
    expect([got.status, got.text()]).toEqual([502, words.devProxyUnreached(`localhost:${String(dev.port)}`, 'ETIMEDOUT')])
    expect(named.calls()).toBe(1)
  })

  it('is not asked again when the browser has left meanwhile', async () => {
    const dev = await fake(says('never'))
    const held = gate()
    const named = names([V4], 1, held.open)
    const proxy = await through(dev.port, named.lookup)
    const leaving = request({ host: '127.0.0.1', port: proxy.port, path: '/', agent: false })
    const left = new Promise<void>((done) => { leaving.on('close', () => { done() }) })
    leaving.on('error', () => undefined)
    leaving.end()
    await named.asked
    leaving.destroy()
    await left
    await turns(10)
    held.release()
    await turns(10)
    expect(named.calls()).toBe(1)
    expect(dev.seen).toEqual([])
  })

  it('is not asked again after an answer began: a page cut short is sent to the dev server once', async () => {
    const dev = await fake((req, res) => {
      res.writeHead(200, { 'content-type': 'text/javascript', 'content-length': '5000' })
      res.write('export', () => { req.socket.destroy() })
    })
    const proxy = await through(dev.port, names([V4]).lookup)
    await expect(ask(proxy.port, '/main.js')).rejects.toThrow()
    await turns(10)
    expect(dev.seen).toHaveLength(1)
  })
})

describe('a request that is sent again after a connection that timed out', () => {
  it.each(['GET', 'HEAD', 'OPTIONS'])('is a %s with no body', async (method) => {
    const dev = await fake(says('answered'))
    const named = names([V4], 1)
    const proxy = await through(dev.port, named.lookup)
    expect((await ask(proxy.port, '/', { method })).status).toBe(200)
    expect(named.calls()).toBe(2)
  })

  it.each(['POST', 'PUT', 'DELETE', 'PATCH'])('is not a %s, with a body or without one', async (method) => {
    const dev = await fake(says('answered'))
    const named = names([V4], 1)
    const proxy = await through(dev.port, named.lookup)
    expect((await ask(proxy.port, '/', { method })).status).toBe(502)
    expect(named.calls()).toBe(1)
    expect(dev.seen).toEqual([])
  })

  it('is not a GET that has a body', async () => {
    const dev = await fake(says('answered'))
    const named = names([V4], 1)
    const proxy = await through(dev.port, named.lookup)
    expect((await ask(proxy.port, '/', { method: 'GET', body: 'x', headers: { 'content-length': '1' } })).status).toBe(502)
    expect(named.calls()).toBe(1)
  })
})

describe('the address where the dev server was found', () => {
  it.skipIf(!IPV6)('is where every new connection goes first: a program on 127.0.0.1 at the same port, which localhost names first, is not asked', async () => {
    const port = await unusedPort()
    await fake(says('the dev server'), { host: '::1', port })
    await fake(says('another program'), { host: '127.0.0.1', port })
    const unaided = await through(port, names([V4, V6]).lookup)
    expect(await post(unaided.port)).toBe('another program')
    const told = await through(port, names([V4, V6]).lookup)
    told.found('::1')
    expect(await post(told.port)).toBe('the dev server')
    expect(await post(told.port)).toBe('the dev server')
  })

  it.skipIf(!IPV6)('is where a WebSocket goes first too', async () => {
    const port = await unusedPort()
    await fake(says('unused'), { host: '::1', port, upgrade: accepting(Buffer.from('the dev server')) })
    await fake(says('unused'), { host: '127.0.0.1', port, upgrade: accepting(Buffer.from('another program')) })
    const greeted = async (proxy: DevProxy): Promise<string> => (await open(proxy.port, '/socket') as Opened).head.toString()
    expect(await greeted(await through(port, names([V4, V6]).lookup))).toBe('another program')
    const told = await through(port, names([V4, V6]).lookup)
    told.found('::1')
    expect(await greeted(told)).toBe('the dev server')
  })

  it.skipIf(!IPV6)('is taken from the first answer while none is known: the dev server on ::1 is asked first from then on, though localhost names 127.0.0.1 first, and a refusal there falls back to the other addresses', async () => {
    const port = await unusedPort()
    await fake(says('the dev server'), { host: '::1', port })
    const proxy = await through(port, names([V4, V6]).lookup)
    expect(await post(proxy.port)).toBe('the dev server')
    let other = await fake(says('another program'), { host: '127.0.0.1', port })
    expect(await post(proxy.port)).toBe('the dev server')
    await other.close()
    expect(await post(proxy.port)).toBe('the dev server')
    other = await fake(says('another program'), { host: '127.0.0.1', port })
    expect(await post(proxy.port)).toBe('the dev server')
  })

  it.skipIf(!IPV6)('is taken from no answer after the first: a restart of the dev server, while another program answers the other family at the same port, does not move the proxy to that program', async () => {
    const port = await unusedPort()
    let dev = await fake(says('the dev server'), { host: '127.0.0.1', port })
    await fake(says('another program'), { host: '::1', port })
    const proxy = await through(port, names([V4, V6]).lookup)
    expect(await post(proxy.port)).toBe('the dev server')
    await dev.close()
    expect(await post(proxy.port)).toBe('another program')
    dev = await fake(says('the dev server'), { host: '127.0.0.1', port })
    expect(await post(proxy.port)).toBe('the dev server')
    expect(await post(proxy.port)).toBe('the dev server')
  })

  it.skipIf(!IPV6)('is the one the wait found: four requests, a dev server that is gone for one of them, and the other family answering meanwhile, end where they began', async () => {
    const port = await unusedPort()
    let dev = await fake(says('the dev server'), { host: '127.0.0.1', port })
    await fake(says('another program'), { host: '::1', port })
    const proxy = await through(port, names([V4, V6]).lookup)
    proxy.found('127.0.0.1')
    const steps = [await post(proxy.port)]
    await dev.close()
    steps.push(await post(proxy.port))
    dev = await fake(says('the dev server'), { host: '127.0.0.1', port })
    steps.push(await post(proxy.port), await post(proxy.port))
    expect(steps).toEqual(['the dev server', 'another program', 'the dev server', 'the dev server'])
  })

  it.skipIf(!IPV6)('is still the wait\'s to change: what it finds replaces what an answer taught', async () => {
    const port = await unusedPort()
    await fake(says('on ::1'), { host: '::1', port })
    await fake(says('on 127.0.0.1'), { host: '127.0.0.1', port })
    const proxy = await through(port, names([V4, V6]).lookup)
    expect(await post(proxy.port)).toBe('on 127.0.0.1')
    proxy.found('::1')
    expect(await post(proxy.port)).toBe('on ::1')
  })

  it.skipIf(!IPV6)('is left for the other family when the dev server moves there between two requests, and reached again when it moves back', async () => {
    const port = await unusedPort()
    const proxy = await through(port, names([V6, V4]).lookup)
    let dev = await fake(says('on ::1'), { host: '::1', port })
    expect((await ask(proxy.port, '/')).text()).toBe('on ::1')
    await dev.close()
    dev = await fake(says('on 127.0.0.1'), { host: '127.0.0.1', port })
    expect((await ask(proxy.port, '/')).text()).toBe('on 127.0.0.1')
    await dev.close()
    dev = await fake(says('on ::1 again'), { host: '::1', port })
    expect((await ask(proxy.port, '/')).text()).toBe('on ::1 again')
  })
})
