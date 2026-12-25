import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeEvent, loadPage, pressable } from './gate-dom.ts'
import type { Page, PageOptions } from './gate-dom.ts'
import { CID, CORE_SOURCE, sharedCore } from './gate-harness.ts'

const core = sharedCore()
const words = core.WORDS as Record<string, string>
const KEY = 'orivon-gate:state:'
const NAMED = 'https://vitalik.eth.limo/'
const OPEN = 'orivon:open?u=vitalik.eth'
const DOWNLOAD = 'https://latest.orivonstack.com/'
/** The newest installer of the system the fake page names by default, Linux. */
const DEB = 'https://latest.orivonstack.eth.limo/orivon_latest_amd64.deb'
/** A computer of a system the gate has no installer for, which gets the download address a phone gets. */
const SYSTEMLESS = { userAgent: 'Mozilla/5.0 (Haiku; x86_64; rv:150.0) Gecko/20100101 Firefox/150.0' }
const MEASURED_ROW_OF_THE_PAGE = CORE_SOURCE.replace(/const MEASURED = Object\.freeze\(\[\]\)/, "const MEASURED = Object.freeze([''])")

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

function shown (options: PageOptions = {}): Page {
  const page = loadPage({ address: NAMED, ...options })
  // A card goes into the document once it has been read; the parser of a held page is still reading, which is what holds it.
  if (page.document.querySelector('plaintext') === null) page.parse()
  page.settle()
  return page
}

const ids = (page: Page): string[] => page.controls().map((control) => control.id ?? '?')
const labels = (page: Page): string[] => page.controls().map((control) => `${control.id ?? '?'}${control.disabled ? '*' : ''}:${control.text}`)

/** Presses Open, as a visitor does, and lets the page draw what the press changed. */
function pressOpen (page: Page): void {
  pressable(page, 'open').click()
  page.flush()
}

describe('pressing Open in Orivon', () => {
  it('is following the real link: the click is the navigation and nothing prevents it', () => {
    const page = shown()
    const open = pressable(page, 'open')
    open.click()
    expect(page.world.navigations).toEqual([{ href: OPEN, rel: null, referrerpolicy: null }])
  })

  it('draws the change after the click that caused it has finished, so the link being followed is still in the page', () => {
    const page = shown()
    const open = pressable(page, 'open')
    open.click()
    expect(open.isConnected).toBe(true)
    expect(page.status().line).toBe(words.line)
    page.flush()
    expect(open.isConnected).toBe(false)
    expect(page.status().line).toBe(words.opening)
  })

  it('holds the button down while Orivon is opening, with the way on to the site still there', () => {
    const page = shown()
    pressOpen(page)
    expect(labels(page)).toEqual(['open*:Open in Orivon', 'continue:Continue'])
    expect(page.controls()[0]).toMatchObject({ tag: 'a', href: OPEN, disabled: true })
    expect(page.box()?.getAttribute('data-state')).toBe('opening')
  })

  it('goes nowhere on a second click while opening', () => {
    const page = shown()
    pressOpen(page)
    const again = pressable(page, 'open')
    const event = new FakeEvent('click')
    again.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    again.click()
    expect(page.world.navigations).toHaveLength(1)
    expect(vi.getTimerCount()).toBe(1)
  })

  it('announces each change in the one status element', () => {
    const page = shown()
    const region = page.all().find((node) => node.getAttribute('role') === 'status')
    const lines = [page.status().line]
    pressOpen(page)
    lines.push(page.status().line)
    page.windowEvent('blur')
    page.flush()
    lines.push(page.status().line)
    pressable(page, 'again').click()
    page.flush()
    vi.advanceTimersByTime(core.WAIT_MS)
    page.flush()
    lines.push(page.status().line)
    expect(lines).toEqual([words.line, words.opening, 'Orivon is opening vitalik.eth. You can close this tab.', words.unsure])
    expect(page.all().filter((node) => node.getAttribute('role') === 'status')).toEqual([region])
  })
})

