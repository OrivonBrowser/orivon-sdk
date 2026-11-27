import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeEvent, loadPage, pressable } from './gate-dom.ts'
import type { Page, PageOptions } from './gate-dom.ts'
import { sharedCore } from './gate-harness.ts'

const core = sharedCore()
const words = core.WORDS as Record<string, string>
const KEY = 'orivon-gate:state:'
const NAMED = 'https://vitalik.eth.limo/'
const OPEN = 'orivon:open?u=vitalik.eth'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

function shown (options: PageOptions = {}): Page {
  const page = loadPage({ address: NAMED, ...options })
  // The card goes into the document once it has been read.
  page.parse()
  page.settle()
  return page
}

/** The card a site's own `card` mode draws, and the card that page mode leaves after Continue. */
const IN_CARD_MODE: PageOptions = { data: { mode: 'card' } }
const AFTER_CONTINUE: PageOptions = { stored: { [KEY]: 'continue' } }

const tools = (page: Page): string[] => page.all().filter((node) => (node.getAttribute('class') ?? '').split(' ')[0] === 'tool').map((node) => node.getAttribute('aria-label') ?? '')
const ids = (page: Page): string[] => page.controls().map((control) => control.id ?? '?')
const fold = (page: Page): string | null => page.box()?.getAttribute('data-fold') ?? null
const toolButton = (page: Page, label: string): ReturnType<typeof pressable> => {
  const node = page.all().find((one) => one.getAttribute('aria-label') === label)
  if (node === undefined) throw new Error(`no button ${label}`)
  return node
}

describe.each([['card mode', IN_CARD_MODE], ['page mode after Continue', AFTER_CONTINUE]] as Array<[string, PageOptions]>)('the card in %s', (_name, options) => {
  it('is a corner of the site: the mark, the word Orivon, one line and Open in Orivon, and no Continue', () => {
    const page = shown(options)
    expect(page.box()?.getAttribute('aria-label')).toBe('Orivon')
    expect(page.status().line).toBe('This Web3site works best in Orivon.')
    expect(page.controls().map((control) => `${control.id ?? '?'}:${control.text}`)).toEqual(['open:Open in Orivon'])
    expect(page.controls()[0]).toMatchObject({ tag: 'a', href: OPEN, className: 'primary' })
    expect(page.all().some((node) => node.tag === 'img' && node.getAttribute('alt') === '')).toBe(true)
    expect(page.all().some((node) => node.tag === 'span' && node.textContent === 'Orivon')).toBe(true)
    expect(page.all().some((node) => node.tag === 'h1')).toBe(false)
  })

  it('does not take the focus on load', () => {
    expect(shown(options).world.focused).toBeNull()
  })

  it('holds nothing and leaves the site to start', () => {
    const page = shown(options)
    expect(page.world.log).not.toContain('write')
    expect(page.world.log).not.toContain('stop')
    expect(page.document.head.children).toEqual([])
    expect(page.host()?.getAttribute('data-mode')).toBe('card')
    expect(page.host()?.getAttribute('dir')).toBe('ltr')
  })

  it('is unfolded on each load, and folds to a round chip with the mark that unfolds it again', () => {
    const page = shown(options)
    expect(fold(page)).toBe('open')
    const chip = page.all().find((node) => node.getAttribute('class') === 'chip')
    const panel = page.all().find((node) => node.getAttribute('class') === 'panel')
    expect(chip?.getAttribute('hidden')).toBe('')
    expect(panel?.getAttribute('hidden')).toBeNull()
    toolButton(page, words.hide as string).click()
    expect(fold(page)).toBe('folded')
    expect(panel?.getAttribute('hidden')).toBe('')
    expect(chip?.getAttribute('hidden')).toBeNull()
    expect(chip?.descendants().some((node) => node.tag === 'img')).toBe(true)
    expect(chip?.getAttribute('aria-label')).toBe(words.show)
    expect(page.world.focused).toBe(chip)
    chip?.click()
    expect(fold(page)).toBe('open')
    expect(panel?.getAttribute('hidden')).toBeNull()
    expect(page.world.focused).toBe(toolButton(page, words.hide as string))
    expect(fold(shown(options))).toBe('open')
  })

  it('tells a screen reader whether it is open', () => {
    const page = shown(options)
    const hide = toolButton(page, words.hide as string)
    expect(hide.getAttribute('aria-expanded')).toBe('true')
    hide.click()
    expect(hide.getAttribute('aria-expanded')).toBe('false')
  })

  it('goes through the same states as the page, in one line, with no Continue', () => {
    const page = shown(options)
    pressable(page, 'open').click()
    page.flush()
    expect(page.status().line).toBe(words.opening)
    expect(page.controls().map((control) => `${control.id ?? '?'}${control.disabled ? '*' : ''}`)).toEqual(['open*'])
    page.windowEvent('blur')
    page.flush()
    expect(page.status()).toEqual({ line: 'Orivon is opening vitalik.eth. You can close this tab.', hint: words.nothing })
    expect(ids(page)).toEqual(['download', 'again'])
    pressable(page, 'again').click()
    page.flush()
    vi.advanceTimersByTime(core.WAIT_MS)
    page.flush()
    expect(page.status().line).toBe(words.unsure)
    expect(ids(page)).toEqual(['download', 'again'])
    expect(page.world.navigations.map((nav) => nav.href)).toEqual([OPEN, OPEN])
    expect(page.world.reloads).toBe(0)
  })

  it('offers the download and a copy where there is no address to hand over, and goes to a phone\'s download page', () => {
    const none = shown({ ...options, address: 'https://example.com/' })
    expect(ids(none)).toEqual(['download', 'copy'])
    const phone = shown({ ...options, mobile: true })
    expect(ids(phone)).toEqual(['download'])
    expect(phone.controls()[0]?.href).toBe('https://latest.orivonstack.com/#open=vitalik.eth')
  })

  it('shows nothing where its stylesheet failed: a card that is not styled would cover the site', () => {
    const page = loadPage({ address: NAMED, ...options })
    page.settle('error')
    expect(page.box()).toBeUndefined()
  })

  it('listens for no key', () => {
    const page = shown(options)
    for (const type of ['keydown', 'keyup', 'keypress']) expect(page.document.listenerCount(type)).toBe(0)
    page.document.dispatchEvent(new FakeEvent('keydown'))
    expect(page.host()).toBeDefined()
  })
})

