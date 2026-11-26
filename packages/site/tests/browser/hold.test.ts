import { expect, it } from 'vitest'
import { fact, inBrowsers, shot } from './driver.ts'
import { serveSite } from './site.ts'
import { drawn, pause, press, ran, snapshot } from './view.ts'

// The gate holds the site in each engine, under a strict policy and under Trusted Types, makes no request of its own to another host
// and does nothing in a frame. Each test runs the served files as they are.

const ADDRESS = 'data-address="mysite.eth"'
const EVENTS = 'window.__events = []; document.addEventListener("DOMContentLoaded", () => window.__events.push("DOMContentLoaded")); window.addEventListener("load", () => window.__events.push("load"))'
const VIOLATIONS = 'window.__violations = []; document.addEventListener("securitypolicyviolation", (event) => window.__violations.push(event.violatedDirective + " " + event.blockedURI))'
const NEVER = (name: string): string => `(window.__siteRan = window.__siteRan || []).push(${JSON.stringify(name)})\n`

/** Every way a site starts a script, after the gate's two tags: classic inline and external, deferred, async and both kinds of module. */
const SCRIPTS = [
  '<script src="/site.js"></script>',
  `<script>${NEVER('inline')}</script>`,
  '<script defer src="/deferred.js"></script>',
  '<script async src="/async.js"></script>',
  '<script type="module" src="/module.js"></script>',
  `<script type="module">${NEVER('inline-module')}</script>`,
  '<link rel="modulepreload" href="/module.js">',
  '<link rel="stylesheet" href="/site.css">'
].join('\n')

const FILES = { '/deferred.js': NEVER('deferred'), '/async.js': NEVER('async'), '/module.js': NEVER('module'), '/late.js': NEVER('late') }
const BODY = '<h1>The Marker Site</h1>\n<script src="/late.js"></script>\n<p>Real content</p>'

