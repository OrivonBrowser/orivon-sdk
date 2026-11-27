import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadPage, pressable } from './gate-dom.ts'
import type { Page, PageOptions } from './gate-dom.ts'
import { sharedCore } from './gate-harness.ts'

// A visitor's tab over several loads of one site: what it keeps between them, and the reloads the page asks for. The choice a page just
// made is the choice the next load reads, or the page says nothing was kept and does not reload; and a page that nobody can see starts
// the site once at most, whatever the storage does.

const core = sharedCore()
const words = core.WORDS as Record<string, string>
const KEY = 'orivon-gate:state:'
const NAMED = 'https://vitalik.eth.limo/'
const OTHER = { continue: 'closed', closed: 'continue' } as const
type Choice = keyof typeof OTHER

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

/**
 * What the tab's session storage does, what its history entry does with a marker (`takes` it, `refuses` it, or holds a state the gate cannot
 * add to) and what the browser can say of how a load came (`timing`, the navigation entry where none is given).
 */
interface Place { storage: 'works' | 'full' | 'ignores' | 'throws' | 'forgets', history: 'takes' | 'refuses' | 'foreign', older: boolean, timing?: NonNullable<PageOptions['timing']> }

const PLACES: Array<[string, Place, boolean]> = [
  ['a storage that works', { storage: 'works', history: 'takes', older: false }, true],
  ['a storage that works and holds an older value', { storage: 'works', history: 'takes', older: true }, true],
  ['a storage that is full and holds an older value', { storage: 'full', history: 'takes', older: true }, true],
  ['a storage that is full and holds nothing', { storage: 'full', history: 'takes', older: false }, true],
  ['a storage that ignores a write', { storage: 'ignores', history: 'takes', older: false }, true],
  ['no storage', { storage: 'throws', history: 'takes', older: false }, true],
  ['a full storage with an older value, and a history that refuses a marker', { storage: 'full', history: 'refuses', older: true }, false],
  ['a full storage with an older value, and a history state the gate cannot add to', { storage: 'full', history: 'foreign', older: true }, false],
  ['a full storage with nothing, and a history that refuses a marker', { storage: 'full', history: 'refuses', older: false }, false],
  ['no storage, and a history that refuses a marker', { storage: 'throws', history: 'refuses', older: false }, false]
]

/** One tab: what its storage and its history entry keep from one load to the next, and how many loads and reloads it has had. */
class Tab {
  loads = 0
  reloads = 0
  private stored: Record<string, string>
  private state: unknown
  private reloading = false
  private readonly place: Place
  constructor (place: Place, choice: Choice) {
    this.place = place
    this.stored = place.older ? { [KEY]: OTHER[choice] } : {}
    this.state = place.history === 'foreign' ? 'route' : null
  }
  /** The next load of the page, which is a reload where the last one asked for it. */
  open (options: PageOptions): Page {
    this.loads += 1
    const reloaded = this.reloading
    this.reloading = false
    const timing = this.place.timing === undefined ? {} : { timing: this.place.timing }
    return loadPage({ address: NAMED, storage: this.place.storage === 'forgets' ? 'works' : this.place.storage, stored: this.stored, historyState: this.state, historyRefuses: this.place.history === 'refuses', reloaded, ...timing, ...options })
  }
  /** What a site does that clears session storage once it runs. */
  clear (): void { this.stored = {} }
  /** What the tab keeps once `page` is done; whether the page asked for a reload. */
  end (page: Page): boolean {
    this.stored = this.place.storage === 'forgets' ? {} : Object.fromEntries(page.world.stored)
    this.state = page.world.replaced.length > 0 ? page.world.replaced.at(-1) : this.state
    this.reloading = page.world.reloads > 0
    this.reloads += page.world.reloads
    return this.reloading
  }
}

/** A load whose document was read and whose stylesheet has loaded; `hidden` where a style of the visitor's own hides what the gate draws. */
function visit (tab: Tab, options: PageOptions = {}, hidden = false): Page {
  const page = tab.open(options)
  if (hidden) page.hideGate()
  page.parse()
  page.settle()
  return page
}

const mode = (page: Page): string => page.host()?.getAttribute('data-mode') ?? 'none'

describe('Continue', () => {
  it.each(PLACES)('reloads the page at most once, and the next load does not show the page again: %s', (_name, place, kept) => {
    const tab = new Tab(place, 'continue')
    const seen: string[] = []
    let last: Page | undefined
    for (let round = 0; round < 8; round += 1) {
      const page = visit(tab)
      last = page
      seen.push(mode(page))
      if (mode(page) === 'page') pressable(page, 'continue').click()
      page.flush()
      if (!tab.end(page)) break
    }
    expect(tab.reloads).toBeLessThanOrEqual(1)
    expect(seen).toEqual(kept ? ['page', 'card'] : ['page'])
    if (!kept) {
      expect(last?.status().hint).toBe(words.stuck)
      expect(last?.world.errors).toEqual([])
    }
  })
})

describe('a card the visitor closes', () => {
  it.each(PLACES)('stays closed on the next load where the choice was kept, and reloads nothing: %s', (_name, place, kept) => {
    const tab = new Tab(place, 'closed')
    const first = visit(tab, { data: { mode: 'card' } })
    expect(mode(first)).toBe('card')
    first.all().find((node) => node.getAttribute('aria-label') === words.close)?.click()
    expect(first.world.reloads).toBe(0)
    tab.end(first)
    const next = visit(tab, { data: { mode: 'card' } })
    expect(next.host() === undefined, 'closed, as it was said to be kept').toBe(kept)
    expect(next.world.reloads).toBe(0)
  })
})

