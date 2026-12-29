// site.mjs <dist folder> [--out <png>] [--colours <n that a window has more than>] [--do click:x,y] [--do type:text] [--still <seconds>]: a built site in headless Chromium, with the browser's
// part of Orivon played by a memory file system. Says the seconds to the first window on a first and a next visit, what was
// fetched, and the console's lines.
import { readdirSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { parseArgs } from 'node:util'
import { launch, serve } from './lib/browser.mjs'
import { ROOT } from './lib/bundle.mjs'
import { decodePng } from './lib/png.mjs'
import { processorTime } from './lib/processes.mjs'

const { values, positionals } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' }, do: { type: 'string', multiple: true }, size: { type: 'string', default: '800x600' }, colours: { type: 'string', default: '60' }, still: { type: 'string' } } })
const dist = resolve(positionals[0])
const files = new Map(readdirSync(dist, { recursive: true, withFileTypes: true }).filter((each) => each.isFile())
  .map((each) => [relative(dist, join(each.parentPath, each.name)), join(each.parentPath, each.name)]))

const require = createRequire(import.meta.url)
const globals = (await require(join(process.env.SHIM, 'node_modules/esbuild')).build({ stdin: { resolveDir: ROOT, loader: 'ts', contents: `
import './tests/run/page/globals.ts'
import { memoryFs } from ${JSON.stringify(join(process.env.SHIM, 'scripts/wasix-tab/memory-fs.ts'))}
Object.assign(globalThis, { orivon: { version: 1, fs: { ...memoryFs, userSelected: async () => [] } } })
// What a tab has once the site's permissions are granted: the SDK's gate holds the page until then.
Object.assign(globalThis, { process: globalThis.process ?? { versions: {}, env: {} } })
` }, bundle: true, format: 'iife', platform: 'browser', write: false, alias: { '#shim-globals': join(process.env.SHIM, 'src/shim/globals.ts') },
plugins: [(await import(join(process.env.SHIM, 'src/shim/bundler/index.js'))).orivonShimPlugin()] })).outputFiles[0].text

const server = await serve(files)
const browser = await launch()
const [width, height] = values.size.split('x').map(Number)
const context = await browser.newContext({ viewport: { width, height } })
await context.addInitScript({ content: globals })
const page = await context.newPage()
const lines = []
let bytes = 0
const fetched = new Set()
page.on('console', (m) => lines.push(m.text()))
page.on('pageerror', (e) => lines.push(`pageerror: ${e.message}`))
page.on('worker', (w) => w.on('console', (m) => lines.push(m.text())))
page.on('response', (r) => { if (r.status() >= 400) lines.push(`${r.status()} ${r.url()}`) })
// What arrived, so that a fetch the page gave up (the program as built, where it takes the gzip copy) does not count.
context.on('requestfinished', async (r) => {
  const { responseBodySize } = await r.sizes()
  fetched.add(new URL(r.url()).pathname.slice(1))
  bytes += responseBodySize
})

/** A window has text and frames: far more colours than the page shows while it loads. */
function colours (png) {
  const { data } = decodePng(png)
  const seen = new Set()
  for (let i = 0; i < data.length; i += 4) seen.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2])
  return seen.size
}
async function visit (go) {
  const from = Date.now()
  await go()
  while (Date.now() - from < 60000) {
    if (colours(await page.screenshot()) > Number(values.colours)) return (Date.now() - from) / 1000
    await page.waitForTimeout(100)
  }
  return undefined
}
const first = await visit(() => page.goto(server.url))
await page.waitForTimeout(1000)
const download = { files: fetched.size, bytes }
const next = await visit(async () => { await page.goto('about:blank'); await page.goto(server.url) })
await page.waitForTimeout(1500)
for (const step of values.do ?? []) {
  const [kind, rest] = [step.slice(0, step.indexOf(':')), step.slice(step.indexOf(':') + 1)]
  if (kind === 'click') await page.mouse.click(...rest.split(',').map(Number))
  if (kind === 'type') await page.keyboard.type(rest, { delay: 60 })
  await page.waitForTimeout(700)
}
// The processor time of the browser over the last seconds of the run, in percent of one core.
if (values.still !== undefined) {
  const before = processorTime(); const since = Date.now()
  await page.waitForTimeout(Number(values.still) * 1000)
  console.log(`processor ${Math.round(1000 * (processorTime() - before) / (Date.now() - since)) / 10} % of a core`)
}
if (values.out !== undefined) writeFileSync(values.out, await page.screenshot())
console.log(`first window: ${first ?? 'none'} s, next visit ${next ?? 'none'} s; the first visit downloaded ${download.files} files, ${(download.bytes / 1048576).toFixed(1)} MiB`)
console.log(lines.filter((line) => !line.startsWith('Failed to load')).slice(-25).join('\n'))
await browser.close()
server.close()
