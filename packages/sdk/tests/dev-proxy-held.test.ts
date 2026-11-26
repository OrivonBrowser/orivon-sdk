// How much of an HTML answer the proxy holds to fit it: 16 MiB, whole page or what it decodes to. An answer that passes it is sent as
// received from the first byte, streamed from there on, with one finding for the page.
import { request } from 'node:http'
import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { warning } from '../src/findings.ts'
import { MAX_HELD_BYTES } from '../src/dev/proxy-fit.ts'
import * as words from '../src/words.ts'
import { MAX_ASSET_BYTES } from '../src/synced/bundle-hash.ts'
import { ask, front, gate, page } from './dev-proxy-support.ts'

const HTML = { 'content-type': 'text/html; charset=utf-8' }
const START = '<!doctype html><html><body><script>a()</script>'
const FILLER = Buffer.alloc(1024 * 1024, 0x20)

describe('what the proxy holds to fit a page', () => {
  it('is 16 MiB, a quarter of the bundle\'s limit for one file, which bounds download and disk and not the memory the fitting of a page costs', () => {
    expect(MAX_HELD_BYTES).toBe(16 * 1024 * 1024)
    expect(MAX_HELD_BYTES * 4).toBe(MAX_ASSET_BYTES)
  })

  it('stops at the limit when an answer never ends: it is sent as received from its first byte, streamed on, with one finding, and the dev server is let go when the browser leaves', async () => {
    let written = 0
    let closed = false
    const left = gate()
    const { proxy, lines } = await front((req, res) => {
      res.writeHead(200, HTML)
      res.on('close', () => { closed = true; left.release() })
      res.write(START)
      written += START.length
      const pump = (): void => {
        while (!closed) {
          written += FILLER.length
          if (!res.write(FILLER)) { res.once('drain', pump); return }
        }
      }
      pump()
    })
    const first = await new Promise<{ status: number, headers: Record<string, string | string[] | undefined>, head: string, written: number, leave: () => void }>((done, fail) => {
      const asked = request({ host: '127.0.0.1', port: proxy.port, path: '/', agent: false, headers: { 'sec-fetch-dest': 'document' } }, (res) => {
        res.once('data', (chunk: Buffer) => {
          done({ status: res.statusCode ?? 0, headers: res.headers, head: chunk.toString('utf8', 0, START.length), written, leave: () => { asked.destroy() } })
        })
      })
      asked.on('error', fail)
      asked.end()
    })
    expect(first.status).toBe(200)
    expect(first.head).toBe(START)
    // Nothing reached the browser before the limit was passed, and the dev server was not let run on far beyond it (its socket buffers aside).
    expect(first.written).toBeGreaterThan(MAX_HELD_BYTES)
    expect(first.written).toBeLessThan(MAX_HELD_BYTES * 2)
    expect(first.headers['cache-control']).toBeUndefined()
    expect(first.headers['content-length']).toBeUndefined()
    first.leave()
    await left.open
    expect(lines).toEqual([words.findingLine(warning('index.html', words.devProxyTooLarge(MAX_HELD_BYTES)))])
  })

  it('is also the limit of what a compressed answer may become: past it the compressed bytes go as they came', async () => {
    const big = gzipSync(Buffer.concat([Buffer.from(START), Buffer.alloc(MAX_HELD_BYTES + 1024, 0x20)]))
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, { ...HTML, 'content-encoding': 'gzip' }).end(big) })
    const got = await page(proxy.port)
    expect(got.body.equals(big)).toBe(true)
    expect(got.headers['content-encoding']).toBe('gzip')
    expect(lines).toEqual([words.findingLine(warning('index.html', words.devProxyTooLarge(MAX_HELD_BYTES)))])
  })

  it('holds an answer just under the limit and fits it', async () => {
    const text = `${START}${' '.repeat(MAX_HELD_BYTES - START.length - 64)}</body></html>`
    const { proxy, lines } = await front((req, res) => { res.writeHead(200, HTML).end(text) })
    const got = await page(proxy.port)
    expect(got.headers['cache-control']).toBe('no-cache')
    expect(got.text()).toContain('<link rel="orivon-manifest"')
    expect(lines).toEqual([])
    expect((await ask(proxy.port, '/.well-known/orivon.json')).status).toBe(200)
  })
})