describe('a page that nobody can see', () => {
  const FORGETS: [string, Place, boolean] = ['a storage that takes a write and forgets it when the page is loaded again', { storage: 'forgets', history: 'refuses', older: false }, true]

  it.each([...PLACES, FORGETS])('starts the site by a reload once at most, whatever the storage does: %s', (_name, place) => {
    const tab = new Tab(place, 'continue')
    const asked: number[] = []
    for (let round = 0; round < 25; round += 1) {
      const page = visit(tab, {}, true)
      asked.push(page.world.reloads)
      expect(page.world.errors).toEqual([])
      if (!tab.end(page)) break
    }
    expect(Math.max(...asked), 'one load').toBeLessThanOrEqual(1)
    expect(tab.reloads, 'all the loads, with no click').toBeLessThanOrEqual(1)
    expect(tab.loads).toBeLessThanOrEqual(2)
  })

  it('reloads where the choice was kept, and the next load shows the card and holds nothing', () => {
    const tab = new Tab({ storage: 'full', history: 'takes', older: true }, 'continue')
    const first = visit(tab, {}, true)
    expect(first.world.reloads).toBe(1)
    tab.end(first)
    const next = visit(tab, {}, true)
    expect(mode(next)).toBe('card')
    expect(next.world.log).not.toContain('write')
    expect(next.world.reloads).toBe(0)
  })

  it('does not reload where nothing can keep the choice, and leaves what the tab holds as it was', () => {
    const tab = new Tab({ storage: 'full', history: 'refuses', older: true }, 'continue')
    const page = visit(tab, {}, true)
    page.intersect()
    expect(page.world.reloads).toBe(0)
    expect(page.world.stored.get(KEY)).toBe('closed')
    expect(page.world.replaced).toEqual([])
    expect(page.world.errors).toEqual([])
  })

  it('keeps the choice but does not reload a page that is itself a reload, which a storage that forgets would send round again', () => {
    const page = loadPage({ address: NAMED, reloaded: true })
    page.hideGate()
    page.settle()
    expect(page.world.reloads).toBe(0)
    expect(page.world.stored.get(KEY)).toBe('continue')
    const first = loadPage({ address: NAMED })
    first.hideGate()
    first.settle()
    expect(first.world.reloads).toBe(1)
  })

  it('reads the older `performance.navigation` where the browser has no navigation entry: a reload is not reloaded, a first visit and Back are', () => {
    const asks = (reloaded: boolean | 'back'): number => {
      const page = loadPage({ address: NAMED, reloaded, timing: 'older' })
      page.hideGate()
      page.settle()
      return page.world.reloads
    }
    expect([asks(false), asks('back'), asks(true)]).toEqual([1, 1, 0])
    for (const timing of ['entry', 'older'] as const) {
      const page = loadPage({ address: NAMED, reloaded: true, timing })
      page.hideGate()
      page.settle()
      expect(page.world.stored.get(KEY), timing).toBe('continue')
    }
  })

  it.each(['empty', 'none', 'throws'] as const)('keeps the choice and reloads nothing where the browser cannot say whether a load is a reload (%s): the page stays blank', (timing) => {
    for (const reloaded of [false, true]) {
      const page = loadPage({ address: NAMED, reloaded, timing })
      page.hideGate()
      page.settle()
      expect(page.world.reloads).toBe(0)
      expect(page.world.stored.get(KEY)).toBe('continue')
      expect(page.world.errors).toEqual([])
      expect(mode(page)).toBe('page')
    }
  })

  it('shows the page again after a site cleared session storage, and a page nobody can see stays blank at a reload', () => {
    const tab = new Tab({ storage: 'works', history: 'refuses', older: false }, 'continue')
    const first = visit(tab, {}, true)
    expect(first.world.reloads).toBe(1)
    tab.end(first)
    const second = visit(tab)
    expect(mode(second)).toBe('card')
    tab.end(second)
    tab.clear()
    const third = visit(tab)
    expect(mode(third)).toBe('page')
    tab.end(third)
    tab.clear()
    const reload = visit(tab, { reloaded: true }, true)
    expect(mode(reload)).toBe('page')
    expect(reload.world.reloads).toBe(0)
  })
})

describe('a page that nobody can see, in every browser', () => {
  const TIMINGS = ['entry', 'older', 'empty', 'none', 'throws'] as const
  const ROWS = TIMINGS.flatMap((timing) => (['works', 'forgets'] as const).flatMap((storage) => (['takes', 'refuses'] as const).map((history): [string, Place, boolean] => [
    `${timing}: storage that ${storage === 'works' ? 'keeps' : 'forgets'}, history that ${history} a marker`, { storage, history, older: false, timing }, timing === 'entry' || timing === 'older'
  ])))

  it.each(ROWS)('starts the site by one reload with no click at most over 25 loads, and none where the browser cannot tell a reload: %s', (_name, place, tells) => {
    const tab = new Tab(place, 'continue')
    const shown: string[] = []
    for (let round = 0; round < 25; round += 1) {
      const page = visit(tab, {}, true)
      expect(page.world.errors).toEqual([])
      shown.push(mode(page))
      if (!tab.end(page)) break
    }
    expect(tab.reloads, 'reloads with no click').toBe(tells ? 1 : 0)
    expect(shown, 'what each load shows: the page it could not show, then the card where the choice was kept, else the same blank page').toEqual(tells ? ['page', place.storage === 'works' ? 'card' : 'page'] : ['page'])
  })
})
