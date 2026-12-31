// node tests/vk/run.mjs <folder of built programs> [names]: each test program on Linux's Vulkan (the folder's
// native/, run here) and in Chromium through the driver (wasm/), and their pictures and text compared.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync, crc32 } from 'node:zlib'
import { build } from 'esbuild-wasm'
import { headless } from '../orivon/lib/headless.mjs'
import { playwright } from '../run/lib/browser.mjs'

await headless(import.meta.url)

const here = fileURLToPath(new URL('.', import.meta.url))
const lavapipe = process.env.LAVAPIPE ?? '/usr/share/vulkan/icd.d/lvp_icd.json'
const out = resolve(process.argv[2] ?? fail('which folder?'))
const names = process.argv.length > 3 ? process.argv.slice(3) : ['triangle', 'cube', 'compute', 'features', 'more', 'indexed', 'gaps', 'stores', 'past', 'reversed', 'window', 'triangle@nogpu', 'triangle@twocards', 'cards@bothcards']
function fail (why) { throw new Error(why) }

const bundle = await build({ entryPoints: [join(here, 'stand-in/display-worker.ts')], bundle: true, format: 'esm', write: false })
const files = new Map([
  ['/', () => readFileSync(join(here, 'stand-in/page.html'))],
  ['/display.js', () => bundle.outputFiles[0].contents],
  ['/program-worker.mjs', () => readFileSync(join(here, 'stand-in/program-worker.mjs'))],
  ['/naga.wasm', () => readFileSync(join(out, 'naga.wasm'))],
  ...readdirSync(join(out, 'wasm')).filter(name => name.endsWith('.wasm')).map(name => [`/wasm/${name}`, () => readFileSync(join(out, 'wasm', name))]),
])
const types = { js: 'text/javascript', mjs: 'text/javascript', wasm: 'application/wasm', '/': 'text/html' }
const server = createServer((req, res) => {
  const path = (req.url ?? '/').split('?')[0]
  const file = files.get(path)
  if (typeof file !== 'function') { res.writeHead(404).end(); return }
  res.writeHead(200, { 'content-type': types[path.split('.').pop()] ?? 'text/html', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' })
  res.end(file())
})
await new Promise(done => server.listen(0, '127.0.0.1', done))
// ORIVON=<built browser checkout> runs the page in a tab of Orivon instead, on whatever card Orivon itself takes.
async function inOrivon () {
  const lib = await import('../orivon/lib/browser.mjs')
  const kit = await lib.tools()
  const on = await lib.startBrowser(kit, { flags: (process.env.ORIVON_FLAGS ?? '').split(' ').filter(Boolean) })
  const stop = lib.answering(kit, on, 'allow', [])
  const url = `http://127.0.0.1:${server.address().port}/`
  await on.chrome.click('#address')
  await on.chrome.fill('#address', url)
  await on.chrome.press('#address', 'Enter')
  let tab
  await kit.waitFor(async () => (tab = lib.tabView(kit, on, url)) !== undefined, 30000)
  await tab.waitForFunction(() => typeof window.run === 'function')
  return { page: tab, close: async () => { await stop(); await on.close() } }
}
async function inChromium () {
  const { chromium } = playwright()
  const executablePath = process.env.CHROMIUM ?? (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
  const browser = await chromium.launch({
  ...(executablePath ? { executablePath } : {}),
  // Without the last three a headless Chromium loses its GPU instance when a WebGPU canvas is used.
  // CARD=1 draws on the machine's own card (with LAVAPIPE naming that card's Vulkan for the native side), else in software.
  args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--ignore-gpu-blocklist', ...(process.env.CARD === '1'
    ? ['--use-webgpu-adapter=default', '--use-vulkan=native', '--use-angle=gl-egl']
    : ['--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--use-vulkan=swiftshader', '--use-angle=vulkan'])],
})
  const page = await browser.newPage()
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  return { page, close: () => browser.close() }
}
const { page, close } = await (process.env.ORIVON === undefined ? inChromium() : inOrivon())
page.on('console', m => { if (!m.text().startsWith('Failed to load resource')) console.log('  console:', m.text()) })

function pictures (bytes) {
  const found = {}
  let at = 0
  while (at < bytes.length) {
    const end = bytes.indexOf(10, at)
    const [tag, name, w, h] = bytes.subarray(at, end).toString().split(' ')
    if (tag !== 'IMAGE') break
    const size = w * h * 4
    found[name] = { w: Number(w), h: Number(h), data: bytes.subarray(end + 1, end + 1 + size) }
    at = end + 1 + size
  }
  return found
}
function png (file, { w, h, data }) {
  const chunk = (type, body) => {
    const all = Buffer.concat([Buffer.from(type), body])
    const n = Buffer.alloc(4); n.writeUInt32BE(body.length)
    const c = Buffer.alloc(4); c.writeUInt32BE(crc32(all))
    return Buffer.concat([n, all, c])
  }
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 6
  const rows = Buffer.concat(Array.from({ length: h }, (_, y) => Buffer.concat([Buffer.from([0]), data.subarray(y * w * 4, (y + 1) * w * 4)])))
  writeFileSync(file, Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]))
}

