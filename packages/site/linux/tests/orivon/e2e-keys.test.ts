// Which keys of a person reach a program and which the browser keeps, pressed the way a keyboard's arrive: through the
// browser process. The site is the input client of sites.mjs, which says every key code it is told of.
import { afterAll, expect, it } from 'vitest'
import { assertNoElectronSurvivors } from '../support/launch-electron.mjs'
import { pressCommand, pressKey } from '../support/e2e-helpers.js'
import { browser, closeElectronApp, delay, open, previewSite, siteBuilt, waitFor } from './support.js'

afterAll(async () => { expect(await assertNoElectronSurvivors()).toEqual([]) })

// [name, key as Electron names it, modifiers, evdev code]
type Key = readonly [string, string, string[], number]
const C = ['control']
const MUST_ARRIVE: Key[] = [
  ['a', 'A', [], 30], ['Ctrl+A', 'A', C, 30], ['Ctrl+C', 'C', C, 46], ['Ctrl+X', 'X', C, 45], ['Ctrl+Z', 'Z', C, 44], ['Ctrl+Q', 'Q', C, 16],
  ['Ctrl+Y', 'Y', C, 21], ['Ctrl+B', 'B', C, 48], ['Ctrl+I', 'I', C, 23], ['Tab', 'Tab', [], 15], ['Escape', 'Escape', [], 1], ['F1', 'F1', [], 59],
  ['F2', 'F2', [], 60], ['F10', 'F10', [], 68], ['Up', 'Up', [], 103], ['Home', 'Home', [], 102], ['Delete', 'Delete', [], 111]
]
// Reported, not asserted: what the browser does with its own shortcuts in a site's tab is its choice.
const BROWSERS: Key[] = [
  ['Ctrl+F', 'F', C, 33], ['Ctrl+G', 'G', C, 34], ['Ctrl+P', 'P', C, 25], ['Ctrl+S', 'S', C, 31], ['Ctrl+O', 'O', C, 24], ['Ctrl+U', 'U', C, 22],
  ['Ctrl+D', 'D', C, 32], ['Ctrl+H', 'H', C, 35], ['Ctrl+J', 'J', C, 36], ['Ctrl+K', 'K', C, 37], ['Ctrl+E', 'E', C, 18], ['Ctrl+L', 'L', C, 38],
  ['Alt+Left', 'Left', ['alt'], 105], ['Ctrl+Plus', '=', C, 13], ['F3', 'F3', [], 61], ['F6', 'F6', [], 64], ['F7', 'F7', [], 65], ['F9', 'F9', [], 67],
  ['F11', 'F11', [], 87], ['F12', 'F12', [], 88], ['Ctrl+N', 'N', C, 49], ['Ctrl+T', 'T', C, 20], ['F5', 'F5', [], 63], ['Ctrl+R', 'R', C, 19], ['Ctrl+W', 'W', C, 17]
]

it.skipIf(!siteBuilt('input'))('gives a program every key that is not a shortcut of the browser', async () => {
  const site = await previewSite('input')
  try {
    const arrived = async (key: Key): Promise<boolean> => {
      const count = (): number => on.lines.filter((line) => line === `key ${String(key[3])} down`).length
      const before = count()
      await pressKey(on.app, site.url, key[1], key[2])
      return await waitFor(() => count() > before, 1500)
    }
    const on = await browser()
    try {
      const page = await open(on, site.url)
      expect(await waitFor(() => on.lines.includes('focus'), 30_000)).toBe(true)
      await page.mouse.click(200, 200)
      const lost: string[] = []
      for (const key of MUST_ARRIVE) if (!(await arrived(key))) lost.push(key[0])
      expect(lost).toEqual([])
      const kept: string[] = []
      const given: string[] = []
      for (const key of BROWSERS) {
        const loads = (): number => on.lines.filter((line) => line === 'focus').length
        const before = loads()
        const reached = await arrived(key)
        ;(reached ? given : kept).push(key[0])
        await delay(200)
        // A shortcut that took the screen, another tab or the page is undone before the next is asked.
        if (reached) continue
        if (key[0] === 'F11' || key[0] === 'F12') await pressKey(on.app, site.url, key[1], key[2])
        if (key[0] === 'Ctrl+T') await pressCommand(on.app, 'orivon', 'tab.previous')
        if (key[0] === 'F5' || key[0] === 'Ctrl+R') await waitFor(() => loads() > before, 30_000)
        await delay(300)
      }
      console.log(`reach the program: ${given.join(' ')}\nthe browser keeps: ${kept.join(' ')}`)
    } finally {
      await closeElectronApp(on.app)
    }
  } finally {
    site.close()
  }
}, 240_000)