describe('what the page learns from the browser while Orivon opens', () => {
  it.each([
    ['the window losing the focus', (page: Page) => { page.windowEvent('blur') }],
    ['the tab becoming hidden', (page: Page) => { page.hide() }],
    ['the page being hidden for good', (page: Page) => { page.windowEvent('pagehide') }]
  ])('takes %s as Orivon opening, and says what to do if it did not', (_name, sign) => {
    const page = shown()
    pressOpen(page)
    sign(page)
    page.flush()
    expect(page.status()).toEqual({ line: 'Orivon is opening vitalik.eth. You can close this tab.', hint: words.nothing })
    expect(labels(page)).toEqual(['download:Download Orivon', 'again:Try again', 'continue:Continue'])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not take the page becoming visible, the page unloading or a stray focus as a sign', () => {
    const page = shown()
    pressOpen(page)
    page.document.dispatchEvent(new FakeEvent('visibilitychange'))
    page.windowEvent('beforeunload')
    page.windowEvent('unload')
    page.windowEvent('focus')
    page.flush()
    expect(page.box()?.getAttribute('data-state')).toBe('opening')
  })

  it('asks "Did Orivon open?" when the wait ends and the page has the focus, with the download first', () => {
    const page = shown()
    pressOpen(page)
    vi.advanceTimersByTime(core.WAIT_MS)
    page.flush()
    expect(page.status().line).toBe(words.unsure)
    expect(labels(page)).toEqual(['download:Download Orivon', 'again:Try again', 'continue:Continue'])
    expect(page.controls().map((control) => control.className)).toEqual(['primary', 'secondary', 'secondary'])
  })

  it('takes a page that lost the focus without saying so as Orivon opening', () => {
    const page = shown({ hasFocus: true })
    pressOpen(page)
    page.world.hasFocus = false
    vi.advanceTimersByTime(core.WAIT_MS)
    page.flush()
    expect(page.status().line).toBe('Orivon is opening vitalik.eth. You can close this tab.')
  })

  it('names what is opening as the address bar spells it, and a Web3site where there is no name', () => {
    const cid = CID
    const page = shown({ address: `https://ipfs.io/ipfs/${cid}/docs` })
    pressOpen(page)
    page.windowEvent('blur')
    page.flush()
    expect(page.status().line).toBe(`Orivon is opening ipfs://${cid}. You can close this tab.`)
  })

  it('draws every state with a way on to the site and, but for a press in progress, a second way', () => {
    const page = shown()
    const seen: string[][] = [ids(page)]
    pressOpen(page)
    seen.push(ids(page))
    page.windowEvent('blur')
    page.flush()
    seen.push(ids(page))
    pressable(page, 'again').click()
    page.flush()
    vi.advanceTimersByTime(core.WAIT_MS)
    page.flush()
    seen.push(ids(page))
    expect(seen).toEqual([['open', 'continue'], ['open', 'continue'], ['download', 'again', 'continue'], ['download', 'again', 'continue']])
    for (const [index, set] of seen.entries()) expect(set, String(index)).toContain('continue')
    expect(page.world.errors).toEqual([])
  })
})

describe('trying again', () => {
  it.each([
    ['Orivon opened, and nothing seems to have happened', (page: Page) => { page.windowEvent('blur') }],
    ['the question was asked', (page: Page) => { vi.advanceTimersByTime(core.WAIT_MS) }]
  ])('is a second real link to the orivon: address, after %s', (_name, reach) => {
    const page = shown()
    pressOpen(page)
    reach(page)
    page.flush()
    const again = pressable(page, 'again')
    expect(again.tag).toBe('a')
    expect(again.getAttribute('href')).toBe(OPEN)
    again.click()
    page.flush()
    expect(page.world.navigations.map((nav) => nav.href)).toEqual([OPEN, OPEN])
    expect(page.status().line).toBe(words.opening)
    expect(vi.getTimerCount()).toBe(1)
  })
})

