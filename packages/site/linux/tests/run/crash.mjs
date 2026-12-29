// node tests/run/crash.mjs <folder of built programs> [--out <folder>]: foot, es2gears and vkcube on one display (and
// testgles2 and vkquake where the folder has them), then the browser's graphics process is crashed, once: Chromium
// gives a page no WebGPU after a second crash. Pictures before and after, a program started with the crash and two
// after it. The folder holds
// <name>/<name>.wasm and <name>/files, and naga.wasm lies in build/. SHIM and CHROMIUM as for open.mjs.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { launch, serve } from './lib/browser.mjs'
import { bundlePage, displayModule, ROOT } from './lib/bundle.mjs'

const [from] = process.argv.slice(2)
const at = process.argv.indexOf('--out')
const out = at < 0 ? join(ROOT, 'build/crash') : process.argv[at + 1]
if (from === undefined) throw new Error('crash.mjs <folder of built programs> [--out <folder>]')
mkdirSync(out, { recursive: true })

const PROGRAMS = {
  foot: { args: ['-c', '/orivon/app/foot.ini', '/orivon/app/termdemo.wasm'], env: { FONTCONFIG_FILE: '/orivon/app/fonts.conf', HOME: '/tmp', LANG: 'C.UTF-8' } },
  es2gears: { args: [], env: {} },
  vkcube: { args: ['--suppress_popups'], env: {} },
  testgles2: { args: [], env: {} },
  vkquake: { args: ['-basedir', 'games/quake', '-width', '640', '-height', '480', '-window'], env: { HOME: '/tmp' } }
}
const PAGE = '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><style>html,body{margin:0;height:100%;overflow:hidden}#display{width:100%;height:100%}canvas{display:block}</style><div id="display"></div><script type="module" src="/page.js"></script>'
const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')

const served = new Map([['index.html', { body: PAGE, type: 'text/html' }], ['naga.wasm', join(ROOT, 'build/naga.wasm')]])
for (const [script, body] of Object.entries(await bundlePage(displayModule()))) served.set(script, { body, type: 'text/javascript' })
const shimPrograms = join(process.env.SHIM ?? '', 'src/shim/wasix/programs')
if (existsSync(shimPrograms)) for (const each of readdirSync(shimPrograms)) served.set(`orivon-programs/${each}`, join(shimPrograms, each))
const what = {}
for (const [name, { args, env }] of Object.entries(PROGRAMS)) {
  const program = join(from, name, `${name}.wasm`)
  if (!existsSync(program)) continue
  served.set(`${name}.wasm`, program)
  const files = []
  const folder = join(from, name, 'files')
  if (existsSync(folder)) {
    for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())) {
      const file = join(entry.parentPath, entry.name), path = relative(folder, file)
      served.set(`${name}/${path}`, file)
      files.push({ path: `/orivon/app/${path}`, url: `/${name}/${path.split('/').map(encodeURIComponent).join('/')}`, sha256: sha256(file) })
    }
  }
  what[name] = { command: `/${name}.wasm`, args, env, sha256: sha256(program), files }
}

const server = await serve(served)
const browser = await launch()
const lines = []
const results = []
const check = (name, ok, seen = '') => { results.push(ok); console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${seen === '' ? '' : `: ${seen}`}`) }
try {
  const page = await (await browser.newContext({ viewport: { width: 1000, height: 700 } })).newPage()
  const say = (line) => { if (lines.length < 5000) lines.push(line.slice(0, 500)) }
  page.on('console', (m) => say(m.text()))
  page.on('pageerror', (e) => say(`pageerror: ${e.message}`))
  page.on('worker', (w) => w.on('console', (m) => say(`worker: ${m.text()}`)))
  await page.goto(server.url)
  await page.waitForFunction(() => globalThis.harness !== undefined)
  const start = async (name) => await page.evaluate((w) => globalThis.harness.start(w), what[name])
  const picture = async (name) => { const bytes = await page.screenshot(); writeFileSync(join(out, `${name}.png`), bytes); return bytes }
  const moving = async () => { const a = await page.screenshot(); await page.waitForTimeout(700); return !a.equals(await page.screenshot()) }
  const exits = async () => await page.evaluate(() => globalThis.harness.all.map((s) => s.exit?.code ?? s.exit?.signal ?? 'runs'))
  const names = Object.keys(what)
  for (const name of names) { await start(name); await page.waitForTimeout(5000) }
  // vkQuake builds its pipelines for a long while before its first frame.
  await page.waitForTimeout(what.vkquake === undefined ? 3000 : 40000)
  await picture('before')
  check('every program runs before the crash', (await exits()).every((e) => e === 'runs'), (await exits()).join(' '))

  const cdp = await browser.newBrowserCDPSession()
  const crashed = lines.length
  await cdp.send('Browser.crashGpuProcess')
  await start('vkcube')
  await page.waitForTimeout(10000)
  await picture('after')
  const then = await exits()
  console.log(`  after the crash: ${[...names, 'vkcube started with it'].map((n, i) => `${n} ${then[i]}`).join(', ')}`)
  check('a program that draws by itself in memory goes on', then[0] === 'runs')
  check('a program started with the crash gets its card', then.at(-1) === 'runs')
  for (const line of lines.slice(crashed)) console.log(`  console: ${line}`)
  // A key in foot: a software-drawn window draws again and shows what it held.
  await page.mouse.click(30, 190)
  await page.keyboard.type('echo after')
  await page.waitForTimeout(1500)
  await picture('typed')

  const later = lines.length
  await start('es2gears')
  await page.waitForTimeout(6000)
  await start('vkcube')
  await page.waitForTimeout(10000)
  await picture('again')
  const now = await exits()
  check('programs started after the crash run', now.slice(-2).every((e) => e === 'runs'), now.join(' '))
  check('the display draws what moves', await moving())
  for (const line of lines.slice(later)) console.log(`  console: ${line}`)
} finally {
  writeFileSync(join(out, 'console.txt'), lines.join('\n'))
  await browser.close()
  server.close()
}
process.exit(results.every(Boolean) ? 0 : 1)