mkdirSync(join(out, 'shots'), { recursive: true })
let failed = 0
const text = s => s.split('\n').filter(l => l && !l.startsWith('device:')).join('\n')
/** With no adapter: no device, at once, and one line that says why. */
async function withoutAdapter (name) {
  const got = await page.evaluate(([url, t]) => window.run(url, [], t, '?nogpu'), [`/wasm/${name}.wasm`, 20000])
  const stderr = Buffer.from(got.stderr, 'base64').toString()
  const ok = got.exit === 0 && stderr.includes('no physical device') && got.logs.filter(l => l.includes('no WebGPU adapter')).length === 1
  console.log(`== ${name}@nogpu: exit ${got.exit}, ${Math.round(got.ms)} ms\n${stderr.replace(/^/gm, '  ')}\n  display: ${got.logs.join(' | ')}\n  ${ok ? 'PASS' : 'FAIL'}`)
  return ok
}

/** As on a first visit: the card an earlier run kept is forgotten. */
const forget = () => page.evaluate(() => new Promise(done => { const r = indexedDB.deleteDatabase('orivon-vk-cards'); r.onsuccess = r.onerror = done }))

/** Two cards, the default one losing its device at the first frame: the program draws on the other and sees it alone. */
async function twoCards (name) {
  await forget()
  const got = await page.evaluate(([url, t]) => window.run(url, [], t, '?twocards'), [`/wasm/${name}.wasm`, 60000])
  const stderr = Buffer.from(got.stderr, 'base64').toString()
  const native = spawnSync(join(out, 'native', name), [], { env: { ...process.env, VK_ICD_FILENAMES: lavapipe }, maxBuffer: 1 << 28 })
  const drawn = pictures(Buffer.from(got.stdout, 'base64'))[name]
  const off = drawn === undefined ? 1 : differs(pictures(native.stdout)[name], drawn).share
  const ok = got.exit === 0 && off < 0.01
  console.log(`== ${name}@twocards: exit ${got.exit}, ${Math.round(got.ms)} ms, ${(off * 100).toFixed(3)}% of pixels differ`)
  console.log(stderr.replace(/^/gm, '  '), got.logs)
  console.log(`  ${ok ? 'PASS' : 'FAIL'}`)
  return ok
}

/** Two cards that both draw: the program sees both, the card of its own marked, and makes a device on each. */
async function bothCards (name) {
  await forget()
  const got = await page.evaluate(([url, t]) => window.run(url, [], t, '?bothcards'), [`/wasm/${name}.wasm`, 60000])
  const stderr = Buffer.from(got.stderr, 'base64').toString()
  const ok = got.exit === 0 && /card 0: .*first.*, integrated\ncard 1: .*second.*, discrete\nidentities: each its own\ndevice on card 1\ndevice on card 0\n/.test(stderr)
  console.log(`== ${name}@bothcards: exit ${got.exit}, ${Math.round(got.ms)} ms`)
  console.log(stderr.replace(/^/gm, '  '), got.logs)
  console.log(`  ${ok ? 'PASS' : 'FAIL'}`)
  return ok
}

/** The swapchain's frames: each committed buffer's token is a frame the display got, and shows the triangle. */
async function windowed () {
  const got = await page.evaluate(([t]) => window.run('/wasm/window.wasm', [], t), [60000])
  const stderr = Buffer.from(got.stderr, 'base64').toString()
  const committed = [...stderr.matchAll(/^commit (\d+)$/gm)].map(m => Number(m[1]))
  const native = spawnSync(join(out, 'native', 'triangle'), [], { env: { ...process.env, VK_ICD_FILENAMES: lavapipe }, maxBuffer: 1 << 28 })
  const expected = pictures(native.stdout).triangle
  const worst = got.shown.map(f => differs(expected, { data: Buffer.from(f.data, 'base64') }))
  const ok = got.exit === 0 && got.shown.length === 3 && committed.join() === got.shown.map(f => f.frame).join() && worst.every(d => d.share < 0.01)
  console.log(`== window: exit ${got.exit}, ${Math.round(got.ms)} ms, committed ${committed}, shown ${got.shown.map(f => f.frame)}, worst ${worst.map(d => d.worst)}`)
  console.log(stderr.replace(/^/gm, '  '), got.logs, got.error ?? '')
  console.log(`  ${ok ? 'PASS' : 'FAIL'}`)
  return ok
}

