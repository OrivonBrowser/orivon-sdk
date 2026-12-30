// What the scenarios share: Orivon from a built checkout, sites of built programs, tabs, the question and the console.
// PROGRAMS names the folder of the built programs, OUT the folder of what a run leaves.
import { writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { startBrowser, tools, press, tabView, sizeView, answering, CHROME } from '../../orivon/lib/browser.mjs'
import { headless } from '../../orivon/lib/headless.mjs'
import { counter, coverageFile } from '../../run/lib/coverage.mjs'
import { freePort, makeSite, preview } from '../../orivon/lib/site.mjs'

export { headless, press }
export const PROGRAMS = process.env.PROGRAMS ?? '/tmp/gpulife/b'
export const OUT = process.env.OUT ?? '/tmp/gpulife/out'
const results = []

export function check (id, ok, seen = '') {
  results.push({ id, ok })
  console.log(`${ok ? 'ok' : 'not ok'} ${id}${seen === '' ? '' : ` ${String(seen).replaceAll('\n', ' | ').slice(0, 600)}`}`)
}
export const note = (text) => console.log(`# ${text}`)

/** A site of `program` with `args`, served on a port of its own: each is an origin of its own. */
export async function site (program, args = [], extra = {}) {
  const name = extra.name ?? `${program}-${args.join('-')}`.replace(/[^a-z0-9-]/gi, '').slice(0, 60)
  const project = join(OUT, 'sites', name)
  mkdirSync(project, { recursive: true })
  await makeSite({ program: join(PROGRAMS, `${program}.wasm`), args, env: extra.env ?? {}, files: extra.files, capabilities: extra.capabilities }, project)
  return await preview(project, extra.port ?? await freePort())
}

export async function browser (flags = [], seed, keep = false) {
  const kit = await tools()
  const on = await startBrowser(kit, { flags, profile: seed, keepProfile: keep })
  const lines = []
  const stops = []
  const counts = counter()
  on.app.context().on('console', (m) => {
    if (counts.take(m.text())) return
    const url = m.page()?.url() ?? ''
    if (url.startsWith('http://127.0.0.1') && !m.text().includes('Electron Security Warning') && lines.length < 40000) lines.push({ url, text: m.text().slice(0, 1500), at: Date.now() })
  })
  on.app.context().on('weberror', (e) => lines.push({ url: e.page()?.url() ?? '', text: `pageerror: ${e.error().message}`.slice(0, 500), at: Date.now() }))

  const b = {
    kit, on, lines,
    /** The console of the tab at `url`, as one text. */
    text: (url = '') => lines.filter((l) => l.url.startsWith(url)).map((l) => l.text).join('\n'),
    clear () { lines.length = 0 },
    async wait (fn, ms = 30_000) { return await kit.waitFor(fn, ms) },
    delay: (ms) => kit.delay(ms),
    async said (url, pattern, ms = 30_000) { return await kit.waitFor(() => pattern.test(b.text(url)), ms) },
    page: (url) => tabView(kit, on, new URL(url).origin),
    async open (url, newTab = false) {
      if (newTab) { await press(on.app, CHROME, 'T', ['control']); await kit.delay(700) }
      await on.chrome.click('#address')
      await on.chrome.fill('#address', url)
      await on.chrome.press('#address', 'Enter')
      await kit.waitFor(() => b.page(url) !== undefined, 30_000)
      return b.page(url)
    },
    prompt () { return on.app.windows().filter((w) => /overlay=(site-prompt|question)/.test(w.url()) && !w.isClosed()).at(-1) },
    async asked (ms = 30_000) {
      return await kit.waitFor(async () => await kit.popoverShown(on.app, 'overlay=site-prompt'), ms)
    },
    async promptText () {
      const p = b.prompt()
      await p.waitForSelector('.site-prompt:not(.arming)', { timeout: 5000 }).catch(() => {})
      return (await p.locator('.site-prompt').innerText()).replaceAll('\n', ' | ')
    },
    /** 'Allow' | 'Block' | 'Escape'. */
    async answer (label, ms = 30_000) {
      if (!(await b.asked(ms))) return null
      const said = await b.promptText()
      const p = b.prompt()
      if (label === 'Escape') await p.keyboard.press('Escape').catch(() => {})
      else if (label === 'Allow') await p.locator('.site-prompt .btn-row .btn').last().click().catch(() => {})
      else await p.click('.site-prompt .btn-row .btn:text-is("Block")').catch(() => {})
      await kit.delay(800)
      return said
    },
    async shown () { return await kit.popoverShown(on.app, 'overlay=site-prompt') },
    async shot (page, name) { writeFileSync(join(OUT, `${name}.png`), await page.screenshot()) },
    async metrics () { return await on.app.evaluate(({ app }) => app.getAppMetrics().map((m) => ({ type: m.type, name: m.name ?? m.serviceName, pid: m.pid, kb: m.memory.workingSetSize }))) },
    /** Kills the browser's graphics process, as a driver's fault does. */
    async crashGpu () {
      const gpu = (await b.metrics()).find((m) => m.type === 'GPU')
      if (gpu === undefined) return false
      process.kill(gpu.pid, 'SIGKILL')
      return true
    },
    /** Reloads a tab. A running program's page asks before it is left: that is answered Leave, and the reload pressed again. */
    async reload (page) {
      const first = page.reload({ timeout: 8000 }).then(() => true, () => false)
      await kit.delay(1500)
      if (!(await kit.popoverShown(on.app, 'overlay=question'))) return await first
      const panel = on.app.windows().filter((w) => w.url().includes('overlay=question') && !w.isClosed()).at(-1)
      await panel.waitForSelector('.q:not(.arming)', { timeout: 5000 }).catch(() => {})
      await panel.locator('.q .btn-row .btn[data-button="0"]').click()
      await kit.delay(500)
      return await page.reload().then(() => true)
    },
    async size (page, w, h) { return await sizeView(kit, on, page, w, h) },
    /** Says yes to whatever Orivon asks, a site's own question at its first visit too, until the browser is closed. */
    allowAll (asked = []) { stops.push(answering(kit, on, 'allow', asked)); return asked },
    async close () {
      await Promise.all(stops.map((stop) => stop()))
      const file = coverageFile(undefined)
      if (file !== undefined) counts.write(file)
      await on.close()
    }
  }
  return b
}

export async function run (self, scenarios) {
  await headless(self)
  const only = process.argv.slice(2)
  mkdirSync(OUT, { recursive: true })
  for (const [name, fn] of Object.entries(scenarios)) {
    if (only.length > 0 && !only.some((o) => name.startsWith(o))) continue
    note(`--- ${name}`)
    const served = []
    let b
    try {
      await fn({
        browser: async (...a) => (b = await browser(...a)),
        site: async (...a) => { const s = await site(...a); served.push(s); return s }
      })
    } catch (error) {
      check(`${name}-ran`, false, String(error.stack ?? error).split('\n').slice(0, 4).join(' | '))
      if (b !== undefined) note(b.text().slice(-1500))
    }
    await b?.close().catch(() => {})
    for (const s of served) s.close()
  }
  const bad = results.filter((r) => !r.ok).length
  console.log(`# ${results.length - bad} ok, ${bad} not ok`)
  process.exit(bad === 0 ? 0 : 1)
}
export { rmSync, join }
