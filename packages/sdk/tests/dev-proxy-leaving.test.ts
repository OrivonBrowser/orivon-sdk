// A browser that leaves is not answered, and what it left is not kept: once the response is closed the request to the dev server is
// not sent again, no answer is piped into the response, and the connection to the dev server ends. The connections kept for
// requests that can be repeated are bounded in number, in idle time and in what stays idle.
import { request } from 'node:http'
import { describe, expect, it } from 'vitest'
import { createPool, POOL_LIMITS } from '../src/dev/proxy-upstream.ts'
import { DOCUMENT, fake, front, later } from './dev-proxy-support.ts'

const delay = (ms: number): Promise<void> => new Promise((done) => { setTimeout(done, ms) })

async function until (found: () => boolean, what: string): Promise<void> {
  for (let waited = 0; !found(); waited += 5) {
    if (waited > 4000) throw new Error(`never: ${what}`)
    await delay(5)
  }
}

describe('a browser that leaves before the answer head', () => {
  it.each(['GET', 'HEAD', 'OPTIONS'])('is not asked for again on a %s: the dev server has one request, and the connection to it is closed', async (method) => {
    const answered: string[] = []
    const { proxy, dev } = await front((req, res) => {
      // The first request is never answered; a second one would be, with a body that fills the sockets.
      if (dev.seen.length === 1) return
      answered.push(req.url ?? '')
      res.writeHead(200, { 'content-type': 'application/octet-stream' }).end(Buffer.alloc(2 * 1024 * 1024))
    })
    const asked = request({ host: '127.0.0.1', port: proxy.port, path: '/slow', method, agent: false, headers: DOCUMENT })
    asked.on('error', () => undefined)
    asked.end()
    await until(() => dev.seen.length === 1, 'the dev server is asked')
    asked.destroy()
    await (dev.connections[0] as { closed: Promise<void> }).closed
    await delay(250)
    expect(dev.seen).toHaveLength(1)
    expect(dev.connections).toHaveLength(1)
    expect(answered).toEqual([])
    expect(dev.connections.every((connection) => connection.socket.destroyed)).toBe(true)
  })

  it('does not hold the dev server\'s connection when it leaves while the answer streams', async () => {
    let closed = false
    const { proxy, dev } = await front((req, res) => {
      res.writeHead(200, { 'content-type': 'application/octet-stream' })
      res.on('close', () => { closed = true })
      const pump = (): void => { while (!closed) if (!res.write(Buffer.alloc(64 * 1024))) { res.once('drain', pump); return } }
      pump()
    })
    await new Promise<void>((done) => {
      const asked = request({ host: '127.0.0.1', port: proxy.port, path: '/stream', agent: false }, (res) => {
        res.once('data', () => { asked.destroy(); done() })
      })
      asked.on('error', () => undefined)
      asked.end()
    })
    await (dev.connections[0] as { closed: Promise<void> }).closed
    expect(dev.seen).toHaveLength(1)
    expect(closed).toBe(true)
  })
})

describe('the connections kept for requests that can be repeated', () => {
  it('are bounded: a number open, a number idle, and a time an idle one is kept', () => {
    expect(POOL_LIMITS.maxSockets).toBeGreaterThanOrEqual(16)
    expect(POOL_LIMITS.maxSockets).toBeLessThanOrEqual(256)
    expect(POOL_LIMITS.maxFreeSockets).toBeLessThanOrEqual(32)
    expect(POOL_LIMITS.timeout).toBeGreaterThanOrEqual(1000)
    expect(POOL_LIMITS.timeout).toBeLessThanOrEqual(60000)
    const pool = createPool()
    later(async () => { pool.destroy() })
    expect([pool.maxSockets, pool.maxFreeSockets]).toEqual([POOL_LIMITS.maxSockets, POOL_LIMITS.maxFreeSockets])
  })

  it('let an idle connection go after the time they are given, and keep one that is waiting for an answer', async () => {
    const pool = createPool({ maxSockets: 4, maxFreeSockets: 4, timeout: 100 })
    later(async () => { pool.destroy() })
    const dev = await fake((req, res) => {
      if (req.url === '/late') setTimeout(() => { res.end('late') }, 350)
      else res.end('now')
    })
    const get = (path: string): Promise<string> => new Promise((done, fail) => {
      request({ host: '127.0.0.1', port: dev.port, path, agent: pool }, (res) => {
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer) => chunks.push(chunk))
        res.on('end', () => { done(Buffer.concat(chunks).toString()) })
      }).on('error', fail).end()
    })
    expect(await get('/late')).toBe('late')
    expect(await get('/now')).toBe('now')
    await Promise.all(dev.connections.map((connection) => connection.closed))
    expect(dev.connections).toHaveLength(1)
  })
})