function differs (expected, actual) {
  let worst = 0, off = 0
  for (let i = 0; i < expected.data.length; i += 4) {
    let d = 0
    for (let c = 0; c < 4; c++) d = Math.max(d, Math.abs(expected.data[i + c] - actual.data[i + c]))
    worst = Math.max(worst, d)
    if (d > 8) off++
  }
  return { worst, share: off / (expected.data.length / 4) }
}

/** `cube:300`, `big:300:indexed`: that many frames, for the time of one. */
async function timed (name, frames, ...rest) {
  const got = await page.evaluate(([url, args, t]) => window.run(url, args, t), [`/wasm/${name}.wasm`, [frames, ...rest], 300000])
  const began = performance.now()
  const native = spawnSync(join(out, 'native', name), [frames, ...rest], { env: { ...process.env, VK_ICD_FILENAMES: lavapipe }, stdio: ['ignore', 'ignore', 'pipe'] })
  const took = ((performance.now() - began) / 1000).toFixed(3)
  const said = s => s.split('\n').filter(l => l.startsWith('device:') && l.includes('frame')).join()
  console.log(`== ${name} ${rest.join(' ')}, ${frames} frames: ${Math.round(got.ms)} ms in the tab (${(got.ms / frames).toFixed(2)} ms a frame, from start to end) ${said(Buffer.from(got.stderr, 'base64').toString())}; on Linux ${took} s ${said(native.stderr.toString())}, exit ${got.exit}`)
  for (const l of got.logs) console.log('  display:', l)
  return got.exit === 0
}

for (const name of names) {
  if (name.includes(':')) { const [program, ...rest] = name.split(':'); if (!await timed(program, ...rest)) failed++; continue }
  if (name === 'window') { if (!await windowed()) failed++; continue }
  if (name.endsWith('@twocards')) { if (!await twoCards(name.split('@')[0])) failed++; continue }
  if (name.endsWith('@bothcards')) { if (!await bothCards(name.split('@')[0])) failed++; continue }
  if (name.endsWith('@nogpu')) { if (!await withoutAdapter(name.split('@')[0])) failed++; continue }
  const native = spawnSync('timeout', ['-k', '5', '60', join(out, 'native', name)], { env: { ...process.env, VK_ICD_FILENAMES: lavapipe }, maxBuffer: 1 << 28 })
  const got = await page.evaluate(([url, t]) => window.run(url, [], t), [`/wasm/${name}.wasm`, 60000])
  const stdout = Buffer.from(got.stdout, 'base64')
  const stderr = Buffer.from(got.stderr, 'base64').toString()
  console.log(`== ${name}: exit ${got.exit} (Linux ${native.status}), ${Math.round(got.ms)} ms`)
  console.log(stderr.replace(/^/gm, '  '))
  for (const l of got.logs) console.log('  display:', l)
  let ok = got.exit === native.status && native.status === 0 && text(stderr) === text(native.stderr.toString())
  if (got.error) console.log('  ', got.error)
  const mine = pictures(stdout)
  for (const [picture, expected] of Object.entries(pictures(native.stdout))) {
    png(join(out, 'shots', `${picture}-linux.png`), expected)
    const actual = mine[picture]
    if (!actual) { console.log(`  ${picture}: not drawn`); ok = false; continue }
    png(join(out, 'shots', `${picture}-tab.png`), actual)
    const { worst, share } = differs(expected, actual)
    console.log(`  ${picture}: ${(share * 100).toFixed(3)}% of pixels differ by more than 8 levels, worst ${worst}`)
    // Two rasterisers agree on all but the pixels edges cross.
    ok &&= share < 0.01
  }
  console.log(`  ${ok ? 'PASS' : 'FAIL'}`)
  if (!ok) failed++
}
await close()
server.close()
process.exit(failed ? 1 : 0)
