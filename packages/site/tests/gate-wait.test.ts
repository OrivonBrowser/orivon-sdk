import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadPage } from './gate-dom.ts'
import type { Page, PageOptions } from './gate-dom.ts'
import { CID, at, sharedCore } from './gate-harness.ts'
import type { Where } from './gate-harness.ts'

// The page that waits for the grant. In Orivon a site's tab has no Node `process` until the person grants the site its permissions,
// and the grant reloads the tab. A site whose second tag carries `data-wait="grant"` (which `build` writes for a site that uses Node or
// declares a capability) is held there, as a visitor's page is held, while the tab has no `process`. Nothing else changes: outside
// Orivon the mark does nothing, and in Orivon a site without it, or a tab that has `process`, is left alone.

const core = sharedCore()
const words = core.WORDS as Record<string, string>
const NAMED = 'https://vitalik.eth.limo/'
const WAIT = { wait: 'grant' }
const outside = { framed: false, inOrivon: false }

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

/** Whether the gate held the parser: it wrote the parser's input. */
const writes = (page: Page): number => page.world.log.filter((entry) => entry === 'write').length

/** Everything a page can go through after the gate ran: its sheet, a style that hides it, the browser's events, its timers and the end of the parse. */
async function liveThrough (page: Page): Promise<void> {
  page.settle()
  page.hideGate()
  page.intersect()
  for (const type of ['blur', 'pagehide']) page.windowEvent(type)
  page.hide()
  vi.runAllTimers()
  page.parse()
  await page.mutations()
  vi.runAllTimers()
}

describe('what shows, with the mark and Node\'s process', () => {
  const rows: Array<[boolean, boolean, boolean, string]> = []
  for (const inOrivon of [false, true]) {
    for (const wait of [false, true]) {
      for (const node of [false, true]) rows.push([inOrivon, wait, node, !inOrivon ? 'page' : wait && !node ? 'wait' : 'none'])
    }
  }

  it.each(rows)('in Orivon: %s, marked: %s, with process: %s, is %s', (inOrivon, wait, node, expected) => {
    expect(core.decide({ framed: false, inOrivon, mode: 'page', state: undefined, wait, node })).toBe(expected)
  })

  it('waits in Orivon whatever the mode for a visitor and whatever the tab remembers, but not in off mode, where no tag is placed', () => {
    const waiting = { framed: false, inOrivon: true, wait: true, node: false }
    for (const mode of ['page', 'card', 'x']) {
      for (const state of [undefined, 'continue', 'closed']) expect(core.decide({ ...waiting, mode, state }), `${mode} ${String(state)}`).toBe('wait')
    }
    expect(core.decide({ ...waiting, mode: 'off', state: undefined })).toBe('none')
  })

  it('does nothing in a frame, and waits only where the page is known to have no process', () => {
    expect(core.decide({ framed: true, inOrivon: true, mode: 'page', state: undefined, wait: true, node: false })).toBe('none')
    expect(core.decide({ framed: false, inOrivon: true, mode: 'page', state: undefined, wait: true })).toBe('none')
  })

  it('changes nothing for a visitor outside Orivon, in any mode and with anything remembered', () => {
    for (const mode of ['page', 'card', 'off', 'x']) {
      for (const state of [undefined, 'continue', 'closed', 'x']) {
        const plain = core.decide({ ...outside, mode, state })
        for (const node of [false, true]) expect(core.decide({ ...outside, mode, state, wait: true, node }), `${mode} ${String(state)}`).toBe(plain)
      }
    }
  })
})

describe('the mark on the script tag', () => {
  it('is data-wait="grant", read beside the mode, the address and the mount', () => {
    expect(core.configOf({ wait: 'grant' })).toEqual({ mode: 'page', address: '', mount: '', wait: true })
    expect(core.configOf({ mode: 'card', address: 'site.eth', wait: 'grant' })).toEqual({ mode: 'card', address: 'site.eth', mount: '', wait: true })
  })

  it('is nothing for any other value, and leaves what the tag says as it was', () => {
    for (const wait of ['', 'Grant', 'yes', true, 1, null]) expect(core.configOf({ wait }), String(wait)).toEqual({ mode: 'page', address: '', mount: '' })
  })
})

