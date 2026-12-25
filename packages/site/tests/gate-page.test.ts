import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeEvent, MARK_SRC, SHEET_SRC, loadPage, pressable } from './gate-dom.ts'
import type { PageOptions } from './gate-dom.ts'
import { sharedCore } from './gate-harness.ts'

const core = sharedCore()
const words = core.WORDS as Record<string, string>
const KEY = 'orivon-gate:state:'
const NAMED = 'https://vitalik.eth.limo/'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

/** A page whose stylesheet has loaded, so whatever the gate draws is there to read. */
function shown (options: PageOptions = {}): ReturnType<typeof loadPage> {
  const page = loadPage({ address: NAMED, ...options })
  // A card goes into the document once it has been read; the parser of a held page is still reading, which is what holds it.
  if (page.document.querySelector('plaintext') === null) page.parse()
  page.settle()
  return page
}

/** Whether the gate kept the site from starting: it wrote the parser's input. */
const held = (page: ReturnType<typeof loadPage>): boolean => page.world.log.includes('write')

describe('which page a visitor gets', () => {
  type Row = [string, PageOptions, 'page' | 'card' | 'nothing']
  it.each<Row>([
    ['outside Orivon with nothing remembered', {}, 'page'],
    ['outside Orivon in page mode, written out', { data: { mode: 'page' } }, 'page'],
    ['a mode nobody defined, which is the page', { data: { mode: 'banner' } }, 'page'],
    ['after Continue in page mode', { stored: { [KEY]: 'continue' } }, 'card'],
    ['after a card was closed in page mode, which is no Continue', { stored: { [KEY]: 'closed' } }, 'page'],
    ['in card mode', { data: { mode: 'card' } }, 'card'],
    ['in card mode after Continue', { data: { mode: 'card' }, stored: { [KEY]: 'continue' } }, 'card'],
    ['in card mode once the card was closed', { data: { mode: 'card' }, stored: { [KEY]: 'closed' } }, 'nothing'],
    ['in off mode', { data: { mode: 'off' } }, 'nothing'],
    ['in off mode, whatever is remembered', { data: { mode: 'off' }, stored: { [KEY]: 'continue' } }, 'nothing'],
    ['inside Orivon', { inOrivon: true }, 'nothing'],
    ['inside Orivon in card mode', { inOrivon: true, data: { mode: 'card' } }, 'nothing'],
    ['in a frame', { framed: true }, 'nothing'],
    ['in a frame after Continue', { framed: true, stored: { [KEY]: 'continue' } }, 'nothing'],
    ['where session storage cannot be read', { storage: 'throws' }, 'page'],
    ['where only the history marker holds the choice', { storage: 'throws', historyState: { [KEY]: 'continue' } }, 'card']
  ])('%s: %s', (_name, options, expected) => {
    const page = shown(options)
    if (expected === 'nothing') {
      expect(page.host(), 'nothing is drawn').toBeUndefined()
      expect(held(page), 'nothing is held').toBe(false)
      expect(page.document.documentElement.children.map((node) => node.tag)).toEqual(['head', 'body'])
      expect(page.document.head.children, 'not even a viewport').toEqual([])
      expect(page.world.log.filter((entry) => entry.startsWith('listen:')), 'nothing listens').toEqual([])
      expect(vi.getTimerCount(), 'nothing waits').toBe(0)
      return
    }
    expect(page.host()?.getAttribute('data-mode')).toBe(expected)
    expect(page.box()?.tag).toBe(expected === 'page' ? 'main' : 'aside')
    expect(held(page)).toBe(expected === 'page')
    expect(page.world.errors).toEqual([])
  })

  it('is the same whatever the page address is, for the choice between page, card and nothing', () => {
    for (const address of ['https://example.com/', 'https://ipfs.io/ipfs/bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi/a', 'https://a_b.eth.limo/']) {
      expect(held(loadPage({ address })), address).toBe(true)
    }
  })
})

