// What a program's site was allowed is listed where a person looks for it: under the key beside the address, and in
// Settings. A program that writes files and one that recorded.
import { afterAll, describe, expect, it } from 'vitest'
import type { Page } from 'playwright'
import { assertNoElectronSurvivors } from '../support/launch-electron.mjs'
import { answerPrompt, browser, closeElectronApp, delay, open, previewSite, siteBuilt, waitFor, type Browser } from './support.js'

afterAll(async () => { expect(await assertNoElectronSurvivors()).toEqual([]) })

/** What the popover says of the site in front, and what Settings says of Web3sites and of other sites. */
async function listed (on: Browser): Promise<{ popover: string, web3sites: string, sites: string }> {
  const window = (part: (url: string) => boolean): Page | undefined => on.app.windows().find((one) => part(one.url()) && !one.isClosed())
  await on.chrome.click('#site-permissions-btn')
  expect(await waitFor(() => window((url) => url.includes('/site-info/')) !== undefined, 8_000)).toBe(true)
  const info = window((url) => url.includes('/site-info/')) as Page
  await info.waitForSelector('.permissions')
  const popover = (await info.locator('body').innerText()).replaceAll('\n', ' | ')
  await on.chrome.click('#site-permissions-btn')
  await on.chrome.evaluate(() => { (window as unknown as { orivonShell: { runCommand: (id: string) => void } }).orivonShell.runCommand('siteSettings.open') })
  expect(await waitFor(() => window((url) => url.startsWith('orivon://settings')) !== undefined)).toBe(true)
  const settings = window((url) => url.startsWith('orivon://settings')) as Page
  await settings.waitForSelector('#row-sites-list .sites-ul:not([aria-busy="true"])')
  const sites = (await settings.locator('#row-sites-list').innerText()).replaceAll('\n', ' | ')
  await settings.getByText('Web3sites', { exact: true }).first().click()
  await delay(3000)
  return { popover, sites, web3sites: (await settings.locator('body').innerText()).replaceAll('\n', ' | ') }
}

describe.skipIf(!siteBuilt('keep') || !siteBuilt('mic'))('what a program was allowed', () => {
  it('is listed for one that keeps files', async () => {
    const on = await browser()
    const site = await previewSite('keep')
    try {
      const asked: { question?: string } = {}
      await open(on, site.url, asked)
      await delay(1000)
      const shown = await listed(on)
      console.log(`files: asked ${asked.question ?? 'nothing'}\n  popover: ${shown.popover}\n  sites: ${shown.sites}\n  web3sites: ${shown.web3sites}`)
      expect(shown.web3sites).toContain(new URL(site.url).host)
      expect(shown.web3sites).toMatch(/file|folder/i)
    } finally {
      site.close()
      await closeElectronApp(on.app)
    }
  }, 180_000)

  it('is listed for one that recorded', async () => {
    const on = await browser(['--use-fake-device-for-media-stream'])
    const site = await previewSite('mic')
    try {
      const page = await open(on, site.url)
      await delay(1500)
      // A browser asks only after a press of the person.
      await page.mouse.click(300, 300)
      await answerPrompt(on, 'Allow', 30_000)
      await delay(1500)
      const shown = await listed(on)
      console.log(`microphone:\n  popover: ${shown.popover}\n  sites: ${shown.sites}`)
      expect(shown.popover).toMatch(/microphone/i)
      expect(shown.sites).toContain('127.0.0.1')
    } finally {
      site.close()
      await closeElectronApp(on.app)
    }
  }, 180_000)
})