describe('what the page that waits says', () => {
  it('is the waiting line as its heading, the sentence that says the site needs them and how to be asked again where it is served, and nothing to press, in any state', () => {
    for (const state of ['idle', 'opening', 'opened', 'unsure', 'x']) {
      for (const facts of [{ link: 'orivon:open?u=site.eth', name: 'site.eth' }, { link: undefined, name: '', phone: true, copied: true }]) {
        expect(core.viewOf(state, { ...facts, wait: true }), state).toEqual({ heading: words.waiting, line: words.needs, hint: '', actions: [], note: '' })
        expect(core.viewOf(state, { ...facts, wait: true, local: false }), state).toEqual({ heading: words.waiting, line: words.needs, hint: '', actions: [], note: '' })
        expect(core.viewOf(state, { ...facts, wait: true, local: true }), state).toEqual({ heading: words.waiting, line: words.needsLocal, hint: '', actions: [], note: '' })
      }
    }
    expect(core.viewOf('idle', { link: undefined, name: '', wait: false }).heading).toBe(words.title)
    expect(core.viewOf('idle', { link: undefined, name: '', wait: false, local: true }).line).toBe(words.line)
    expect(words.waiting).toBe('This Web3site is waiting for its permissions')
    // A published Web3site the person declined opens as a plain website until they ask for the question back: the button and
    // the places are the browser's own words (its Settings, the section Site settings, the list Web3sites you refused).
    expect(words.needs).toBe("It needs them to run. If you declined them, open Site settings in Orivon's Settings, press Ask again beside this site under Web3sites you refused, then reload this page.")
    // A page served from this computer that the person declined stays a plain page, and its next load asks again.
    expect(words.needsLocal).toBe('It needs them to run. If you declined them, reload this page to be asked again.')
  })

  it('tells a page served from this computer, which Orivon asks again at its next load, from a published one', () => {
    const local = ['http://127.0.0.1:4780/', 'http://127.0.0.1:4780/budget?x=1#y', 'https://127.0.0.1/', 'http://127.9.8.7/', 'http://localhost:5173/', 'http://LOCALHOST./', 'http://app.localhost/', 'http://[::1]:8080/', 'http://[::ffff:127.0.0.1]/', 'http://chat.example.eth/']
    for (const address of local) expect(core.isLocal(at(address)), address).toBe(true)
    const published = ['https://vitalik.eth.limo/', 'https://vitalik.eth/', 'https://example.com/', `https://${CID}.ipfs.dweb.link/`, `https://ipfs.io/ipfs/${CID}/`, 'http://192.168.1.20:8080/', 'http://10.0.0.1/', 'http://0.0.0.0:4780/', 'http://[::]/', 'http://[::2]/', 'http://[::ffff:8.8.8.8]/', 'http://127.0.0.1.example.com/', 'http://localhost.example.com/', 'http://example.com/', 'file:///home/a/index.html', 'orivon://settings/']
    for (const address of published) expect(core.isLocal(at(address)), address).toBe(false)
    for (const place of [undefined, {}, { hostname: '127.0.0.1' }, { protocol: 'http:', hostname: 7 }]) expect(core.isLocal(place as unknown as Where), JSON.stringify(place)).toBe(false)
  })
})

describe('the page in each case', () => {
  const rows: Array<[boolean, boolean, boolean]> = []
  for (const inOrivon of [false, true]) {
    for (const wait of [false, true]) {
      for (const process of [false, true]) rows.push([inOrivon, wait, process])
    }
  }

  it.each(rows)('in Orivon: %s, marked: %s, with process: %s', (inOrivon, wait, process) => {
    const options: PageOptions = { address: NAMED, inOrivon, process, ...(wait ? { data: WAIT } : {}) }
    const page = loadPage(options)
    if (!inOrivon) {
      // A visitor gets what the same page without the mark gives, step for step.
      const plain = loadPage({ address: NAMED })
      expect(page.world.log).toEqual(plain.world.log)
      page.settle()
      plain.settle()
      expect(page.controls()).toEqual(plain.controls())
      expect(page.status()).toEqual(plain.status())
      expect(page.box()?.getAttribute('data-state')).toBe('idle')
      return
    }
    if (wait && !process) {
      expect(writes(page)).toBe(1)
      expect(page.host()?.getAttribute('data-mode')).toBe('page')
      page.settle()
      expect(page.box()?.tag).toBe('main')
      expect(page.box()?.getAttribute('data-state')).toBe('wait')
      expect(page.all().find((node) => node.tag === 'h1')?.textContent).toBe(words.waiting)
      expect(page.status()).toEqual({ line: words.needs, hint: '' })
      expect(page.controls()).toEqual([])
      expect(page.world.errors).toEqual([])
      // The same site served from this computer, as `start` serves it, says to reload.
      const here = loadPage({ ...options, address: 'http://127.0.0.1:4780/' })
      here.settle()
      expect(here.box()?.getAttribute('data-state')).toBe('wait')
      expect(here.status()).toEqual({ line: words.needsLocal, hint: '' })
      expect(here.world.errors).toEqual([])
      return
    }
    expect(page.host(), 'nothing is drawn').toBeUndefined()
    expect(writes(page), 'nothing is held').toBe(0)
    expect(page.document.documentElement.children.map((node) => node.tag)).toEqual(['head', 'body'])
    expect(page.world.log.filter((entry) => entry.startsWith('listen:')), 'nothing listens').toEqual([])
    expect(vi.getTimerCount(), 'nothing waits').toBe(0)
  })
})

