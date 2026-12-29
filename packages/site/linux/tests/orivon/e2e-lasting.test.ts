// What a program saved is whole after its tab is closed in the middle of a save, after the browser is ended and started
// again, and after the browser is killed: an old save or a new one, never a torn one.
import { afterAll, describe, expect, it } from 'vitest'
import { assertNoElectronSurvivors } from '../support/launch-electron.mjs'
import { pressCommand } from '../support/e2e-helpers.js'
import { browser, closeElectronApp, delay, open, previewSite, profileDirOf, siteBuilt, waitFor, type Browser } from './support.js'

afterAll(async () => { expect(await assertNoElectronSurvivors()).toEqual([]) })

const last = (on: Browser, line: RegExp): string | undefined => on.lines.filter((one) => line.test(one)).at(-1)

/** Waits for the program to have saved three more times, so that whatever comes next lands in a save. */
async function saving (on: Browser): Promise<void> {
  const before = on.lines.filter((one) => /^saved \d+$/.test(one)).length
  expect(await waitFor(() => on.lines.filter((one) => /^saved \d+$/.test(one)).length >= before + 3, 60_000), on.lines.slice(-20).join('\n')).toBe(true)
}

/** What the program found at this start: the number of a whole save. */
async function found (on: Browser, after: number): Promise<number> {
  const said = (): string | undefined => on.lines.slice(after).find((one) => /^(found|torn)/.test(one))
  expect(await waitFor(() => said() !== undefined, 60_000), on.lines.slice(-20).join('\n')).toBe(true)
  const whole = /^found save (\d+) whole$/.exec(said() as string)
  expect(whole, said()).not.toBeNull()
  return Number(whole?.[1])
}

describe.skipIf(!siteBuilt('keep'))('a save that is cut off', () => {
  it('leaves a whole file behind a closed tab, an ended browser and a killed one', async () => {
    let on = await browser()
    const site = await previewSite('keep')
    let profile: string | undefined
    try {
      await open(on, site.url)
      await saving(on)
      await pressCommand(on.app, site.url, 'tab.new')
      await delay(500)
      await pressCommand(on.app, 'orivon', 'tab.previous')
      await delay(500)
      await pressCommand(on.app, site.url, 'tab.close')
      await delay(1500)
      let after = on.lines.length
      await open(on, site.url)
      console.log(`tab closed in a save: found save ${await found(on, after)} whole`)

      for (const how of ['ended', 'killed'] as const) {
        await saving(on)
        profile = profileDirOf(on.app)
        if (how === 'killed') on.app.process().kill('SIGKILL')
        await closeElectronApp(on.app, undefined, { keepProfile: true })
        await delay(1000)
        on = await browser([], profile)
        after = 0
        const asked: { question?: string } = {}
        await open(on, site.url, asked)
        console.log(`browser ${how} in a save: found save ${await found(on, after)} whole; asked again: ${asked.question ?? 'no'}`)
      }
    } finally {
      site.close()
      await closeElectronApp(on.app)
    }
  }, 420_000)
})
