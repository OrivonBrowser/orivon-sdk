import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadPage, pressable } from './gate-dom.ts'
import type { Page, PageOptions } from './gate-dom.ts'
import { sharedCore } from './gate-harness.ts'

// What the gate says it does, held against a fake page: it claims a hold only where its write took effect, starts the site where its own
// page cannot be seen, keeps the card in a document a framework renders again, runs once however many tags carry it, builds its links
// when they are pressed and leaves a site's `<base target>` out of its links.

const core = sharedCore()
const words = core.WORDS as Record<string, string>
const KEY = 'orivon-gate:state:'
const NAMED = 'https://vitalik.eth.limo/'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

/** A page whose document was read and whose stylesheet has loaded, so whatever the gate draws is there to read. */
function shown (options: PageOptions = {}): Page {
  const page = loadPage({ address: NAMED, ...options })
  page.parse()
  page.settle()
  return page
}

const tags = (page: Page): string[] => page.document.documentElement.children.map((node) => node.tag)
const held = (page: Page): boolean => page.world.log.includes('write') && page.document.querySelector('plaintext') !== null
const place = (page: Page): { pathname: string, search: string, hash: string } => page.window['location'] as { pathname: string, search: string, hash: string }

describe('a script the parser did not write', () => {
  it('holds nothing where its write changed nothing, and shows the card, not the page: the site is running', () => {
    const page = shown({ writeIgnored: true })
    expect(page.world.log).toContain('write')
    expect(page.document.querySelector('plaintext')).toBeNull()
    expect(page.host()?.getAttribute('data-mode')).toBe('card')
    expect(page.box()?.tag).toBe('aside')
    expect(page.all().some((node) => node.tag === 'main' || node.tag === 'h1')).toBe(false)
    expect(page.status().line).toBe(words.card)
    expect(page.document.head.children, 'no viewport and no lock added: the page is not drawn').toEqual([])
    expect(page.world.reloads).toBe(0)
    expect(page.world.stored.size).toBe(0)
    expect(page.world.focused).toBeNull()
    expect(page.world.errors).toEqual([])
  })

  it('offers the card only as a card does after Continue: it folds, and has no close', () => {
    const page = shown({ writeIgnored: true })
    expect(page.all().filter((node) => (node.getAttribute('class') ?? '').split(' ')[0] === 'tool').map((node) => node.getAttribute('aria-label'))).toEqual([words.hide])
  })

  it('shows the card of a gate that ran after the document was parsed, as it does for one whose write changed nothing', () => {
    for (const readyState of ['interactive', 'complete']) {
      const page = shown({ readyState })
      expect(page.world.log, readyState).not.toContain('write')
      expect(page.box()?.tag, readyState).toBe('aside')
      expect(page.host()?.getAttribute('data-mode'), readyState).toBe('card')
      expect(page.world.reloads, readyState).toBe(0)
    }
  })

  it('still leaves the site alone, and draws nothing, where the page refuses the write', () => {
    const page = shown({ writeThrows: true })
    expect(page.host()).toBeUndefined()
    expect(page.world.errors).toEqual([])
  })

  it('holds a page the parser wrote for: the one thing that shows a hold is the element the write made', () => {
    const page = loadPage({ address: NAMED })
    expect(held(page)).toBe(true)
    expect(page.host()?.getAttribute('data-mode')).toBe('page')
  })

  it('keeps the held text of the site out of sight until the document ends, with no style and no script: the element is hidden', () => {
    const page = loadPage({ address: NAMED })
    const text = page.document.querySelector('plaintext')
    expect(text?.getAttribute('hidden')).toBe('')
    page.parse()
    expect(page.document.querySelector('plaintext')).toBeNull()
    expect(page.world.errors).toEqual([])
  })
})

