// open.mjs <program.wasm> [args...] | --project <built project> | --url <address> | --many <list.json>
//   [--files <folder>] [--script steps.json] [--size WxH] [--out <folder>] [--env K=V]... [--timeout <seconds>]
//   [--capabilities <json>] [--answer allow|block|escape] [--profile <folder>] [--keep-profile] [--flag=<chromium flag>]...
//   [--coverage <file>]
// The program as a site, served by `orivon-sdk preview`, in a tab of Orivon (ORIVON: a built checkout). The same steps,
// pictures and result.json as tests/run/open.mjs, and what Orivon asked, the errors, the Workers and the renderer.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { readCli } from '../run/lib/cli.mjs'
import { counter, coverageFile } from '../run/lib/coverage.mjs'
import { memory } from '../run/lib/processes.mjs'
import { readSteps } from '../run/lib/steps.mjs'
import { drawn } from '../run/open.mjs'
import { answering, press, settledTab, sizeView, startBrowser, tabView, tools, workersAt, CHROME, leaveUnasked } from './lib/browser.mjs'
import { headless } from './lib/headless.mjs'
import { listen } from './lib/said.mjs'
import { asksAtInstall, freePort, makeSite, preview } from './lib/site.mjs'
import { orivonSteps } from './lib/steps.mjs'
import { tabMemory } from './lib/tab-memory.mjs'

const USAGE = 'open.mjs <program.wasm> [args...] [--files <folder>] [--script steps.json] [--size WxH] [--out <folder>] [--env K=V] [--timeout s] [--project <built project>] [--url <address>] [--capabilities json] [--answer allow|block|escape] [--profile <folder>] [--keep-profile] [--flag=<chromium flag>] [--coverage <file>] | --many <list.json>'
const EXTRA = {
  project: { type: 'string' },
  url: { type: 'string' },
  capabilities: { type: 'string' },
  answer: { type: 'string', default: 'allow' },
  profile: { type: 'string' },
  'keep-profile': { type: 'boolean' },
  flag: { type: 'string', multiple: true, default: [] },
  many: { type: 'string' }
}

/** One run of a list, or of a command line without a program: the same names as the options. */
function runOf (entry) {
  const [width, height] = String(entry.size ?? '800x600').split('x').map(Number)
  const path = (value) => value === undefined ? undefined : resolve(value)
  return {
    answer: 'allow', flag: [], ...entry,
    program: path(entry.program), files: path(entry.files), project: path(entry.project), script: path(entry.script),
    args: entry.args ?? [], env: entry.env ?? {}, width, height, limit: Number(entry.timeout) || 120, out: resolve(entry.out ?? 'build/run')
  }
}

function readRuns (argv) {
  const { values } = parseArgs({ args: argv, strict: false, options: { many: { type: 'string' }, url: { type: 'string' }, project: { type: 'string' } } })
  if (values.many !== undefined) {
    const shared = parseArgs({ args: argv, strict: false, options: { flag: { type: 'string', multiple: true, default: [] }, profile: { type: 'string' }, 'keep-profile': { type: 'boolean' } } }).values
    return { shared, runs: JSON.parse(readFileSync(values.many, 'utf8')).map(runOf) }
  }
  // readCli wants a program: a site that is already made has none.
  const bare = values.url !== undefined || values.project !== undefined
  // Before any "--": readCli takes the program from there.
  if (bare) process.argv.splice(2, 0, '')
  const run = readCli(USAGE, EXTRA)
  if (bare) Object.assign(run, { program: undefined, args: [] })
  return { shared: run, runs: [run] }
}