describe('not installed, through a list that names the page\'s row', () => {
  function reached (): Page {
    const page = shown({ coreSource: MEASURED_ROW_OF_THE_PAGE })
    pressOpen(page)
    vi.advanceTimersByTime(core.WAIT_MS)
    page.flush()
    return page
  }

  it('says Orivon is not installed and starts the newest installer through a link the gate makes, and the page stays', () => {
    const page = reached()
    expect(page.status().line).toBe(words.notInstalled)
    expect(labels(page)).toEqual(['download:Download Orivon', 'again:Try again', 'continue:Continue'])
    expect(page.world.navigations).toEqual([
      { href: OPEN, rel: null, referrerpolicy: null },
      { href: DEB, rel: 'noreferrer', referrerpolicy: 'no-referrer' }
    ])
    expect(page.world.reloads).toBe(0)
  })

  it('sends a system it has no installer for to the download address, as before', () => {
    const page = shown({ coreSource: MEASURED_ROW_OF_THE_PAGE, ...SYSTEMLESS })
    pressOpen(page)
    vi.advanceTimersByTime(core.WAIT_MS)
    expect(page.world.navigations.at(-1)).toEqual({ href: `${DOWNLOAD}#open=vitalik.eth`, rel: 'noreferrer', referrerpolicy: 'no-referrer' })
  })

  it('leaves no link of its own behind in the page', () => {
    const page = reached()
    expect(page.all().filter((node) => node.tag === 'a' && node.getAttribute('data-id') === null)).toEqual([])
  })

  it('is not reached by a page with no measured row, which asks instead', () => {
    const page = shown()
    pressOpen(page)
    vi.advanceTimersByTime(core.WAIT_MS)
    page.flush()
    expect(page.world.navigations).toHaveLength(1)
    expect(page.status().line).toBe(words.unsure)
  })

  it('still lets the visitor try again and continue', () => {
    const page = reached()
    pressable(page, 'again').click()
    page.flush()
    expect(page.status().line).toBe(words.opening)
    pressable(page, 'continue').click()
    expect(page.world.reloads).toBe(1)
  })
})

describe('the download address, for a system the gate has no installer for', () => {
  const ADDRESS = 'https://vitalik.eth.limo/blog/post?x=1&token=T#key=SECRET'

  it('is a link that carries no referrer, to the download address with the name and the path of the link and not its query or fragment', () => {
    const page = shown({ address: ADDRESS, ...SYSTEMLESS })
    const link = page.controls()[0]?.href ?? ''
    pressOpen(page)
    page.windowEvent('blur')
    page.flush()
    const download = page.controls()[0]
    expect(download).toMatchObject({ id: 'download', tag: 'a', rel: 'noreferrer', referrerpolicy: 'no-referrer' })
    expect(link).toBe(`orivon:open?u=${encodeURIComponent('vitalik.eth/blog/post?x=1&token=T#key=SECRET')}`)
    expect(download?.href).toBe(`${DOWNLOAD}#open=vitalik.eth%2Fblog%2Fpost`)
  })

  it('is followed in the same tab by a click, never by the page assigning a location', () => {
    const page = shown(SYSTEMLESS)
    pressOpen(page)
    page.windowEvent('blur')
    page.flush()
    pressable(page, 'download').click()
    expect(page.world.navigations.at(-1)).toEqual({ href: `${DOWNLOAD}#open=vitalik.eth`, rel: 'noreferrer', referrerpolicy: 'no-referrer' })
    expect(page.world.reloads).toBe(0)
  })
})