describe('a page the visitor cannot see', () => {
  it('starts the site, as Continue does, when the page is not drawn at all by the time it is placed', () => {
    const page = loadPage({ address: NAMED })
    page.hideGate()
    page.settle()
    expect(page.world.stored.get(KEY)).toBe('continue')
    expect(page.world.reloads).toBe(1)
    expect(page.world.errors).toEqual([])
  })

  it('starts the site when it is hidden after it was drawn, as soon as the browser says so', () => {
    const page = loadPage({ address: NAMED })
    page.settle()
    expect(page.world.reloads).toBe(0)
    page.hideGate()
    page.intersect()
    expect(page.world.reloads).toBe(1)
    expect(page.world.stored.get(KEY)).toBe('continue')
  })

  it('starts the site when something took the host out of the document', () => {
    const page = loadPage({ address: NAMED })
    page.settle()
    page.host()?.remove()
    page.intersect()
    expect(page.world.reloads).toBe(1)
  })

  it('starts the site when the page is drawn at no opacity, where the browser can say so', () => {
    const page = loadPage({ address: NAMED })
    page.hideGate('opacity')
    page.settle()
    expect(page.world.reloads).toBe(1)
    const old = loadPage({ address: NAMED, checkVisibility: false })
    old.hideGate('opacity')
    old.settle()
    expect(old.world.reloads, 'where there is no checkVisibility only a missing box is seen').toBe(0)
  })

  it('asks the browser with the option names of both generations, so one that reads only the older names is asked the same', () => {
    const page = loadPage({ address: NAMED })
    page.settle()
    expect(page.world.visibilityAsked.length).toBeGreaterThan(0)
    for (const asked of page.world.visibilityAsked) expect(asked).toEqual({ checkOpacity: true, checkVisibilityCSS: true, opacityProperty: true, visibilityProperty: true })
  })

  it.each(['older', 'standard'] as const)('starts the site when the page has no opacity or is set to visibility hidden, in a browser that reads only the %s option names', (visibilityNames) => {
    for (const how of ['opacity', 'visibility'] as const) {
      const page = loadPage({ address: NAMED, visibilityNames })
      page.hideGate(how)
      page.settle()
      expect(page.world.reloads, how).toBe(1)
    }
  })

  it('leaves a page that is drawn alone, whatever the browser reports', () => {
    const page = loadPage({ address: NAMED })
    page.settle()
    for (let round = 0; round < 3; round += 1) page.intersect()
    vi.advanceTimersByTime(60000)
    expect(page.world.reloads).toBe(0)
    expect(page.world.stored.size).toBe(0)
    expect(page.box()?.tag).toBe('main')
  })

  it('sees a hidden page where the browser has no intersection observer, at the moment it is placed', () => {
    const page = loadPage({ address: NAMED, noIntersectionObserver: true })
    page.hideGate()
    page.settle()
    expect(page.world.reloads).toBe(1)
    const later = loadPage({ address: NAMED, noIntersectionObserver: true })
    later.settle()
    later.hideGate()
    later.intersect()
    expect(later.world.reloads, 'nothing tells it of a later change').toBe(0)
  })

  it('does not reload in a loop where nothing can remember the choice', () => {
    const page = loadPage({ address: NAMED, storage: 'throws', historyRefuses: true })
    page.hideGate()
    page.settle()
    page.intersect()
    expect(page.world.reloads).toBe(0)
    expect(page.world.errors).toEqual([])
  })

  it('goes on once however often the browser says it', () => {
    const page = loadPage({ address: NAMED })
    page.settle()
    page.hideGate()
    page.intersect()
    page.intersect()
    expect(page.world.reloads).toBe(1)
  })

  it('does not look again in the card, which the site runs beside and which a hidden card costs nothing', () => {
    const page = shown({ stored: { [KEY]: 'continue' } })
    page.hideGate()
    page.intersect()
    expect(page.world.reloads).toBe(0)
    expect(page.world.observers.filter((one) => one.kind === 'intersection')).toEqual([])
  })

  it('starts the site from the page shown after the wait for a slow stylesheet, too', () => {
    const page = loadPage({ address: NAMED })
    page.hideGate()
    vi.advanceTimersByTime(3000)
    expect(page.world.reloads).toBe(1)
  })
})

