// An editor in a terminal saves the safe way (a backup, a new file, a rename) and the file is there at the next visit. The
// site is foot with vim in its files, of sites.mjs.
import { afterAll, describe, expect, it } from 'vitest'
import type { Page } from 'playwright'
import { assertNoElectronSurvivors } from '../support/launch-electron.mjs'
import { browser, closeElectronApp, colours, delay, open, picture, previewSite, reloadTab, siteBuilt, waitFor, type Browser } from './support.js'

afterAll(async () => { expect(await assertNoElectronSurvivors()).toEqual([]) })

/** The first lines of the terminal, as a person takes them: dragged over, copied with Ctrl+Shift+C, read from the clipboard. */
async function shown (on: Browser, page: Page, rows: number): Promise<string> {
  await on.app.evaluate(({ clipboard }) => { clipboard.writeText('') })
  await page.mouse.move(1, 2)
  await page.mouse.down()
  await page.mouse.move(200, rows * 17, { steps: 4 })
  await page.mouse.move(300, rows * 17, { steps: 4 })
  await page.mouse.up()
  await page.keyboard.press('Control+Shift+C')
  // A press of the person writes what the browser would not take without one.
  await page.mouse.click(600, 500)
  await delay(500)
  return await on.app.evaluate(({ clipboard }) => clipboard.readText())
}

const running = (on: Browser): void => { expect(on.lines.filter((line) => /ended with exit|failed to execute/.test(line)), on.lines.slice(-20).join('\n')).toEqual([]) }

describe.skipIf(!siteBuilt('vimterm'))('an editor in a terminal', () => {
  it('writes a file twice and finds it at the next visit', async () => {
    const on: Browser = await browser()
    const site = await previewSite('vimterm')
    try {
      let page = await open(on, site.url)
      expect(await waitFor(async () => await colours(page) > 2, 60_000), on.lines.slice(-20).join('\n')).toBe(true)
      await delay(1500)
      await page.mouse.click(200, 200)
      for (const line of ['ione', 'ttwo']) {
        await page.keyboard.type(line.slice(0, 1) === 'i' ? line : `o${line.slice(1)}`)
        await page.keyboard.press('Escape')
        await page.keyboard.type(':w')
        await page.keyboard.press('Enter')
        await delay(1000)
      }
      await picture(page, 'orivon-vim')
      running(on)
      expect(await shown(on, page, 2)).toMatch(/^one\s*\ntwo/)
      await reloadTab(on, site.url)
      page = await open(on, site.url)
      expect(await waitFor(async () => await colours(page) > 2, 60_000)).toBe(true)
      await delay(1500)
      await picture(page, 'orivon-vim-again')
      running(on)
      expect(await shown(on, page, 2)).toMatch(/^one\s*\ntwo/)
      await page.mouse.click(200, 200)
      await page.keyboard.type('Gothree')
      await page.keyboard.press('Escape')
      await page.keyboard.type(':wq')
      await page.keyboard.press('Enter')
      expect(await waitFor(() => on.lines.some((one) => /ended with exit 0|exit(ed)? .*0/.test(one)), 30_000), on.lines.slice(-20).join('\n')).toBe(true)
      // The last save, read by the editor at one more visit.
      await reloadTab(on, site.url)
      page = await open(on, site.url)
      expect(await waitFor(async () => await colours(page) > 2, 60_000)).toBe(true)
      await delay(1500)
      expect(await shown(on, page, 3)).toMatch(/^one\s*\ntwo\s*\nthree/)
    } finally {
      site.close()
      await closeElectronApp(on.app)
    }
  }, 300_000)
})
