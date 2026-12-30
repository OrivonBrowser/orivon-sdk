// The browser around a running program: a permission taken back, a private window, developer tools, print, and what a
// program that waits costs. ORIVON_LINUX_SITES names what sites.mjs wrote.
import type { Page } from 'playwright'
import { afterAll, describe, expect, it } from 'vitest'
import { runCommand } from '../support/auth-support.js'
import { browser, closeElectronApp, delay, open, previewSite, viewAt, waitFor, type Browser } from './support.js'

const report = (name: string, what: unknown): void => { console.log(`## ${name}: ${JSON.stringify(what)}`) }
const running: { close: () => void }[] = []
const browsers: Browser[] = []
afterAll(async () => { for (const site of running) site.close(); for (const on of browsers) await closeElectronApp(on.app) })

async function start (name: string): Promise<{ on: Browser, url: string, page: Page }> {
  const on = await browser()
  browsers.push(on)
  const site = await previewSite(name)
  running.push(site)
  const page = await open(on, site.url)
  await delay(5000)
  return { on, url: site.url, page }
}
const linesAfter = (on: Browser, from: number): string[] => on.lines.slice(from).filter((line) => !/Electron Security|^\[main\]|^%c/.test(line))
/** Whether the program still prints, over `ms`. */
async function ticking (on: Browser, ms = 3000): Promise<boolean> {
  const from = on.lines.length
  await delay(ms)
  return linesAfter(on, from).some((line) => /tick \d+/.test(line))
}

describe('around a running program', () => {
  it('says what failed when its files are taken back', async () => {
    const { on, url } = await start('keep')
    await on.chrome.click('#site-permissions-btn')
    expect(await waitFor(() => on.app.windows().some((one) => one.url().includes('/site-info/')), 8_000)).toBe(true)
    const info = on.app.windows().find((one) => one.url().includes('/site-info/')) as Page
    await info.waitForSelector('.permissions')
    await info.getByRole('switch').first().click()
    await info.getByRole('button', { name: 'Confirm' }).click()
    await delay(1500)
    const from = on.lines.length
    await delay(6000)
    const page = await (await viewAt(on, `${url}/`)).evaluate(() => document.body.innerText)
    report('files taken back', { page: page.slice(0, 500), popover: (await info.locator('body').innerText().catch(() => 'closed')).slice(0, 300), said: linesAfter(on, from).slice(-6) })
  }, 120_000)

  it('runs on with developer tools open and after print', async () => {
    const { on, url } = await start('life')
    await runCommand(on.chrome, 'devtools.toggle')
    await delay(3000)
    const devtools = await ticking(on)
    await runCommand(on.chrome, 'devtools.toggle')
    await delay(1500)
    await runCommand(on.chrome, 'page.print')
    await delay(4000)
    const printed = await ticking(on)
    const windows = on.app.windows().map((one) => one.url().slice(0, 90)).filter((one) => /print|overlay/.test(one))
    report('devtools and print', { devtools, printed, windows, said: linesAfter(on, 0).filter((line) => !/tick/.test(line)).slice(-4) })
    expect(devtools).toBe(true)
    expect(printed).toBe(true)
    await (await viewAt(on, `${url}/`)).screenshot({ path: `${process.env['ORIVON_LINUX_PICTURES'] ?? '/tmp'}/printed.png` })
  }, 120_000)

  it('costs next to nothing while it waits', async () => {
    const cost: Record<string, unknown> = {}
    for (const name of ['life', 'input', 'shm', 'popup', 'anim', 'foot']) {
      const on = await browser()
      const site = await previewSite(name)
      try {
        await open(on, site.url)
        await delay(12_000)
        const usage = async (): Promise<{ type: string, cpu: number, mb: number }[]> => await on.app.evaluate(({ app }) => app.getAppMetrics().map((one) => ({ type: one.type, cpu: one.cpu.percentCPUUsage, mb: Math.round(one.memory.workingSetSize / 1024) })))
        await usage()
        await delay(8000)
        const now = await usage()
        cost[name] = { cpu: Math.round(now.reduce((sum, one) => sum + one.cpu, 0) * 10) / 10, tabMb: Math.max(...now.filter((one) => one.type === 'Tab').map((one) => one.mb)), all: now.filter((one) => one.cpu >= 1).map((one) => `${one.type}:${one.cpu.toFixed(1)}`) }
      } finally {
        site.close()
        await closeElectronApp(on.app)
      }
    }
    report('at rest', cost)
  }, 400_000)
})
