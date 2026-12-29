// A site built from a program opens in a tab: it draws, takes keys and clicks, trades text with the clipboard, keeps what
// it saves, shares the browser with a second program, rests while hidden and ends with its tab. The sites are those of sites.mjs.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Page } from 'playwright'
import { assertNoElectronSurvivors } from '../support/launch-electron.mjs'
import { clickAddressBarRetrying, pressCommand } from '../support/e2e-helpers.js'
import { browser, closeElectronApp, colours, delay, open, picture, previewSite, serve, siteBuilt, viewAt, waitFor, type Browser } from './support.js'

afterAll(async () => { expect(await assertNoElectronSurvivors()).toEqual([]) })

const said = (on: Browser, line: RegExp): number => on.lines.filter((one) => line.test(one)).length
/** The processor time, in percent of one core, of the process that holds the tab at `url`, over `ms`. */
async function busy (on: Browser, url: string, ms: number): Promise<number> {
  const read = async (): Promise<number> => await on.app.evaluate(({ app, webContents }, at) => {
    const pid = webContents.getAllWebContents().find((one) => one.getURL().startsWith(at))?.getOSProcessId()
    return app.getAppMetrics().find((one) => one.pid === pid)?.cpu.percentCPUUsage ?? -1
  }, url)
  await read()
  await delay(ms)
  return await read()
}

describe.skipIf(!siteBuilt('input'))('a program with a window', () => {
  let on: Browser
  let page: Page
  let site: Awaited<ReturnType<typeof previewSite>>
  beforeAll(async () => {
    on = await browser()
    site = await previewSite('input')
    page = await open(on, site.url)
  }, 120_000)
  afterAll(async () => { site?.close(); if (on !== undefined) await closeElectronApp(on.app) })

  it('is isolated and draws its window', async () => {
    expect(await page.evaluate(() => crossOriginIsolated)).toBe(true)
    expect(await waitFor(() => said(on, /^focus$/) > 0, 30_000)).toBe(true)
    await delay(500)
    expect(await colours(page)).toBeGreaterThanOrEqual(2)
  }, 90_000)

  it('is told of a click and of keys', async () => {
    await page.mouse.click(200, 200)
    await page.keyboard.type('ab')
    expect(await waitFor(() => said(on, /^key 48 up$/) > 0)).toBe(true)
    expect(said(on, /^button 272 down 200 200$/)).toBe(1)
    expect(said(on, /^key 30 down$/)).toBe(1)
  }, 60_000)

  it('rests while another tab is in front, goes on when the person comes back, and ends with its tab', async () => {
    await pressCommand(on.app, site.url, 'tab.new')
    await delay(1500)
    expect(await page.evaluate(() => document.visibilityState)).toBe('hidden')
    const hidden = await busy(on, site.url, 3000)
    console.log(`hidden tab, still window: ${hidden.toFixed(2)}% of a core over 3 s`)
    expect(hidden).toBeLessThan(5)
    await pressCommand(on.app, 'orivon', 'tab.previous')
    expect(await waitFor(async () => await page.evaluate(() => document.visibilityState) === 'visible')).toBe(true)
    const before = said(on, /^key 30 down$/)
    await page.mouse.click(300, 300)
    await page.keyboard.type('a')
    expect(await waitFor(() => said(on, /^key 30 down$/) === before + 1)).toBe(true)
    const pid = async (): Promise<number> => await on.app.evaluate(({ webContents }, at) => webContents.getAllWebContents().filter((one) => one.getURL().startsWith(at)).length, site.url)
    await pressCommand(on.app, site.url, 'tab.close')
    expect(await waitFor(async () => await pid() === 0)).toBe(true)
  }, 90_000)
})

