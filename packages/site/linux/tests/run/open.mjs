// open.mjs <program.wasm> [args...] [--files <folder>] [--script steps.json] [--size 800x600] [--out <folder>] [--env K=V]...
//   [--headed: a window on DISPLAY, for the browser's own questions] [--timeout <seconds>] [--session: the page's D-Bus session, with the portal] [--net: TCP to this computer] [--display standin|<module>] [--worker <module>] [--also "<args>": the program once more, at once]
// Runs the program in the site's page in headless Chromium and takes the steps. --out gets the pictures (<name>.png),
// output.txt and result.json: the exit, the console's lines, the copied texts, and the time of every frame the browser drew.
// It always ends: a step has its limit, and the run has --timeout.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, join, relative } from 'node:path'
import { pathToFileURL } from 'node:url'
import { launch, serve } from './lib/browser.mjs'
import { counter, coverageFile } from './lib/coverage.mjs'
import { bundlePage, displayModule, ROOT } from './lib/bundle.mjs'
import { readCli } from './lib/cli.mjs'
import { takeSteps } from './lib/tab-steps.mjs'
import { decodePng } from './lib/png.mjs'
import { relay } from './net/relay.mjs'
import { processorTime } from './lib/processes.mjs'
import { readSteps } from './lib/steps.mjs'

const PAGE = '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><style>html,body{margin:0;height:100%;overflow:hidden}#display{width:100%;height:100%}canvas{display:block}</style><div id="display"></div><script type="module" src="/page.js"></script>'

const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')

/** Whether the page still says that the program loads: those words are no window. */
export const loadsStill = async (page) => await page.evaluate(() => document.querySelector('[role="progressbar"][aria-label^="Loading "]') !== null).catch(() => false)

/** A picture has more than one colour in it. */
export function drawn (bytes) {
  const { data } = decodePng(bytes)
  for (let i = 4; i < data.length; i += 4) if (data[i] !== data[0] || data[i + 1] !== data[1] || data[i + 2] !== data[2]) return true
  return false
}

