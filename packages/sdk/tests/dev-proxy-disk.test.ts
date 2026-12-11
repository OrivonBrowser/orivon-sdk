// The files a page hook names that stay on disk: the proxy keeps their names, not their bytes, and answers each by streaming the
// file, byte for byte, with the type its name gives. The names are bounded by a count, apart for the developer's pages and for a
// page another site opened, and a file that is gone from the disk is the dev server's address again.
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { startDevProxy } from '../src/dev/proxy.ts'
import type { PageHook } from '../src/dev/proxy.ts'
import { MAX_DISK_FILES, MAX_FOREIGN_DISK_FILES } from '../src/dev/proxy-store.ts'
import { MANIFEST, ask, fake, later, page } from './dev-proxy-support.ts'
import type { Answer } from './dev-proxy-support.ts'

const HTML = { 'content-type': 'text/html; charset=utf-8' }
const PAGE = '<!doctype html><html><head><title>t</title><script src="/app.js"></script></head><body></body></html>'
const FROM_DEV = 'the dev server answered this'
const serves: Answer = (req, res) => {
  if ((req.headers.accept ?? '').includes('text/html')) res.writeHead(200, HTML).end(PAGE)
  else res.writeHead(200, { 'content-type': 'text/plain' }).end(FROM_DEV)
}

const dir = mkdtempSync(join(tmpdir(), 'orivon-sdk-proxy-disk-'))
afterAll(() => { rmSync(dir, { recursive: true, force: true }) })

/** A file of `bytes` on disk, named `name`. */
function onDisk (name: string, bytes: Buffer | string): string {
  const file = join(dir, name)
  writeFileSync(file, bytes)
  return file
}

/** A proxy whose hook names, for every page, the files `named` gives for it: each a path of the site and a file on disk. */
async function naming (named: (count: number) => { path: string, file: string }[]): Promise<{ port: number }> {
  const dev = await fake(serves)
  let count = 0
  const pages: PageHook = { change: (text) => { count += 1; return { text, files: [], findings: [], disk: named(count) } } }
  const proxy = await startDevProxy({ upstream: new URL(`http://127.0.0.1:${String(dev.port)}`), port: 0, manifest: () => MANIFEST, pages })
  later(proxy.close)
  return { port: proxy.port }
}

describe('a file of a page that stays on disk, behind the proxy', () => {
  it('is answered byte for byte from the disk once a page named it, a binary file of 3 MiB as well, with the type its name gives', async () => {
    const part = randomBytes(3 * 1024 * 1024)
    const files = [
      { path: 'orivon-electron/files-0.0a1b2c3d.bin', file: onDisk('part.bin', part), type: 'application/octet-stream', bytes: part },
      { path: 'orivon-electron/files.4e5f6a7b.json', file: onDisk('index.json', '{"schema":1}'), type: 'application/json; charset=utf-8', bytes: Buffer.from('{"schema":1}') },
      { path: 'orivon-electron/sqlite3.wasm', file: onDisk('engine.wasm', Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0])), type: 'application/wasm', bytes: Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]) }
    ]
    const { port } = await naming(() => files.map(({ path, file }) => ({ path, file })))
    expect((await ask(port, `/${files[0]?.path ?? ''}`)).text(), 'no page named it yet: the dev server answers').toBe(FROM_DEV)
    await page(port, '/')
    for (const file of files) {
      const got = await ask(port, `/${file.path}`)
      expect([file.path, got.status, got.headers['content-type'], got.headers['content-length'], got.headers['cache-control']]).toEqual([file.path, 200, file.type, String(file.bytes.length), 'no-store'])
      expect(got.body.equals(file.bytes), file.path).toBe(true)
      const head = await ask(port, `/${file.path}`, { method: 'HEAD' })
      expect([head.status, head.headers['content-length'], head.body.length]).toEqual([200, String(file.bytes.length), 0])
    }
    expect((await ask(port, `/${files[0]?.path ?? ''}`, { method: 'POST' })).text(), 'only a reading is answered from the disk').toBe(FROM_DEV)
  })

  it('is the dev server\'s address again once the file is gone from the disk', async () => {
    const file = onDisk('gone.bin', 'here')
    const { port } = await naming(() => [{ path: 'orivon-electron/files-0.11111111.bin', file }])
    await page(port, '/')
    expect((await ask(port, '/orivon-electron/files-0.11111111.bin')).text()).toBe('here')
    rmSync(file)
    expect((await ask(port, '/orivon-electron/files-0.11111111.bin')).text()).toBe(FROM_DEV)
  })

  it('is kept by name, the newest names first, and never more than the bound: the names of the page just given are never the ones dropped', async () => {
    const file = onDisk('one.bin', 'one')
    const most = MAX_DISK_FILES
    expect(most).toBe(256)
    const { port } = await naming((count) => (count === 1 ? [{ path: 'own/first.bin', file }] : Array.from({ length: most }, (_none, index) => ({ path: `own/${String(count)}-${String(index)}.bin`, file }))))
    await page(port, '/')
    expect((await ask(port, '/own/first.bin')).text()).toBe('one')
    await page(port, '/')
    expect((await ask(port, '/own/first.bin')).text(), 'the oldest name went first').toBe(FROM_DEV)
    expect((await ask(port, '/own/2-0.bin')).text()).toBe('one')
    expect((await ask(port, `/own/2-${String(most - 1)}.bin`)).text()).toBe('one')
  })

  it('is kept apart for a page another site opened, which cannot push out the names of the developer\'s pages', async () => {
    const file = onDisk('mine.bin', 'mine')
    expect(MAX_FOREIGN_DISK_FILES).toBe(16)
    const { port } = await naming((count) => (count === 1 ? [{ path: 'own/mine.bin', file }] : Array.from({ length: MAX_FOREIGN_DISK_FILES }, (_none, index) => ({ path: `own/${String(count)}-${String(index)}.bin`, file }))))
    await page(port, '/', { 'sec-fetch-site': 'none', 'sec-fetch-mode': 'navigate' })
    for (let at = 0; at < 20; at += 1) await page(port, '/', { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate' })
    expect((await ask(port, '/own/mine.bin')).text()).toBe('mine')
    expect((await ask(port, '/own/2-0.bin')).text(), 'the names of another site\'s pages are held to their own bound').toBe(FROM_DEV)
    expect((await ask(port, '/own/21-0.bin')).text(), 'the names of the page just given are kept').toBe('mine')
  })
})
