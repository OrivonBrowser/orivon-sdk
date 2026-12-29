// What a person reads when a program ends, fails, cannot be fetched or is damaged: one site built of life.c, served
// with its app.json and files changed by the server.
import { readFileSync } from 'node:fs'
import { createServer, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { browser, closeElectronApp, delay, ISOLATING, open, reloadTab, type Browser } from './support.js'
import type { Page } from 'playwright'

const DIST = join(process.env['LIFE_SITE'] ?? '', 'dist')
type Fault = 'none' | 'missing' | 'damaged' | 'cut' | 'error' | 'slow'
let how = 'exit0'
let fault: Fault = 'none'
let server: Server
let base = ''
let on: Browser
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.gz': 'application/gzip' }

function answer (path: string, response: ServerResponse): void {
  const file = path.endsWith('/') ? `${path}index.html` : path
  let bytes: Buffer
  try { bytes = readFileSync(join(DIST, file)) } catch { response.writeHead(404, ISOLATING).end(); return }
  if (file === '/orivon-linux/app.json') bytes = Buffer.from(JSON.stringify({ ...JSON.parse(bytes.toString()), args: [how] }))
  const program = /\/app\.wasm(\.gz)?$/.test(file)
  const head = { ...ISOLATING, 'cache-control': 'no-store', 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }
  if (program && fault === 'missing') { response.writeHead(404, head).end(); return }
  if (program && fault === 'error') { response.writeHead(503, head).end('busy'); return }
  if (program && fault === 'damaged') { const bad = Buffer.from(bytes); bad.fill(0x5a, bad.length >> 1, (bad.length >> 1) + 64); response.writeHead(200, head).end(bad); return }
  if (program && fault === 'cut') { response.writeHead(200, { ...head, 'content-length': bytes.length }); response.write(bytes.subarray(0, bytes.length >> 2), () => { response.socket?.destroy() }); return }
  if (program && fault === 'slow') { response.writeHead(200, { ...head, 'content-length': bytes.length }); let at = 0; const step = Math.ceil(bytes.length / 30); const more = (): void => { if (at >= bytes.length) { response.end(); return } response.write(bytes.subarray(at, at += step)); setTimeout(more, 300) }; more(); return }
  response.writeHead(200, head).end(bytes)
}

beforeAll(async () => {
  server = createServer((request, response) => { answer(new URL(request.url ?? '/', 'http://x').pathname, response) })
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
  base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`
  on = await browser()
}, 120_000)
afterAll(async () => { server.close(); await closeElectronApp(on.app) })

const status = async (page: Page): Promise<string> => await page.evaluate(() => [...document.querySelectorAll('[role=status] > div')].map((one) => one.textContent).join('\n')).catch(() => '')

let page: Page
/** The browser's reload, which leaves a program that still runs after the question. */
async function reload (): Promise<void> { await reloadTab(on, base) }
async function start (mode: string, broken: Fault = 'none', wait = 40_000): Promise<string> {
  how = mode
  fault = broken
  on.lines.length = 0
  if (page === undefined) page = await open(on, base)
  else await reload()
  const from = Date.now()
  let said = ''
  while (said === '' && Date.now() - from < wait) { await delay(500); said = await status(page) }
  console.log(`## ${mode} ${broken} after ${String(Date.now() - from)} ms: ${JSON.stringify(said)}; console ${JSON.stringify(on.lines.filter((line) => !/^line \d/.test(line)).slice(-4))}`)
  return said
}

describe('the end of a program', () => {
  const cases: [string, RegExp][] = [
    ['exit0', /ended with exit code 0/], ['exit3', /exit code 3[\s\S]*cannot go on/], ['abort', /SIGABRT/], ['segv', /SIGSEGV/], ['div0', /SIGFPE/], ['kill', /SIGKILL/], ['term', /SIGTERM/], ['deep', /SIGSEGV|stack/i], ['noline', /exit code 0/], ['floodfast', /exit code 4/]
  ]
  for (const [mode, expected] of cases) it(mode, async () => { expect(await start(mode)).toMatch(expected) }, 90_000)

  it('flood of a million lines', async () => {
    const from = Date.now()
    const said = await start('flood', 'none', 150_000)
    console.log(`## flood: ${String(Date.now() - from)} ms, lines heard ${String(on.lines.filter((line) => /^line \d/.test(line)).length)}, done ${String(on.lines.some((line) => line.includes('flood done')))}`)
    expect(said).toMatch(/exit code 0/)
    expect(await page.evaluate(() => 1)).toBe(1)
  }, 200_000)

  it('a loop for ever leaves the page answering', async () => {
    await start('loop', 'none', 4_000)
    const from = Date.now()
    expect(await page.evaluate(() => 1)).toBe(1)
    console.log(`## loop: page answered in ${String(Date.now() - from)} ms`)
  }, 90_000)

  for (const broken of ['missing', 'damaged', 'cut', 'error'] as const) it(`a ${broken} program file`, async () => {
    const said = await start('exit0', broken)
    expect(said).toMatch(/could not start|fetch|missing|damaged|not the one|404|503|SHA/i)
  }, 90_000)

  it('a slow server', async () => {
    how = 'exit0'
    fault = 'slow'
    on.lines.length = 0
    await reload()
    await delay(3000)
    console.log(`## slow, at 3 s: status ${JSON.stringify(await status(page))}; text ${JSON.stringify(await page.evaluate(() => document.body.innerText.slice(0, 200)))}`)
    expect(await start('exit0', 'slow')).toMatch(/exit code 0/)
  }, 150_000)

  it('reload twenty times leaves one program', async () => {
    how = 'nothing'
    fault = 'none'
    for (let turn = 0; turn < 20; turn++) { await reload(); await delay(300) }
    await delay(3000)
    on.lines.length = 0
    await reload()
    await delay(4000)
    console.log(`## reload x20: ${JSON.stringify(on.lines.slice(-6))}`)
    expect(on.lines.filter((line) => line === 'life nothing').length).toBe(1)
  }, 300_000)
})