describe('holding the site', () => {
  it('happens before anything is put in the document and before the page listens to the browser', () => {
    const page = loadPage({ address: NAMED })
    const log = page.world.log
    expect(log[0]).toBe('write')
    expect(log.filter((entry) => entry.startsWith('insert:') || entry.startsWith('listen:window:') || entry === 'listen:document:visibilitychange').every((entry) => log.indexOf(entry) > 0)).toBe(true)
    expect(log).toContain('insert:orivon-gate')
  })

  it('leaves the parsed title and the og: tags as they are, and adds only a viewport and one lock that asks dark-mode extensions to leave the page as drawn', () => {
    const page = loadPage({ address: NAMED })
    const head = page.document.head
    // The fake page parsed these before the script ran.
    expect(page.world.log).not.toContain('title')
    const added = head.children.map((node) => `${node.tag}:${node.getAttribute('name')}`)
    expect(added).toEqual(['meta:viewport', 'meta:darkreader-lock'])
    expect(head.children[0]?.getAttribute('content')).toBe('width=device-width, initial-scale=1')
    expect(page.document.documentElement.find((node) => node !== head.children[1] && node.getAttribute('name') === 'darkreader-lock'), 'one lock').toBeUndefined()
  })

  it('keeps the viewport and the lock a site already has, adds neither twice and removes neither, on the page and on the card', async () => {
    for (const [metas, mode, names] of [
      [['viewport'], 'page', ['viewport', 'darkreader-lock']],
      [['darkreader-lock'], 'page', ['darkreader-lock', 'viewport']],
      [['viewport', 'darkreader-lock'], 'page', ['viewport', 'darkreader-lock']],
      [['darkreader-lock'], 'card', ['darkreader-lock']]
    ] as Array<[string[], string, string[]]>) {
      const page = loadPage({ address: NAMED, metas, data: { mode } })
      const own = [...page.document.head.children].slice(0, metas.length)
      page.settle()
      page.parse()
      await page.mutations()
      vi.runAllTimers()
      const head = page.document.head.children
      expect(head.map((node) => node.getAttribute('name')), metas.join()).toEqual(names)
      expect(head.slice(0, metas.length), 'the site\'s own, as they were').toEqual(own)
      expect(head.slice(0, metas.length).map((node) => node.getAttribute('content'))).toEqual(metas.map(() => null))
    }
  })

  it.each<[string, PageOptions]>([
    ['in card mode', { data: { mode: 'card' } }],
    ['after Continue', { stored: { [KEY]: 'continue' } }],
    ['where it cannot hold the site', { readyState: 'interactive' }]
  ])('adds nothing to the head of a site that runs, %s: a lock would turn the visitor\'s dark mode off for the whole site', async (_name, options) => {
    const page = shown(options)
    await page.mutations()
    vi.runAllTimers()
    expect(page.host()?.getAttribute('data-mode')).toBe('card')
    expect(page.document.head.children).toEqual([])
  })

  it('removes the text the parser holds once the document is parsed, and not before', () => {
    const page = loadPage({ address: NAMED })
    expect(page.document.querySelector('plaintext')).not.toBeNull()
    page.document.dispatchEvent(new FakeEvent('DOMContentLoaded'))
    expect(page.document.querySelector('plaintext')).toBeNull()
    expect(page.world.errors).toEqual([])
  })

  it('holds through a Trusted Types policy of its own where the page requires TrustedHTML, and draws', () => {
    const page = shown({ trustedTypes: 'required' })
    expect(page.world.policies).toEqual(['orivon-gate'])
    expect(page.world.log).toContain('write')
    expect(page.world.log).not.toContain('stop')
    expect(page.box()?.tag).toBe('main')
    expect(page.world.errors).toEqual([])
  })

  it('writes the one constant through that policy, and the same plain text where the browser has no Trusted Types', () => {
    for (const trustedTypes of [undefined, 'available'] as const) {
      const page = shown({ ...(trustedTypes === undefined ? {} : { trustedTypes }) })
      expect(page.world.log, String(trustedTypes)).toContain('write')
      expect(page.document.querySelector('plaintext'), String(trustedTypes)).not.toBeNull()
      expect(page.world.policies).toEqual(trustedTypes === undefined ? [] : ['orivon-gate'])
    }
  })

  it('leaves the site running where the page\'s policy list refuses the gate\'s own, and never stops the window: nothing is drawn, nothing listens', () => {
    const page = shown({ trustedTypes: 'allow-list' })
    expect(page.host()).toBeUndefined()
    expect(page.world.log).not.toContain('stop')
    expect(page.world.log).not.toContain('write')
    expect(page.world.log.filter((entry) => entry.startsWith('insert:') || entry.startsWith('listen:'))).toEqual([])
    expect(page.document.head.children).toEqual([])
    expect(page.world.errors).toEqual([])
  })

  it('leaves the site alone where the page refuses the write, whatever the reason: nothing is drawn, nothing listens', () => {
    const page = shown({ writeThrows: true })
    expect(page.host()).toBeUndefined()
    expect(page.world.log).not.toContain('stop')
    expect(page.world.log.filter((entry) => entry.startsWith('insert:') || entry.startsWith('listen:'))).toEqual([])
    expect(page.document.head.children).toEqual([])
    expect(page.world.errors).toEqual([])
  })

  it('holds nothing when it is loaded after the document was parsed, where a write would replace the document, and shows the card', () => {
    for (const readyState of ['interactive', 'complete']) {
      const page = shown({ readyState })
      expect(held(page), readyState).toBe(false)
      expect(page.host()?.getAttribute('data-mode'), readyState).toBe('card')
      expect(page.box()?.tag, readyState).toBe('aside')
    }
  })

  it('holds nothing in card mode, whenever it runs', () => {
    const page = shown({ data: { mode: 'card' }, readyState: 'complete' })
    expect(held(page)).toBe(false)
    expect(page.box()?.tag).toBe('aside')
  })
})

