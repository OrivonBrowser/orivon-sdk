import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { driver, fact, family, inBrowsers } from './driver.ts'
import type { Page } from './driver.ts'
import { serveSite } from './site.ts'
import { drawn, pause, press, ran, snapshot, spread } from './view.ts'
import type { Snapshot } from './view.ts'

// The gate never claims a hold it does not have and never leaves a blank page: a tag the parser did not write holds nothing, a page the
// visitor cannot see lets the site start, the card survives a page that renders the whole document, and the small things a built site
// keeps for years (a link made when it is pressed, a file loaded twice, source never shown raw, a site's `<base target>`).

const ADDRESS = 'data-address="mysite.eth"'
const CARD = `data-mode="card" ${ADDRESS}`
const DOWNLOAD = 'https://latest.orivonstack.com/**'
const NEVER = (name: string): string => `(window.__siteRan = window.__siteRan || []).push(${JSON.stringify(name)})\n`
const SHEET = '/orivon/gate/gate.css'
const KEY = 'orivon-gate:state:'
/** A parser-blocking script of the site that takes 2.5 s: a document still being read when an `async` gate runs. */
const SLOW = { files: { '/slow.js': NEVER('slow') }, delays: { '/slow.js': 2500 } }
const HEAD_SLOW = '<script src="/site.js"></script>\n<script src="/slow.js"></script>'
const VIOLATIONS = 'window.__violations = []; document.addEventListener("securitypolicyviolation", (event) => window.__violations.push(event.violatedDirective + " " + event.blockedURI))'

/** What the gate drew first, page or card, once it has: waits for it and reads it. */
async function firstDrawn (page: Page, timeout = 12000): Promise<Snapshot> {
  await page.locator('orivon-gate main, orivon-gate aside').first().waitFor({ state: 'visible', timeout })
  return snapshot(page)
}

const children = (page: Page): Promise<string[]> => page.evaluate(() => [...document.documentElement.children].map((node) => node.localName))
const count = (page: Page): Promise<number> => page.evaluate(() => document.querySelectorAll('orivon-gate').length)

/** The visitor sees nothing the gate drew, yet the site has not started: what a blank page is. */
async function siteStarted (page: Page, timeout = 12000): Promise<boolean> {
  return page.waitForFunction(() => (window as unknown as { __siteRan?: string[] }).__siteRan !== undefined, null, { timeout }).then(() => true, () => false)
}

