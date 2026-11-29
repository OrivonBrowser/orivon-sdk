// The two files `build` writes for the handlers of a page, run against a stand-in browser (`page-stand.ts`): the recorder, which stands ahead of the first
// element that fires a load or an error by itself, and the handlers file at the end of the body. An event an element fires before the handlers file runs
// is run once when it does, with the event itself; one that comes after is heard once. Never both, never neither.
import { describe, expect, it, vi } from 'vitest'
import { RECORD, StandPage, rowOf } from './page-stand.ts'
import type { Stand, StandEvent } from './page-stand.ts'

/** The events each handler was given, in order: the very objects, not equal ones. */
function expectEvents (page: StandPage, expected: readonly StandEvent[]): void {
  expect(page.seen).toHaveLength(expected.length)
  expected.forEach((event, at) => { expect(page.seen[at]?.event).toBe(event) })
}

/** One kind of element that fires an event by itself, and the event its handler is written for. */
interface Kind {
  name: string
  event: string
  make: (page: StandPage) => Stand
}
const KINDS: readonly Kind[] = [
  { name: 'a style sheet link', event: 'load', make: (page) => page.element(1, { rel: 'stylesheet' }) },
  { name: 'a link that preloads a style sheet', event: 'load', make: (page) => page.element(1, { rel: 'preload' }) },
  { name: 'an image that loads', event: 'load', make: (page) => page.element(1) },
  { name: 'an image that fails', event: 'error', make: (page) => page.element(1) },
  { name: 'a script that loads', event: 'load', make: (page) => page.element(1) },
  { name: 'a script that fails', event: 'error', make: (page) => page.element(1) },
  { name: 'an iframe', event: 'load', make: (page) => page.element(1) },
  { name: 'a video', event: 'loadeddata', make: (page) => page.element(1) }
]

/** A page whose recorder ran before its first element, and the element. */
function recorded (kind: Kind): { page: StandPage, element: Stand } {
  const page = new StandPage()
  page.runRecorder()
  return { page, element: kind.make(page) }
}

describe.each(KINDS)('a $event handler on $name', (kind) => {
  it('runs once, with the event itself and the element as this, for the event it fired before the handlers file ran', () => {
    const { page, element } = recorded(kind)
    const fired = element.dispatch(kind.event)
    page.runHandlers([rowOf(kind.event)])
    expectEvents(page, [fired])
    expect(page.seen[0]?.this).toBe(element)
  })

  it('runs once, with the event itself, for the event it fires after the handlers file ran, and the recorder is gone by then', () => {
    const { page, element } = recorded(kind)
    page.runHandlers([rowOf(kind.event)])
    expect(page.recorded()).toBeUndefined()
    expect(page.document.held()).toBe(0)
    const fired = element.dispatch(kind.event)
    expectEvents(page, [fired])
    expect(page.seen[0]?.this).toBe(element)
  })

  it('runs once for each of a first and a later event before the file ran, in the order they fired', () => {
    const { page, element } = recorded(kind)
    const first = element.dispatch(kind.event)
    const later = element.dispatch(kind.event)
    page.runHandlers([rowOf(kind.event)])
    expectEvents(page, [first, later])
  })

  it('runs once for an event before the file and once for one after it, in the order they fired', () => {
    const { page, element } = recorded(kind)
    const before = element.dispatch(kind.event)
    page.runHandlers([rowOf(kind.event)])
    const after = element.dispatch(kind.event)
    expectEvents(page, [before, after])
  })

  it('keeps this, the event and return false, for the event it replays and for the event it hears alike', () => {
    const { page, element } = recorded(kind)
    const before = element.dispatch(kind.event)
    page.runHandlers([rowOf(kind.event, `${RECORD}; return false`)])
    expect(before.defaultPrevented).toBe(true)
    const after = element.dispatch(kind.event)
    expect(after.defaultPrevented).toBe(true)
    expectEvents(page, [before, after])
    expect(page.seen.map((ran) => ran.this)).toEqual([element, element])
  })

  it('is not given what another element fired, whose marker is another number', () => {
    const { page, element } = recorded(kind)
    const other = page.element(2)
    other.dispatch(kind.event)
    element.dispatch(kind.event)
    page.runHandlers([rowOf(kind.event)])
    expect(page.seen).toHaveLength(1)
    expect(page.seen[0]?.this).toBe(element)
    other.dispatch(kind.event)
    expect(page.seen).toHaveLength(1)
  })

  it('is given each element its own events when elements share one marker number, as the clones of an element do', () => {
    const page = new StandPage()
    page.runRecorder()
    const first = kind.make(page)
    const second = kind.make(page)
    const fromFirst = first.dispatch(kind.event)
    const fromSecond = second.dispatch(kind.event)
    page.runHandlers([rowOf(kind.event)])
    expectEvents(page, [fromFirst, fromSecond])
    expect(page.seen.map((ran) => ran.this)).toEqual([first, second])
    const later = second.dispatch(kind.event)
    expectEvents(page, [fromFirst, fromSecond, later])
    expect(page.seen[2]?.this).toBe(second)
  })

  it('is not given an event of another type that the element fired, in a file that replays for other rows too', () => {
    const { page, element } = recorded(kind)
    const other = page.element(2)
    element.dispatch(kind.event)
    page.runHandlers([rowOf('click'), rowOf(kind.event, RECORD, 2)])
    expect(page.seen).toHaveLength(0)
    const click = element.dispatch('click')
    expectEvents(page, [click])
    expect(page.seen[0]?.this).toBe(element)
    other.dispatch(kind.event)
    expect(page.seen).toHaveLength(2)
  })
})