describe('the page', () => {
  it('is one host element with a shadow root, set left to right and in English, so the site\'s direction cannot flip it', () => {
    const page = shown()
    const host = page.host()
    expect(host?.tag).toBe('orivon-gate')
    expect(host?.getAttribute('dir')).toBe('ltr')
    expect(host?.getAttribute('lang')).toBe('en')
    expect(host?.shadowRoot).not.toBeNull()
    expect(page.document.documentElement.children.filter((node) => node.tag === 'orivon-gate')).toHaveLength(1)
    expect(host?.parent).toBe(page.document.documentElement)
  })

  it('shows nothing until its stylesheet has loaded, and then everything', () => {
    const page = loadPage({ address: NAMED })
    expect(page.box()).toBeUndefined()
    const link = page.all().find((node) => node.tag === 'link')
    expect(link?.getAttribute('rel')).toBe('stylesheet')
    expect(link?.getAttribute('href')).toBe(SHEET_SRC)
    page.settle()
    expect(page.box()?.tag).toBe('main')
  })

  it('shows unstyled where its stylesheet failed, since the page is all there is to see', () => {
    const page = loadPage({ address: NAMED })
    page.settle('error')
    expect(page.box()?.tag).toBe('main')
  })

  it('shows a held page once 3 s passed without its stylesheet, unstyled but usable, and styles it when it arrives', () => {
    const page = loadPage({ address: NAMED })
    vi.advanceTimersByTime(2999)
    expect(page.box()).toBeUndefined()
    vi.advanceTimersByTime(1)
    expect(page.box()?.tag).toBe('main')
    expect(page.controls().map((control) => control.id)).toEqual(['open', 'continue'])
    expect(page.world.focused?.tag).toBe('h1')
    pressable(page, 'continue').click()
    expect(page.world.reloads).toBe(1)
    page.settle()
    expect(page.all().filter((node) => node.tag === 'main')).toHaveLength(1)
    expect(page.world.errors).toEqual([])
  })

  it('waits for no timer once its stylesheet has come, and does not draw twice when the wait ends after it', () => {
    const page = loadPage({ address: NAMED })
    page.settle()
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(60000)
    expect(page.all().filter((node) => node.tag === 'main')).toHaveLength(1)
  })

  it('shows a page whose stylesheet failed at once, and still draws once when the wait ends', () => {
    const page = loadPage({ address: NAMED })
    page.settle('error')
    expect(page.box()?.tag).toBe('main')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('keeps a card waiting for its stylesheet however long that takes: the site runs meanwhile', () => {
    const page = loadPage({ address: NAMED, data: { mode: 'card' } })
    page.parse()
    vi.advanceTimersByTime(600000)
    expect(page.box()).toBeUndefined()
    expect(held(page)).toBe(false)
    page.settle()
    expect(page.box()?.tag).toBe('aside')
  })

  it('says it is a Web3site, and puts the focus on the heading, which is not in the tab order', () => {
    const page = shown()
    const heading = page.all().find((node) => node.tag === 'h1')
    expect(heading?.textContent).toBe(words.title)
    expect(heading?.getAttribute('tabindex')).toBe('-1')
    expect(page.world.focused).toBe(heading)
    expect(page.box()?.getAttribute('aria-labelledby')).toBe(heading?.getAttribute('id'))
  })

  it('shows the mark beside the word Orivon, from the same place the script was loaded from, with no description of its own', () => {
    const page = shown()
    const image = page.all().find((node) => node.tag === 'img')
    expect(image?.getAttribute('src')).toBe(MARK_SRC)
    expect(image?.getAttribute('alt')).toBe('')
    expect(page.all().some((node) => node.textContent === 'Orivon' && node.tag === 'span')).toBe(true)
  })

  it('offers Open in Orivon as a real link to the orivon: address, and a second button to continue', () => {
    const page = shown()
    const [open, goOn] = page.controls()
    expect(open).toMatchObject({ id: 'open', tag: 'a', text: 'Open in Orivon', href: 'orivon:open?u=vitalik.eth', className: 'primary', disabled: false })
    expect(goOn).toMatchObject({ id: 'continue', tag: 'button', text: 'Continue in this browser', className: 'secondary', disabled: false })
    expect(page.controls()).toHaveLength(2)
  })

  it('says what the page needs in the line under the heading, in the one status element', () => {
    const page = shown()
    expect(page.status()).toEqual({ line: words.line, hint: '' })
    expect(page.all().filter((node) => node.getAttribute('role') === 'status')).toHaveLength(1)
  })

  it('carries the whole address of the page into the link, and the path and query of a site on a path gateway', () => {
    const cid = 'bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi'
    const page = shown({ address: `https://ipfs.io/ipfs/${cid}/docs/a?x=1#top` })
    expect(page.controls()[0]?.href).toBe(`orivon:open?u=ipfs%3A%2F%2F${cid}%2Fdocs%2Fa%3Fx%3D1%23top`)
  })

  it('takes the address the site declares where the visitor is on an ordinary domain, without the mount', () => {
    const page = shown({ address: 'https://user.github.io/repo/page?x=1', data: { address: 'site.eth', mount: '/repo' } })
    expect(page.controls()[0]?.href).toBe('orivon:open?u=site.eth%2Fpage%3Fx%3D1')
  })

  it('has no close control, and nothing listens for a key: Escape does nothing', () => {
    const page = shown()
    expect(page.all().filter((node) => node.tag === 'button').map((node) => node.getAttribute('data-id'))).toEqual(['continue'])
    expect(page.all().some((node) => (node.getAttribute('class') ?? '').includes('close') || node.getAttribute('aria-label') === words.close)).toBe(false)
    for (const type of ['keydown', 'keyup', 'keypress']) {
      expect(page.document.listenerCount(type)).toBe(0)
    }
    const before = page.controls()
    page.document.dispatchEvent(new FakeEvent('keydown'))
    page.windowEvent('keydown')
    vi.runOnlyPendingTimers()
    expect(page.controls()).toEqual(before)
    expect(page.world.reloads).toBe(0)
    expect(page.world.stored.size).toBe(0)
    expect(page.world.replaced).toEqual([])
    expect(page.host()).toBeDefined()
  })

  it('leaves nothing on the window', () => {
    expect(shown().leftBehind).toEqual([])
    expect(shown({ data: { mode: 'card' } }).leftBehind).toEqual([])
  })

  it('draws once for a page that carries the tag twice, because the core is handed over once', () => {
    const page = shown({ twice: true })
    expect(page.document.documentElement.children.filter((node) => node.tag === 'orivon-gate')).toHaveLength(1)
    expect(page.world.log.filter((entry) => entry === 'write')).toHaveLength(1)
  })

  it('draws nothing where the first script is missing, and holds nothing', () => {
    const page = shown({ noCore: true })
    expect(page.host()).toBeUndefined()
    expect(held(page)).toBe(false)
  })
})
