// The person's files and folders as a program is given them, in headless Chromium.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'esbuild-wasm'
import { chromium, type Browser, type Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { shimAt } from '../../tool/shim.js'

let server: Server
let browser: Browser
let page: Page
const scratch = mkdtempSync(join(tmpdir(), 'own-'))

beforeAll(async () => {
  const out = await build({
    entryPoints: [join(import.meta.dirname, 'own.ts')], bundle: true, write: false, format: 'esm',
    alias: { 'orivon-shim/electron': join(shimAt(), 'src/shim-electron'), 'node:fs/promises': join(import.meta.dirname, 'fake/fs.ts') }
  })
  server = createServer((request, response) => {
    response.writeHead(200, { 'content-type': request.url === '/' ? 'text/html' : 'text/javascript' })
    response.end(request.url === '/' ? '<!doctype html><body style="height:100vh"><script type="module" src="own.js"></script>' : out.outputFiles[0]!.text)
  })
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
  browser = await chromium.launch(process.env.CHROMIUM === undefined ? {} : { executablePath: process.env.CHROMIUM })
  page = await browser.newPage()
  await page.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/`)
  await page.waitForFunction(() => (globalThis as any).folder !== undefined, undefined, { timeout: 15000 })
}, 60000)

afterAll(async () => {
  await browser?.close()
  server?.close()
  rmSync(scratch, { recursive: true, force: true })
})

describe('a folder of the person', () => {
  it('reads, writes, lists, moves a file and removes, and says what Linux would', async () => {
    const got = await page.evaluate(async () => {
      const f = await (globalThis as any).folder()
      const text = async (path: string): Promise<string> => new TextDecoder().decode(await f.readFile(path))
      const code = async (run: Promise<unknown>): Promise<string> => await run.then(() => '', (error: { platformCode?: string }) => error.platformCode ?? String(error))
      await f.mkdir('a/b', { recursive: true })
      await f.writeFile('a/b/x', new TextEncoder().encode('one'))
      const log = await f.open('a/b/x', 'a')
      await log.write({ position: 0, data: new TextEncoder().encode(' two') })
      await log.close()
      const appended = await text('a/b/x')
      await f.rename('a/b/x', 'a/y')
      return {
        appended,
        moved: await text('a/y'),
        list: (await f.readdir('a')).sort(),
        missing: await code(f.stat('a/b/x')),
        there: await code(f.open('a/y', 'wx')),
        again: await code(f.mkdir('a')),
        full: await code(f.rmdir('a')),
        above: await code(f.stat('a/../..')),
        gone: await code(f.rm('a', { recursive: true }))
      }
    })
    expect(got).toEqual({ appended: 'one two', moved: 'one two', list: ['b', 'y'], missing: 'ENOENT', there: 'EEXIST', again: 'EEXIST', full: 'ENOTEMPTY', above: 'EINVAL', gone: '' })
  })

  it('gives a dropped file and a dropped folder a path each', async () => {
    mkdirSync(join(scratch, 'dir'))
    writeFileSync(join(scratch, 'a b.txt'), 'abc')
    writeFileSync(join(scratch, 'dir', 'c'), 'c')
    const cdp = await page.context().newCDPSession(page)
    const data = { items: [], files: [join(scratch, 'a b.txt'), join(scratch, 'dir')], dragOperationsMask: 1 }
    for (const type of ['dragEnter', 'dragOver', 'drop'] as const) await cdp.send('Input.dispatchDragEvent', { type, x: 20, y: 20, data })
    await page.waitForTimeout(300)
    expect(await page.evaluate(() => (globalThis as any).paths())).toEqual([expect.stringMatching(/^\/orivon\/picked\/[0-9a-f]{24}\/a b\.txt$/), expect.stringMatching(/^\/orivon\/picked\/[0-9a-f]{24}$/)])
  })
})
