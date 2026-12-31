// A game in a tab: it draws, sounds after a press, takes keys, and in a hidden tab it goes on undrawn. The site is Chocolate Doom
// of sites.mjs with Freedoom's data.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Page } from 'playwright'
import { assertNoElectronSurvivors } from '../support/launch-electron.mjs'
import { pressCommand } from '../support/e2e-helpers.js'
import { browser, closeElectronApp, colours, delay, open, picture, previewSite, siteBuilt, waitFor, type Browser } from './support.js'

afterAll(async () => { expect(await assertNoElectronSurvivors()).toEqual([]) })

const tab = async (on: Browser, url: string): Promise<number> => await on.app.evaluate(({ app, webContents }, at) => {
  const contents = webContents.getAllWebContents().find((one) => one.getURL().startsWith(at))
  const pid = contents?.getOSProcessId()
  return app.getAppMetrics().find((one) => one.pid === pid)?.cpu.percentCPUUsage ?? -1
}, url)

// What the page sends to its speakers, read beside them: every connection to the destination is tapped.
function tapSound (): void {
  const w = window as unknown as { tap?: AnalyserNode }
  const connect = AudioNode.prototype.connect as (this: AudioNode, ...args: unknown[]) => AudioNode
  AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
    if (args[0] === this.context.destination) { w.tap = this.context.createAnalyser(); connect.call(this, w.tap) }
    return connect.apply(this, args)
  } as AudioNode['connect']
}

/** The loudest sample of the next 400 ms. */
async function peak (): Promise<number> {
  const { tap } = window as unknown as { tap?: AnalyserNode }
  let most = 0
  for (let i = 0; i < 20; i++) {
    if (tap !== undefined) {
      const samples = new Float32Array(tap.fftSize)
      tap.getFloatTimeDomainData(samples)
      for (const value of samples) most = Math.max(most, Math.abs(value))
    }
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  return most
}

describe.skipIf(!siteBuilt('doom'))('a game', () => {
  let on: Browser
  let page: Page
  let site: Awaited<ReturnType<typeof previewSite>>
  beforeAll(async () => {
    on = await browser()
    await on.app.context().addInitScript(tapSound)
    site = await previewSite('doom')
    page = await open(on, site.url)
  }, 180_000)
  afterAll(async () => { site?.close(); if (on !== undefined) await closeElectronApp(on.app) })

  const running = (): void => { expect(on.lines.filter((line) => /ended with exit|Failed to initialize/.test(line))).toEqual([]) }

  it('draws its title screen', async () => {
    expect(await waitFor(async () => await colours(page) > 20, 90_000), on.lines.slice(-30).join('\n')).toBe(true)
    await delay(3000)
    running()
    await picture(page, 'orivon-doom')
  }, 120_000)

  // A launch with no sound server plays into a sink that keeps no time: the samples are judged where PULSE_SERVER names one.
  it.skipIf((process.env['PULSE_SERVER'] ?? '') === '')('sounds after a press', async () => {
    await page.mouse.click(300, 300)
    // The menu plays a sound at each move. The samples that reach the speakers are read, since a launch plays nothing.
    let loudest = 0
    for (let i = 0; i < 40 && loudest < 0.01; i++) {
      await page.keyboard.press(i === 0 ? 'Escape' : 'ArrowDown')
      loudest = await page.evaluate(peak)
    }
    console.log(`game: a sound of ${loudest.toFixed(3)} at its loudest sample`)
    expect(loudest, on.lines.slice(-30).join('\n')).toBeGreaterThan(0.01)
  }, 90_000)

  it('goes on in a hidden tab and is drawn again when it is back', async () => {
    const busy = async (): Promise<number> => { await tab(on, site.url); await delay(5000); return await tab(on, site.url) }
    const seen = await busy()
    await pressCommand(on.app, site.url, 'tab.new')
    await delay(2000)
    const hidden = await busy()
    console.log(`game: ${seen.toFixed(1)}% of a core seen, ${hidden.toFixed(1)}% hidden`)
    await pressCommand(on.app, 'orivon', 'tab.previous')
    expect(await waitFor(async () => await page.evaluate(() => document.visibilityState) === 'visible')).toBe(true)
    expect(await waitFor(async () => await colours(page) > 20, 30_000)).toBe(true)
    running()
  }, 120_000)
})