describe.skipIf(!siteBuilt('input'))('leaving the page and coming back', () => {
  it('starts the program again, with a window that takes keys', async () => {
    const on = await browser()
    const [site, other] = [await previewSite('input'), await serve(undefined, { '/index.html': '<!doctype html><title>elsewhere</title>elsewhere' })]
    try {
      await open(on, site.url)
      expect(await waitFor(() => said(on, /^focus$/) === 1, 30_000), on.lines.join('\n')).toBe(true)
      await clickAddressBarRetrying(on.chrome, other.url)
      await viewAt(on, `${other.url}/`)
      await delay(1000)
      await pressCommand(on.app, other.url, 'nav.back')
      const back = await viewAt(on, `${site.url}/`)
      // Kept in memory or loaded anew, it is a window again and takes a key.
      await waitFor(() => said(on, /^focus$/) === 2, 30_000)
      await back.mouse.click(200, 200)
      await back.keyboard.type('a')
      expect(await waitFor(() => said(on, /^key 30 down$/) > 0), on.lines.join('\n')).toBe(true)
      console.log(`back to the page: the program ${said(on, /^focus$/) === 2 ? 'started anew' : 'went on where it was'}`)
    } finally {
      site.close()
      other.server.close()
      await closeElectronApp(on.app)
    }
  }, 180_000)
})

describe.skipIf(!siteBuilt('input') || !siteBuilt('shm'))('two programs in two tabs', () => {
  it('each draws its own window', async () => {
    const on = await browser()
    const [one, two] = [await previewSite('input'), await previewSite('shm')]
    try {
      const first = await open(on, one.url)
      expect(await waitFor(() => said(on, /^focus$/) > 0, 30_000)).toBe(true)
      await pressCommand(on.app, one.url, 'tab.new')
      await delay(1500)
      const second = await open(on, two.url)
      expect(await waitFor(async () => await colours(second) >= 2, 30_000)).toBe(true)
      await pressCommand(on.app, two.url, 'tab.previous')
      expect(await waitFor(async () => await first.evaluate(() => document.visibilityState) === 'visible')).toBe(true)
      expect(await colours(first)).toBeGreaterThanOrEqual(2)
    } finally {
      one.close()
      two.close()
      await closeElectronApp(on.app)
    }
  }, 180_000)
})

describe.skipIf(!siteBuilt('foot'))('a terminal with fonts and files', () => {
  it('draws text, copies what is selected to the clipboard and pastes from it', async () => {
    const on = await browser()
    const site = await previewSite('foot')
    try {
      const page = await open(on, site.url)
      expect(await waitFor(async () => await colours(page) > 20, 40_000), 'no text on screen').toBe(true)
      await delay(1000)
      await picture(page, 'orivon-foot')
      const clipboard = async (): Promise<string> => await on.app.evaluate(({ clipboard }) => clipboard.readText())
      // A drag over the first word of termdemo's first line.
      await page.mouse.move(1, 6)
      await page.mouse.down()
      await page.mouse.move(30, 6, { steps: 4 })
      await page.mouse.move(60, 6, { steps: 4 })
      await page.mouse.up()
      await page.keyboard.press('Control+Shift+C')
      // A press of the person writes what the browser would not take without one.
      await page.mouse.click(400, 500)
      expect(await waitFor(async () => (await clipboard()).startsWith('termdemo'), 8_000), await clipboard()).toBe(true)
      await on.app.evaluate(({ clipboard }) => { clipboard.writeText('pasted-in') })
      const before = await page.screenshot()
      await page.mouse.click(400, 400)
      await page.keyboard.press('Control+Shift+V')
      await delay(1500)
      expect((await page.screenshot()).equals(before), 'the pasted text changed nothing on screen').toBe(false)
    } finally {
      site.close()
      await closeElectronApp(on.app)
    }
  }, 180_000)
})

describe.skipIf(!siteBuilt('save'))('what a program saves', () => {
  it('is there at the next visit', async () => {
    const on = await browser()
    const site = await previewSite('save')
    try {
      const page = await open(on, site.url)
      expect(await waitFor(() => said(on, /^saved 1 in \/orivon\/app\/runs$/) === 1, 30_000), on.lines.join('\n')).toBe(true)
      await page.reload()
      expect(await waitFor(() => said(on, /^saved 2 in /) === 1, 30_000), on.lines.join('\n')).toBe(true)
    } finally {
      site.close()
      await closeElectronApp(on.app)
    }
  }, 120_000)
})
