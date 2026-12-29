// ScummVM with Beneath a Steel Sky in a tab: a game saved from its menu is a file in the site's own folder, and at the next
// visit the menu's list of saved games holds it. The site is scummvm of sites.mjs, which starts in the game.
import { afterAll, describe, expect, it } from 'vitest'
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright'
import { assertNoElectronSurvivors } from '../support/launch-electron.mjs'
import { browser, closeElectronApp, colours, delay, open, reloadTab, picture, previewSite, profileDirOf, siteBuilt, viewAt, waitFor, type Browser } from './support.js'

afterAll(async () => { expect(await assertNoElectronSurvivors()).toEqual([]) })

async function key (page: Page, name: string): Promise<void> {
  await page.keyboard.down(name)
  await delay(80)
  await page.keyboard.up(name)
  await delay(700)
}

/** The game's global menu, on Ctrl+F5. */
async function menu (page: Page): Promise<void> {
  await page.keyboard.down('Control')
  await delay(100)
  await key(page, 'F5')
  await page.keyboard.up('Control')
  await delay(1500)
}

/** The list of saved games, as the menu's Load shows it; the menu is left as it was found. */
async function loadList (page: Page, name: string): Promise<Buffer> {
  await menu(page)
  await key(page, 'l')
  await delay(1500)
  await picture(page, name)
  const shot = await page.screenshot()
  await key(page, 'Escape')
  await key(page, 'Escape')
  return shot
}

/** Past the film at the start, into the game. */
async function started (on: Browser, page: Page): Promise<void> {
  expect(await waitFor(async () => await colours(page) > 20, 90_000), on.lines.slice(-30).join('\n')).toBe(true)
  await delay(4000)
  await page.mouse.click(400, 300)
  await key(page, 'Escape')
  await delay(8000)
}

const saves = (on: Browser): string[] => readdirSync(profileDirOf(on.app), { recursive: true, encoding: 'utf8' }).filter((path) => path.endsWith('SKY-VM.001'))

describe.skipIf(!siteBuilt('scummvm'))('ScummVM', () => {
  it('finds the saved game at the next visit', async () => {
    const on = await browser()
    const site = await previewSite('scummvm')
    try {
      const page = await open(on, site.url)
      await started(on, page)
      await picture(page, 'orivon-scummvm-game')
      const empty = await loadList(page, 'orivon-scummvm-list-empty')
      await menu(page)
      await key(page, 's')
      await delay(1500)
      await key(page, 'ArrowDown')
      await key(page, 'ArrowDown')
      // Enter opens the slot's name for typing.
      await key(page, 'Enter')
      await page.keyboard.type('one', { delay: 80 })
      await key(page, 'Enter')
      expect(await waitFor(() => saves(on).some((path) => statSync(join(profileDirOf(on.app), path)).size > 1000), 30_000), on.lines.slice(-30).join('\n')).toBe(true)
      await reloadTab(on, site.url)
      const again = await viewAt(on, `${site.url}/`)
      await started(on, again)
      const list = await loadList(again, 'orivon-scummvm-list-next-visit')
      expect(list.equals(empty), 'the list at the next visit is as empty as the first').toBe(false)
      expect(on.lines.filter((line) => /ended with exit/.test(line))).toEqual([])
    } finally {
      site.close()
      await closeElectronApp(on.app)
    }
  }, 420_000)
})
