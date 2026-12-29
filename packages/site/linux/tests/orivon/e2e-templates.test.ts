// The sites of the templates, each made with `init` and `start`, open in a tab: the window is drawn, and how long that
// took is printed; a click and keys are answered, the tab closes and the console holds no error. ORIVON_LINUX_SITES holds a project for each template under its name, built.
// ORIVON_LINUX_PICTURES keeps a picture of each.
import { afterAll, describe, expect, it } from 'vitest'
import { assertNoElectronSurvivors } from '../support/launch-electron.mjs'
import { pressCommand } from '../support/e2e-helpers.js'
import { browser, closeElectronApp, colours, delay, open, previewSite, siteBuilt, waitFor, closeTab } from './support.js'

afterAll(async () => { expect(await assertNoElectronSurvivors()).toEqual([]) })

/** Where a template's button is, and what says the input was heard: a line the program prints, or a changed picture. */
const ANSWER: Record<string, { click: [number, number], said?: RegExp }> = {
  wayland: { click: [400, 300], said: /^key \d+/ },
  opengl: { click: [400, 300] },
  sdl3: { click: [400, 300], said: /^key A/ },
  gtk4: { click: [279, 163] },
  qt6: { click: [638, 50], said: /^Hello, Ada/ }
}

for (const name of (process.env['ORIVON_LINUX_TEMPLATES'] ?? 'wayland,opengl,sdl3,gtk4,qt6').split(',')) {
  describe.skipIf(!siteBuilt(name))(`the ${name} template`, () => {
    it('opens a window, takes a click and keys, and stays up', async () => {
      const on = await browser()
      const site = await previewSite(name)
      try {
        const began = Date.now()
        const asked: { question?: string } = {}
        const page = await open(on, site.url, asked)
        const shown = await waitFor(async () => await colours(page) >= 2, 90_000)
        console.log(`${name}: first window ${String(Date.now() - began)} ms after the address; question: ${asked.question ?? 'none'}`)
        await delay(2000)
        expect(shown).toBe(true)
        const answer = ANSWER[name] as (typeof ANSWER)[string]
        const before = await page.screenshot()
        // The entry of the toolkit templates holds the keyboard from the start.
        await page.keyboard.type('Ada')
        await delay(500)
        // A pointer's first position in a window is "enter"; what moves with it moves from the next one.
        await page.mouse.move(100, 100)
        await page.mouse.click(...answer.click)
        await delay(1500)
        if (process.env['ORIVON_LINUX_PICTURES']) await page.screenshot({ path: `${process.env['ORIVON_LINUX_PICTURES']}/${name}.png` })
        if (answer.said !== undefined) expect(await waitFor(() => on.lines.some((line) => answer.said?.test(line)), 20_000), on.lines.slice(-20).join('\n')).toBe(true)
        // The triangle stands still until Escape ends it; the others show what they were told.
        if (name === 'opengl') {
          await page.keyboard.press('Escape')
          expect(await waitFor(() => on.lines.some((line) => /ended with exit/.test(line)), 20_000), on.lines.slice(-20).join('\n')).toBe(true)
        } else expect((await page.screenshot()).equals(before), 'nothing changed').toBe(false)
        await pressCommand(on.app, site.url, 'tab.new')
        await delay(1000)
        await pressCommand(on.app, 'orivon', 'tab.previous')
        await delay(500)
        await closeTab(on, site.url)
        expect(await waitFor(() => page.isClosed(), 20_000), 'the tab stayed').toBe(true)
        expect(on.errors.filter((one) => !one.startsWith('https://'))).toEqual([])
      } finally {
        site.close()
        await closeElectronApp(on.app)
      }
    }, 200_000)
  })
}
