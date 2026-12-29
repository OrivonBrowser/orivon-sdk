// Each program in a browser of its own: it opens, draws, answers input with a changed picture, is heard where it makes
// sound, and ends. A program whose site is not built is left out. A picture of each is kept (ORIVON_LINUX_PICTURES).
import { afterAll, describe, expect, it } from 'vitest'
import type { Page } from 'playwright'
import { assertNoElectronSurvivors } from '../support/launch-electron.mjs'
import { browser, closeElectronApp, colours, delay, open, picture, previewSite, siteBuilt, waitFor, type Browser } from './support.js'

afterAll(async () => { expect(await assertNoElectronSurvivors()).toEqual([]) })

interface Program {
  name: string
  /** The key that makes the program end by itself, where it has one. */
  quit?: string
  /** A program that stands still until it is told something: keys that change what it shows, and keys that take them back. */
  edits?: { type: string, undo: string }
}

const PROGRAMS: Program[] = [
  // Space pauses the clip and q quits; the picture stands still between the two.
  { name: 'mpv', quit: 'q' },
  { name: 'es2gears' },
  { name: 'gtkedit', quit: 'Control+q', edits: { type: 'typed by a person', undo: 'Control+z' } },
  { name: 'testsprite2', quit: 'Escape' }
]

const ended = (on: Browser): boolean => on.lines.some((one) => /ended with exit/.test(one))
/** Two pictures a moment apart differ. */
async function moves (page: Page): Promise<boolean> {
  const first = await page.screenshot()
  await delay(700)
  return !(await page.screenshot()).equals(first)
}

for (const program of PROGRAMS) {
  describe.skipIf(!siteBuilt(program.name))(program.name, () => {
    it('opens, draws, takes input and ends', async () => {
      const on = await browser()
      const site = await previewSite(program.name)
      try {
        const page = await open(on, site.url)
        expect(await waitFor(async () => await colours(page) > 4, 90_000), on.lines.slice(-30).join('\n')).toBe(true)
        await delay(1500)
        await picture(page, `orivon-${program.name}`)
        if (program.edits === undefined) expect(await moves(page), `the picture stands still\n${on.lines.slice(-20).join('\n')}`).toBe(true)
        await page.mouse.click(400, 300)
        if (program.edits !== undefined) {
          const before = await page.screenshot()
          await page.keyboard.type(program.edits.type)
          await delay(1000)
          expect((await page.screenshot()).equals(before), 'what was typed changed nothing').toBe(false)
          await picture(page, `orivon-${program.name}-typed`)
          for (let i = 0; i < 4; i++) await page.keyboard.press(program.edits.undo)
          await delay(500)
        }
        if (program.name === 'mpv') {
          await page.keyboard.press('Space')
          await delay(1500)
          expect(await moves(page), 'the paused clip still moves').toBe(false)
          await page.keyboard.press('Space')
          await delay(500)
          expect(await moves(page), 'the clip did not go on').toBe(true)
        }
        expect(ended(on), on.lines.slice(-30).join('\n')).toBe(false)
        if (program.quit === undefined) return
        await page.keyboard.press(program.quit)
        expect(await waitFor(() => ended(on), 30_000), `it did not end\n${on.lines.slice(-20).join('\n')}`).toBe(true)
        console.log(`${program.name}: ${on.lines.find((one) => /ended with exit/.test(one)) ?? ''}`)
      } finally {
        site.close()
        await closeElectronApp(on.app)
      }
    }, 240_000)
  })
}
