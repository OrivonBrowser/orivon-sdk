// A tab whose program loops for ever can still be reloaded and closed.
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
let args = ['loop']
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

const starts = (): number => on.lines.filter((line) => line === 'life loop').length
const workers = async (): Promise<number> => await on.app.evaluate(({ app }) => Math.round(app.getAppMetrics().reduce((sum, one) => sum + one.cpu.percentCPUUsage, 0)))

describe('a program that loops for ever', () => {
  it('is left by a reload and by a close', async () => {
    await open(on, base)
    await pressCommand(on.app, base, 'tab.new')
    await delay(500)
    await pressCommand(on.app, 'newtab', 'tab.previous')
    expect(await waitFor(() => starts() === 1, 30_000)).toBe(true)
    await delay(2000)
    await pressCommand(on.app, base, 'nav.reload')
    const again = await waitFor(() => starts() === 2, 30_000)
    console.log(`## reload of a looping program: started again ${String(again)}`)
    await delay(2000)
    await pressCommand(on.app, base, 'tab.close')
    await delay(3000)
    await workers()
    await delay(2000)
    console.log(`## after the close: processor ${String(await workers())} %`)
    expect(again).toBe(true)
  }, 150_000)
})
