// A Vulkan program draws with WebGPU, which the browser asks the person about only where the page's top frame asks: the
// page does, once, and the display Worker draws only after a yes. Refused or closed, the program finds no device. The
// site is vkcube of sites.mjs, on SwiftShader, so no graphics card is needed.
import { afterAll, describe, expect, it } from 'vitest'
import type { Page } from 'playwright'
import { assertNoElectronSurvivors } from '../support/launch-electron.mjs'
import { popoverShown } from '../support/smoke-helpers.mjs'
import { answerPrompt, browser, closeElectronApp, colours, delay, open, picture, previewSite, siteBuilt, waitFor, type Browser } from './support.js'

afterAll(async () => { expect(await assertNoElectronSurvivors()).toEqual([]) })

const ADAPTER = ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--ignore-gpu-blocklist']
const NO_DEVICE = /no WebGPU adapter/
const refused = (on: Browser): boolean => on.lines.some((line) => NO_DEVICE.test(line))

describe.skipIf(!siteBuilt('vkcube'))('a program that draws with the graphics card', () => {
  const run = async (answer: 'Allow' | 'Block' | 'Escape', check: (on: Browser, page: Page) => Promise<void>): Promise<void> => {
    const on = await browser(ADAPTER)
    const site = await previewSite('vkcube')
    try {
      const page = await open(on, site.url)
      console.log(`question, answered ${answer}: ${await answerPrompt(on, answer, 30_000)}`)
      await check(on, page)
    } finally {
      site.close()
      await closeElectronApp(on.app)
    }
  }

  it('draws once the person allows it', async () => {
    await run('Allow', async (on, page) => {
      expect(await waitFor(async () => await colours(page) > 10, 60_000), on.lines.join('\n')).toBe(true)
      expect(refused(on)).toBe(false)
      await delay(3000)
      // The page's own words about a program that ended are colours too: the cube is there only while it runs.
      expect(on.lines.filter((line) => /ended (with exit|by )|Assertion failed/.test(line)), on.lines.join('\n')).toEqual([])
      await picture(page, 'orivon-vkcube')
      expect(await popoverShown(on.app, 'overlay=site-prompt'), 'asked twice').toBe(false)
    })
  }, 180_000)

  it('finds no device when the person blocks it, and is not asked again', async () => {
    await run('Block', async (on, page) => {
      expect(await waitFor(() => refused(on), 30_000), on.lines.join('\n')).toBe(true)
      await page.reload()
      on.lines.length = 0
      expect(await waitFor(() => refused(on), 30_000), on.lines.join('\n')).toBe(true)
      expect(await popoverShown(on.app, 'overlay=site-prompt')).toBe(false)
    })
  }, 180_000)

  it('finds no device when the person closes the question', async () => {
    await run('Escape', async (on) => {
      expect(await waitFor(() => refused(on), 30_000), on.lines.join('\n')).toBe(true)
    })
  }, 180_000)
})