describe('Continue', () => {
  it('records the choice for this tab and loads the page again, so the site starts as it would have', () => {
    const page = shown()
    pressable(page, 'continue').click()
    expect([...page.world.stored]).toEqual([[KEY, 'continue']])
    expect(page.world.reloads).toBe(1)
  })

  it('does the same from every state', () => {
    for (const reach of [(page: Page) => { pressOpen(page) }, (page: Page) => { pressOpen(page); page.windowEvent('blur'); page.flush() }, (page: Page) => { pressOpen(page); vi.advanceTimersByTime(core.WAIT_MS); page.flush() }]) {
      const page = shown()
      reach(page)
      pressable(page, 'continue').click()
      expect(page.world.stored.get(KEY)).toBe('continue')
      expect(page.world.reloads).toBe(1)
    }
  })

  it('keeps the choice of one site apart from another on the same path gateway', () => {
    const page = shown({ address: `https://ipfs.io/ipfs/${CID}/a` })
    pressable(page, 'continue').click()
    expect([...page.world.stored]).toEqual([[`${KEY}/ipfs/${CID}`, 'continue']])
  })

  it('is followed, on the next load, by the card and no hold', () => {
    const first = shown()
    pressable(first, 'continue').click()
    const next = shown({ stored: Object.fromEntries(first.world.stored) })
    expect(next.box()?.tag).toBe('aside')
    expect(next.world.log).not.toContain('write')
  })

  it('works through a marker in the history where storage throws, which a reload keeps', () => {
    const page = shown({ storage: 'throws' })
    pressable(page, 'continue').click()
    expect(page.world.replaced).toEqual([{ [KEY]: 'continue' }])
    expect(page.world.reloads).toBe(1)
    const next = shown({ storage: 'throws', historyState: page.world.replaced[0] })
    expect(next.box()?.tag).toBe('aside')
    expect(held(next)).toBe(false)
  })

  it('keeps what the site put in the history state when it adds its marker', () => {
    const page = shown({ storage: 'throws', historyState: { route: '/a' } })
    pressable(page, 'continue').click()
    expect(page.world.replaced).toEqual([{ route: '/a', [KEY]: 'continue' }])
  })

  it('does not reload into the same page where nothing can remember the choice, and says so', () => {
    for (const options of [{ storage: 'throws', historyRefuses: true }, { storage: 'throws', historyState: 'not an object' }] as PageOptions[]) {
      const page = shown(options)
      pressable(page, 'continue').click()
      page.flush()
      expect(page.world.reloads).toBe(0)
      expect(page.status().hint).toBe(words.stuck)
      expect(ids(page)).toContain('continue')
      expect(page.world.errors).toEqual([])
    }
  })
})

function held (page: Page): boolean { return page.world.log.includes('write') }

describe('a site with no address the gate can hand over', () => {
  it('offers Download Orivon first, with no value after the address, and a way to copy the address', () => {
    const page = shown({ address: 'https://example.com/about?x=1' })
    expect(labels(page)).toEqual(['download:Download Orivon', 'copy:Copy this address', 'continue:Continue in this browser'])
    expect(page.controls()[0]).toMatchObject({ tag: 'a', href: DEB, rel: 'noreferrer', referrerpolicy: 'no-referrer', className: 'primary' })
    expect(shown({ address: 'https://example.com/about?x=1', ...SYSTEMLESS }).controls()[0]?.href, 'the download address, with no value after it').toBe(DOWNLOAD)
    expect(page.controls()[1]).toMatchObject({ tag: 'button', className: 'secondary' })
    expect(page.all().some((node) => (node.getAttribute('href') ?? '').startsWith('orivon:'))).toBe(false)
  })

  it('copies the address of the page, and says to open it in Orivon', async () => {
    const page = shown({ address: 'https://example.com/about?x=1#y' })
    pressable(page, 'copy').click()
    await vi.advanceTimersByTimeAsync(0)
    expect(page.world.copied).toEqual(['https://example.com/about?x=1#y'])
    expect(page.status().hint).toBe('Copied. Open it in Orivon.')
    expect(page.all().some((node) => node.tag === 'input')).toBe(false)
  })

  it.each(['refused', 'throws', 'absent'] as const)('shows the address selected, from its start, in a read-only field where the clipboard is %s', async (clipboard) => {
    const page = shown({ address: 'https://example.com/about?x=1#y', clipboard })
    pressable(page, 'copy').click()
    await vi.advanceTimersByTimeAsync(0)
    const field = page.all().find((node) => node.tag === 'input')
    expect(field?.value).toBe('https://example.com/about?x=1#y')
    expect(field?.getAttribute('readonly')).toBe('')
    expect(field?.getAttribute('aria-label')).toBe(words.address)
    expect(field?.selected).toBe(true)
    expect(field?.direction, 'selected backwards, so that the view stays at the start').toBe('backward')
    expect(field?.scrollLeft, 'the view is at the start of the address').toBe(0)
    expect(page.world.focused).toBe(field)
    expect(page.status().hint).toBe(words.selected)
    expect(page.world.copied).toEqual([])
    expect(page.world.errors).toEqual([])
  })

  it('replaces the field by the copied message when a later copy works', async () => {
    const page = shown({ address: 'https://example.com/', clipboard: 'works' })
    pressable(page, 'copy').click()
    await vi.advanceTimersByTimeAsync(0)
    expect(page.status().hint).toBe(words.copied)
  })

  it('has no Open and no Try again, and Continue still goes on', () => {
    const page = shown({ address: 'https://example.com/' })
    expect(ids(page)).not.toContain('open')
    expect(ids(page)).not.toContain('again')
    pressable(page, 'continue').click()
    expect(page.world.reloads).toBe(1)
  })

  it('gets the same where the address the page names is one the browser would refuse', () => {
    const page = shown({ address: 'https://a_b.eth.limo/' })
    expect(ids(page)).toEqual(['download', 'copy', 'continue'])
  })
})

