// Click to window at a given line speed, with a program's files read before it starts and fetched as it opens them.
// `node tests/lazy/measure.mjs <program.wasm> <files folder, seen at /> [args...]`, SHIM set; MBIT (20), RUNS (3).
import { createHash } from 'node:crypto'
import { createReadStream, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { basename, join } from 'node:path'
import { launch } from '../run/lib/browser.mjs'
import { decodePng } from '../run/lib/png.mjs'
import { bundlePage, displayModule } from '../run/lib/bundle.mjs'
import { APP, served, walk } from '../../serve/files.js'

const [program, folder, ...args] = process.argv.slice(2)
if (program === undefined || folder === undefined || process.env.SHIM === undefined) throw new Error('usage: SHIM=... node tests/lazy/measure.mjs <program.wasm> <files folder> [args...]')
const mbit = Number(process.env.MBIT ?? 20)
const runs = Number(process.env.RUNS ?? 3)
const RATE = mbit * 1e6 / 8 / 1000 // bytes a millisecond
const LATENCY = 20

const assets = new Map()
const listed = { before: [], after: [] }
for (const path of walk(folder).files) {
  const content = readFileSync(join(folder, path))
  const inApp = `${APP}/${path}`
  const { entry, assets: parts } = served(inApp, content, '/')
  listed.after.push(entry)
  for (const [name, part] of parts) assets.set(name, part)
  const sum = createHash('sha256').update(content).digest('hex')
  assets.set(`data/${sum}`, content)
  listed.before.push({ path: inApp, url: `/data/${sum}`, sha256: sum })
}
const wasm = readFileSync(program)
const name = basename(program)
assets.set(name, wasm)
assets.set('index.html', Buffer.from('<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><style>html,body{margin:0;height:100%;overflow:hidden;background:#000}#display{width:100%;height:100%}canvas{display:block}</style><div id="display"></div><script type="module" src="/page.js"></script>'))
for (const [script, body] of Object.entries(await bundlePage(displayModule(), undefined))) assets.set(script, Buffer.from(body))
const programs = join(process.env.SHIM, 'src/shim/wasix/programs')

// One line for every answer: what is sent waits its turn, so parallel requests share the speed.
let free = 0
let sent = 0
async function send (response, body) {
  for (let at = 0; at < body.length || at === 0; at += 16384) {
    const piece = body.subarray(at, at + 16384)
    free = Math.max(free, Date.now()) + piece.length / RATE
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, free - Date.now())))
    if (response.destroyed) return
    response.write(piece)
    sent += piece.length
    if (body.length === 0) break
  }
  response.end()
}
const TYPES = { html: 'text/html', js: 'text/javascript', wasm: 'application/wasm', json: 'application/json' }
const server = createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url, 'http://x').pathname.slice(1)) || 'index.html'
  const headers = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'same-origin', 'Content-Type': TYPES[path.split('.').pop()] ?? 'application/octet-stream' }
  let body = assets.get(path)
  if (body === undefined && path.startsWith('orivon-programs/')) { try { body = readFileSync(join(programs, path.slice(16))) } catch {} }
  setTimeout(() => {
    if (body === undefined) { response.writeHead(404, headers); response.end(); return }
    response.writeHead(200, { ...headers, 'Content-Length': body.length })
    void send(response, body)
  }, LATENCY)
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const url = `http://127.0.0.1:${server.address().port}/`

const OPENED = 'orivon-file-opened '
const browser = await launch()
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]
/** Whether a fiftieth of the picture or more is not its commonest colour: a window, and not the page under it. */
function drawn (png) {
  const { width, height, data } = decodePng(png)
  const colours = new Map()
  for (let at = 0; at < width * height * 4; at += 4 * 7) {
    const colour = data.readUInt32LE === undefined ? `${data[at]},${data[at + 1]},${data[at + 2]}` : data.readUInt32LE(at)
    colours.set(colour, (colours.get(colour) ?? 0) + 1)
  }
  const all = [...colours.values()].reduce((sum, count) => sum + count, 0)
  return all - Math.max(...colours.values()) > all / 50
}
/** From the start of the program to the first picture with a window in it. */
async function visit (context, files, ahead, opened) {
  const page = await context.newPage()
  page.on('console', (message) => { if (message.text().startsWith(OPENED)) opened?.push(`${APP}/${message.text().slice(OPENED.length)}`) })
  page.on('pageerror', (error) => console.error(String(error)))
  await page.goto(url)
  await page.waitForFunction(() => globalThis.harness !== undefined, null, { timeout: 60_000 })
  const bytes = sent
  const at = Date.now()
  await page.evaluate((what) => { void globalThis.harness.start(what) }, { command: `/${name}`, args, env: { ORIVON_MEMFD_OWN: '1', ...(opened === undefined ? {} : { ORIVON_FILES_LOG: '1' }) }, sha256: createHash('sha256').update(wasm).digest('hex'), files, ...(ahead === undefined ? {} : { ahead }) })
  while (!drawn(await page.screenshot())) {
    if (Date.now() - at > 120_000) throw new Error(`no window: ${JSON.stringify(await page.evaluate(() => globalThis.harness.said))}`)
    await page.waitForTimeout(100)
  }
  const took = Date.now() - at
  await page.waitForTimeout(1500)
  if (process.env.SHOT !== undefined) await page.screenshot({ path: process.env.SHOT })
  const memory = await page.evaluate(() => globalThis.harness.said)
  await page.close()
  return { took, bytes: sent - bytes, said: memory }
}

try {
  const mib = (n) => (n / 1024 / 1024).toFixed(1)
  console.log(`${name}: program ${mib(wasm.length)} MiB, ${listed.after.length} files ${mib(listed.after.reduce((sum, f) => sum + f.size, 0))} MiB, ${mbit} Mbit/s`)
  // What a start reads, for the third way: the same files, with that list fetched ahead.
  const opened = []
  {
    const context = await browser.newContext({ viewport: { width: 800, height: 600 } })
    await visit(context, listed.after, undefined, opened)
    await context.close()
  }
  console.log(`a start reads: ${opened.length} files or pieces`)
  for (const [label, files, ahead] of [['before', listed.before], ['after', listed.after], ['after, fetched ahead', listed.after, opened]]) {
    const first = []
    const second = []
    let bytes = []
    for (let run = 0; run < runs; run++) {
      const context = await browser.newContext({ viewport: { width: 800, height: 600 } })
      const a = await visit(context, files, ahead)
      const b = await visit(context, files, ahead)
      first.push(a.took); second.push(b.took); bytes = [a.bytes, b.bytes]
      await context.close()
    }
    console.log(`${label}: first visit ${median(first)} ms (${mib(bytes[0])} MiB sent), second ${median(second)} ms (${mib(bytes[1])} MiB sent); all ${first.join(' ')} / ${second.join(' ')}`)
  }
} finally {
  await browser.close()
  server.closeAllConnections()
  server.close()
}