inBrowsers('a hold told true', (run, engine) => {
  // ---- A script the parser did not write holds nothing ----

  it('holds nothing for an async gate tag that runs while the document is still being read: the site runs, the card shows, no page', async () => {
    await run({ site: { attributes: `async ${ADDRESS}`, head: HEAD_SLOW, ...SLOW } }, async (visit) => {
      await visit.open('', 'commit')
      const seen = await firstDrawn(visit.page)
      fact(engine, 'async tag: what the gate drew, and whether the site ran', [seen.mode, (await ran(visit.page)) !== undefined])
      expect(seen.mode).toBe('card')
      expect(await visit.page.locator('orivon-gate main').count()).toBe(0)
      expect(await visit.page.evaluate(() => document.querySelector('plaintext') !== null)).toBe(false)
      expect(await ran(visit.page)).toContain('external')
      expect(seen.controls.map((control) => control.id)).toEqual(['open'])
      expect(visit.errors).toEqual([])
    })
  })

  it('holds nothing for a gate tag another script inserted, and a module tag does nothing at all', async () => {
    const loader = [
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>The Marker Site</title>',
      '<meta name="viewport" content="width=device-width, initial-scale=1">',
      '<script src="/orivon/gate/core.js"></script>',
      `<script>var tag = document.createElement('script'); tag.src = '/orivon/gate/gate.js'; tag.setAttribute('data-address', 'mysite.eth'); document.head.appendChild(tag)</script>`,
      HEAD_SLOW, '</head><body><h1>The Marker Site</h1><p>Real content</p></body></html>'
    ].join('\n')
    await run({ site: { html: loader, ...SLOW } }, async (visit) => {
      await visit.open('', 'commit')
      const seen = await firstDrawn(visit.page)
      fact(engine, 'inserted tag: what the gate drew, and whether the site ran', [seen.mode, (await ran(visit.page)) !== undefined])
      expect(seen.mode).toBe('card')
      expect(await visit.page.locator('orivon-gate main').count()).toBe(0)
      expect(await ran(visit.page)).toContain('external')
    })
    const moduleHtml = loader.replace(/<script>var tag[^]*?<\/script>/, '<script type="module" src="/orivon/gate/gate.js" data-address="mysite.eth"></script>')
    await run({ site: { html: moduleHtml, ...SLOW } }, async (visit) => {
      await visit.open()
      await visit.page.waitForLoadState('load')
      await pause(900)
      fact(engine, 'module tag: gate objects, site ran', [await count(visit.page), (await ran(visit.page)) !== undefined])
      expect(await visit.page.locator('orivon-gate main').count()).toBe(0)
      expect(await ran(visit.page)).toContain('external')
    })
  })

  it('shows the card of a gate tag that ran after the document was read (a deferred one), where it can hold nothing', async () => {
    await run({ site: { attributes: `defer ${ADDRESS}` } }, async (visit) => {
      await visit.open()
      const seen = await firstDrawn(visit.page)
      fact(engine, 'deferred tag: what the gate drew', seen.mode)
      expect(seen.mode).toBe('card')
      expect(await ran(visit.page)).toEqual(['external'])
    })
  })

  // ---- A hidden visitor page lets the site start ----

  it.each([['display', 'html { display: none !important }'], ['opacity', 'html { opacity: 0 !important }']])('starts the site when a style ahead of the gate leaves no %s on the page, once, with no reload loop', async (_name, rule) => {
    await run({ site: { attributes: ADDRESS, before: `<style>${rule}</style>` } }, async (visit) => {
      await visit.open()
      const started = await siteStarted(visit.page, 10000)
      fact(engine, `hidden by ${_name}: the site started by itself`, started)
      expect(started).toBe(true)
      expect(await visit.page.evaluate((key: string) => sessionStorage.getItem(key), KEY)).toBe('continue')
      await pause(900)
      expect(visit.site.requests.filter((request) => request.path === '/').length, 'one load and one reload').toBe(2)
      expect(await ran(visit.page)).toEqual(['external'])
      expect((await snapshot(visit.page)).mode).toBe('card')
    })
  })

  it('starts the site when the page is hidden after it was drawn, and the site then shows with its card', async () => {
    await run({ site: { attributes: ADDRESS } }, async (visit) => {
      await visit.open()
      await drawn(visit.page)
      expect(await ran(visit.page)).toBeUndefined()
      await visit.page.addStyleTag({ content: 'html { display: none !important }' })
      const started = await siteStarted(visit.page, 10000)
      fact(engine, 'hidden after it was drawn: the site started by itself', started)
      expect(started).toBe(true)
      expect((await drawn(visit.page, 'card')).mode).toBe('card')
      expect(await ran(visit.page)).toEqual(['external'])
    })
  })

  it('starts the site when something takes the gate out of the document', async () => {
    await run({ site: { attributes: ADDRESS } }, async (visit) => {
      await visit.open()
      await drawn(visit.page)
      await visit.page.evaluate(() => { document.querySelector('orivon-gate')?.remove() })
      const started = await siteStarted(visit.page, 10000)
      fact(engine, 'taken out of the document: the site started by itself', started)
      expect(started).toBe(true)
      expect((await drawn(visit.page, 'card')).mode).toBe('card')
    })
  })

  it('does not start the site for a page that is shown, however hostile the style it meets (the host keeps what it says)', async () => {
    await run({ site: { attributes: ADDRESS, before: '<style>orivon-gate { display: none !important; visibility: hidden !important; opacity: 0 !important }</style>' } }, async (visit) => {
      await visit.open()
      await drawn(visit.page)
      await pause(2500)
      expect(await ran(visit.page)).toBeUndefined()
      expect(visit.site.requests.filter((request) => request.path === '/').length).toBe(1)
    })
  })

  it('starts the site where a style of the visitor\'s own, which outranks every style of a page, hides the gate (where the engine takes one from its profile)', async () => {
    if (engine !== 'firefox') return
    const pw = await driver()
    const profile = mkdtempSync(join(tmpdir(), 'gate-profile-'))
    mkdirSync(join(profile, 'chrome'))
    writeFileSync(join(profile, 'chrome', 'userContent.css'), 'orivon-gate, #probe { display: none !important; }\n')
    const site = await serveSite({ attributes: ADDRESS, body: '<h1 id="probe">probe</h1>' })
    const context = await pw.firefox.launchPersistentContext(profile, { headless: true, firefoxUserPrefs: { 'toolkit.legacyUserProfileCustomizations.stylesheets': true } })
    try {
      const page = await context.newPage()
      await page.setContent('<h1 id="probe">probe</h1>')
      const takes = await page.evaluate(() => getComputedStyle(document.getElementById('probe') as Element).display === 'none')
      fact(engine, 'a style from the profile applies to a page here', takes)
      if (!takes) return
      await page.goto(site.url, { waitUntil: 'commit' })
      const applied = await page.waitForFunction(() => (window as unknown as { __siteRan?: string[] }).__siteRan !== undefined, null, { timeout: 12000 }).then(() => true, () => false)
      const user = await page.evaluate(() => ({ probe: document.getElementById('probe') === null ? 'absent' : getComputedStyle(document.getElementById('probe') as Element).display, gate: document.querySelector('orivon-gate') === null ? 'none' : getComputedStyle(document.querySelector('orivon-gate') as Element).display }))
      fact(engine, 'a user style hides the gate: the site started by itself, the probe and the gate computed display', [applied, user])
      expect(user.probe, 'the user style applies').toBe('none')
      expect(applied).toBe(true)
      expect(await page.evaluate(() => sessionStorage.getItem('orivon-gate:state:'))).toBe('continue')
      expect(site.requests.filter((request) => request.path === '/').length).toBe(2)
    } finally {
      await context.close().catch(() => undefined)
      await site.close()
      rmSync(profile, { recursive: true, force: true })
    }
  })

  // ---- The card survives a page that renders the whole document ----

  it('stands after <body> once the document is read, not between <head> and <body>', async () => {
    await run({ site: { attributes: CARD } }, async (visit) => {
      await visit.open()
      await drawn(visit.page, 'card')
      await visit.page.waitForLoadState('load')
      const order = await children(visit.page)
      fact(engine, 'children of html in card mode', order)
      expect(order).toEqual(['head', 'body', 'orivon-gate'])
    })
  })

  it('comes back after a page that renders the whole document took it out with the other children of <html>', async () => {
    const render = 'window.addEventListener("load", () => { setTimeout(() => { document.documentElement.replaceChildren(document.head, document.body); window.__rendered = true }, 300) })'
    await run({ site: { attributes: CARD, head: '<script src="/site.js"></script>\n<script src="/render.js"></script>', files: { '/render.js': render } } }, async (visit) => {
      await visit.open()
      await visit.page.waitForFunction(() => (window as unknown as { __rendered?: boolean }).__rendered === true, null, { timeout: 12000 })
      const seen = await firstDrawn(visit.page, 6000).then((one) => one.mode, () => 'gone')
      fact(engine, 'after the children of html were replaced: the gate', [seen, await count(visit.page)])
      expect(seen).toBe('card')
      expect(await count(visit.page)).toBe(1)
      expect(await children(visit.page)).toEqual(['head', 'body', 'orivon-gate'])
    })
  })

  it('comes back in the new <html> of a document that was rendered again', async () => {
    const render = 'window.addEventListener("load", () => { setTimeout(() => { const next = document.createElement("html"); const body = document.createElement("body"); body.textContent = "Rendered again"; next.append(document.createElement("head"), body); document.replaceChild(next, document.documentElement); window.__rendered = true }, 300) })'
    await run({ site: { attributes: CARD, head: '<script src="/site.js"></script>\n<script src="/render.js"></script>', files: { '/render.js': render } } }, async (visit) => {
      await visit.open()
      await visit.page.waitForFunction(() => (window as unknown as { __rendered?: boolean }).__rendered === true, null, { timeout: 12000 })
      const seen = await firstDrawn(visit.page, 6000).then((one) => one.mode, () => 'gone')
      fact(engine, 'after the document element was replaced: the gate', [seen, await count(visit.page)])
      expect(seen).toBe('card')
      expect(await visit.page.evaluate(() => document.body.textContent)).toBe('Rendered again')
      expect(await count(visit.page)).toBe(1)
    })
  })

  it('puts itself back a few times for a page that keeps taking it out, and then leaves it out', async () => {
    const remover = 'window.__appeared = 0; new MutationObserver((records) => { for (const record of records) for (const node of record.addedNodes) if (node.localName === "orivon-gate") { window.__appeared += 1; node.remove() } }).observe(document, { childList: true, subtree: true })'
    await run({ site: { attributes: CARD }, init: [remover] }, async (visit) => {
      await visit.open()
      await visit.page.waitForLoadState('load')
      await pause(900)
      const appeared = await visit.page.evaluate(() => (window as unknown as { __appeared: number }).__appeared)
      fact(engine, 'a page that removes the gate each time: it appeared', appeared)
      expect(appeared).toBeGreaterThan(1)
      expect(appeared).toBeLessThanOrEqual(5)
      expect(await count(visit.page)).toBe(0)
      await pause(1000)
      expect(await visit.page.evaluate(() => (window as unknown as { __appeared: number }).__appeared)).toBe(appeared)
    })
  })

  it('stays out where its own close button took it out', async () => {
    await run({ site: { attributes: CARD } }, async (visit) => {
      await visit.open()
      await drawn(visit.page, 'card')
      await press(visit.page, 'close')
      await pause(800)
      expect(await count(visit.page)).toBe(0)
      expect(await visit.page.evaluate((key: string) => sessionStorage.getItem(key), KEY)).toBe('closed')
    })
  })

  // ---- The small ones ----

  it('makes the link of Open in Orivon from the address the visitor is on when it is pressed, after the site changed it without a load', async () => {
    const record = 'window.addEventListener("click", (event) => { const link = event.composedPath().find((node) => node.localName === "a"); if (link) sessionStorage.setItem("hrefs", JSON.stringify(JSON.parse(sessionStorage.getItem("hrefs") || "[]").concat([[link.getAttribute("href"), event.isTrusted]]))) })'
    await run({ site: { attributes: CARD }, init: [record], fulfil: { [DOWNLOAD]: { body: '<!doctype html><title>Download</title>' } } }, async (visit) => {
      await visit.open()
      await drawn(visit.page, 'card')
      await visit.page.evaluate(() => { history.pushState(null, '', '/docs/a?x=1') })
      await press(visit.page, 'open')
      await visit.page.locator('orivon-gate aside[data-state="unsure"]').waitFor({ timeout: 20000 })
      await visit.page.evaluate(() => { history.pushState(null, '', '/docs/b') })
      await press(visit.page, 'again')
      const clicks = await visit.page.evaluate(() => JSON.parse(sessionStorage.getItem('hrefs') ?? '[]') as Array<[string, boolean]>)
      fact(engine, 'links followed after the address changed, and whether each click was the visitor\'s', clicks)
      const hrefs = clicks.map(([href]) => href).filter((href, at, all) => href !== all[at - 1])
      expect(hrefs).toEqual(['orivon:open?u=mysite.eth%2Fdocs%2Fa%3Fx%3D1', 'orivon:open?u=mysite.eth%2Fdocs%2Fb'])
    })
  })

  it.each([['page', ''], ['card', 'card']])('does nothing the second time a gate file is loaded, in %s mode: one gate, one card or page', async (_name, mode) => {
    const again = `<script src="/orivon/gate/core.js"></script>\n<script src="/orivon/gate/gate.js"${mode === '' ? '' : ' data-mode="card"'} ${ADDRESS}></script>\n<script src="/site.js"></script>`
    await run({ site: { attributes: mode === '' ? ADDRESS : CARD, head: again } }, async (visit) => {
      await visit.open()
      await firstDrawn(visit.page)
      await visit.page.waitForLoadState('load')
      await pause(800)
      fact(engine, `the tag twice, ${_name} mode: gates and cards or pages drawn`, [await count(visit.page), await visit.page.locator('orivon-gate main, orivon-gate aside').count()])
      expect(await count(visit.page)).toBe(1)
      expect(await visit.page.locator('orivon-gate main, orivon-gate aside').count()).toBe(1)
      if (mode !== '') await press(visit.page, 'fold')
    })
  })

  it('shows no source of the site, in any engine, while the document is still being read and the stylesheet is on its way', async () => {
    await run({ site: { attributes: ADDRESS, delays: { [SHEET]: 6000 }, stall: { after: '</body>', ms: 4500 } } }, async (visit) => {
      await visit.open('', 'commit')
      await visit.page.waitForFunction(() => document.querySelector('plaintext') !== null, null, { timeout: 10000 })
      await pause(900)
      const text = await visit.page.evaluate(() => {
        const node = document.querySelector('plaintext')
        if (node === null) return null
        return { held: node.textContent?.includes('<h1>') === true, length: node.textContent?.length ?? 0, head: (node.textContent ?? '').slice(0, 60), rects: node.getClientRects().length, display: getComputedStyle(node).display, visibility: getComputedStyle(node).visibility, page: document.querySelector('orivon-gate')?.shadowRoot?.querySelector('main') !== null }
      })
      fact(engine, 'the held source while the document is read: its text, boxes, display', text)
      const picture = family(engine) === 'chromium' ? await spread(visit.page, await visit.page.screenshot()) : null
      if (picture !== null) fact(engine, 'a picture of the page meanwhile: colours', picture)
      expect(text?.page, 'the page is not drawn yet').toBe(false)
      // Firefox keeps the text of a document it is still reading out of the tree, so there is no source in it to show yet.
      if ((text?.length ?? 0) > 0) expect(text?.held, 'the source of the site is what the parser holds').toBe(true)
      expect(text?.rects).toBe(0)
      if (picture !== null) expect(picture.colours, 'nothing but the window').toBe(1)
    })
  })

  it('opens its links where it is, whatever <base target> the site has', async () => {
    await run({ site: { attributes: ADDRESS, before: '<base target="_blank">' }, fulfil: { [DOWNLOAD]: { body: '<!doctype html><title>Download</title>' } } }, async (visit) => {
      await visit.open()
      await drawn(visit.page)
      await press(visit.page, 'open')
      await visit.page.locator('orivon-gate main[data-state="unsure"]').waitFor({ timeout: 20000 })
      fact(engine, 'pages after Open in Orivon with a base target of _blank', visit.context.pages().length)
      expect(visit.context.pages()).toHaveLength(1)
      await press(visit.page, 'download')
      const left = await visit.page.waitForURL(DOWNLOAD, { timeout: 8000 }).then(() => true, () => false)
      fact(engine, 'Download Orivon with a base target of _blank: left the page, tabs', [left, visit.context.pages().length])
      expect(left).toBe(true)
      expect(visit.context.pages()).toHaveLength(1)
    })
  })

  // ---- What the contract says of a policy and of a reader that runs scripts ----

  it('is refused by a policy that allows scripts by nonce only, as by one that allows hashes only: the site runs, with no gate', async () => {
    const nonce = { 'content-security-policy': "script-src 'nonce-abc123'" }
    await run({ site: { attributes: ADDRESS, headers: nonce, head: '<script nonce="abc123" src="/site.js"></script>' }, init: [VIOLATIONS] }, async (visit) => {
      await visit.open()
      await visit.page.waitForLoadState('load')
      await pause(600)
      const violations = await visit.page.evaluate(() => (window as unknown as { __violations: string[] }).__violations)
      fact(engine, 'a nonce-only policy: violations', violations)
      expect(await ran(visit.page)).toEqual(['external'])
      expect(await count(visit.page)).toBe(0)
      expect(violations.length).toBeGreaterThanOrEqual(2)
    })
  })

  it('reports a violation on each load where a trusted-types list leaves the gate out and nothing requires trusted types, and still holds the site', async () => {
    const policy = { 'content-security-policy': 'trusted-types site-only' }
    await run({ site: { attributes: ADDRESS, headers: policy }, init: [VIOLATIONS] }, async (visit) => {
      await visit.open()
      const first = await drawn(visit.page)
      const violations = await visit.page.evaluate(() => (window as unknown as { __violations: string[] }).__violations)
      fact(engine, 'a trusted-types list without the gate and no requirement: what the gate drew, violations', [first.mode, violations])
      expect(first.mode).toBe('page')
      expect(await ran(visit.page)).toBeUndefined()
      expect(violations.length).toBeGreaterThanOrEqual(1)
    })
  })

  it('shows a reader that runs scripts the visitor page, not the site, in page mode, and the site in card mode', async () => {
    await run({ site: { attributes: ADDRESS } }, async (visit) => {
      await visit.open()
      await drawn(visit.page)
      await visit.page.waitForLoadState('load')
      const read = await visit.page.evaluate(() => ({ body: document.body.textContent ?? '', gate: document.querySelector('orivon-gate')?.shadowRoot?.textContent ?? '' }))
      expect(read.body).not.toContain('Real content')
      expect(read.gate).toContain('You are accessing a Web3site')
    })
    await run({ site: { attributes: CARD } }, async (visit) => {
      await visit.open()
      await drawn(visit.page, 'card')
      expect(await visit.page.evaluate(() => document.body.textContent ?? '')).toContain('Real content')
    })
  })
})
