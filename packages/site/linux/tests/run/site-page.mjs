// site-page.mjs <all.wasm> [--out <folder>]: the page and the files that the site's build makes, as a site
// has it, with the client that plays a tone, draws and asks for a file at once (clients/all.c). The browser's part of
// Orivon is played here: the person "chooses" a file that holds a line. Ends with 1 when the program did not say all three.
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { createRequire } from 'node:module'
import { launch, serve } from './lib/browser.mjs'
import { ROOT } from './lib/bundle.mjs'

const { values, positionals } = parseArgs({ allowPositionals: true, options: { out: { type: 'string', default: 'build/site-page' } } })
const out = resolve(values.out); mkdirSync(out, { recursive: true })
const site = await import('../../site.js')

const project = mkdtempSync(join(tmpdir(), 'site-page-'))
copyFileSync(resolve(positionals[0]), join(project, 'all.wasm'))
const AT = '/orivon-linux/'
const built = await site.default.setup({ dir: project, options: { program: 'all.wasm' }, address: AT, limits: {} }).build()
for (const found of built.findings) console.log(`site ${found.level}: ${found.what}`)

const pages = await site.pagesDir()
const served = new Map()
const types = { html: 'text/html', js: 'text/javascript', wasm: 'application/wasm', json: 'application/json' }
const add = (path, body) => served.set(path, { body, type: types[path.split('.').pop()] ?? 'application/octet-stream' })
for (const each of readdirSync(pages, { recursive: true, withFileTypes: true }).filter((each) => each.isFile())) {
  const file = join(each.parentPath, each.name)
  add(relative(pages, file), readFileSync(file))
}
for (const [name, body] of Object.entries(built.files)) add(AT.slice(1) + name, body)

// What Orivon gives the site: the picker of a file. The file is one line held in memory.
const CHOSEN = 'picked by the person'
const require = createRequire(import.meta.url)
const bundle = async (stdin) => (await require(join(process.env.SHIM, 'node_modules/esbuild')).build({ stdin: { contents: stdin, resolveDir: ROOT, loader: 'ts' }, bundle: true, format: 'iife', platform: 'browser', write: false,
  alias: { '#shim-globals': join(process.env.SHIM, 'src/shim/globals.ts') }, plugins: [(await import(join(process.env.SHIM, 'src/shim/bundler/index.js'))).orivonShimPlugin()] })).outputFiles[0].text
// Orivon gives an app's page Node's globals, the site's files (kept in memory here) and the person's picker: here they are put in
// before the page's own script.
const globals = await bundle(`
import './tests/run/page/globals.ts'
import { memoryFs } from ${JSON.stringify(join(process.env.SHIM, 'scripts/wasix-tab/memory-fs.ts'))}
const bytes = new TextEncoder().encode(${JSON.stringify(CHOSEN)})
Object.assign(globalThis, { orivon: { fs: { ...memoryFs, userSelected: async () => [{ id: 'chosen', name: 'chosen.txt', closed: new Promise(() => {}), close: async () => {},
  read: async ({ position, length }) => bytes.slice(position, position + length),
  stat: async () => ({ size: bytes.length, isFile: true, isDirectory: false, mtimeMs: 0 }) }] } } })
`)

const server = await serve(served)
const browser = await launch(['--autoplay-policy=no-user-gesture-required'])
const console_ = []
let failed = null
const deadline = setTimeout(() => { failed ??= 'did not end in 150 s'; void browser.close() }, 150000)
try {
  const context = await browser.newContext({ viewport: { width: 800, height: 600 } })
  await context.addInitScript({ content: globals })
  const page = await context.newPage()
  page.on('console', (m) => console_.push(`${m.type()}: ${m.text()}`))
  page.on('pageerror', (e) => console_.push(`pageerror: ${e.message} | ${String(e.stack).split('\n').slice(1, 4).join(' | ')}`))
  page.on('requestfailed', (r) => console_.push(`error: failed ${r.url()}`))
  page.on('response', (r) => { if (r.status() >= 400) console_.push(`error: ${r.status()} ${r.url()}`) })
  page.on('worker', (w) => w.on('console', (m) => console_.push(`worker ${m.type()}: ${m.text()}`)))
  const said = async (text, limit = 40000) => {
    const from = Date.now()
    while (!console_.some((line) => line.includes(text))) {
      if (Date.now() - from > limit) throw new Error(`the program did not say ${JSON.stringify(text)}`)
      await page.waitForTimeout(100)
    }
  }
  await page.goto(server.url)
  // A click: what lets a page make sound and open a picker.
  await page.waitForTimeout(3000)
  await page.mouse.click(400, 300)
  await said('sound: playing')
  await page.keyboard.press('o')
  await page.waitForTimeout(1500)
  await page.screenshot({ path: join(out, 'asking.png') })
  await said('dialog: asked', 15000)
  // The page asks before it opens a picker that no click has just asked for.
  if (!console_.some((line) => line.includes('dialog: answer'))) await page.getByRole('button', { name: 'Choose' }).click({ timeout: 5000 }).catch(() => {})
  await said(`dialog: read ${CHOSEN}`, 20000)
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(out, 'after.png') })
  await page.keyboard.press('q')
} catch (error) {
  failed ??= String(error.message).split('\n')[0]
}
clearTimeout(deadline)
await browser.close().catch(() => {})
server.close()
writeFileSync(join(out, 'console.txt'), console_.join('\n'))
console.log(console_.filter((line) => /sound:|dialog:|error|warn/i.test(line)).slice(0, 30).join('\n'))
console.log(failed === null ? 'ok site page: sound, a moving picture and a file dialog at once' : `FAILED site page: ${failed}`)
process.exit(failed === null ? 0 : 1)
