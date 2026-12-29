// A GTK program with every widget, a program that speaks X11 alone through Xwayland, and a game that draws with Vulkan:
// each in a browser of its own, drawn, answering the person, and ending where it has a way to.
import { afterAll, describe, expect, it } from 'vitest'
import type { Page } from 'playwright'
import { assertNoElectronSurvivors } from '../support/launch-electron.mjs'
import { popoverShown } from '../support/smoke-helpers.mjs'
import { browser, closeElectronApp, colours, delay, open, picture, previewSite, siteBuilt, waitFor, type Browser } from './support.js'

afterAll(async () => { expect(await assertNoElectronSurvivors()).toEqual([]) })

const ADAPTER = ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--ignore-gpu-blocklist']
const ended = (on: Browser): string | undefined => on.lines.find((line) => /ended (with exit|by )/.test(line))
const tail = (on: Browser): string => on.lines.slice(-30).join('\n')

async function run (name: string, check: (on: Browser, page: Page) => Promise<void>, flags: string[] = []): Promise<void> {
  const site = await previewSite(name)
  const on = await browser(flags)
  try {
    const page = await open(on, site.url)
    await check(on, page)
  } catch (error) {
    console.log(tail(on))
    throw error
  } finally {
    site.close()
    await closeElectronApp(on.app)
  }
}

/** Waits until `do_` has changed the picture. */
async function changes (page: Page, do_: () => Promise<void>): Promise<boolean> {
  const before = await page.screenshot()
  await do_()
  return await waitFor(async () => !(await page.screenshot()).equals(before), 15_000)
}

describe.skipIf(!siteBuilt('factory3'))('GTK 3 widget factory', () => {
  it('opens, draws, answers clicks and ends on Ctrl+Q', async () => {
    await run('factory3', async (on, page) => {
      expect(await waitFor(async () => await colours(page) > 20, 120_000), tail(on)).toBe(true)
      await delay(3000)
      await picture(page, 'orivon-factory3')
      // The second page's switcher button, at the top of the window.
      expect(await changes(page, async () => { await page.mouse.click(400, 300); await page.keyboard.press('Tab'); await page.keyboard.press('Tab') }), 'nothing answered').toBe(true)
      await picture(page, 'orivon-factory3-touched')
      await page.keyboard.press('Control+q')
      expect(await waitFor(() => ended(on) !== undefined, 30_000), tail(on)).toBe(true)
      console.log(`factory: ${ended(on) ?? ''}`)
    })
  }, 300_000)
})

describe.skipIf(!siteBuilt('xterm'))('xterm', () => {
  it('runs a program in its window, takes what is typed and ends with it', async () => {
    await run('xterm', async (on, page) => {
      expect(await waitFor(async () => await colours(page) > 2, 120_000), tail(on)).toBe(true)
      await delay(3000)
      await page.mouse.click(200, 200)
      await picture(page, 'orivon-xterm')
      expect(await changes(page, async () => { await page.keyboard.type('hello', { delay: 80 }); await page.keyboard.press('Enter') }), 'typing changed nothing').toBe(true)
      await delay(1000)
      await picture(page, 'orivon-xterm-typed')
      await page.keyboard.type('exit', { delay: 80 })
      await page.keyboard.press('Enter')
      expect(await waitFor(() => ended(on) !== undefined, 30_000), tail(on)).toBe(true)
    })
  }, 300_000)
})

// Its data makes it a site with files, so it holds a grant, and the browser asks a site that holds one nothing about the
// graphics card: e2e-webgpu.test.ts has the question.
describe.skipIf(!siteBuilt('vkquake'))('vkQuake', () => {
  it('draws through Vulkan and answers Escape', async () => {
    await run('vkquake', async (on, page) => {
      expect(await waitFor(async () => await colours(page) > 30, 180_000), tail(on)).toBe(true)
      await delay(8000)
      expect(await popoverShown(on.app, 'overlay=site-prompt')).toBe(false)
      await picture(page, 'orivon-vkquake')
      await page.mouse.click(300, 300)
      await page.keyboard.press('Escape')
      await delay(5000)
      await picture(page, 'orivon-vkquake-menu')
      expect(ended(on), tail(on)).toBeUndefined()
    }, ADAPTER)
  }, 420_000)
})
