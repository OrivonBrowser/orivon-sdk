// A program's org.freedesktop.Notifications in Orivon: the site's question, a yes, a no, and a yes taken back while the
// program runs. notify.c sends one every four seconds. ORIVON_LINUX_SITES names what sites.mjs wrote ("notify").
import { describe, expect, it } from 'vitest'
import type { Page } from 'playwright'
import { browser, closeElectronApp, delay, open, previewSite, answerPrompt, siteBuilt, waitFor, type Browser } from './support.js'

const report = (name: string, what: unknown): void => { console.log(`## ${name}: ${JSON.stringify(what)}`) }

describe.skipIf(!siteBuilt('notify'))('notifications of a program', () => {
  for (const press of ['Allow', 'Block', 'Escape'] as const) {
    it(`${press}`, async () => {
      const site = await previewSite('notify')
      const on: Browser = await browser()
      try {
        await open(on, site.url)
        const said = (): string[] => on.lines.filter((line) => /^(ready|notify|signal)/.test(line))
        expect(await waitFor(() => said().includes('ready'), 30_000)).toBe(true)
        const asked = await answerPrompt(on, press, 30_000).catch((error: unknown) => String(error))
        await delay(14_000)
        report(press, { asked, said: said(), errors: on.errors })
        expect(said().filter((line) => line.startsWith('notify id')).length).toBeGreaterThan(1)
        const refused = said().filter((line) => /^signal NotificationClosed \(\d+, 4\)/.test(line)).length
        if (press === 'Allow') expect(refused).toBe(0)
        else expect(refused).toBeGreaterThan(0)
      } finally {
        await closeElectronApp(on.app)
        site.close()
      }
    }, 120_000)
  }

  it('a yes taken back while the program runs refuses the next one', async () => {
    const site = await previewSite('notify')
    const on: Browser = await browser()
    try {
      await open(on, site.url)
      const said = (): string[] => on.lines.filter((line) => /^(ready|notify|signal)/.test(line))
      expect(await waitFor(() => said().includes('ready'), 30_000)).toBe(true)
      await answerPrompt(on, 'Allow', 30_000)
      await delay(3000)
      await on.chrome.click('#site-permissions-btn')
      expect(await waitFor(() => on.app.windows().some((one) => one.url().includes('/site-info/')), 8_000)).toBe(true)
      const info = on.app.windows().find((one) => one.url().includes('/site-info/')) as Page
      await info.waitForSelector('body')
      const before = (await info.locator('body').innerText()).replaceAll('\n', ' | ')
      report('popover', before)
      const chosen = info.locator('select').first()
      if (await chosen.count() > 0) await chosen.selectOption({ label: 'Block' })
      else await info.getByText('Block', { exact: true }).first().click()
      await info.getByRole('button', { name: 'Confirm' }).click().catch(() => {})
      const from = said().length
      await delay(14_000)
      const after = said().slice(from)
      report('taken back', { before, after })
      expect(after.filter((line) => /^signal NotificationClosed \(\d+, 4\)/.test(line)).length).toBeGreaterThan(0)
    } finally {
      await closeElectronApp(on.app)
      site.close()
    }
  }, 150_000)
})
