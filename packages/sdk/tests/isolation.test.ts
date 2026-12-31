// An isolated site's two headers from each server of the SDK: on every answer where the composed manifest says
// `crossOriginIsolated`, a plugin's value among it, and on none where it does not.
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { describe, expect, it, vi } from 'vitest'
import { servePages } from '../src/adapters/static-serve.ts'
import { run as dev } from '../src/commands/dev.ts'
import { startDevProxy } from '../src/dev/proxy.ts'
import { holdSite } from '../src/preview/answer.ts'
import { listen } from '../src/preview/serve.ts'
import { walkSite } from '../src/bundle/walk.ts'
import { folderOf } from './adapter-support.ts'
import { ENV } from './build-support.ts'
import { ask } from './dev-proxy-support.ts'
import { installPlugin, packageWith, setupCode } from './plugins-support.ts'

vi.setConfig({ testTimeout: 300_000 })

const manifest = (isolated: boolean): object => (isolated ? { crossOriginIsolated: true } : {})
const bytes = (isolated: boolean): Buffer => Buffer.from(JSON.stringify(manifest(isolated)))
const FILES = { 'index.html': '<!doctype html><title>x</title><script src="./w.js"></script>\n', 'w.js': 'self.x = 1\n' }
const ISOLATED = ['same-origin', 'credentialless']

/** The two headers of the answers for the document and a script at `port`. */
async function headersAt (port: number): Promise<unknown[]> {
  const answers = await Promise.all(['/', '/w.js'].map((path) => ask(port, path, { headers: { accept: path === '/' ? 'text/html' : '*/*' } })))
  return answers.map((got) => [got.headers['cross-origin-opener-policy'], got.headers['cross-origin-embedder-policy']])
}
const both = (values: unknown[]): unknown[] => [values, values]
const none = both([undefined, undefined])

describe.each([true, false])('a site whose manifest isolates it: %s', (isolated) => {
  const expected = isolated ? both(ISOLATED) : none

  it('is served so by preview', async () => {
    const dir = folderOf(FILES)
    const listened = await listen({ held: holdSite(walkSite(dir).files, 'index.html'), root: dir, port: 0, manifest: manifest(isolated) })
    if ('failed' in listened) throw listened.failed
    try {
      expect(await headersAt(listened.running.port)).toEqual(expected)
    } finally {
      await listened.running.close()
    }
  })

  it('is served so by the server of a folder of pages', async () => {
    const served = await servePages({ root: folderOf(FILES), entry: 'index.html', manifest: () => bytes(isolated), log: () => undefined })
    try {
      expect(await headersAt(Number(new URL(served.upstream).port))).toEqual(expected)
    } finally {
      await served.close()
    }
  })

  it('is served so by the proxy, in place of what the dev server said, and follows the manifest as it changes', async () => {
    const upstream = createServer((req, res) => {
      res.writeHead(200, { 'content-type': req.url === '/' ? 'text/html' : 'text/javascript', 'Cross-Origin-Embedder-Policy': 'require-corp' })
      res.end(req.url === '/' ? FILES['index.html'] : FILES['w.js'])
    })
    await new Promise<void>((done) => { upstream.listen(0, '127.0.0.1', done) })
    let held = isolated
    const proxy = await startDevProxy({ upstream: new URL(`http://127.0.0.1:${String((upstream.address() as AddressInfo).port)}`), port: 0, manifest: () => bytes(held), log: () => undefined })
    const asIs = both([undefined, 'require-corp'])
    try {
      expect(await headersAt(proxy.port)).toEqual(isolated ? expected : asIs)
      held = !isolated
      expect(await headersAt(proxy.port)).toEqual(isolated ? asIs : both(ISOLATED))
    } finally {
      await proxy.close()
      upstream.close()
    }
  })
})

describe('start of a site a plugin alone isolates', () => {
  it('sends the headers with the document and a script', async () => {
    const dir = folderOf({ ...FILES, 'orivon.json': '{ "framework": "html" }', 'package.json': packageWith({ dependencies: ['p'] }) })
    installPlugin(dir, 'p', setupCode('return { manifest: { crossOriginIsolated: true } }'))
    const controller = new AbortController()
    let listening: (at: { port: number }) => void = () => undefined
    const at = new Promise<{ port: number }>((done) => { listening = done })
    const lines: string[] = []
    const ran = dev({ values: {}, switches: new Set(), positional: [] }, { cwd: dir, env: ENV, out: (line) => { lines.push(line) }, err: (line) => { lines.push(line) } }, { port: 0, signal: controller.signal, listening })
    try {
      const { port } = await Promise.race([at, ran.then(() => { throw new Error(lines.join('\n')) })])
      expect(await headersAt(port)).toEqual(both(ISOLATED))
    } finally {
      controller.abort()
      await ran
    }
  })
})