describe('the card in a document a framework renders again', () => {
  it('is put into the document once it has been read, after <body>, and not while <head> is parsed', () => {
    const page = loadPage({ address: NAMED, data: { mode: 'card' } })
    expect(page.host()).toBeUndefined()
    expect(tags(page)).toEqual(['head', 'body'])
    page.parse()
    expect(tags(page)).toEqual(['head', 'body', 'orivon-gate'])
    page.settle()
    expect(page.box()?.tag).toBe('aside')
  })

  it('is put in at once by a gate that runs after the document was read', () => {
    const page = loadPage({ address: NAMED, data: { mode: 'card' }, readyState: 'complete' })
    expect(tags(page)).toEqual(['head', 'body', 'orivon-gate'])
  })

  it('is the same after Continue', () => {
    const page = loadPage({ address: NAMED, stored: { [KEY]: 'continue' } })
    expect(tags(page)).toEqual(['head', 'body'])
    page.parse()
    expect(tags(page)).toEqual(['head', 'body', 'orivon-gate'])
  })

  it('puts itself back, as it was, when a page takes it out with the other children of <html>', async () => {
    const page = shown({ data: { mode: 'card' } })
    const host = page.host()
    const box = page.box()
    host?.remove()
    expect(page.host()).toBeUndefined()
    await page.mutations()
    expect(page.host()).toBe(host)
    expect(page.box()).toBe(box)
    expect(tags(page)).toEqual(['head', 'body', 'orivon-gate'])
  })

  it('puts itself back a small fixed number of times, and then leaves the page its way', async () => {
    const page = shown({ data: { mode: 'card' } })
    let appearances = 0
    for (let round = 0; round < 12; round += 1) {
      const host = page.host()
      if (host === undefined) break
      appearances += 1
      host.remove()
      await page.mutations()
    }
    expect(appearances).toBeGreaterThan(1)
    expect(appearances).toBeLessThanOrEqual(5)
    expect(page.host()).toBeUndefined()
    expect(page.world.errors).toEqual([])
  })

  it('goes into the new <html> of a document that was rendered again', async () => {
    const page = shown({ data: { mode: 'card' } })
    const host = page.host()
    page.document.replaceRoot()
    expect(page.host()).toBeUndefined()
    await page.mutations()
    expect(host?.isConnected).toBe(true)
    expect(page.document.documentElement.children.map((node) => node.tag)).toEqual(['head', 'body', 'orivon-gate'])
  })

  it('stays away once its own close button took it out, for that load and the next', async () => {
    const page = shown({ data: { mode: 'card' } })
    const close = page.all().find((node) => node.getAttribute('aria-label') === words.close)
    close?.click()
    await page.mutations()
    expect(page.host()).toBeUndefined()
    expect(page.world.stored.get(KEY)).toBe('closed')
    expect(shown({ data: { mode: 'card' }, stored: Object.fromEntries(page.world.stored) }).host()).toBeUndefined()
  })

  it('is put in where the browser has no mutation observer, and then has nothing to put it back with', () => {
    const page = shown({ data: { mode: 'card' }, noMutationObserver: true })
    expect(tags(page)).toEqual(['head', 'body', 'orivon-gate'])
    page.host()?.remove()
    expect(page.host()).toBeUndefined()
    expect(page.world.errors).toEqual([])
  })

  it('does not watch the page it holds, which no framework renders: only the card is put back', () => {
    const page = loadPage({ address: NAMED })
    expect(page.world.observers.filter((one) => one.kind === 'mutation')).toEqual([])
    expect(tags(page)).toContain('orivon-gate')
  })
})

