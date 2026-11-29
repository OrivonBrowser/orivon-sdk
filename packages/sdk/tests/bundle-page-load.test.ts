// The file `listenerFile` writes, run against a stand-in document: a `load` handler on a style sheet link or an image runs once for each load of the
// element, whether the file ran before the load, while its event was still waiting to be dispatched, or after it.
import { describe, expect, it } from 'vitest'
import { listenerFile } from '../src/bundle/page-handlers.ts'
import type { HandlerRow } from '../src/bundle/page-handlers.ts'

type Listener = (this: Stand, event: StandEvent) => void

class StandEvent {
  defaultPrevented = false
  readonly type: string
  constructor (type: string) { this.type = type }
  preventDefault (): void { this.defaultPrevented = true }
}

/** An element, or the window, as far as the file looks at it: listeners by type, and the properties it reads. */
class Stand {
  id = ''
  sheet: object | null = null
  complete = false
  naturalWidth = 0
  currentSrc = ''
  rel = ''
  private readonly listeners = new Map<string, Listener[]>()
  addEventListener (type: string, listener: Listener): void { this.listeners.set(type, [...this.listeners.get(type) ?? [], listener]) }
  /** The browser dispatching an event of `type` at this element; the event it handed over. */
  dispatch (type: string): StandEvent {
    const event = new StandEvent(type)
    for (const listener of this.listeners.get(type) ?? []) listener.call(this, event)
    return event
  }
}

interface Ran { this: unknown, type: string }

/** Runs the file written for `rows` with the elements marked as `marked` says (a marker number to its elements); `seen` collects what each handler recorded. */
function runFile (rows: readonly HandlerRow[], marked: Readonly<Record<number, Stand[]>>, window = new Stand()): Ran[] {
  const seen: Ran[] = []
  const document = { querySelectorAll: (selector: string) => marked[Number(/"(\d+)"/.exec(selector)?.[1])] ?? [] }
  new Function('document', 'window', 'Event', 'seen', listenerFile('index.html', rows))(document, window, StandEvent, seen)
  return seen
}

const RECORD = 'seen.push({ this: this, type: event.type })'
const loadRow = (code = RECORD): HandlerRow => ({ id: 1, event: 'load', window: false, code })

/** One kind of element that holds a load: how it is made to hold one, and to hold none. */
interface Kind {
  name: string
  make: () => Stand
  /** The element has finished load number `n`: a style sheet holds a sheet of its own, an image the address it loaded. */
  finish: (element: Stand, n: number) => void
  empty: (element: Stand) => void
}
const KINDS: Kind[] = [
  {
    name: 'a style sheet link',
    make: () => Object.assign(new Stand(), { rel: 'stylesheet' }),
    finish: (element, n) => { element.sheet = { load: n } },
    empty: (element) => { element.sheet = null }
  },
  {
    name: 'an image',
    make: () => new Stand(),
    finish: (element, n) => { element.complete = true; element.naturalWidth = 16; element.currentSrc = `https://site.invalid/a-${String(n)}.png` },
    empty: (element) => { element.complete = false; element.naturalWidth = 0; element.currentSrc = '' }
  }
]

