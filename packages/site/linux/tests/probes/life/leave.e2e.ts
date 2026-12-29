// A reload or a close of a tab whose program runs asks first, once the person has pressed into it: the display's
// `beforeunload`, shown by Orivon's "Leave this page?".
import { readFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { pressCommand } from '../support/e2e-helpers.js'
import { answerQuestion, questionGone, readQuestion, waitQuestion } from '../support/question-support.js'
import { browser, closeElectronApp, delay, ISOLATING, open, viewAt, waitFor, type Browser } from './support.js'

const DIST = join(process.env['LIFE_SITE'] ?? '', 'dist')
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.gz': 'application/gzip' }
let args = ['tick']
let server: Server
let base = ''
let on: Browser

beforeAll(async () => {
  server = createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://x').pathname
    const file = path.endsWith('/') ? `${path}index.html` : path
    let bytes: Buffer
    try { bytes = readFileSync(join(DIST, file)) } catch { response.writeHead(404, ISOLATING).end(); return }
    if (file === '/orivon-linux/app.json') bytes = Buffer.from(JSON.stringify({ ...JSON.parse(bytes.toString()), args }))
    response.writeHead(200, { ...ISOLATING, 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(bytes)
  })
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
  base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`
  on = await browser()
  on.app.context().on('dialog', () => {})
}, 120_000)
afterAll(async () => { server.close(); await closeElectronApp(on.app) })

const ticks = (from: number): number => on.lines.slice(from).filter((line) => /^tick \d+$/m.test(line)).length
const tabs = async (): Promise<number> => await on.chrome.locator('.tab').count()

describe('leaving a tab with a program', () => {
  it('asks before a close and a reload, keeps the program after Stay, and does not ask once it has ended', async () => {
    let page = await open(on, base)
    // A second tab: closing the only one closes the window.
    await pressCommand(on.app, base, 'tab.new')
    await delay(500)
    await pressCommand(on.app, 'newtab', 'tab.previous')
    await delay(500)
    expect(await waitFor(() => ticks(0) > 2, 30_000)).toBe(true)
    await page.mouse.click(100, 100)
    await delay(500)

    await pressCommand(on.app, base, 'tab.close')
    const asked = (await readQuestion(await waitQuestion(on.app))).message
    console.log(`## close: ${asked}`)
    await answerQuestion(on.app, 'Stay')
    let from = on.lines.length
    expect(await waitFor(() => ticks(from) > 2, 10_000)).toBe(true)

    await pressCommand(on.app, base, 'nav.reload')
    console.log(`## reload: ${(await readQuestion(await waitQuestion(on.app))).message}`)
    await answerQuestion(on.app, 'Stay')
    from = on.lines.length
    expect(await waitFor(() => ticks(from) > 2, 10_000)).toBe(true)
    expect(on.lines.slice(from).some((line) => line === 'life tick')).toBe(false)

    // Ended: nothing is left to lose.
    args = ['exit0']
    await pressCommand(on.app, base, 'nav.reload')
    await answerQuestion(on.app, 'Leave')
    expect(await waitFor(() => on.lines.some((line) => /ended with exit code 0/.test(line)), 30_000)).toBe(true)
    page = await viewAt(on, `${base}/`)
    await page.mouse.click(100, 100)
    const before = await tabs()
    await pressCommand(on.app, base, 'tab.close')
    expect(await waitFor(async () => await tabs() < before, 10_000)).toBe(true)
    expect(await questionGone(on.app)).toBe(true)
  }, 180_000)
})