describe('a phone', () => {
  it.each([
    ['says it is mobile', { mobile: true }],
    ['says Mobi in its user agent', { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/150.0 Mobile Safari/537.36' }]
  ] as Array<[string, PageOptions]>)('is recognised when it %s, and goes straight to the download address that names the link', (_name, options) => {
    const page = shown(options)
    expect(labels(page)).toEqual(['download:Download Orivon', 'continue:Continue in this browser'])
    expect(page.controls()[0]).toMatchObject({ tag: 'a', href: `${DOWNLOAD}#open=vitalik.eth`, rel: 'noreferrer', referrerpolicy: 'no-referrer' })
    expect(page.all().some((node) => (node.getAttribute('href') ?? '').startsWith('orivon:'))).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('is not taken for a computer when a phone browser says it is not mobile and its agent has no Mobi', () => {
    expect(ids(shown({ mobile: false }))[0]).toBe('open')
    expect(ids(shown({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18 Safari/605.1.15' }))[0]).toBe('open')
  })

  it('has no address to hand over on a site with no address, and offers the copy as on a computer', () => {
    const page = shown({ mobile: true, address: 'https://example.com/' })
    expect(labels(page)[0]).toBe('download:Download Orivon')
    expect(page.controls()[0]?.href).toBe(DOWNLOAD)
    expect(ids(page)).toContain('copy')
  })
})

describe('a tablet', () => {
  const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
  const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36'
  const LINUX = 'Mozilla/5.0 (X11; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0'

  it.each([
    ['an Android tablet in Chrome, which says no Mobile', { userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36', mobile: false, touchPoints: 5 }],
    ['an Android tablet in Chrome that reports nothing of its form', { userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36', touchPoints: 10 }],
    ['an Android tablet in Firefox', { userAgent: 'Mozilla/5.0 (Android 14; Tablet; rv:150.0) Gecko/150.0 Firefox/150.0', touchPoints: 5 }],
    ['an iPad that names itself a Mac and has touch points', { userAgent: MAC, touchPoints: 5 }],
    ['an iPad of a system that names it', { userAgent: 'Mozilla/5.0 (iPad; CPU OS 12_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1 Safari/604.1', touchPoints: 5 }]
  ] as Array<[string, PageOptions]>)('is told what a phone is told, with the download address that names the link: %s', (_name, options) => {
    const page = shown(options)
    expect(labels(page)).toEqual(['download:Download Orivon', 'continue:Continue in this browser'])
    expect(page.controls()[0]).toMatchObject({ tag: 'a', href: `${DOWNLOAD}#open=vitalik.eth`, rel: 'noreferrer', referrerpolicy: 'no-referrer' })
    expect(page.all().some((node) => (node.getAttribute('href') ?? '').startsWith('orivon:'))).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each([
    ['a Mac, which has no touch points', { userAgent: MAC, touchPoints: 0 }],
    ['a Mac in a browser that does not say how many touch points it has', { userAgent: MAC }],
    ['a Windows computer with a touch screen', { userAgent: WINDOWS, touchPoints: 10 }],
    ['a Linux computer with a touch screen', { userAgent: LINUX, touchPoints: 10 }],
    ['a Chromebook with a touch screen', { userAgent: 'Mozilla/5.0 (X11; CrOS x86_64 15917.71.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36', mobile: false, touchPoints: 10 }]
  ] as Array<[string, PageOptions]>)('stays a computer and is offered Open in Orivon: %s', (_name, options) => {
    const page = shown(options)
    expect(ids(page)[0]).toBe('open')
    expect(page.controls()[0]?.href).toBe(OPEN)
  })
})

