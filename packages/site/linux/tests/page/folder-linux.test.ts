// A dropped folder answers as a folder of this computer does, in headless Chromium, and a save the browser wants leave
// for asks the person.

import { mkdirSync, mkdtempSync, promises as fs, rmSync, writeFileSync } from 'node:fs'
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
const scratch = mkdtempSync(join(tmpdir(), 'folder-linux-'))

beforeAll(async () => {
  const out = await build({
    entryPoints: [join(import.meta.dirname, 'folder-linux.ts')], bundle: true, write: false, format: 'esm',
    alias: { 'orivon-shim/electron': join(shimAt(), 'src/shim-electron'), 'node:fs/promises': join(import.meta.dirname, 'fake/fs.ts') }
  })
  server = createServer((request, response) => {
    response.writeHead(200, { 'content-type': request.url === '/' ? 'text/html' : 'text/javascript' })
    response.end(request.url === '/' ? '<!doctype html><body style="height:100vh"><script type="module" src="a.js"></script>' : out.outputFiles[0]!.text)
  })
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
  browser = await chromium.launch(process.env.CHROMIUM === undefined ? {} : { executablePath: process.env.CHROMIUM })
  page = await browser.newPage()
  await page.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/`)
  await page.waitForFunction(() => (globalThis as any).fresh !== undefined, undefined, { timeout: 15000 })
}, 60000)

afterAll(async () => {
  await browser?.close()
  server?.close()
  rmSync(scratch, { recursive: true, force: true })
})

type Call = [op: string, path: string, other?: string | boolean]

const CALLS: Call[] = [
  ...['', '.', 'd', 'd/f', 'g', 'none', 'g/x', 'none/x', 'd/'].flatMap((path): Call[] => [['stat', path], ['readdir', path]]),
  ...['d', 'g', 'none', 'none/x', 'g/x', 'd/new'].map((path): Call => ['mkdir', path]),
  ...['d', 'new/deep', 'g/x'].map((path): Call => ['mkdir', path, true]),
  ...['g', 'e', 'd', 'none', 'g/x'].flatMap((path): Call[] => [['rm', path], ['rmdir', path]]),
  ['rm', 'n', true], ['rm', 'g', true], ['rm', 'none', true],
  ...['g', 'd', 'none', 'g/x'].map((path): Call => ['readFile', path]),
  ...['g', 'd', 'new', 'none/x', 'g/x'].map((path): Call => ['writeFile', path]),
  ...['r', 'r+', 'w', 'wx', 'a'].flatMap((flags): Call[] => ['g', 'd/f', 'new'].map((path): Call => ['open', path, flags])),
  ['rename', 'g', 'g'], ['rename', 'g', 'h'], ['rename', 'g', 'd/f'], ['rename', 'g', 'd'], ['rename', 'g', 'e'],
  ['rename', 'g', 'none/h'], ['rename', 'none', 'h'], ['rename', 'g', 'G'], ['rename', 'd/f', 'd/F']
]

/** What this computer's folder answers to one call, then what is in it afterwards. */
async function linux ([op, path, other]: Call, at: string): Promise<[string, string]> {
  mkdirSync(join(at, 'd'), { recursive: true })
  mkdirSync(join(at, 'e'))
  mkdirSync(join(at, 'n/x'), { recursive: true })
  for (const name of ['d/f', 'g', 'n/x/y']) writeFileSync(join(at, name), name)
  const whole = path === '' ? at : `${at}/${path}`
  const run = async (): Promise<string> => {
    if (op === 'stat') { const s = await fs.stat(whole); return s.isDirectory() ? 'folder' : `file ${String(s.size)}` }
    if (op === 'readdir') return (await fs.readdir(whole)).sort().join(' ')
    if (op === 'mkdir') await fs.mkdir(whole, { recursive: other === true })
    if (op === 'rm') await (other === true ? fs.rm(whole, { recursive: true }) : fs.unlink(whole))
    if (op === 'rmdir') await fs.rmdir(whole)
    if (op === 'readFile') return (await fs.readFile(whole)).toString()
    if (op === 'writeFile') await fs.writeFile(whole, 'new')
    if (op === 'rename') await fs.rename(whole, `${at}/${String(other)}`)
    if (op === 'open') { const h = await fs.open(whole, String(other)); try { if (other !== 'r') await h.write('+', String(other).startsWith('a') ? null : 0) } finally { await h.close() } }
    return 'done'
  }
  const answer = await run().catch((error: NodeJS.ErrnoException) => error.code ?? error.message)
  const left: string[] = []
  for (const name of (await fs.readdir(at, { recursive: true })).sort()) {
    const s = await fs.stat(join(at, name))
    left.push(s.isDirectory() ? `${name}/` : `${name}=${(await fs.readFile(join(at, name))).toString()}`)
  }
  return [answer, left.join(' ')]
}

const tab = async (call: Call): Promise<[string, string]> => await page.evaluate(async ([op, path, other]) => {
  const f = await (globalThis as any).fresh()
  const text = async (name: string): Promise<string> => new TextDecoder().decode(await f.readFile(name))
  const run = async (): Promise<string> => {
    if (op === 'stat') { const s = await f.stat(path); return s.isDirectory === true ? 'folder' : `file ${String(s.size)}` }
    if (op === 'readdir') return [...await f.readdir(path)].sort().join(' ')
    if (op === 'mkdir') await f.mkdir(path, { recursive: other === true })
    if (op === 'rm') await f.rm(path, { recursive: other === true })
    if (op === 'rmdir') await f.rmdir(path)
    if (op === 'readFile') return await text(path)
    if (op === 'writeFile') await f.writeFile(path, new TextEncoder().encode('new'))
    if (op === 'rename') await f.rename(path, other)
    if (op === 'open') {
      const h = await f.open(path, other)
      try { if (other !== 'r') await h.write({ position: 0, data: new TextEncoder().encode('+') }) } finally { await h.close() }
    }
    return 'done'
  }
  const answer = await run().catch((error: any) => String(error.platformCode ?? error.message))
  const left: string[] = []
  const walk = async (at: string): Promise<void> => {
    for (const entry of await f.readdir(at, { kinds: true })) {
      const name = at === '' ? entry.name : `${at}/${String(entry.name)}`
      left.push(entry.isDirectory === true ? `${String(name)}/` : `${String(name)}=${await text(name)}`)
      if (entry.isDirectory === true) await walk(name)
    }
  }
  await walk('')
  return [answer, left.sort().join(' ')] as [string, string]
}, call)

describe('a dropped folder beside a folder of this computer', () => {
  it('answers every call alike and is left holding the same', async () => {
    const differ: string[] = []
    for (const [i, call] of CALLS.entries()) {
      const at = join(scratch, String(i))
      mkdirSync(at)
      const want = await linux(call, at)
      const got = await tab(call)
      if (JSON.stringify(got) !== JSON.stringify(want)) differ.push(`${JSON.stringify(call)} linux ${JSON.stringify(want)} tab ${JSON.stringify(got)}`)
    }
    expect(differ).toEqual([])
  }, 120000)
})

describe('a save the browser wants leave for', () => {
  const answered = async (grant: string | undefined, button: string | undefined, error?: string): Promise<string> => {
    const done = page.evaluate(async ([g, e]) => await (globalThis as any).save(g, e), [grant, error] as const)
    if (button !== undefined) await page.getByRole('button', { name: button, exact: true }).click()
    return await done
  }

  it('is done once the person allows it, and refused when the person or the browser says no', async () => {
    expect(await answered('granted', 'Allow')).toBe('saved')
    expect(await answered('denied', 'Allow')).toBe('NotAllowedError')
    expect(await answered('granted', 'Cancel')).toBe('NotAllowedError')
    expect(await answered('granted', 'Allow', 'SecurityError')).toBe('saved')
  }, 60000)

  it('asks nothing where there is nothing to ask', async () => {
    expect(await answered(undefined, undefined)).toBe('NotAllowedError')
    expect(await answered('granted', undefined, 'QuotaExceededError')).toBe('QuotaExceededError')
  }, 60000)
})
