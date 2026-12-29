// What a program's site does over time: opened and left twenty times in one tab, then in twenty tabs at once and closed,
// processes and memory go back; a WebGL program still draws the twentieth time; two programs stand side by side.
import { answerQuestion } from '../support/question-support.js'
import { afterAll, describe, expect, it } from 'vitest'
import type { Page } from 'playwright'
import { assertNoElectronSurvivors } from '../support/launch-electron.mjs'
import { clickAddressBarRetrying, pressCommand } from '../support/e2e-helpers.js'
import { runCommand } from '../support/auth-support.js'
import { browser, closeElectronApp, colours, delay, open, picture, previewSite, serve, siteBuilt, viewAt, waitFor, type Browser } from './support.js'

afterAll(async () => { expect(await assertNoElectronSurvivors()).toEqual([]) })

/** Every process of the browser: how many, and their memory in MiB. */
async function cost (on: Browser): Promise<{ processes: number, memory: number, contents: number }> {
  return await on.app.evaluate(({ app, webContents }) => {
    const all = app.getAppMetrics()
    return { processes: all.length, memory: Math.round(all.reduce((sum, one) => sum + one.memory.workingSetSize, 0) / 1024), contents: webContents.getAllWebContents().length }
  })
}
const say = (what: string, at: { processes: number, memory: number, contents: number }): void => { console.log(`${what}: ${String(at.processes)} processes, ${String(at.memory)} MiB, ${String(at.contents)} views`) }
const drawn = async (page: Page, more: number): Promise<boolean> => await waitFor(async () => await colours(page).then((seen) => seen > more, () => false), 90_000)
const lost = (on: Browser): string[] => on.lines.filter((one) => /WebGL context|CONTEXT_LOST|too many/i.test(one))

describe.skipIf(!siteBuilt('es2gears'))('a WebGL program opened and left twenty times in one tab', () => {
  it('draws every time, and its processes and memory do not pile up', async () => {
    const on = await browser()
    const site = await previewSite('es2gears')
    const other = await serve(undefined, { '/index.html': '<!doctype html><title>elsewhere</title>elsewhere' })
    try {
      const marks: { processes: number, memory: number, contents: number }[] = []
      let page = await open(on, site.url)
      for (let i = 1; i <= 20; i++) {
        if (i > 1) {
          await clickAddressBarRetrying(on.chrome, site.url)
          page = await viewAt(on, `${site.url}/`)
        }
        expect(await drawn(page, 20), `time ${String(i)} drew nothing\n${on.lines.slice(-20).join('\n')}`).toBe(true)
        await clickAddressBarRetrying(on.chrome, other.url)
        await viewAt(on, `${other.url}/`)
        await delay(1000)
        if (i === 2 || i === 10 || i === 20) { await delay(3000); marks.push(await cost(on)); say(`after time ${String(i)}`, marks.at(-1) as (typeof marks)[number]) }
      }
      expect(lost(on)).toEqual([])
      const [early, , late] = marks as [{ processes: number, memory: number, contents: number }, unknown, { processes: number, memory: number, contents: number }]
      expect(late.processes).toBeLessThanOrEqual(early.processes + 1)
      expect(late.memory).toBeLessThan(early.memory + 250)
      expect(on.errors.filter((one) => !one.startsWith('https://'))).toEqual([])
    } finally {
      site.close()
      other.server.close()
      await closeElectronApp(on.app)
    }
  }, 900_000)
})

describe.skipIf(!siteBuilt('es2gears'))('a WebGL program in twenty tabs', () => {
  it('draws in each, the first still draws, and closing them gives it all back', async () => {
    const on = await browser()
    const site = await previewSite('es2gears')
    const other = await serve(undefined, { '/index.html': '<!doctype html><title>elsewhere</title>elsewhere' })
    try {
      await open(on, other.url)
      const before = await cost(on)
      say('before', before)
      const pages: Page[] = []
      for (let i = 1; i <= 20; i++) {
        await pressCommand(on.app, i === 1 ? other.url : site.url, 'tab.new')
        await delay(500)
        await clickAddressBarRetrying(on.chrome, site.url)
        expect(await waitFor(() => on.app.context().pages().filter((one) => one.url() === `${site.url}/`).length >= i, 30_000), `tab ${String(i)} did not load`).toBe(true)
        // The view is replaced while the site is first taken in: it is read once it has settled.
        await delay(1500)
        const page = on.app.context().pages().filter((one) => one.url() === `${site.url}/` && !pages.includes(one)).at(-1) as Page
        pages.push(page)
        expect(await drawn(page, 20), `tab ${String(i)} drew nothing\n${on.lines.slice(-20).join('\n')}`).toBe(true)
      }
      const all = await cost(on)
      say('twenty tabs', all)
      // Back to the first: its window is still there and its gears still turn.
      const first = pages[0] as Page
      for (let i = 0; i < 19; i++) await pressCommand(on.app, site.url, 'tab.previous')
      expect(await waitFor(async () => await first.evaluate(() => document.visibilityState) === 'visible', 30_000), 'the first tab did not come back').toBe(true)
      expect(await drawn(first, 20), 'the first tab draws nothing').toBe(true)
      const one = await first.screenshot()
      expect(await waitFor(async () => !(await first.screenshot()).equals(one), 20_000), 'the first tab stands still').toBe(true)
      expect(lost(on)).toEqual([])
      // Which tab is closed next is the browser's choice (the one used last comes forward): all but one go, and the one
      // left is taken to the other site.
      for (let i = 0; i < 30 && await on.chrome.locator('.tab').count() > 1; i++) { await runCommand(on.chrome, 'tab.close'); await answerQuestion(on.app, 'Leave', 1_000).catch(() => {}); await delay(400) }
      expect(await on.chrome.locator('.tab').count()).toBe(1)
      await clickAddressBarRetrying(on.chrome, other.url)
      expect(await waitFor(() => on.app.context().pages().every((page) => !page.url().startsWith(site.url)), 30_000), 'a program stayed').toBe(true)
      await delay(8000)
      const after = await cost(on)
      say('closed', after)
      expect(after.processes).toBeLessThanOrEqual(before.processes + 2)
      expect(after.memory).toBeLessThan(before.memory + 300)
      expect(on.errors.filter((one) => !one.startsWith('https://'))).toEqual([])
    } finally {
      site.close()
      other.server.close()
      await closeElectronApp(on.app)
    }
  }, 900_000)
})

