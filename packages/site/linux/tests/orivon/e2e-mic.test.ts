// A program that records asks the person for the microphone by the site's name, and hears it only after a yes. The site is
// PulseAudio's own pacat of sites.mjs, on the fake device of Chromium.
import { afterAll, describe, expect, it } from 'vitest'
import { assertNoElectronSurvivors } from '../support/launch-electron.mjs'
import { answerPrompt, browser, closeElectronApp, delay, open, previewSite, siteBuilt, waitFor, type Browser } from './support.js'

afterAll(async () => { expect(await assertNoElectronSurvivors()).toEqual([]) })

describe.skipIf(!siteBuilt('mic'))('a program that records', () => {
  const run = async (answer: 'Allow' | 'Block', check: (on: Browser) => Promise<void>): Promise<void> => {
    const on = await browser(['--use-fake-device-for-media-stream'])
    const site = await previewSite('mic')
    try {
      const page = await open(on, site.url)
      await delay(1500)
      // A browser asks only after a press of the person.
      await page.mouse.click(300, 300)
      console.log(`question, answered ${answer}: ${await answerPrompt(on, answer, 30_000)}`)
      await check(on)
    } finally {
      site.close()
      await closeElectronApp(on.app)
    }
  }

  it('is given a stream after a yes', async () => {
    await run('Allow', async (on) => {
      expect(await waitFor(() => on.lines.some((line) => /Stream successfully created/.test(line)), 20_000), on.lines.slice(-30).join('\n')).toBe(true)
    })
  }, 120_000)

  it('is told no after a no', async () => {
    await run('Block', async (on) => {
      expect(await waitFor(() => on.lines.some((line) => /the microphone was refused/.test(line)), 20_000), on.lines.slice(-30).join('\n')).toBe(true)
    })
  }, 120_000)
})