describe('holding the site until the grant', () => {
  it('releases nothing, whatever the page goes through: no reload, no choice kept, no second write', async () => {
    const page = loadPage({ address: NAMED, inOrivon: true, data: WAIT })
    await liveThrough(page)
    expect(page.world.reloads).toBe(0)
    expect(page.world.stored.size).toBe(0)
    expect(page.world.replaced).toEqual([])
    expect(page.world.navigations).toEqual([])
    expect(writes(page)).toBe(1)
    expect(page.box()?.getAttribute('data-state')).toBe('wait')
    expect(page.world.errors).toEqual([])
  })

  it('releases nothing where the page cannot be drawn once the site is held', async () => {
    const page = loadPage({ address: NAMED, inOrivon: true, data: WAIT, showThrows: true })
    await liveThrough(page)
    expect(writes(page)).toBe(1)
    expect(page.world.reloads).toBe(0)
    expect(page.world.stored.size).toBe(0)
  })

  it('shows once its stylesheet has loaded or failed, or after 3 s without either, as the page for a visitor does', () => {
    for (const outcome of ['load', 'error'] as const) {
      const page = loadPage({ address: NAMED, inOrivon: true, data: WAIT })
      expect(page.box()).toBeUndefined()
      page.settle(outcome)
      expect(page.box()?.getAttribute('data-state'), outcome).toBe('wait')
    }
    const page = loadPage({ address: NAMED, inOrivon: true, data: WAIT })
    vi.advanceTimersByTime(3000)
    expect(page.box()?.getAttribute('data-state')).toBe('wait')
  })

  it('draws nothing and leaves the site to run where it cannot hold it', () => {
    for (const options of [{ readyState: 'interactive' }, { writeIgnored: true }, { writeThrows: true }, { trustedTypes: 'allow-list' }] as PageOptions[]) {
      const page = loadPage({ address: NAMED, inOrivon: true, data: WAIT, ...options })
      page.settle()
      expect(page.host(), JSON.stringify(options)).toBeUndefined()
      expect(page.world.reloads).toBe(0)
      expect(page.world.stored.size).toBe(0)
    }
  })

  it('adds a viewport and the lock that asks dark-mode extensions to leave it as drawn, as the page for a visitor does', () => {
    const page = loadPage({ address: NAMED, inOrivon: true, data: WAIT })
    expect(page.document.head.children.map((node) => node.getAttribute('name'))).toEqual(['viewport', 'darkreader-lock'])
  })

  it('leaves nothing on the window', () => {
    expect(loadPage({ address: NAMED, inOrivon: true, data: WAIT }).leftBehind).toEqual([])
  })
})

describe('the scripts that come after the gate', () => {
  // An Electron app's boot comes next in <head>: while it holds the page it makes `document.readyState` an own getter that answers
  // `loading`. The gate reads `readyState` to know whether a write is safe, so it must have decided before the boot runs.
  it.each([
    ['the page for a visitor', { address: NAMED }, 1],
    ['the card', { address: NAMED, data: { mode: 'card' } }, 0],
    ['the page that waits for the grant', { address: NAMED, inOrivon: true, data: WAIT }, 1]
  ] as Array<[string, PageOptions, number]>)('find that %s has decided whether to write, and never asks readyState again', async (_name, options, written) => {
    const page = loadPage(options)
    let reads = 0
    Object.defineProperty(page.document, 'readyState', { configurable: true, get: () => { reads += 1; return 'loading' }, set: () => undefined })
    await liveThrough(page)
    expect(reads).toBe(0)
    expect(writes(page)).toBe(written)
  })
})