describe.skipIf(!siteBuilt('es2gears') || !siteBuilt('foot'))('two programs in split view', () => {
  it('both draw, and the keys go to the pane the person is in', async () => {
    const on = await browser()
    const [gears, terminal] = [await previewSite('es2gears'), await previewSite('foot')]
    try {
      const left = await open(on, gears.url)
      expect(await drawn(left, 20)).toBe(true)
      await pressCommand(on.app, gears.url, 'tab.new')
      await delay(1000)
      const right = await open(on, terminal.url)
      expect(await drawn(right, 3)).toBe(true)
      await runCommand(on.chrome, 'split.toggle')
      expect(await waitFor(async () => await left.evaluate(() => document.visibilityState) === 'visible' && await right.evaluate(() => document.visibilityState) === 'visible', 20_000), 'both panes are not shown').toBe(true)
      await delay(3000)
      await picture(left, 'orivon-split-left')
      await picture(right, 'orivon-split-right')
      const turning = await left.screenshot()
      expect(await waitFor(async () => !(await left.screenshot()).equals(turning), 20_000), 'the gears stand still beside it').toBe(true)
      const still = await right.screenshot()
      await right.mouse.click(100, 100)
      await right.keyboard.type('beside', { delay: 60 })
      expect(await waitFor(async () => !(await right.screenshot()).equals(still), 20_000), 'the terminal heard nothing').toBe(true)
      await picture(right, 'orivon-split-typed')
      say('split', await cost(on))
      expect(lost(on)).toEqual([])
      expect(on.errors.filter((one) => !one.startsWith('https://'))).toEqual([])
    } finally {
      gears.close()
      terminal.close()
      await closeElectronApp(on.app)
    }
  }, 420_000)
})

// Five minutes is what is asked of it; ORIVON_LINUX_AWAY_MS shortens a run by hand.
describe.skipIf(!siteBuilt('es2gears') || !siteBuilt('foot'))('a tab put in the background for five minutes', () => {
  it('rests there, and draws and takes keys when the person comes back', async () => {
    const away = Number(process.env['ORIVON_LINUX_AWAY_MS'] ?? 300_000)
    const on = await browser()
    const [gears, terminal] = [await previewSite('es2gears'), await previewSite('foot')]
    try {
      const turning = await open(on, gears.url)
      expect(await drawn(turning, 20)).toBe(true)
      await pressCommand(on.app, gears.url, 'tab.new')
      await delay(1000)
      const typed = await open(on, terminal.url)
      expect(await drawn(typed, 3)).toBe(true)
      await pressCommand(on.app, terminal.url, 'tab.new')
      await delay(away)
      say('after the wait', await cost(on))
      const busy = await on.app.evaluate(async ({ app }) => {
        app.getAppMetrics()
        await new Promise((resolve) => setTimeout(resolve, 5000))
        return app.getAppMetrics().reduce((sum, one) => sum + one.cpu.percentCPUUsage, 0)
      })
      console.log(`all hidden: ${busy.toFixed(1)}% of a core for the whole browser`)
      await pressCommand(on.app, 'orivon', 'tab.previous')
      expect(await waitFor(async () => await typed.evaluate(() => document.visibilityState) === 'visible', 20_000)).toBe(true)
      const before = await typed.screenshot()
      await typed.mouse.click(200, 200)
      await typed.keyboard.type('back', { delay: 60 })
      expect(await waitFor(async () => !(await typed.screenshot()).equals(before), 20_000), 'the terminal heard nothing').toBe(true)
      await pressCommand(on.app, terminal.url, 'tab.previous')
      expect(await waitFor(async () => await turning.evaluate(() => document.visibilityState) === 'visible', 20_000)).toBe(true)
      expect(await drawn(turning, 20), 'the gears are not drawn').toBe(true)
      const one = await turning.screenshot()
      expect(await waitFor(async () => !(await turning.screenshot()).equals(one), 20_000), 'the gears stand still').toBe(true)
      expect(lost(on)).toEqual([])
      expect(on.errors.filter((one) => !one.startsWith('https://'))).toEqual([])
    } finally {
      gears.close()
      terminal.close()
      await closeElectronApp(on.app)
    }
  }, 900_000)
})