/** Opens one run's site in a new tab of `on`, takes its steps and writes result.json. */
async function oneRun (kit, on, run) {
  const result = { display: 'orivon', exit: null, error: null, console: [], copied: [], shots: [], after: [], frames: [], questions: [], errors: [], workers: { running: null, afterClose: null }, firstWindowMs: null, renderer: null, adapter: null, viewport: null, documents: 0, memoryMb: null, tabMemoryMb: null, seconds: null }
  const from = Date.now()
  run.coverage = coverageFile(run.coverage)
  // Read by the site's build.
  if (run.coverage !== undefined) process.env.ORIVON_LINUX_COVERAGE = '1'
  else delete process.env.ORIVON_LINUX_COVERAGE
  const counts = counter()
  mkdirSync(run.out, { recursive: true })
  const steps = run.steps ?? readSteps(run.script)
  for (const old of ['result.json', 'output.txt', ...steps.filter((step) => step.type === 'shot').map((step) => `${step.name}.png`)]) rmSync(join(run.out, old), { force: true })
  let site
  let stopAnswers
  let said
  let origin
  const tab = {}
  const work = join(run.out, '.site')
  const body = async () => {
    let url = run.url
    let asks = false
    if (url === undefined) {
      const project = run.project ?? work
      if (run.project === undefined) await makeSite(run, work)
      asks = asksAtInstall(project)
      site = await preview(project, run.port ?? await freePort())
      url = site.url
    }
    const address = new URL(url)
    origin = address.origin
    said = listen(on, origin, result, counts)
    stopAnswers = answering(kit, on, run.answer, result.questions)
    await on.chrome.click('#address')
    await on.chrome.fill('#address', url)
    const typed = result.typedAt = Date.now()
    await on.chrome.press('#address', 'Enter')
    // A site that declares something is asked about first, and its tab is made again with what it was given.
    if (asks) await kit.waitFor(() => result.questions.length > 0, 20_000)
    tab.page = await settledTab(kit, on, origin)
    if (tab.page === undefined) throw new Error(`no tab shows ${url}`)
    result.viewport = await sizeView(kit, on, tab.page, run.width, run.height)
    const cdp = await tab.page.context().newCDPSession(tab.page).catch(() => undefined)
    cdp?.on('Page.screencastFrame', ({ sessionId, metadata }) => {
      if (result.frames.length < 100000) result.frames.push(Math.round((metadata.timestamp ?? 0) * 1000))
      cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
    })
    await cdp?.send('Page.startScreencast', { format: 'jpeg', quality: 10, maxWidth: 160, maxHeight: 120 }).catch(() => {})
    while (Date.now() - typed < 60_000 && said.exit === null) {
      tab.page = tabView(kit, on, origin)
      const shot = await tab.page?.screenshot().catch(() => undefined)
      if (shot !== undefined && drawn(shot)) { result.firstWindowMs = Date.now() - typed; break }
      await kit.delay(150)
    }
    await orivonSteps({ kit, on, tab, origin, run, steps, result, said })
    // A Worker's last counts are on their way.
    if (run.coverage !== undefined) await kit.delay(1000)
  }
  let deadline
  try {
    await Promise.race([body(), new Promise((_, reject) => { deadline = setTimeout(() => { reject(new Error(`the run did not end within ${run.limit} s`)) }, run.limit * 1000) })])
  } catch (error) {
    result.error = String(error.message ?? error).split('\n')[0]
  }
  clearTimeout(deadline)
  await finish(kit, on, { tab, origin, result, said })
  await stopAnswers?.()
  site?.close()
  said?.stop()
  if (run.keepSite !== true) rmSync(work, { recursive: true, force: true })
  if (run.coverage !== undefined) counts.write(resolve(run.coverage))
  result.exit = said?.exit ?? null
  result.error ??= said?.error ?? null
  result.seconds = Math.round((Date.now() - from) / 100) / 10
  writeFileSync(join(run.out, 'output.txt'), said?.output ?? '')
  writeFileSync(join(run.out, 'result.json'), `${JSON.stringify({ ...result, frames: result.frames.map((time) => time - result.frames[0]) }, null, 1)}\n`)
  return result
}

