import { expect, it } from 'vitest'
import { fact, inBrowsers, shot } from './driver.ts'
import type { Page } from './driver.ts'
import { AN_INSTALLER, INSTALLER, INSTALLERS, drawn, press, snapshot, styleOf } from './view.ts'

// Download Orivon on a computer: the newest installer downloads in this tab, with no Referer, and the visitor stays on the page, which
// says what comes next. The test answers the installers' folder itself, so nothing leaves the machine. The hint under a state's line
// ("Nothing happened?") stands right above the control it is about.

const ADDRESS = 'data-address="mysite.eth"'
const STATE = 'orivon-gate main[data-state="%s"]'
const WIDE = { viewport: { width: 1280, height: 800 } }
const SIZES = [WIDE, { viewport: { width: 390, height: 844 } }]
/** A Mac whose browser says, when asked, that its processor is an Intel one. */
const INTEL_MAC = 'for (const [name, value] of [["platform", "MacIntel"], ["userAgent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36"], ["userAgentData", { mobile: false, platform: "macOS", getHighEntropyValues: () => Promise.resolve({ architecture: "x86" }) }]]) Object.defineProperty(Navigator.prototype, name, { configurable: true, get: () => value })'

/** The room between the state's line and the hint, and between the hint and the first control, on the page. */
async function gaps (page: Page): Promise<{ lineToHint: number, hintToControl: number }> {
  return page.evaluate(() => {
    const root = document.querySelector('orivon-gate')?.shadowRoot
    const box = (css: string): DOMRect => (root?.querySelector(css) as Element).getBoundingClientRect()
    return { lineToHint: box('main .hint').top - box('main .line').bottom, hintToControl: box('main .actions > *').top - box('main .hint').bottom }
  })
}

inBrowsers('Download Orivon', (run, engine) => {
  it('starts the newest installer in this tab with no Referer, and the page stays and says to press Open in Orivon once it is installed', async () => {
    for (const context of SIZES) {
      await run({ site: { attributes: ADDRESS }, context, fulfil: { [INSTALLERS]: AN_INSTALLER } }, async (visit) => {
        await visit.open()
        await drawn(visit.page)
        await press(visit.page, 'open')
        // What the browser does when Orivon takes over: the page loses the focus.
        await visit.page.evaluate(() => { window.dispatchEvent(new Event('blur')) })
        await visit.page.locator(STATE.replace('%s', 'opened')).waitFor({ timeout: 15000 })
        const opened = await snapshot(visit.page)
        expect([opened.line, opened.hint]).toEqual(['Orivon is opening mysite.eth. You can close this tab.', 'Nothing happened?'])
        expect(opened.controls.map((control) => control.id)).toEqual(['download', 'again', 'continue'])
        expect(opened.controls[0]?.href).toMatch(INSTALLER)
        const room = await gaps(visit.page)
        fact(engine, `room around the hint at ${String(context.viewport.width)} px`, room)
        expect(room.lineToHint).toBeCloseTo(18, 0)
        expect(room.hintToControl).toBeCloseTo(8, 0)
        expect(await styleOf(visit.page, 'main .hint', ['font-size', 'font-weight', 'color'])).toEqual({ 'font-size': '15px', 'font-weight': '600', color: 'rgb(219, 222, 225)' })
        await shot(visit, 'page-opened')

        const download = visit.page.waitForEvent('download', { timeout: 20000 })
        await press(visit.page, 'download')
        expect((await download).url()).toMatch(INSTALLER)
        await visit.page.locator(STATE.replace('%s', 'downloading')).waitFor({ timeout: 15000 })
        const seen = await snapshot(visit.page)
        expect([seen.line, seen.hint]).toEqual(['Your download has started. Once Orivon is installed, press Open in Orivon.', ''])
        expect(seen.controls.map((control) => [control.id, control.text, control.className])).toEqual([['open', 'Open in Orivon', 'primary'], ['continue', 'Continue', 'secondary']])
        expect(seen.controls[0]?.href).toBe('orivon:open?u=mysite.eth')
        expect(visit.page.url(), 'the page the visitor was on').toBe(visit.site.url)
        expect(visit.answered.map((one) => one.url)).toEqual([(await download).url()])
        expect(visit.answered[0]?.headers['referer'], 'the Referer of the installer request').toBeUndefined()
        expect(visit.errors).toEqual([])
        await shot(visit, 'page-downloading')
      })
    }
  })

  it('starts it where there is no address to hand over, and says to open the address in Orivon, with Copy this address and Continue', async () => {
    await run({ site: {}, context: WIDE, fulfil: { [INSTALLERS]: AN_INSTALLER } }, async (visit) => {
      await visit.open()
      const first = await drawn(visit.page)
      expect(first.controls[0]).toMatchObject({ id: 'download', tag: 'a', rel: 'noreferrer', referrerpolicy: 'no-referrer' })
      expect(first.controls[0]?.href).toMatch(INSTALLER)
      const download = visit.page.waitForEvent('download', { timeout: 20000 })
      await press(visit.page, 'download')
      await download
      await visit.page.locator(STATE.replace('%s', 'downloading')).waitFor({ timeout: 15000 })
      const seen = await snapshot(visit.page)
      expect(seen.line).toBe("Your download has started. Once Orivon is installed, open this page's address in it.")
      expect(seen.controls.map((control) => control.id)).toEqual(['copy', 'continue'])
      expect(visit.page.url()).toBe(visit.site.url)
      await shot(visit, 'page-downloading-no-address')
    })
  })

  it('starts the Intel installer on a Mac whose browser says, when asked, that it is an Intel one', async () => {
    await run({ site: {}, context: WIDE, init: [INTEL_MAC], fulfil: { [INSTALLERS]: AN_INSTALLER } }, async (visit) => {
      await visit.open()
      await drawn(visit.page)
      const download = visit.page.waitForEvent('download', { timeout: 20000 })
      await press(visit.page, 'download')
      expect((await download).url()).toBe('https://latest.orivonstack.eth.limo/Orivon-latest-x64.dmg')
    })
  })
})