inBrowsers('the hold', (run, engine) => {
  it('keeps every kind of site script from running, keeps the title and the og: tags, lets the document end, and leaves no text behind', async () => {
    await run({ site: { attributes: ADDRESS, head: SCRIPTS, body: BODY, files: FILES }, init: [EVENTS] }, async (visit) => {
      await visit.open()
      await drawn(visit.page)
      await visit.page.waitForLoadState('load')
      await pause(600)
      expect(await ran(visit.page)).toBeUndefined()
      const facts = await visit.page.evaluate(() => ({
        title: document.title,
        og: [...document.querySelectorAll('meta[property^="og:"]')].map((meta) => `${meta.getAttribute('property')}=${meta.getAttribute('content')}`),
        events: (window as unknown as { __events: string[] }).__events,
        plaintext: document.querySelector('plaintext') !== null,
        body: document.body.textContent,
        state: document.readyState
      }))
      expect(facts.title).toBe('The Marker Site')
      expect(facts.og).toEqual(['og:title=The Marker Site', 'og:description=A site that sets a marker when its script runs'])
      expect(facts.events).toEqual(['DOMContentLoaded', 'load'])
      expect(facts.state).toBe('complete')
      expect(facts.plaintext).toBe(false)
      expect(facts.body).not.toContain('Real content')
      expect(visit.errors).toEqual([])
      await shot(visit, 'held', 'light')
    })
  })

  it('asks for no file of the site once the gate has run: what a browser fetched ahead of it is never run', async () => {
    await run({ site: { attributes: ADDRESS, head: SCRIPTS, body: BODY, files: FILES } }, async (visit) => {
      await visit.open()
      await drawn(visit.page)
      await visit.page.waitForLoadState('load')
      await pause(600)
      const order = visit.requests.map((address) => new URL(address).pathname)
      const sheet = order.indexOf('/orivon/gate/gate.css')
      expect(sheet, order.join(' ')).toBeGreaterThan(0)
      fact(engine, 'site files fetched before the gate ran, though never run', order.slice(0, sheet).filter((path) => path !== '/' && !path.startsWith('/orivon/gate/') && path !== '/icon.png'))
      // The icon is the browser's own request, made after the parse; the gate tags come after the icon links, which it keeps.
      expect(order.slice(sheet + 1).filter((path) => !path.startsWith('/orivon/gate/') && path !== '/icon.png'), order.join(' ')).toEqual([])
      expect(await ran(visit.page)).toBeUndefined()
    })
  })

  it('still starts the site once the visitor goes on: every kind of script runs after Continue', async () => {
    await run({ site: { attributes: ADDRESS, head: SCRIPTS, body: BODY, files: FILES } }, async (visit) => {
      await visit.open()
      await drawn(visit.page)
      await press(visit.page, 'continue')
      await visit.page.waitForFunction(() => (window as unknown as { __siteRan?: string[] }).__siteRan !== undefined && document.querySelector('orivon-gate') !== null && document.readyState === 'complete')
      await pause(400)
      expect([...(await ran(visit.page)) ?? []].sort()).toEqual(['async', 'deferred', 'external', 'inline', 'inline-module', 'late', 'module'].sort())
      expect((await snapshot(visit.page)).mode).toBe('card')
    })
  })

  it('looks and works the same under a strict policy, and the console holds no violation', async () => {
    const strict = { 'content-security-policy': "default-src 'self'" }
    let plain: Buffer | undefined
    await run({ site: { attributes: ADDRESS, head: '<script src="/site.js"></script>\n<link rel="stylesheet" href="/site.css">' } }, async (visit) => {
      await visit.open()
      await drawn(visit.page)
      await pause(300)
      plain = await visit.page.screenshot()
    })
    await run({ site: { attributes: ADDRESS, headers: strict, head: '<script src="/site.js"></script>\n<link rel="stylesheet" href="/site.css">' }, init: ['window.__violations = []; document.addEventListener("securitypolicyviolation", (event) => window.__violations.push(event.violatedDirective + " " + event.blockedURI))'] }, async (visit) => {
      await visit.open()
      await drawn(visit.page)
      await pause(300)
      expect(await visit.page.evaluate(() => (window as unknown as { __violations: string[] }).__violations)).toEqual([])
      expect(visit.console.filter((entry) => /content security policy|violat|refused/i.test(entry.text))).toEqual([])
      expect(visit.errors).toEqual([])
      expect((await visit.page.screenshot()).equals(plain as Buffer)).toBe(true)
      await press(visit.page, 'continue')
      await visit.page.waitForFunction(() => (window as unknown as { __siteRan?: string[] }).__siteRan !== undefined)
      expect((await drawn(visit.page, 'card')).mode).toBe('card')
      expect(await ran(visit.page)).toEqual(['external'])
    })
  })

  it('holds the site under Trusted Types too, through a policy of its own: no violation, the page shows and works', async () => {
    const policy = { 'content-security-policy': "require-trusted-types-for 'script'" }
    await run({ site: { attributes: ADDRESS, headers: policy, head: SCRIPTS, body: BODY, files: FILES }, init: [VIOLATIONS, EVENTS] }, async (visit) => {
      await visit.open()
      await drawn(visit.page)
      await visit.page.waitForLoadState('load')
      await pause(800)
      expect(await ran(visit.page)).toBeUndefined()
      expect(await visit.page.evaluate(() => (window as unknown as { __violations: string[] }).__violations)).toEqual([])
      expect(await visit.page.evaluate(() => (window as unknown as { __events: string[] }).__events)).toEqual(['DOMContentLoaded', 'load'])
      expect(visit.errors).toEqual([])
      await shot(visit, 'held-trusted-types')
      await press(visit.page, 'continue')
      await visit.page.waitForFunction(() => (window as unknown as { __siteRan?: string[] }).__siteRan !== undefined)
      expect((await drawn(visit.page, 'card')).mode).toBe('card')
    })
  })

  it('leaves the site running where a list of allowed policy names leaves the gate out, and says nothing to the page', async () => {
    const policy = { 'content-security-policy': "require-trusted-types-for 'script'; trusted-types site-only" }
    await run({ site: { attributes: ADDRESS, headers: policy, head: SCRIPTS, body: BODY, files: FILES }, init: [VIOLATIONS, EVENTS] }, async (visit) => {
      await visit.open()
      await visit.page.waitForLoadState('load')
      await pause(800)
      expect((await ran(visit.page))?.includes('external')).toBe(true)
      expect(await visit.page.evaluate(() => ({ gate: document.querySelector('orivon-gate') !== null, plaintext: document.querySelector('plaintext') !== null, heading: document.querySelector('h1')?.textContent }))).toEqual({ gate: false, plaintext: false, heading: 'The Marker Site' })
      expect(visit.errors).toEqual([])
      fact(engine, 'trusted types with a list that leaves the gate out: violations reported', await visit.page.evaluate(() => (window as unknown as { __violations: string[] }).__violations))
    })
  })

  it('makes every request to the site\'s own origin, from the first byte to the drawn page', async () => {
    await run({ site: { attributes: ADDRESS } }, async (visit) => {
      await visit.open()
      await drawn(visit.page)
      await pause(300)
      const hosts = new Set(visit.requests.filter((address) => /^https?:/.test(address)).map((address) => new URL(address).origin))
      expect([...hosts]).toEqual([visit.site.origin])
    })
  })

  it('does nothing in a frame: nothing is drawn and nothing is held', async () => {
    await run({ site: { attributes: ADDRESS } }, async (visit) => {
      const outer = await serveSite({ html: `<!doctype html><title>Outer</title><iframe src="${visit.site.url}" width="600" height="400"></iframe>` })
      try {
        await visit.page.goto(outer.url, { waitUntil: 'load' })
        const frame = visit.page.frames().find((one: { url: () => string }) => one.url().startsWith(visit.site.url))
        expect(frame).toBeDefined()
        await frame.waitForFunction(() => (window as unknown as { __siteRan?: string[] }).__siteRan !== undefined)
        expect(await frame.evaluate(() => ({ gate: document.querySelector('orivon-gate') !== null, plaintext: document.querySelector('plaintext') !== null, ran: (window as unknown as { __siteRan: string[] }).__siteRan, heading: document.querySelector('h1')?.textContent }))).toEqual({ gate: false, plaintext: false, ran: ['external'], heading: 'The Marker Site' })
        expect(visit.site.requests.filter((request) => request.path === '/orivon/gate/gate.css')).toEqual([])
      } finally {
        await outer.close()
      }
    })
  })
})
