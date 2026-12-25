import { expect, it } from 'vitest'
import { fact, family, inBrowsers, shot } from './driver.ts'
import { RECORD_LINES, SYSTEMLESS, clicks, drawn, pause, press, ran, seen, snapshot, styleOf } from './view.ts'

// What a visitor does: Open in Orivon with nothing to handle the link, Download Orivon, Continue and the card, a browser that will not
// remember, and a stylesheet that is slow. Each test runs the served files as they are.

const ADDRESS = 'data-address="mysite.eth"'
const CARD = `data-mode="card" ${ADDRESS}`
const DOWNLOAD = 'https://latest.orivonstack.com/**'
const LINK = 'orivon:open?u='
const COUNT_UNLOAD = 'if (window.__unloads === undefined) { window.__unloads = 0; window.addEventListener("beforeunload", () => { window.__unloads += 1 }) }'
const NO_STORAGE = 'Object.defineProperty(window, "sessionStorage", { configurable: true, get () { throw new DOMException("The operation is insecure.", "SecurityError") } })'
const STATE = 'orivon-gate [data-state="%s"]'
const SHEET = '/orivon/gate/gate.css'

inBrowsers('what a visitor does', (run, engine) => {
  it('leaves the page in place when nothing handles the link: opening, then "Did Orivon open?" after the wait, and Try again works twice', async () => {
    await run({ site: { attributes: ADDRESS }, init: [COUNT_UNLOAD, RECORD_LINES] }, async (visit) => {
      await visit.open()
      const idle = await drawn(visit.page)
      expect(idle.controls[0]).toMatchObject({ id: 'open', tag: 'a', href: `${LINK}mysite.eth`, text: 'Open in Orivon' })
      // A mark on this very document: a document the engine put in its place would not have it.
      await visit.page.evaluate(() => { (window as unknown as { __mine: number }).__mine = 41 })
      await press(visit.page, 'open')
      await visit.page.locator(STATE.replace('%s', 'unsure')).waitFor({ timeout: 20000 })
      await shot(visit, 'page-unsure')
      const first = await seen(visit.page)
      expect(first.map((one) => one.line)).toEqual([idle.line, 'Opening Orivon\u2026', 'Did Orivon open?'])
      expect(first[1]?.controls).toEqual(['open!', 'continue'])
      expect(first[2]?.controls).toEqual(['download', 'again', 'continue'])
      // From the press itself, not from the first moment the recorder saw the new line: on a busy machine the recorder is the later of the two.
      const waited = (first[2]?.at ?? 0) - ((await clicks(visit.page))[0] ?? 0)
      expect(waited, 'the wait before the page asks').toBeGreaterThanOrEqual(2450)
      fact(engine, 'open-to-unsure-ms', waited)
      expect((await snapshot(visit.page)).controls[1]).toMatchObject({ tag: 'a', href: `${LINK}mysite.eth`, text: 'Try again' })
      for (let round = 0; round < 2; round += 1) {
        await press(visit.page, 'again')
        await visit.page.waitForFunction((count: number) => (window as unknown as { __seen: unknown[] }).__seen.length >= count, 3 + (round + 1) * 2, { timeout: 30000 })
      }
      const all = await seen(visit.page)
      expect(all.map((one) => one.line)).toEqual([idle.line, ...Array.from({ length: 3 }, () => ['Opening Orivon\u2026', 'Did Orivon open?']).flat()])
      // The page never left, whatever the engine did with the link; a beforeunload the engine fired did not count as a sign that Orivon opened.
      fact(engine, 'beforeunload-events-after-3-presses', await visit.page.evaluate(() => (window as unknown as { __unloads: number }).__unloads))
      expect(await visit.page.evaluate(() => (window as unknown as { __mine: number }).__mine), 'the document the visitor started on').toBe(41)
      expect(visit.page.url()).toBe(visit.site.url)
      expect((await snapshot(visit.page)).state).toBe('unsure')
      expect(visit.dialogs).toEqual([])
      expect(visit.errors).toEqual([])
    })
  })

  it('goes, on a system it has no installer for, to the download address with the name and the path of the link, and no Referer, for a plain address and for one with a path, a query and a fragment', async () => {
    // The path the visitor is on, the target the link carries, and the target the download address carries: a query with an escaped slash costs the link its query and fragment, any other keeps them.
    for (const [path, linked, downloaded] of [
      ['', 'mysite.eth', 'mysite.eth'],
      ['docs/a%20b?x=1&y=%C3%A9&next=%2Fhome#top', 'mysite.eth/docs/a%20b', 'mysite.eth/docs/a%20b'],
      ['docs/a%20b?x=1&token=T#key=SECRET', 'mysite.eth/docs/a%20b?x=1&token=T#key=SECRET', 'mysite.eth/docs/a%20b']
    ] as const) {
      await run({ site: { attributes: ADDRESS }, init: [SYSTEMLESS], fulfil: { [DOWNLOAD]: { body: '<!doctype html><title>Download</title>' } } }, async (visit) => {
        await visit.open(path)
        await drawn(visit.page)
        const link = (await snapshot(visit.page)).controls[0]?.href as string
        expect(link).toBe(`${LINK}${encodeURIComponent(linked)}`)
        await press(visit.page, 'open')
        await visit.page.locator(STATE.replace('%s', 'unsure')).waitFor({ timeout: 15000 })
        const download = (await snapshot(visit.page)).controls[0]
        expect(download).toMatchObject({ id: 'download', tag: 'a', rel: 'noreferrer', referrerpolicy: 'no-referrer' })
        await press(visit.page, 'download')
        await visit.page.waitForURL('https://latest.orivonstack.com/**', { timeout: 15000 })
        expect(visit.page.url()).toBe(`https://latest.orivonstack.com/#open=${encodeURIComponent(downloaded)}`)
        expect(visit.answered).toHaveLength(1)
        expect(visit.answered[0]?.headers['referer'], 'the Referer of the download request').toBeUndefined()
        expect(visit.answered[0]?.url).toBe('https://latest.orivonstack.com/')
      })
    }
  })

  it('starts the site after Continue with the card unfolded and not focused, folds to the chip and back, and offers no close', async () => {
    await run({ site: { attributes: ADDRESS } }, async (visit) => {
      await visit.open()
      await drawn(visit.page)
      expect(await ran(visit.page)).toBeUndefined()
      await press(visit.page, 'continue')
      const card = await drawn(visit.page, 'card')
      await visit.page.waitForFunction(() => (window as unknown as { __siteRan?: string[] }).__siteRan !== undefined)
      expect(await ran(visit.page)).toEqual(['external'])
      expect(card).toMatchObject({ mode: 'card', fold: 'open', state: 'idle', focus: null })
      expect(card.documentFocus).not.toBe('orivon-gate')
      expect(card.line, 'the card names the site by the title of its page').toBe('The Marker Site works best in Orivon.')
      expect(card.controls.map((control) => control.id)).toEqual(['open'])
      expect(card.tools.map((tool) => tool.name).sort()).toEqual(['chip', 'fold'])
      expect(await visit.page.locator('orivon-gate .close').count()).toBe(0)
      await press(visit.page, 'fold')
      expect(await snapshot(visit.page)).toMatchObject({ fold: 'folded', focus: 'chip' })
      expect((await snapshot(visit.page)).tools.find((tool) => tool.name === 'chip')?.hidden).toBe(false)
      await press(visit.page, 'chip')
      expect(await snapshot(visit.page)).toMatchObject({ fold: 'open', focus: 'fold' })
      await visit.page.reload({ waitUntil: 'domcontentloaded' })
      expect(await drawn(visit.page, 'card')).toMatchObject({ mode: 'card', fold: 'open' })
      expect(await ran(visit.page)).toEqual(['external'])
    })
  })

  it('runs the site at once in card mode, closes the card for the tab, keeps it closed on a reload and brings it back in a new tab', async () => {
    await run({ site: { attributes: CARD } }, async (visit) => {
      await visit.open()
      const card = await drawn(visit.page, 'card')
      expect(await ran(visit.page)).toEqual(['external'])
      expect(card.tools.map((tool) => tool.name).sort()).toEqual(['chip', 'close', 'fold'])
      await press(visit.page, 'close')
      expect((await snapshot(visit.page)).present).toBe(false)
      await visit.page.reload({ waitUntil: 'load' })
      // The thing under test: the card stays away. Nothing is expected to happen, so a longer wait on a slow machine cannot fail it.
      await pause(500)
      expect(await ran(visit.page)).toEqual(['external'])
      expect((await snapshot(visit.page)).present).toBe(false)
      const tab = await visit.context.newPage()
      await tab.goto(visit.site.url, { waitUntil: 'domcontentloaded' })
      expect((await drawn(tab, 'card')).mode).toBe('card')
    })
  })

  it('goes on through the history marker where session storage is refused, and keeps what the site put in history.state', async () => {
    await run({ site: { attributes: ADDRESS }, init: [NO_STORAGE] }, async (visit) => {
      await visit.open()
      await drawn(visit.page)
      expect(await visit.page.evaluate(() => { try { return typeof window.sessionStorage } catch (error) { return 'refused' } })).toBe('refused')
      await visit.page.evaluate(() => { history.replaceState({ site: 'mine', n: 7 }, '') })
      await press(visit.page, 'continue')
      expect((await drawn(visit.page, 'card')).mode).toBe('card')
      await visit.page.waitForFunction(() => (window as unknown as { __siteRan?: string[] }).__siteRan !== undefined)
      expect(await visit.page.evaluate(() => history.state)).toEqual({ site: 'mine', n: 7, 'orivon-gate:state:': 'continue' })
    })
  })

  it('says it cannot remember where nothing can, and does not reload in a loop', async () => {
    const refuse = `${NO_STORAGE}; History.prototype.replaceState = function () { throw new DOMException("The operation is insecure.", "SecurityError") }`
    await run({ site: { attributes: ADDRESS }, init: [refuse] }, async (visit) => {
      await visit.open()
      await drawn(visit.page)
      await press(visit.page, 'continue')
      await visit.page.locator('orivon-gate .hint', { hasText: 'will not remember' }).waitFor({ timeout: 10000 })
      // The thing under test: no reload follows. Nothing is expected to happen for this long.
      await pause(1500)
      expect(await ran(visit.page)).toBeUndefined()
      expect((await snapshot(visit.page)).mode).toBe('page')
    })
  })

  it('finds its files beside itself on a path gateway, hands over the address the visitor is on, and remembers Continue for that site only', async () => {
    const cid = 'bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi'
    await run({ site: { prefix: `/ipfs/${cid}`, attributes: ADDRESS } }, async (visit) => {
      await visit.open('docs/a?x=1#top')
      const idle = await drawn(visit.page)
      expect(idle.controls[0]).toMatchObject({ id: 'open', href: `${LINK}ipfs%3A%2F%2F${cid}%2Fdocs%2Fa%3Fx%3D1%23top` })
      await press(visit.page, 'continue')
      await drawn(visit.page, 'card')
      expect(await visit.page.evaluate(() => Object.keys(sessionStorage))).toEqual([`orivon-gate:state:/ipfs/${cid}`])
      expect(await ran(visit.page)).toEqual(['external'])
    })
  })

  it('reads an escape of a plain character in the name on a path gateway as that character: the same link, and the same site remembered', async () => {
    const cid = 'bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi'
    await run({ site: { prefix: `/ipfs/${cid.slice(0, 3)}%79${cid.slice(4)}`, attributes: ADDRESS } }, async (visit) => {
      await visit.open('docs/a?x=1#top')
      const idle = await drawn(visit.page)
      expect(idle.controls[0]).toMatchObject({ id: 'open', href: `${LINK}ipfs%3A%2F%2F${cid}%2Fdocs%2Fa%3Fx%3D1%23top` })
      await press(visit.page, 'continue')
      await drawn(visit.page, 'card')
      expect(await visit.page.evaluate(() => Object.keys(sessionStorage))).toEqual([`orivon-gate:state:/ipfs/${cid}`])
      expect(await ran(visit.page)).toEqual(['external'])
    })
  })

  it('shows a held page once 3 s pass without its stylesheet, unstyled but usable, and styles it when it arrives', async () => {
    // The stylesheet stays on its way until the test lets it go: the page comes after the gate's own wait, however long the machine takes to get there.
    await run({ site: { attributes: ADDRESS, delays: { [SHEET]: 'held' } } }, async (visit) => {
      const started = Date.now()
      await visit.open('', 'commit')
      await visit.page.locator('orivon-gate main h1').waitFor({ state: 'visible', timeout: 20000 })
      expect(visit.site.sent[SHEET], 'the page came before the stylesheet').toBeUndefined()
      // The thing under test: the gate waits about 3 s for its stylesheet. A slow machine only makes the wait longer.
      expect(Date.now() - started, 'and not before the wait ended').toBeGreaterThanOrEqual(2700)
      expect((await styleOf(visit.page, ':host', ['position']))['position'], 'the host has no styles yet').toBe('static')
      const bare = await snapshot(visit.page)
      expect(bare.controls.map((control) => control.id)).toEqual(['open', 'continue'])
      expect(bare.focus).toBe('heading')
      // Firefox and WebKit hold a picture back until every stylesheet of the page has arrived, so with the stylesheet held theirs would
      // never come: the failed-stylesheet test below takes their picture of the unstyled page. The fact says how long a picture took
      // and whether the page was still unstyled after it.
      if (family(engine) === 'chromium') {
        const shooting = Date.now()
        await shot(visit, 'page-slow-sheet-bare')
        fact(engine, 'slow-sheet: a picture of the unstyled page: took ms, and the page was still unstyled after', [Date.now() - shooting, (await styleOf(visit.page, ':host', ['position']))['position'] === 'static'])
      }
      visit.site.release(SHEET)
      await visit.page.waitForFunction(() => getComputedStyle(document.querySelector('orivon-gate') as Element).position === 'fixed', null, { timeout: 20000 })
      expect((await styleOf(visit.page, 'main', ['background-color']))['background-color']).toBe('rgb(43, 45, 49)')
      await shot(visit, 'page-slow-sheet-styled')
    })
  })

  it('shows a held page unstyled but usable at once when its stylesheet fails, and lets the visitor go on', async () => {
    await run({ site: { attributes: ADDRESS }, fulfil: { [`**${SHEET}`]: { status: 404, body: '', headers: { 'content-type': 'text/css' } } } }, async (visit) => {
      await visit.open()
      const bare = await drawn(visit.page)
      expect((await styleOf(visit.page, ':host', ['position']))['position'], 'the host has no styles').toBe('static')
      expect(bare.controls.map((control) => control.id)).toEqual(['open', 'continue'])
      expect(bare.focus).toBe('heading')
      await shot(visit, 'page-sheet-failed')
      await press(visit.page, 'continue')
      await visit.page.waitForFunction(() => (window as unknown as { __siteRan?: string[] }).__siteRan !== undefined, null, { timeout: 20000 })
      expect(await ran(visit.page)).toEqual(['external'])
      expect(visit.errors).toEqual([])
    })
  })

  it('lets a visitor go on while the stylesheet is still on its way', async () => {
    await run({ site: { attributes: ADDRESS, delays: { [SHEET]: 'held' } } }, async (visit) => {
      await visit.open('', 'commit')
      await visit.page.locator('orivon-gate main h1').waitFor({ state: 'visible', timeout: 20000 })
      expect(visit.site.sent[SHEET], 'the page came before the stylesheet').toBeUndefined()
      await press(visit.page, 'continue')
      await visit.page.waitForFunction(() => (window as unknown as { __siteRan?: string[] }).__siteRan !== undefined, null, { timeout: 20000, polling: 100 })
      expect(await ran(visit.page)).toEqual(['external'])
    })
  })

  it('makes a card wait for its stylesheet, while the site runs', async () => {
    await run({ site: { attributes: CARD, delays: { [SHEET]: 'held' } } }, async (visit) => {
      await visit.open('', 'commit')
      // The stylesheet is held, so the engine may run no animation frame: the wait polls on a timer.
      await visit.page.waitForFunction(() => (window as unknown as { __siteRan?: string[] }).__siteRan !== undefined, null, { timeout: 20000, polling: 100 })
      // The thing under test: nothing is drawn for longer than a page waits (3 s). The stylesheet is held, so no machine can end the wait for it.
      await pause(4500)
      expect(visit.site.sent[SHEET], 'the stylesheet had not been sent').toBeUndefined()
      expect(await visit.page.locator('orivon-gate aside').count(), 'the card before its stylesheet').toBe(0)
      visit.site.release(SHEET)
      expect((await drawn(visit.page, 'card', 20000)).mode).toBe('card')
    })
  })
})
