// released.mjs --many <list.json> [--flag=<chromium flag>]...
// The runs of ../orivon/open.mjs in a released Orivon package (ORIVON_APP: its program) instead of a built checkout.
// A release takes no debugger in its main process, so it is driven over its DevTools port alone (PLAYWRIGHT_CORE: a
// folder of playwright-core). One browser a site; the tab's view is set to the run's size by emulation.
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { drawn, loadsStill } from '../run/open.mjs'
import { FLAGS } from '../orivon/lib/browser.mjs'
import { listen } from '../orivon/lib/said.mjs'
import { freePort, preview } from '../orivon/lib/site.mjs'
import { shownByPort } from '../orivon/lib/shown.mjs'
import { orivonSteps } from '../orivon/lib/steps.mjs'
import { largestPage } from '../orivon/lib/tab-memory.mjs'

const SHELL = '/renderer/index.html'
const PROMPTS = ['overlay=question', 'overlay=site-prompt']
const QUIET = { ORIVON_TELEMETRY: 'off', ORIVON_UPDATE_CHECK: 'off', ORIVON_INTRO: 'off' }

const delay = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
const waitFor = async (holds, limit = 30_000) => {
  for (const until = Date.now() + limit; ; await delay(100)) {
    if (await holds() === true) return true
    if (Date.now() >= until) return false
  }
}

/** The app started as a person starts it, on a profile of its own, and connected to. */
async function start (flags) {
  const { chromium } = createRequire(join(process.env.PLAYWRIGHT_CORE, 'package.json'))('playwright-core')
  const profile = mkdtempSync(join(tmpdir(), 'orivon-released-'))
  const env = { ...process.env, ...QUIET }
  delete env.ELECTRON_RUN_AS_NODE
  // Not the runner's two Vulkan switches: with them a released Orivon's graphics process crashes on Linux as a program
  // takes up WebGPU, and no person starts it with them.
  const drawing = process.env.ORIVON_LINUX_CARD === '1' ? ['--force-color-profile=srgb'] : FLAGS.filter((flag) => !/vulkan/i.test(flag))
  const child = spawn(process.env.ORIVON_APP, [`--user-data-dir=${profile}`, '--remote-debugging-port=0', ...drawing, ...flags], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' })
  let log = ''
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => { log = `${log}${chunk}`.slice(-20_000) })
  const stop = async () => {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    else try { process.kill(-child.pid, 'SIGKILL') } catch {}
    await delay(1000)
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
  }
  try {
    if (!(await waitFor(() => /DevTools listening on ws:/.test(log), 300_000))) throw new Error(`Orivon opened no DevTools port: ${log.slice(-1500)}`)
    const browser = await chromium.connectOverCDP(/DevTools listening on (ws:\S+)/.exec(log)[1])
    const context = browser.contexts()[0]
    context.setDefaultTimeout(30_000)
    context.on('dialog', () => {})
    let chrome
    if (!(await waitFor(() => (chrome = context.pages().find((page) => page.url().endsWith(SHELL))) !== undefined, 120_000))) throw new Error('Orivon showed no window')
    await context.addInitScript(() => { if (window === window.top) console.debug('__orivon_document') })
    await chrome.waitForSelector('#address')
    return { browser, port: new URL(/DevTools listening on (ws:\S+)/.exec(log)[1]).port, context, chrome, log: () => log, close: async () => { await browser.close().catch(() => {}); await stop() } }
  } catch (error) {
    await stop()
    throw error
  }
}

/** Says yes to what Orivon asks for the site at `origin`, and no to what it asks for itself, until `stop` is called. */
function answering (context, origin, asked) {
  let stopped = false
  const loop = (async () => {
    const done = new Set()
    for (; !stopped; await delay(300)) {
      for (const page of context.pages().filter((each) => PROMPTS.some((part) => each.url().includes(part)))) {
        const question = page.url().includes(PROMPTS[0])
        const root = question ? '.q' : '.site-prompt'
        const words = await page.evaluate((at) => document.visibilityState === 'visible' ? document.querySelector(`${at}:not(.arming)`)?.innerText : undefined, root).catch(() => undefined)
        if (words === undefined || words === '' || done.has(words)) continue
        const ours = words.includes(origin)
        // In a question panel the button that says yes is number 0; under the address bar it stands last.
        const button = question
          ? page.locator(ours ? '.q .btn-row .btn[data-button="0"]' : '.q .btn-row .btn:not([data-button="0"])').first()
          : page.locator('.site-prompt .btn-row .btn')[ours ? 'last' : 'first']()
        if (!(await button.click({ timeout: 5_000 }).then(() => true, () => false))) continue
        await delay(700)
        await button.click({ timeout: 1_000 }).catch(() => {})
        done.add(words)
        asked.push({ question: words.replaceAll('\n', ' | '), answer: ours ? 'allow' : 'block' })
      }
    }
  })()
  return async () => { stopped = true; await loop }
}