describe.each(KINDS)('a load handler on $name', (kind) => {
  /** An element of this kind that holds no load yet. */
  function fresh (): Stand {
    const element = kind.make()
    kind.empty(element)
    return element
  }

  it('runs once when the element was loaded and its event is still waiting to be dispatched when the file runs', () => {
    const element = fresh()
    kind.finish(element, 1)
    const seen = runFile([loadRow()], { 1: [element] })
    expect(seen).toHaveLength(1)
    element.dispatch('load')
    expect(seen).toHaveLength(1)
  })

  it('runs once when the element was loaded and its event was dispatched before the file ran', () => {
    const element = fresh()
    kind.finish(element, 1)
    const seen = runFile([loadRow()], { 1: [element] })
    expect(seen).toHaveLength(1)
  })

  it('runs once when the element is not loaded as the file runs, and then its event comes', () => {
    const element = fresh()
    const seen = runFile([loadRow()], { 1: [element] })
    expect(seen).toHaveLength(0)
    kind.finish(element, 1)
    element.dispatch('load')
    expect(seen).toHaveLength(1)
  })

  it.each([
    ['its event still waiting', true],
    ['its event dispatched before the file ran', false]
  ])('runs again at a later load of the same element, after a first load with %s', (_name, waiting) => {
    const element = fresh()
    kind.finish(element, 1)
    const seen = runFile([loadRow()], { 1: [element] })
    if (waiting) element.dispatch('load')
    expect(seen).toHaveLength(1)
    kind.finish(element, 2)
    element.dispatch('load')
    expect(seen).toHaveLength(2)
    kind.finish(element, 3)
    element.dispatch('load')
    expect(seen).toHaveLength(3)
  })

  it('runs again at a second load after one the file heard as it came', () => {
    const element = fresh()
    const seen = runFile([loadRow()], { 1: [element] })
    kind.finish(element, 1)
    element.dispatch('load')
    kind.finish(element, 2)
    element.dispatch('load')
    expect(seen).toHaveLength(2)
  })

  it('keeps this, the event and return false, for the call at once and for the event alike', () => {
    const element = fresh()
    kind.finish(element, 1)
    const seen = runFile([loadRow('seen.push({ this: this, type: event.type }); return false')], { 1: [element] })
    expect(seen).toEqual([{ this: element, type: 'load' }])
    kind.finish(element, 2)
    expect(element.dispatch('load').defaultPrevented).toBe(true)
    expect(seen).toEqual([{ this: element, type: 'load' }, { this: element, type: 'load' }])
  })

  it('does not stand for the element a handler of another event listens at: a click runs when it is dispatched and never at once', () => {
    const element = fresh()
    kind.finish(element, 1)
    const seen = runFile([{ id: 1, event: 'click', window: false, code: RECORD }], { 1: [element] })
    expect(seen).toHaveLength(0)
    element.dispatch('click')
    element.dispatch('click')
    expect(seen.map((ran) => ran.type)).toEqual(['click', 'click'])
  })
})

describe('a load handler of the window (<body onload>)', () => {
  it('is added to the window, is not called at once, and runs at each event of the window', () => {
    const window = new Stand()
    window.sheet = { load: 1 }
    const seen = runFile([{ id: 1, event: 'load', window: true, code: RECORD }], { 1: [new Stand()] }, window)
    expect(seen).toHaveLength(0)
    window.dispatch('load')
    window.dispatch('load')
    expect(seen).toHaveLength(2)
  })
})

describe('a load handler on an element that holds no sheet and no image', () => {
  it('is only added: a link that preloads a style sheet has no sheet, so a load that came before the file ran is not heard (documents what it does today)', () => {
    const link = Object.assign(new Stand(), { rel: 'preload' })
    const seen = runFile([loadRow('this.rel = "stylesheet"; seen.push({ this: this, type: event.type })')], { 1: [link] })
    expect(seen).toHaveLength(0)
    expect(link.rel).toBe('preload')
  })

  it('hears a preload whose event comes after the file ran', () => {
    const link = Object.assign(new Stand(), { rel: 'preload' })
    const seen = runFile([loadRow('this.rel = "stylesheet"; seen.push({ this: this, type: event.type })')], { 1: [link] })
    link.dispatch('load')
    expect(seen).toHaveLength(1)
    expect(link.rel).toBe('stylesheet')
  })
})

describe('an image reloaded from the address of its first load', () => {
  const image = (): Stand => {
    const element = KINDS[1]?.make() as Stand
    KINDS[1]?.finish(element, 1)
    return element
  }

  it('runs the handler for the second load when the event of the first came after the file ran', () => {
    const element = image()
    const seen = runFile([loadRow()], { 1: [element] })
    element.dispatch('load')
    element.dispatch('load')
    expect(seen).toHaveLength(2)
  })

  it('has the event of the second load skipped when the first load was dispatched before the file ran: the address is all an image offers to tell them by (documents what it does today)', () => {
    const element = image()
    const seen = runFile([loadRow()], { 1: [element] })
    element.dispatch('load')
    expect(seen).toHaveLength(1)
  })
})