export async function open (run, { before, keep, worker: eachWorker, screencast = true, preamble = '', browser: start = () => launch(run.flags, run.headed === true) } = {}) {
  run = { ...run, coverage: coverageFile(run.coverage) }
  // Read by the bundling below.
  if (run.coverage !== undefined) process.env.ORIVON_LINUX_COVERAGE = '1'
  const counts = counter()
  const display = displayModule(run.display)
  const name = basename(run.program)
  const served = new Map([['index.html', { body: PAGE, type: 'text/html' }], [name, run.program]])
  for (const [script, body] of Object.entries(await bundlePage(display, run.worker))) served.set(script, { body: script === 'display.js' ? preamble + body : body, type: 'text/javascript' })
  // What a program asks for that it does not ship (a shell, a font) comes from the shim's folder, as a built site has it.
  const programs = process.env.SHIM === undefined ? undefined : join(process.env.SHIM, 'src/shim/wasix/programs')
  if (programs !== undefined && existsSync(programs)) for (const each of readdirSync(programs)) for (const at of ['orivon-programs', 'orivon-linux/orivon-programs']) served.set(`${at}/${each}`, join(programs, each))
  // Vulkan's shader translator: `gpu/vk/naga/build.sh build/naga.wasm`.
  const translator = join(ROOT, 'build/naga.wasm')
  if (existsSync(translator)) served.set('naga.wasm', translator)
  const files = []
  if (run.files !== undefined) {
    for (const entry of readdirSync(run.files, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())) {
      const file = join(entry.parentPath, entry.name)
      const path = relative(run.files, file)
      served.set(`files/${path}`, file)
      // A program sees its folder at /orivon/app and at /, so usr/ in the folder is its /usr. A name may hold what an address may not.
      const told = run.lazy === true ? { size: statSync(file).size, mtime: 1700000000000 } : {}
      files.push({ path: `/orivon/app/${path}`, url: `/files/${path.split('/').map(encodeURIComponent).join('/')}`, sha256: sha256(file), ...told })
    }
  }
  mkdirSync(run.out, { recursive: true })
  // What an earlier run left there would pass for this one's.
  for (const old of ['result.json', 'output.txt', ...(run.steps ?? readSteps(run.script)).filter((step) => step.type === 'shot').map((step) => `${step.name}.png`)]) rmSync(join(run.out, old), { force: true })
  const result = { display: relative(process.cwd(), display), exit: null, error: null, console: [], copied: [], shots: [], after: [], frames: [] }
  const server = await serve(served)
  const network = run.net === true ? await relay({ lan: run.lan === true }) : undefined
  const browser = await start()
  const deadline = setTimeout(() => { result.error ??= `the run did not end within ${run.limit} s`; void browser.close() }, run.limit * 1000)
  let output = ''
  try {
    const context = await browser.newContext({ viewport: { width: run.width, height: run.height }, deviceScaleFactor: 1, permissions: ['clipboard-read', 'clipboard-write', ...(run.permissions ?? [])] })
    if (run.init !== undefined) await context.addInitScript({ content: run.init })
    const page = await context.newPage()
    const say = (line) => { if (!counts.take(line) && result.console.length < 60000) result.console.push(line.slice(0, 2000)) }
    page.on('console', (message) => say(`${message.type()}: ${message.text()}`))
    page.on('pageerror', (error) => say(`pageerror: ${String(error.stack ?? error.message).split("\n").slice(0, 4).join(" | ")}`))
    page.on('worker', (worker) => {
      worker.on('console', (message) => say(`worker ${message.type()}: ${message.text()}`))
      eachWorker?.(worker)
    })
    // A frame arrives here only when the browser drew something new.
    const cdp = await context.newCDPSession(page)
    cdp.on('Page.screencastFrame', ({ sessionId, metadata }) => {
      if (result.frames.length < 100000) result.frames.push(Math.round((metadata.timestamp ?? 0) * 1000))
      cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
    })
    await page.goto(server.url)
    await page.waitForFunction(() => globalThis.harness !== undefined, undefined, { timeout: 20000 })
    if (before !== undefined) await before({ browser, page, result })
    const again = () => page.evaluate((what) => globalThis.harness.start(what), { command: `/${name}`, args: run.args, env: run.env, sha256: sha256(run.program), files, also: run.also === undefined ? [] : [run.also.split(' ')], ...(run.session === true ? { session: true } : {}), ...(network === undefined ? {} : { net: network.url }) })
    const from = Date.now()
    await again()
    // Reading the picture back costs more than drawing it: a measure of processor time asks for none.
    if (screencast) await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 10, maxWidth: 160, maxHeight: 120 })
    if (run.measure === true) {
      while (Date.now() - from < 60000 && (await loadsStill(page) || !drawn(await page.screenshot()))) await page.waitForTimeout(100)
      result.firstWindowMs = Date.now() - from
    }
    await takeSteps({ page, run: { ...run, again }, steps: run.steps ?? readSteps(run.script), result })
    if (keep !== undefined) await keep({ browser, page, result, again })
    // Processor time of the browser while nothing is asked of the program, in percent of one core.
    if (run.measure === true && await page.evaluate(() => globalThis.harness.said.exit === null)) {
      await page.waitForTimeout(1000)
      const before = processorTime(); const since = Date.now()
      await page.waitForTimeout(3000)
      result.idleCpu = Math.round(1000 * (processorTime() - before) / (Date.now() - since)) / 10
    }
    const said = await page.evaluate(() => globalThis.harness.said)
    output = said.output
    result.exit = said.exit
    result.error ??= said.error
  } catch (error) {
    result.error ??= String(error.message ?? error).split('\n')[0]
  } finally {
    clearTimeout(deadline)
    await browser.close().catch(() => {})
    server.close()
    network?.close()
  }
  if (run.coverage !== undefined) counts.write(run.coverage)
  writeFileSync(join(run.out, 'output.txt'), output)
  writeFileSync(join(run.out, 'result.json'), `${JSON.stringify({ ...result, frames: result.frames.map((time) => time - result.frames[0]) }, null, 1)}\n`)
  return { ...result, output }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const run = readCli('open.mjs <program.wasm> [args...] [--files <folder>] [--script steps.json] [--size WxH] [--out <folder>] [--env K=V] [--timeout s] [--lazy] [--net] [--display standin|<module>] [--worker <module>] [--session]', { display: { type: 'string' }, worker: { type: 'string' }, also: { type: 'string' }, lazy: { type: 'boolean' }, session: { type: 'boolean' }, headed: { type: 'boolean' }, net: { type: 'boolean' } })
  const result = await open(run)
  process.stdout.write(result.output)
  process.stderr.write(`${JSON.stringify({ exit: result.exit, error: result.error, shots: result.shots, frames: result.frames.length, out: run.out })}\n`)
  process.exit(result.error === null ? 0 : 1)
}
