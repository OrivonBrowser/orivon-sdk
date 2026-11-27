import { expect, it } from 'vitest'
import { inBrowsers } from './driver.ts'
import type { Page } from './driver.ts'
import { drawn, pause, press, ran, snapshot } from './view.ts'

// The choice a visitor makes ("Continue in this browser", a closed card) is the choice the next load reads, or the page says it was not
// kept and does not reload; a page that nobody can see starts the site by a reload once at most, whatever the storage does; a tablet is
// offered the download as a phone is. Each is the real storage, history and navigation of the engine, with the failure put in by a script
// that runs ahead of the page's own.

const KEY = 'orivon-gate:state:'
const ADDRESS = 'data-address="mysite.eth"'
const HIDDEN = '<style>html { display: none !important }</style>'
/** The tab's session storage answers the choice it held (none, where `older` is left out) and refuses a new one, as a full storage does. */
const full = (older?: string): string => `${older === undefined ? '' : `try { if (sessionStorage.getItem(${JSON.stringify(KEY)}) === null) sessionStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(older)}) } catch (error) { }`} Storage.prototype.setItem = function () { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError') }`
/** The history takes no marker. */
const NO_HISTORY = 'History.prototype.replaceState = function () { throw new DOMException("The operation is insecure.", "SecurityError") }'
/** A storage that takes a write and answers it, and is gone when the document is loaded again: it lives in the scope of the script that runs ahead of each document. */
const FORGETS = '{ const held = new Map(); Storage.prototype.getItem = function (key) { return held.has(key) ? held.get(key) : null }; Storage.prototype.setItem = function (key, value) { held.set(key, String(value)) } }'
/** What a browser of this device reports of itself. */
const device = (agent: string, touch: number): string => `Object.defineProperty(Navigator.prototype, 'userAgent', { get: () => ${JSON.stringify(agent)}, configurable: true }); Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => ${String(touch)}, configurable: true })`
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'

/** How many times the site's first page was asked for: the document and each reload of it. */
const loads = (site: { requests: Array<{ path: string }> }): number => site.requests.filter((request) => request.path === '/').length

/** The gate's page or card is in its shadow root: the point at which it looks at itself and may start the site. */
async function placed (page: Page): Promise<void> {
  await page.waitForFunction(() => document.querySelector('orivon-gate')?.shadowRoot?.querySelector('main, aside') != null, null, { polling: 50, timeout: 15000 })
}

inBrowsers('a choice that holds', (run) => {
  it('is the card on the next load after Continue, where the storage is full and holds an older choice', async () => {
    await run({ site: { attributes: ADDRESS }, init: [full('closed')] }, async (visit) => {
      await visit.open()
      await drawn(visit.page)
      await press(visit.page, 'continue')
      expect((await drawn(visit.page, 'card')).mode).toBe('card')
      await visit.page.waitForFunction(() => (window as unknown as { __siteRan?: string[] }).__siteRan !== undefined)
      expect(loads(visit.site)).toBe(2)
      expect(await visit.page.evaluate(() => history.state)).toEqual({ [KEY]: 'continue' })
      expect(await visit.page.evaluate((key: string) => sessionStorage.getItem(key), KEY)).toBe('closed')
    })
  })

  it('is the card on the next load after Continue, where the storage is full and holds nothing', async () => {
    await run({ site: { attributes: ADDRESS }, init: [full()] }, async (visit) => {
      await visit.open()
      await drawn(visit.page)
      await press(visit.page, 'continue')
      expect((await drawn(visit.page, 'card')).mode).toBe('card')
      expect(loads(visit.site)).toBe(2)
    })
  })

  it('is said not to be kept where the storage is full and the history takes no marker: the page stays, says so, and does not reload', async () => {
    await run({ site: { attributes: ADDRESS }, init: [full('closed'), NO_HISTORY] }, async (visit) => {
      await visit.open()
      await drawn(visit.page)
      await press(visit.page, 'continue')
      await visit.page.locator('orivon-gate .hint', { hasText: 'will not remember' }).waitFor({ timeout: 10000 })
      await pause(1000)
      expect(loads(visit.site)).toBe(1)
      expect(await ran(visit.page)).toBeUndefined()
      expect((await snapshot(visit.page)).mode).toBe('page')
    })
  })

  it('keeps a card closed on the next load, where the storage is full and holds the choice it was in', async () => {
    await run({ site: { attributes: `data-mode="card" ${ADDRESS}` }, init: [full('continue')] }, async (visit) => {
      await visit.open()
      await drawn(visit.page, 'card')
      await press(visit.page, 'close')
      expect((await snapshot(visit.page)).present).toBe(false)
      await visit.page.reload({ waitUntil: 'load' })
      expect((await snapshot(visit.page)).present).toBe(false)
      expect(await visit.page.evaluate(() => history.state)).toEqual({ [KEY]: 'closed' })
    })
  })

  it('starts the site by one reload when nobody can see the page, where the storage is full and holds an older choice', async () => {
    await run({ site: { attributes: ADDRESS, before: HIDDEN }, init: [full('closed')] }, async (visit) => {
      await visit.open()
      await visit.page.waitForFunction(() => (window as unknown as { __siteRan?: string[] }).__siteRan !== undefined, null, { timeout: 15000 })
      await pause(1000)
      expect(loads(visit.site)).toBe(2)
    })
  })

  it('does not reload a page nobody can see where nothing can keep the choice: it stays blank, and does not loop', async () => {
    await run({ site: { attributes: ADDRESS, before: HIDDEN }, init: [full('closed'), NO_HISTORY] }, async (visit) => {
      await visit.open()
      await placed(visit.page)
      await pause(1000)
      expect(loads(visit.site)).toBe(1)
      expect(await ran(visit.page)).toBeUndefined()
    })
  })

  it('reloads a page nobody can see once at most where the storage takes the choice and forgets it: the load that follows a reload does not reload', async () => {
    await run({ site: { attributes: ADDRESS, before: HIDDEN }, init: [FORGETS] }, async (visit) => {
      await visit.open()
      await visit.page.waitForFunction(() => (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'reload' && document.querySelector('orivon-gate')?.shadowRoot?.querySelector('main') != null, null, { polling: 50, timeout: 15000 })
      await pause(1000)
      expect(loads(visit.site)).toBe(2)
      expect(await ran(visit.page)).toBeUndefined()
    })
  })

  it.each([
    ['an Android tablet in Chrome', device('Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36', 5), 'download'],
    ['an Android tablet in Firefox', device('Mozilla/5.0 (Android 14; Tablet; rv:150.0) Gecko/150.0 Firefox/150.0', 5), 'download'],
    ['an iPad that names itself a Mac and has touch points', device(MAC, 5), 'download'],
    ['a Mac, which has none', device(MAC, 0), 'open'],
    ['a Windows computer with a touch screen', device('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36', 10), 'open'],
    ['a Linux computer with a touch screen', device('Mozilla/5.0 (X11; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0', 10), 'open']
  ])('is offered the first control it should be, as a phone or as a computer is: %s', async (_name, script, first) => {
    await run({ site: { attributes: ADDRESS }, init: [script] }, async (visit) => {
      await visit.open()
      const idle = await drawn(visit.page)
      expect(idle.controls[0]?.id).toBe(first)
      expect(idle.controls.some((control) => (control.href ?? '').startsWith('orivon:'))).toBe(first === 'open')
    })
  })
})