/** What is read of the tab before it goes, and the tab closed. */
async function finish (kit, on, { tab, origin, result }) {
  const page = origin === undefined ? undefined : tabView(kit, on, origin)
  if (page === undefined) return
  const soon = (promise) => Promise.race([promise, kit.delay(10_000).then(() => null)]).catch(() => null)
  result.memoryMb = memory()
  result.tabMemoryMb = await soon(tabMemory(on, origin))
  result.workers.running = await soon(workersAt(on, origin))
  result.renderer = await soon(page.evaluate(() => {
    const gl = new OffscreenCanvas(1, 1).getContext('webgl2')
    const info = gl?.getExtension('WEBGL_debug_renderer_info')
    return info === null || info === undefined ? null : String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))
  }))
  // Asked only where the person allowed it: asking is itself a question.
  if (result.questions.some((one) => one.answer === 'allow' && /webgpu|graphics/i.test(one.question))) {
    result.adapter = await soon(page.evaluate(async () => {
      const info = (await navigator.gpu?.requestAdapter())?.info
      return info === undefined ? null : { vendor: info.vendor, architecture: info.architecture, device: info.device, description: info.description }
    }))
  }
  await press(on.app, CHROME, 'T', ['control']).catch(() => {})
  await kit.delay(500)
  // A run is over: a program still running must not hold the tab open with "Leave this page?".
  await soon(leaveUnasked(page))
  // The run's tab is the first in the strip: the new one behind it is where the next run types its address.
  await on.chrome.locator('.tab').first().locator('.close').click({ force: true }).catch(() => {})
  if (await kit.waitFor(() => page.isClosed(), 10_000)) {
    await kit.delay(1000)
    result.workers.afterClose = await soon(workersAt(on, origin))
  } else result.error ??= 'the tab did not close'
  tab.page = undefined
}

const healthy = async (kit, on) => await Promise.race([
  on.chrome.evaluate(() => document.querySelectorAll('.tab').length < 4).catch(() => false),
  kit.delay(5000).then(() => false)
])

export async function openInOrivon (runs, shared = {}) {
  const kit = await tools()
  const profile = shared.profile === undefined ? undefined : resolve(shared.profile)
  const seed = profile === undefined || !existsSync(join(profile, 'data')) ? undefined : (folder) => { cpSync(join(profile, 'data'), folder, { recursive: true }) }
  // A grant is kept for an address: a kept profile keeps its port.
  let port
  if (profile !== undefined) {
    mkdirSync(profile, { recursive: true })
    const at = join(profile, 'port')
    port = existsSync(at) ? Number(readFileSync(at, 'utf8')) : await freePort()
    writeFileSync(at, String(port))
  }
  const start = () => startBrowser(kit, { flags: shared.flag ?? [], profile: seed, keepProfile: shared['keep-profile'] === true })
  const keep = shared['keep-profile'] === true && profile !== undefined
  const close = async (on) => {
    const folder = keep ? await on.app.evaluate(({ app }) => app.getPath('userData')).catch(() => undefined) : undefined
    await on.close()
    if (folder !== undefined) {
      rmSync(join(profile, 'data'), { recursive: true, force: true })
      cpSync(folder, join(profile, 'data'), { recursive: true, filter: (path) => !/Singleton(Lock|Socket|Cookie)$/.test(path) })
      rmSync(folder, { recursive: true, force: true })
    }
  }
  const results = []
  let on
  try {
    for (const run of runs) {
      on ??= await start()
      results.push(await oneRun(kit, on, { ...run, port }))
      if (!(await healthy(kit, on))) { await close(on); on = undefined }
    }
  } finally {
    if (on !== undefined) await close(on)
  }
  const left = await kit.assertNoElectronSurvivors()
  if (left.length > 0) throw new Error(`Electron processes stayed: ${left.join(', ')}`)
  return results
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await headless(import.meta.url)
  const { shared, runs } = readRuns(process.argv.slice(2))
  const results = await openInOrivon(runs, shared)
  for (const [i, result] of results.entries()) {
    if (runs.length === 1) process.stdout.write(readFileSync(join(runs[0].out, 'output.txt'), 'utf8'))
    process.stderr.write(`${JSON.stringify({ exit: result.exit, error: result.error, shots: result.shots, seconds: result.seconds, firstWindowMs: result.firstWindowMs, errors: result.errors.length, out: runs[i].out })}\n`)
  }
  process.exit(results.every((result) => result.error === null) ? 0 : 1)
}