describe('a preload link switched by its own load', () => {
  const SWITCH = `this.rel = "stylesheet"; ${RECORD}`

  it('is switched when the load came before the file ran, which the element held nothing to show', () => {
    const page = new StandPage()
    page.runRecorder()
    const link = page.element(1, { rel: 'preload' })
    const fired = link.dispatch('load')
    page.runHandlers([rowOf('load', SWITCH)])
    expect(link.rel).toBe('stylesheet')
    expectEvents(page, [fired])
  })

  it('is switched when the load comes after the file ran', () => {
    const page = new StandPage()
    page.runRecorder()
    const link = page.element(1, { rel: 'preload' })
    page.runHandlers([rowOf('load', SWITCH)])
    expect(link.rel).toBe('preload')
    link.dispatch('load')
    expect(link.rel).toBe('stylesheet')
    expect(page.seen).toHaveLength(1)
  })
})

describe('an image reloaded from the address of its first load', () => {
  it('runs the handler for each of the two loads whichever side of the file they fall on: they are told apart by the events, not by an address', () => {
    const page = new StandPage()
    page.runRecorder()
    const image = page.element(1)
    const first = image.dispatch('load')
    page.runHandlers([rowOf('load')])
    const second = image.dispatch('load')
    expectEvents(page, [first, second])
  })

  it('runs it twice for two loads that came before the file ran', () => {
    const page = new StandPage()
    page.runRecorder()
    const image = page.element(1)
    const first = image.dispatch('load')
    const second = image.dispatch('load')
    page.runHandlers([rowOf('load')])
    expectEvents(page, [first, second])
  })
})

describe('what the handlers file makes of the recorder', () => {
  it('replays nothing and hears what comes, when the recorder never ran', () => {
    const page = new StandPage()
    const element = page.element(1)
    element.dispatch('load')
    page.runHandlers([rowOf('load')])
    expect(page.seen).toHaveLength(0)
    const fired = element.dispatch('load')
    expectEvents(page, [fired])
  })

  it('stops the recorder and takes its name away when every row is attached, and a second run of the file replays nothing', () => {
    const page = new StandPage()
    page.runRecorder()
    const element = page.element(1)
    const fired = element.dispatch('error')
    expect(page.document.held()).toBeGreaterThan(0)
    expect(page.recorded()?.events).toHaveLength(1)
    expect(page.recorded()?.events[0]).toBe(fired)
    page.runHandlers([rowOf('error')])
    expect(page.document.held()).toBe(0)
    expect(page.recorded()).toBeUndefined()
    page.runHandlers([rowOf('error')])
    expectEvents(page, [fired])
  })

  it('runs once, never again and never at once, an event that a handler fires at its own element while it is replayed', () => {
    const page = new StandPage()
    page.runRecorder()
    const element = page.element(1)
    element.dispatch('error')
    page.runHandlers([rowOf('error', `${RECORD}; if (seen.length < 3) this.dispatch('error')`)])
    expect(page.seen).toHaveLength(3)
    expect(new Set(page.seen.map((ran) => ran.event)).size).toBe(3)
  })

  it('keeps going when a handler throws as it is replayed: the error is reported, and every other row is attached', () => {
    const page = new StandPage()
    page.runRecorder()
    const broken = page.element(1)
    const other = page.element(2)
    broken.dispatch('error')
    page.runHandlers([rowOf('error', 'throw new Error("boom")'), rowOf('error', RECORD, 2)])
    expect(page.errors).toHaveLength(1)
    expect((page.errors[0] as Error).message).toBe('boom')
    const fired = other.dispatch('error')
    expectEvents(page, [fired])
  })

  it('throws the error later when the window has no reportError, and still attaches every row', () => {
    vi.useFakeTimers()
    try {
      const page = new StandPage()
      Object.assign(page.window, { reportError: undefined })
      page.runRecorder()
      const broken = page.element(1)
      const other = page.element(2)
      broken.dispatch('error')
      page.runHandlers([rowOf('error', 'throw new Error("boom")'), rowOf('error', RECORD, 2)])
      expect(() => { vi.runAllTimers() }).toThrow('boom')
      other.dispatch('error')
      expect(page.seen).toHaveLength(1)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('a click handler, and a load handler of the window (<body onload>)', () => {
  it('a click runs when it is dispatched and never at once', () => {
    const { page, element } = recorded(KINDS[2] as Kind)
    page.runHandlers([rowOf('click')])
    expect(page.seen).toHaveLength(0)
    element.dispatch('click')
    element.dispatch('click')
    expect(page.seen.map((ran) => ran.event.type)).toEqual(['click', 'click'])
  })

  it('is added to the window, is not replayed and not recorded, and runs at each event of the window', () => {
    const page = new StandPage()
    page.runRecorder()
    page.window.dispatch('load')
    expect(page.recorded()?.events).toEqual([])
    page.runHandlers([{ id: 1, event: 'load', window: true, code: RECORD }])
    expect(page.seen).toHaveLength(0)
    page.window.dispatch('load')
    page.window.dispatch('load')
    expect(page.seen).toHaveLength(2)
  })
})
