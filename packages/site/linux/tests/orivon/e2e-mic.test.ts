// A program that records is asked about by the site's name when the site is opened, and hears the microphone only if the
// person grants it. The site is PulseAudio's own pacat of sites.mjs, on the fake device of Chromium.
import { afterAll, describe, expect, it } from 'vitest'
import { assertNoElectronSurvivors } from '../support/launch-electron.mjs'
import { browser, closeElectronApp, open, previewSite, siteBuilt, waitFor, type Browser } from './support.js'

afterAll(async () => { expect(await assertNoElectronSurvivors()).toEqual([]) })

describe.skipIf(!siteBuilt('mic'))('a program that records', () => {
  const run = async (press: string | undefined, check: (on: Browser) => Promise<void>): Promise<void> => {
    const on = await browser(['--use-fake-device-for-media-stream'])
    const site = await previewSite('mic')
    try {
      const asked: { question?: string } = {}
      await open(on, site.url, asked, press)
      console.log(`question: ${asked.question ?? 'none'}`)
      expect(asked.question ?? '').toMatch(/microphone/i)
      await check(on)
    } finally {
      site.close()
      await closeElectronApp(on.app)
    }
  }

  it('is given a stream after a yes', async () => {
    await run(undefined, async (on) => {
      expect(await waitFor(() => on.lines.some((line) => /Stream successfully created/.test(line)), 20_000), on.lines.slice(-30).join('\n')).toBe(true)
    })
  }, 120_000)

  it('is told no after the question is closed', async () => {
    await run('Close', async (on) => {
      expect(await waitFor(() => on.lines.some((line) => /the microphone was refused/.test(line)), 20_000), on.lines.slice(-30).join('\n')).toBe(true)
    })
  }, 120_000)
})
