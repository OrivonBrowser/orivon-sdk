// The stand-in browser (`page-stand.ts`) itself. Every test of a file `build` writes for a page's handlers rests on it, so each thing it models is held here,
// and each was measured in a real Chromium (a headless one, a page read from a file): a change to a handler file that only passes in a stand that is not a
// browser is no change.
import { describe, expect, it } from 'vitest'
import { StandEvent, StandPage } from './page-stand.ts'
import type { Stand } from './page-stand.ts'

/** An element's event handler properties, as a page script reads and assigns them. */
const held = (element: Stand): Record<string, unknown> => element as unknown as Record<string, unknown>

describe('the order of a dispatch', () => {
  it('runs the document\'s capture listeners before the element\'s own, whichever was added first', () => {
    const page = new StandPage()
    const element = page.element(1)
    const order: string[] = []
    element.addEventListener('load', () => { order.push('element') })
    page.document.addEventListener('load', () => { order.push('document, capture') }, true)
    element.dispatch('load')
    expect(order).toEqual(['document, capture', 'element'])
  })

  it('does not run a document listener that was added without the capture flag: a load does not bubble', () => {
    const page = new StandPage()
    const heard: string[] = []
    page.document.addEventListener('load', () => { heard.push('bubble') })
    page.element(1).dispatch('load')
    expect(heard).toEqual([])
  })

  it('runs the element\'s own listeners in the order they were added', () => {
    const page = new StandPage()
    const element = page.element(1)
    const order: number[] = []
    for (const at of [1, 2, 3]) element.addEventListener('error', () => { order.push(at) })
    element.dispatch('error')
    expect(order).toEqual([1, 2, 3])
  })
})

describe('what a capture listener of the document does to the element before its own listeners run', () => {
  it.each(['load', 'error'])('a function assigned to the element\'s handler property is run for that same %s event, with the element as this', (type) => {
    const page = new StandPage()
    const element = page.element(1)
    const ran: { this: unknown, event: unknown }[] = []
    page.document.addEventListener(type, () => {
      held(element)[`on${type}`] = function (this: unknown, event: unknown) { ran.push({ this: this, event }) }
    }, true)
    const fired = element.dispatch(type)
    expect(ran).toHaveLength(1)
    expect(ran[0]?.this).toBe(element)
    expect(ran[0]?.event).toBe(fired)
  })

  it('a listener added to the element is run for that same event', () => {
    const page = new StandPage()
    const element = page.element(1)
    const ran: StandEvent[] = []
    page.document.addEventListener('load', () => { element.addEventListener('load', (event) => { ran.push(event) }) }, true)
    const fired = element.dispatch('load')
    expect(ran).toEqual([fired])
    expect(ran[0]).toBe(fired)
  })

  it('a handler that took itself off is not run again, and a function assigned after it is run for the next event only', () => {
    const page = new StandPage()
    const element = page.element(1)
    let runs = 0
    held(element).onload = function (this: Stand) { runs += 1; held(this).onload = null }
    element.dispatch('load')
    element.dispatch('load')
    expect(runs).toBe(1)
    held(element).onload = () => { runs += 10 }
    element.dispatch('load')
    expect(runs).toBe(11)
  })

  it('a listener the capture listener removed is not run', () => {
    const page = new StandPage()
    const listener = (): void => { throw new Error('ran') }
    page.document.addEventListener('load', listener, true)
    page.document.removeEventListener('load', listener, true)
    expect(() => page.element(1).dispatch('load')).not.toThrow()
    expect(page.document.held()).toBe(0)
  })
})

describe('the event after its dispatch', () => {
  it('has no target when it is a load: a script, a style sheet link, a preload link or an image reads null from it later', () => {
    const page = new StandPage()
    const element = page.element(1)
    const seen: unknown[] = []
    element.addEventListener('load', (event) => { seen.push(event.target) })
    const fired = element.dispatch('load')
    expect(seen).toEqual([element])
    expect(fired.target).toBeNull()
  })

  it('keeps its target when it is an error, an image\'s included', () => {
    const page = new StandPage()
    const element = page.element(1)
    const fired = element.dispatch('error')
    expect(fired.target).toBe(element)
  })

  it('has its target all through the dispatch, in the document\'s capture listener and in the element\'s', () => {
    const page = new StandPage()
    const element = page.element(1)
    const seen: unknown[] = []
    page.document.addEventListener('load', (event) => { seen.push(event.target) }, true)
    element.addEventListener('load', (event) => { seen.push(event.target) })
    element.dispatch('load')
    expect(seen).toEqual([element, element])
  })
})

describe('the document and the marker', () => {
  it('reads the number a marked element carries, and null from an element that has none', () => {
    const page = new StandPage()
    expect(page.element(7).getAttribute('data-orivon-on')).toBe('7')
    expect(page.element().getAttribute('data-orivon-on')).toBeNull()
    expect(page.element(7).hasAttribute('data-orivon-on')).toBe(true)
  })

  it('finds every element that carries a number, in the order they were made', () => {
    const page = new StandPage()
    const first = page.element(1)
    const second = page.element(1)
    page.element(2)
    expect(page.document.querySelectorAll('[data-orivon-on="1"]')).toEqual([first, second])
  })

  it('tells the page it has been read to its end, to the listeners of either phase, each once, and not to one that was removed', () => {
    const page = new StandPage()
    const order: string[] = []
    const gone = (): void => { order.push('gone') }
    page.document.addEventListener('DOMContentLoaded', () => { order.push('first') })
    page.document.addEventListener('DOMContentLoaded', gone, true)
    page.document.addEventListener('DOMContentLoaded', () => { order.push('last') })
    page.document.removeEventListener('DOMContentLoaded', gone, true)
    page.readParsed()
    expect(order).toEqual(['first', 'last'])
  })

  it('counts the listeners it holds, whichever phase they are for', () => {
    const page = new StandPage()
    expect(page.document.held()).toBe(0)
    page.document.addEventListener('load', () => undefined, true)
    page.document.addEventListener('DOMContentLoaded', () => undefined)
    expect(page.document.held()).toBe(2)
  })
})