describe('closing the card', () => {
  it('is possible in card mode only, for the tab\'s session', () => {
    expect(tools(shown(IN_CARD_MODE))).toEqual([words.hide, words.close])
    expect(tools(shown(AFTER_CONTINUE))).toEqual([words.hide])
  })

  it('removes the card in card mode and remembers it, so the next load draws nothing', () => {
    const page = shown(IN_CARD_MODE)
    toolButton(page, words.close as string).click()
    expect(page.host()).toBeUndefined()
    expect(page.world.stored.get(KEY)).toBe('closed')
    expect(shown({ ...IN_CARD_MODE, stored: Object.fromEntries(page.world.stored) }).host()).toBeUndefined()
  })

  it('removes the card for this load even where the tab cannot remember it', () => {
    const page = shown({ ...IN_CARD_MODE, storage: 'throws', historyRefuses: true })
    toolButton(page, words.close as string).click()
    expect(page.host()).toBeUndefined()
    expect(page.world.errors).toEqual([])
  })

  it('leaves the card in page mode after Continue where it is: it only folds', () => {
    const page = shown(AFTER_CONTINUE)
    for (const node of page.all()) expect(node.getAttribute('aria-label')).not.toBe(words.close)
    toolButton(page, words.hide as string).click()
    page.windowEvent('blur')
    page.flush()
    expect(page.host()).toBeDefined()
    expect(page.box()).toBeDefined()
  })

  it('does not bring the page back in page mode, which only Continue ever took away', () => {
    const page = shown({ stored: { [KEY]: 'closed' } })
    expect(page.box()?.tag).toBe('main')
  })
})

describe('keeping a keyboard visitor\'s place', () => {
  it('moves the focus to the first control when the one that had it is gone', () => {
    const page = shown()
    pressable(page, 'open').click()
    page.flush()
    page.windowEvent('blur')
    page.flush()
    const again = pressable(page, 'again')
    again.focus()
    again.click()
    page.flush()
    expect(page.world.focused?.isConnected).toBe(true)
    expect(page.world.focused?.getAttribute('data-id')).toBe('open')
  })

  it('keeps the focus on a control that is still there', () => {
    const page = shown()
    const goOn = pressable(page, 'continue')
    goOn.focus()
    pressable(page, 'open').click()
    page.flush()
    expect(page.world.focused?.getAttribute('data-id')).toBe('continue')
  })

  it('leaves the focus alone when it was not in the controls', () => {
    const page = shown()
    const heading = page.all().find((node) => node.tag === 'h1')
    pressable(page, 'open').click()
    page.flush()
    expect(page.world.focused).toBe(heading)
  })
})