describe('a file loaded a second time', () => {
  it.each([['page', {}], ['card', { data: { mode: 'card' } }], ['after Continue', { stored: { [KEY]: 'continue' } }]] as Array<[string, PageOptions]>)('does nothing the second time, in %s mode, whether one script or both come again', (_name, options) => {
    for (const twice of [true, 'core'] as const) {
      const page = loadPage({ address: NAMED, twice, ...options })
      page.parse()
      page.settle()
      expect(page.document.documentElement.children.filter((node) => node.tag === 'orivon-gate'), String(twice)).toHaveLength(1)
      expect(page.world.log.filter((entry) => entry === 'write').length, String(twice)).toBeLessThanOrEqual(1)
      expect(page.world.observers.filter((one) => one.kind === 'mutation').length, String(twice)).toBeLessThanOrEqual(1)
      expect(page.world.errors, String(twice)).toEqual([])
    }
  })
})

describe('the links, built when they are pressed', () => {
  it('names the address the visitor is on now, where the site changed it without a load', () => {
    const page = shown({ data: { mode: 'card' } })
    expect(page.controls()[0]?.href).toBe('orivon:open?u=vitalik.eth')
    place(page).pathname = '/docs/a'
    place(page).search = '?x=1'
    pressable(page, 'open').click()
    expect(page.world.navigations.map((nav) => nav.href)).toEqual(['orivon:open?u=vitalik.eth%2Fdocs%2Fa%3Fx%3D1'])
    page.flush()
    expect(page.controls()[0]?.href, 'and what is drawn next').toBe('orivon:open?u=vitalik.eth%2Fdocs%2Fa%3Fx%3D1')
  })

  it('does the same for Try again and for Download Orivon, where it goes to the download address', () => {
    // A system the gate has no installer for: the download address names what the link would open.
    const page = shown({ data: { mode: 'card' }, userAgent: 'Mozilla/5.0 (Haiku; x86_64; rv:150.0) Gecko/20100101 Firefox/150.0' })
    pressable(page, 'open').click()
    page.flush()
    page.windowEvent('blur')
    page.flush()
    place(page).pathname = '/b'
    pressable(page, 'again').click()
    expect(page.world.navigations.at(-1)?.href).toBe('orivon:open?u=vitalik.eth%2Fb')
    page.flush()
    page.windowEvent('blur')
    page.flush()
    place(page).pathname = '/c'
    pressable(page, 'download').click()
    const link = 'orivon:open?u=vitalik.eth%2Fc'
    expect(page.world.navigations.at(-1)?.href).toBe(core.downloadFor(link))
  })

  it('keeps the link it had where the new address maps to none', () => {
    const page = shown({ data: { mode: 'card' } })
    place(page).pathname = `/${'a'.repeat(3000)}`
    pressable(page, 'open').click()
    expect(page.world.navigations.at(-1)?.href).toBe('orivon:open?u=vitalik.eth')
  })

  it('is what a page that never changed its address always had', () => {
    const page = shown()
    pressable(page, 'open').click()
    expect(page.world.navigations.map((nav) => nav.href)).toEqual(['orivon:open?u=vitalik.eth'])
  })
})

describe('a site\'s <base target>', () => {
  it('does not carry the gate\'s links to a new tab: each is made to open where it is', () => {
    const page = shown({ data: { mode: 'card' } })
    const seen = new Set<string>()
    const look = (): void => { for (const node of page.all().filter((one) => one.tag === 'a')) seen.add(`${node.getAttribute('data-id') ?? '?'}:${node.getAttribute('target') ?? 'none'}`) }
    look()
    pressable(page, 'open').click()
    page.flush()
    page.windowEvent('blur')
    page.flush()
    look()
    expect([...seen].sort()).toEqual(['again:_self', 'download:_self', 'open:_self'])
  })

  it('is the same for the one link of a phone, which goes to the download', () => {
    const page = shown({ mobile: true })
    expect(page.all().filter((node) => node.tag === 'a').map((node) => node.getAttribute('target'))).toEqual(['_self'])
  })
})
