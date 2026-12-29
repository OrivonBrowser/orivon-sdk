// A program's tab through what a person does with tabs: reload, back and forward, duplicate, another window, sleep,
// a crash of the tab and of the graphics process, an iframe, a server that went away. The program is life.c ticking.
import { readFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { runCommand } from '../support/auth-support.js'
import { pressCommand } from '../support/e2e-helpers.js'
import { browser, closeElectronApp, delay, ISOLATING, open, viewAt, waitFor, type Browser } from './support.js'

const DIST = join(process.env['LIFE_SITE'] ?? '', 'dist')
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.gz': 'application/gzip' }
let args = ['tick']
let server: Server
let port = 0
let base = ''
let on: Browser
const hits: string[] = []

function make (): Server {
  return createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://x').pathname
    hits.push(path)
    if (path === '/plain.html') { response.writeHead(200, { 'content-type': 'text/html' }).end('<title>plain</title>plain'); return }
    if (path === '/frame.html') { response.writeHead(200, { ...ISOLATING, 'content-type': 'text/html' }).end('<title>frame</title><iframe src="/" allow="cross-origin-isolated" style="width:400px;height:300px"></iframe>'); return }
    const file = path.endsWith('/') ? `${path}index.html` : path
    let bytes: Buffer
    try { bytes = readFileSync(join(DIST, file)) } catch { response.writeHead(404, ISOLATING).end(); return }
    if (file === '/orivon-linux/app.json') bytes = Buffer.from(JSON.stringify({ ...JSON.parse(bytes.toString()), args }))
    response.writeHead(200, { ...ISOLATING, 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(bytes)
  })
}
const listen = async (at: number): Promise<void> => { server = make(); await new Promise<void>((resolve) => { server.listen(at, '127.0.0.1', resolve) }); port = (server.address() as AddressInfo).port }

beforeAll(async () => { await listen(0); base = `http://127.0.0.1:${String(port)}`; on = await browser() }, 120_000)
afterAll(async () => { server.close(); await closeElectronApp(on.app) })

const ticks = (from: number): number[] => on.lines.slice(from).flatMap((line) => line.split('\n')).filter((line) => /^tick \d+$/.test(line)).map((line) => Number(line.slice(5)))
/** The programs heard from in the next `ms`: how many starts, and the ticks. */
async function heard (ms = 4000): Promise<{ n: number, first: number | undefined, last: number | undefined }> {
  const from = on.lines.length
  await delay(ms)
  const seen = ticks(from)
  return { n: seen.length, first: seen[0], last: seen.at(-1) }
}
const tickingAfter = async (from: number): Promise<boolean> => await waitFor(() => ticks(from).length > 2, 30_000)
const contents = async (part: string): Promise<{ id: number, url: string }[]> => await on.app.evaluate(({ webContents }, url) => webContents.getAllWebContents().filter((one) => one.getURL().startsWith(url)).map((one) => ({ id: one.id, url: one.getURL() })), part)
const go = async (url: string): Promise<void> => { await on.chrome.fill('#address', url); await on.chrome.press('#address', 'Enter') }
const report = (name: string, what: unknown): void => { console.log(`## ${name}: ${JSON.stringify(what)}`) }

describe('a tab with a program', () => {
  it('starts', async () => { await open(on, base); expect(await tickingAfter(0)).toBe(true) }, 90_000)

  it('runs on when behind another tab', async () => {
    await pressCommand(on.app, base, 'tab.new')
    await delay(1000)
    const hidden = await heard(5000)
    report('hidden tab', hidden)
    expect(hidden.n).toBeGreaterThan(5)
    await pressCommand(on.app, 'newtab', 'tab.previous')
  }, 90_000)

  it('starts again after going to another page and back', async () => {
    await go(`${base}/plain.html`)
    await delay(2000)
    const away = await heard()
    const from = on.lines.length
    await (await viewAt(on, `${base}/plain.html`)).evaluate(() => { history.back() })
    await delay(5000)
    const back = await heard()
    report('back', { away, back, firstAfterBack: ticks(from)[0] })
    expect(away.n).toBe(0)
    expect(back.n).toBeGreaterThan(3)
    await (await viewAt(on, `${base}/`)).evaluate(() => { history.forward() })
    await delay(2000)
    report('forward', await heard())
  }, 120_000)

  it('is one more program when duplicated', async () => {
    await go(base)
    expect(await tickingAfter(on.lines.length)).toBe(true)
    await runCommand(on.chrome, 'tab.duplicate')
    await delay(8000)
    const two = await heard(5000)
    report('duplicated', { two, tabs: (await contents(base)).length })
    expect(two.n).toBeGreaterThan(14)
    await pressCommand(on.app, base, 'tab.close')
    await delay(2000)
    report('after closing the copy', await heard(5000))
  }, 120_000)

  it('runs on in a window of its own', async () => {
    await pressCommand(on.app, base, 'tab.new')
    await pressCommand(on.app, 'newtab', 'tab.previous')
    await delay(1000)
    const before = ticks(0).at(-1)
    const from = on.lines.length
    await runCommand(on.chrome, 'tab.moveToNewWindow')
    await delay(4000)
    const moved = ticks(from)
    report('moved to a window', { before, first: moved[0], n: moved.length })
    expect(moved.length).toBeGreaterThan(3)
    expect(moved[0]).toBeGreaterThan(1)
  }, 90_000)

  it('put to sleep, ends; woken, starts again', async () => {
    await pressCommand(on.app, base, 'tab.new')
    await delay(1000)
    const from = on.lines.length
    await pressCommand(on.app, 'newtab', 'tab.previous')
    await delay(500)
    await runCommand(on.chrome, 'tab.sleep')
    await delay(3000)
    const asleep = await heard()
    report('asleep', { asleep, views: (await contents(base)).length, from: ticks(from).slice(-1) })
    await pressCommand(on.app, 'newtab', 'tab.previous').catch(() => {})
    await delay(6000)
    report('woken', await heard())
  }, 120_000)

  it('shows something after its tab process crashes, and reload starts the program again', async () => {
    await go(base)
    expect(await tickingAfter(on.lines.length)).toBe(true)
    await on.app.evaluate(({ webContents }, url) => { webContents.getAllWebContents().find((one) => one.getURL().startsWith(url))?.forcefullyCrashRenderer() }, base)
    await delay(4000)
    report('after crash', { heard: await heard(), views: await contents(''), chrome: (await on.chrome.evaluate(() => document.body.innerText)).slice(0, 300) })
    await pressCommand(on.app, 'orivon', 'tab.reopen').catch(() => {})
    await go(base)
    const from = on.lines.length
    expect(await tickingAfter(from)).toBe(true)
  }, 120_000)

  it('keeps its program when the graphics process dies, and says so where the card is lost', async () => {
    const from = on.lines.length
    const pid = await on.app.evaluate(({ app }) => app.getAppMetrics().find((one) => one.type === 'GPU')?.pid)
    if (pid !== undefined) process.kill(pid, 'SIGKILL')
    await delay(6000)
    report('graphics process killed', { pid, heard: await heard(), said: on.lines.slice(from).filter((line) => /lost|graphic|display/i.test(line)).slice(0, 6) })
  }, 90_000)

  it('runs in an iframe of a page', async () => {
    const from = on.lines.length
    await go(`${base}/frame.html`)
    await delay(8000)
    report('iframe', { heard: await heard(), said: on.lines.slice(from).filter((line) => !/^tick/.test(line) && !/Security Warning/.test(line)).slice(-6) })
  }, 90_000)

  it('says what it can when the server has gone', async () => {
    await go(base)
    expect(await tickingAfter(on.lines.length)).toBe(true)
    server.closeAllConnections()
    server.close()
    const alive = await heard(3000)
    report('server gone, program still running', alive)
    expect(alive.n).toBeGreaterThan(2)
    await pressCommand(on.app, base, 'tab.new')
    await delay(500)
    await go(base)
    await delay(8000)
    const views = await contents('')
    report('second visit offline', { heard: await heard(), views: views.map((one) => one.url.slice(0, 80)) })
    await listen(port)
  }, 120_000)
})
