// Ten tabs with ten programs: each starts and draws, what they cost together is measured, the hidden ones rest, and no
// page's console holds an error. Then a program that takes 3 GiB, beside one of them.
import { afterAll, describe, expect, it } from 'vitest'
import type { Page } from 'playwright'
import { assertNoElectronSurvivors } from '../support/launch-electron.mjs'
import { pressCommand } from '../support/e2e-helpers.js'
import { browser, closeElectronApp, colours, delay, open, previewSite, siteBuilt, waitFor, type Browser } from './support.js'

afterAll(async () => { expect(await assertNoElectronSurvivors()).toEqual([]) })

const TEN = ['input', 'shm', 'popup', 'anim', 'clip', 'foot', 'doom', 'testsprite2', 'es2gears', 'save'].filter(siteBuilt)
/** `save` says a line and ends, so it has no window to look at. */
const DRAWS = TEN.filter((name) => name !== 'save')

/** Memory of all the browser's processes in MiB, and their processor time in percent of one core over `ms`. */
async function cost (on: Browser, ms: number): Promise<{ memory: number, busy: number }> {
  const read = async (): Promise<{ memory: number, busy: number }> => await on.app.evaluate(({ app }) => {
    const all = app.getAppMetrics()
    return { memory: all.reduce((sum, one) => sum + one.memory.workingSetSize, 0) / 1024, busy: all.reduce((sum, one) => sum + one.cpu.percentCPUUsage, 0) }
  })
  await read()
  await delay(ms)
  return await read()
}

describe.skipIf(TEN.length < 6)('many programs', () => {
  it('each draws in a tab of its own, and no console holds an error', async () => {
    const on = await browser()
    const sites: { close: () => void, url: string }[] = []
    const pages: Page[] = []
    try {
      for (const name of TEN) {
        const site = await previewSite(name)
        sites.push(site)
        if (pages.length > 0) { await pressCommand(on.app, sites.at(-2)?.url as string, 'tab.new'); await delay(1000) }
        const page = await open(on, site.url)
        pages.push(page)
        if (DRAWS.includes(name)) {
          expect(await waitFor(async () => await colours(page) >= 2, 90_000), `${name} drew nothing\n${on.lines.slice(-20).join('\n')}`).toBe(true)
        } else expect(await waitFor(() => on.lines.some((one) => /^saved 1 in /.test(one)), 90_000), on.lines.slice(-20).join('\n')).toBe(true)
        await delay(1000)
        // A window that is gone leaves its last words on the page, which have colours too.
        if (name !== 'save') expect(on.lines.filter((one) => /ended with exit/.test(one)), `after ${name}`).toEqual([])
        console.log(`opened ${name}`)
      }
      await delay(5000)
      const together = await cost(on, 5000)
      console.log(`${String(TEN.length)} programs in ${String(pages.length)} tabs: ${together.memory.toFixed(0)} MiB, ${together.busy.toFixed(1)}% of a core`)
      // Those of the sites and their Workers: the browser's own pages are not the programs'.
      const errors = on.errors.filter((one) => !one.startsWith('https://'))
      console.log(`console errors: ${String(errors.length)}\n${errors.join('\n').slice(0, 3000)}`)
      expect(errors).toEqual([])
    } finally {
      for (const site of sites) site.close()
      await closeElectronApp(on.app)
    }
  }, 900_000)
})

describe.skipIf(!siteBuilt('hog') || !siteBuilt('input'))('a program that takes 3 GiB', () => {
  it('gets what it asks for or a no, and the browser goes on beside it', async () => {
    const on = await browser()
    const [hog, input] = [await previewSite('hog'), await previewSite('input')]
    try {
      await open(on, hog.url)
      const end = (): string | undefined => on.lines.find((one) => /^end at /.test(one))
      expect(await waitFor(() => end() !== undefined, 240_000), on.lines.slice(-20).join('\n')).toBe(true)
      const taken = /^end at (\d+) MiB, (\d+) of (\d+)/.exec(end() as string)
      expect(taken?.[2]).toBe(taken?.[3])
      console.log(`${end() as string}; the browser's processes together: ${(await cost(on, 1000)).memory.toFixed(0)} MiB`)
      await pressCommand(on.app, hog.url, 'tab.new')
      await delay(1000)
      await open(on, input.url)
      expect(await waitFor(() => on.lines.some((one) => /^focus$/.test(one)), 60_000), 'no program beside it').toBe(true)
      console.log(`console errors: ${String(on.errors.length)} ${on.errors.join('\n').slice(0, 1000)}`)
    } finally {
      hog.close()
      input.close()
      await closeElectronApp(on.app)
    }
  }, 420_000)
})