async function oneRun (run, flags) {
  const result = { display: 'orivon release', exit: null, error: null, console: [], copied: [], shots: [], after: [], questions: [], errors: [], workers: {}, firstWindowMs: null, documents: 0, renderer: null, tabMemoryMb: null, seconds: null }
  const from = Date.now()
  mkdirSync(run.out, { recursive: true })
  let on, site, said, stopAnswers, deadline
  const body = async () => {
    site = await preview(run.project, await freePort())
    const origin = new URL(site.url).origin
    on = await start(flags)
    const app = { context: () => on.context }
    const kit = { delay, waitFor, tabViews: () => on.context.pages().filter((page) => page !== on.chrome && !PROMPTS.some((part) => page.url().includes(part))) }
    said = listen({ app }, origin, result, { take: () => false })
    stopAnswers = answering(on.context, origin, result.questions)
    await on.chrome.click('#address')
    await on.chrome.fill('#address', site.url)
    const typed = result.typedAt = Date.now()
    await on.chrome.press('#address', 'Enter')
    // The tab's page, once its document has been the same for two seconds: a grant loads it again.
    const tab = {}
    let held, since
    const settled = await waitFor(async () => {
      tab.page = kit.tabViews().find((page) => page.url().startsWith(origin))
      const now = await tab.page?.evaluate(() => document.readyState === 'loading' ? null : performance.timeOrigin).catch(() => null) ?? null
      if (now === null || now !== held) { held = now; since = Date.now() }
      return now !== null && Date.now() - since >= 2000
    }, 60_000)
    if (!settled) throw new Error(`no tab shows ${site.url}`)
    await tab.page.setViewportSize({ width: 800, height: 600 })
    await waitFor(async () => {
      const shot = await loadsStill(tab.page) ? undefined : await tab.page.screenshot().catch(() => undefined)
      if (shot === undefined || !drawn(shot)) return said.exit !== null
      result.firstWindowMs = Date.now() - typed
      return true
    }, 60_000)
    await orivonSteps({ kit, on: { app, chrome: on.chrome, served: (at) => shownByPort(on.port, at) }, tab, origin, run, steps: run.steps, result, said })
    result.tabMemoryMb = await largestPage(on.browser).catch(() => null)
    result.renderer = await tab.page.evaluate(() => {
      const gl = new OffscreenCanvas(1, 1).getContext('webgl2')
      const info = gl?.getExtension('WEBGL_debug_renderer_info')
      return info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : null
    }).catch(() => null)
  }
  try {
    await Promise.race([body(), new Promise((_, reject) => { deadline = setTimeout(() => { reject(new Error(`the run did not end within ${run.timeout} s`)) }, run.timeout * 1000) })])
  } catch (error) {
    result.error = String(error.message ?? error).split('\n')[0]
  }
  clearTimeout(deadline)
  await stopAnswers?.()
  said?.stop()
  // What the app itself printed: a lost graphics process is said there and nowhere else.
  writeFileSync(join(run.out, 'app.log'), on?.log() ?? '')
  await on?.close()
  site?.close()
  result.exit = said?.exit ?? null
  result.error ??= said?.error ?? null
  result.seconds = Math.round((Date.now() - from) / 100) / 10
  writeFileSync(join(run.out, 'output.txt'), said?.output ?? '')
  writeFileSync(join(run.out, 'result.json'), `${JSON.stringify(result, null, 1)}\n`)
  process.stderr.write(`${JSON.stringify({ out: run.out, error: result.error, exit: result.exit, seconds: result.seconds })}\n`)
}

const { values } = parseArgs({ options: { many: { type: 'string' }, flag: { type: 'string', multiple: true, default: [] } } })
for (const run of JSON.parse(readFileSync(values.many, 'utf8'))) await oneRun(run, values.flag)
process.exit(0)
