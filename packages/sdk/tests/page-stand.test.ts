// The stand-in browser (`page-stand.ts`) itself. Every test of a file `build` writes for a page's handlers rests on it, so each thing it models is held here,
// and each was measured in a real Chromium (a headless one, a page read from a file): a change to a handler file that only passes in a stand that is not a
// browser is no change. What the stand models of the tree (an event that goes up from its target, a copy of an element, an element outside the page, a shadow tree
// that an event leaves only when it is composed) is the DOM standard's, and `heard/` and `copies/` of the proof project read it in three engines.
import { describe, expect, it } from 'vitest'
import { StandEvent } from './page-stand.ts'
import { StandPage } from './page-stand-page.ts'
import type { Stand, StandRoot } from './page-stand.ts'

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
    expect(page.element(7).getAttribute('onorivon')).toBe('7')
    expect(page.element().getAttribute('onorivon')).toBeNull()
    expect(page.element(7).hasAttribute('onorivon')).toBe(true)
  })

  it('finds every element that carries a number, in the order they were made', () => {
    const page = new StandPage()
    const first = page.element(1)
    const second = page.element(1)
    page.element(2)
    expect(page.document.querySelectorAll('[onorivon="1"]')).toEqual([first, second])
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

describe('an event that goes up from its target', () => {
  it('reaches the elements that hold its target, after the target\'s own listeners, with each element as this and the target unchanged', () => {
    const page = new StandPage()
    const outer = page.element(1)
    const middle = outer.append(page.element())
    const inner = middle.append(page.element())
    const order: unknown[] = []
    for (const element of [outer, middle, inner]) element.addEventListener('click', function (this: Stand, event) { order.push([this, event.target]) })
    inner.dispatch('click')
    expect(order).toEqual([[inner, inner], [middle, inner], [outer, inner]])
  })

  it('runs a handler property of an ancestor that a capture listener of the document set while the event passed', () => {
    const page = new StandPage()
    const outer = page.element(1)
    const inner = outer.append(page.element())
    const ran: unknown[] = []
    page.document.addEventListener('click', () => { held(outer).onclick = function (this: unknown) { ran.push(this) } }, true)
    inner.dispatch('click')
    expect(ran).toEqual([outer])
  })

  it.each(['load', 'error', 'loadeddata', 'play', 'ended', 'focus'])('stays at its target when it is a %s: no element that holds it hears it', (type) => {
    const page = new StandPage()
    const outer = page.element(1)
    const inner = outer.append(page.element())
    const heard: string[] = []
    outer.addEventListener(type, () => { heard.push('outer') })
    inner.addEventListener(type, () => { heard.push('inner') })
    inner.dispatch(type)
    expect(heard).toEqual(['inner'])
  })

  it('reaches a document listener of the bubble phase last, when it bubbles, and never when it does not', () => {
    const page = new StandPage()
    const element = page.element(1)
    const order: string[] = []
    page.document.addEventListener('click', () => { order.push('document, bubble') })
    page.document.addEventListener('load', () => { order.push('document, bubble') })
    element.addEventListener('click', () => { order.push('element') })
    element.dispatch('click')
    element.dispatch('load')
    expect(order).toEqual(['element', 'document, bubble'])
  })

  it('goes through the document\'s capture listeners once, before any listener of an element', () => {
    const page = new StandPage()
    const outer = page.element(1)
    const inner = outer.append(page.element())
    const order: string[] = []
    outer.addEventListener('click', () => { order.push('outer') })
    page.document.addEventListener('click', () => { order.push('document') }, true)
    inner.dispatch('click')
    expect(order).toEqual(['document', 'outer'])
  })
})

describe('an element that is in the page and one that is not', () => {
  it('passes its events to the document when it is made in the page, and not when it was never put in it', () => {
    const page = new StandPage()
    const heard: string[] = []
    page.document.addEventListener('click', () => { heard.push('document') }, true)
    page.element(1).dispatch('click')
    page.element(1, { detached: true }).dispatch('click')
    expect(heard).toEqual(['document'])
  })

  it('is heard by the document, and found by a query, once it has been put in the page', () => {
    const page = new StandPage()
    const apart = page.element(1, { detached: true })
    expect(page.document.querySelectorAll('[onorivon="1"]')).toEqual([])
    const parent = page.element()
    parent.append(apart)
    const heard: unknown[] = []
    page.document.addEventListener('click', (event) => { heard.push(event.target) }, true)
    apart.dispatch('click')
    expect(heard).toEqual([apart])
    expect(page.document.querySelectorAll('[onorivon="1"]')).toEqual([apart])
  })

  it('has a copy that carries its attributes and nothing it had been given: no listener, no handler property, no place in the page', () => {
    const page = new StandPage()
    const original = page.element(1, { rel: 'preload' })
    const ran: string[] = []
    held(original).onclick = () => { ran.push('property') }
    original.addEventListener('click', () => { ran.push('listener') })
    const copy = original.clone()
    expect(copy.getAttribute('onorivon')).toBe('1')
    expect(copy.rel).toBe('preload')
    expect(held(copy).onclick).toBeNull()
    expect(copy.parentNode).toBeNull()
    copy.dispatch('click')
    expect(ran).toEqual([])
    expect(page.document.querySelectorAll('[onorivon="1"]')).toEqual([original])
  })
})

describe('the document and an event of a page\'s own', () => {
  it('runs the listeners of a type, once each, for an event a script dispatches at it: the capture listeners first, as at the target in a browser, then the others in the order they were added', () => {
    const page = new StandPage()
    const order: string[] = []
    page.document.addEventListener('orivon-test', () => { order.push('first') })
    page.document.addEventListener('orivon-test', () => { order.push('second') }, true)
    page.document.addEventListener('other', () => { order.push('other') })
    page.document.dispatchEvent(new Event('orivon-test'))
    expect(order).toEqual(['second', 'first'])
  })

  it('takes a capture listener added with an options object as one for the capture phase, and says whether it is passive', () => {
    const page = new StandPage()
    const heard: string[] = []
    page.document.addEventListener('wheel', () => { heard.push('capture') }, { capture: true, passive: true })
    page.document.addEventListener('wheel', () => { heard.push('bubble') }, { passive: true })
    page.element(1).dispatch('wheel')
    expect(heard).toEqual(['capture', 'bubble'])
    expect(page.document.passive('wheel')).toEqual([true, true])
  })

  it('lists every element that carries a marker for a selector that names none, and those of one marker for a selector that names it', () => {
    const page = new StandPage()
    const one = page.element(1)
    const two = page.element(2)
    const again = page.element(1)
    page.element()
    expect(page.document.querySelectorAll('[onorivon]')).toEqual([one, two, again])
    expect(page.document.querySelectorAll('[onorivon="1"]')).toEqual([one, again])
  })
})

describe('a shadow tree', () => {
  /** A host in the page with a shadow tree of the mode, and an element in the tree that carries the marker 1 and is in no page of its own. */
  function treeOf (mode: 'open' | 'closed'): { page: StandPage, host: Stand, root: StandRoot, inner: Stand } {
    const page = new StandPage()
    const host = page.element()
    const root = host.attachShadow(mode)
    const inner = root.append(page.element(1, { detached: true }))
    return { page, host, root, inner }
  }
  /** The nodes of a path, as the very objects, in order. */
  const same = (path: unknown[], expected: unknown[]): void => {
    expect(path).toHaveLength(expected.length)
    expected.forEach((node, at) => { expect(path[at]).toBe(node) })
  }

  it('lets an event that is composed leave an open tree: the document hears it with the host as its target, and the path it reads holds the elements of the tree', () => {
    const { page, host, root, inner } = treeOf('open')
    const seen: { target: unknown, path: unknown[] }[] = []
    page.document.addEventListener('click', (event) => { seen.push({ target: event.target, path: event.composedPath() }) }, true)
    inner.dispatch('click')
    expect(seen).toHaveLength(1)
    expect(seen[0]?.target).toBe(host)
    same(seen[0]?.path ?? [], [inner, root, host, page.document])
  })

  it('keeps an event that is not composed in the tree: the document hears nothing of it, and neither does the host, while the elements of the tree hear it where they stand', () => {
    const { page, host, inner } = treeOf('open')
    const heard: string[] = []
    page.document.addEventListener('click', () => { heard.push('document') }, true)
    host.addEventListener('click', () => { heard.push('host') })
    inner.addEventListener('click', () => { heard.push('inner') })
    inner.dispatch('click', new StandEvent('click', false))
    expect(heard).toEqual(['inner'])
  })

  it.each(['click', 'input', 'keydown', 'mouseover', 'focus', 'blur'])('makes a %s composed, as a browser does', (type) => {
    expect(new StandEvent(type).composed).toBe(true)
  })

  it.each(['load', 'error', 'abort', 'canplay', 'change', 'submit', 'toggle', 'scroll'])('makes a %s that is not composed, as a browser does, and lets a case say otherwise', (type) => {
    expect(new StandEvent(type).composed).toBe(false)
    expect(new StandEvent(type, true).composed).toBe(true)
  })

  it('shows the document the host and not the elements of a closed tree: its target is the host, and the path it reads has none of the tree', () => {
    const { page, host, inner } = treeOf('closed')
    const seen: { target: unknown, path: unknown[] }[] = []
    page.document.addEventListener('click', (event) => { seen.push({ target: event.target, path: event.composedPath() }) }, true)
    inner.dispatch('click')
    expect(seen).toHaveLength(1)
    expect(seen[0]?.target).toBe(host)
    same(seen[0]?.path ?? [], [host, page.document])
  })

  it('shows a listener inside a closed tree the whole path, and its own target, as it shows an open one', () => {
    const { host, root, inner } = treeOf('closed')
    const seen: { target: unknown, path: unknown[] }[] = []
    inner.addEventListener('click', (event) => { seen.push({ target: event.target, path: event.composedPath() }) })
    inner.dispatch('click')
    expect(seen[0]?.target).toBe(inner)
    expect(seen[0]?.path.slice(0, 3)).toEqual([inner, root, host])
  })

  it('reads the host\'s own listeners the host as the event\'s target, whatever element of an open tree it came from', () => {
    const { host, inner } = treeOf('open')
    const seen: unknown[] = []
    host.addEventListener('click', (event) => { seen.push(event.target) })
    inner.dispatch('click')
    expect(seen).toEqual([host])
  })

  it('has no path outside a dispatch, and has the target again after it', () => {
    const { host, inner } = treeOf('open')
    const fired = new StandEvent('click')
    expect(fired.composedPath()).toEqual([])
    inner.dispatch('click', fired)
    expect(fired.composedPath()).toEqual([])
    expect(fired.target).toBe(inner)
    expect(host.shadowRoot).not.toBeNull()
  })

  it('gives a path for an element of the page itself that is the target, the elements that hold it, and the document: what walking parentNode from the target gives', () => {
    const page = new StandPage()
    const outer = page.element(1)
    const middle = outer.append(page.element())
    const inner = middle.append(page.element())
    const seen: unknown[][] = []
    page.document.addEventListener('click', (event) => { seen.push(event.composedPath()) }, true)
    inner.dispatch('click')
    same(seen[0] ?? [], [inner, middle, outer, page.document])
  })

  it('passes nothing to the document from a tree whose host is not in the page, composed or not', () => {
    const page = new StandPage()
    const apart = page.element(1, { detached: true })
    const inner = apart.attachShadow('open').append(page.element(1, { detached: true }))
    const heard: string[] = []
    page.document.addEventListener('click', () => { heard.push('document') }, true)
    inner.dispatch('click')
    inner.dispatch('click', new StandEvent('click', false))
    expect(heard).toEqual([])
  })

  it('is put in the page with its host: its elements pass their events to the document, and a query of the document never finds one of them', () => {
    const page = new StandPage()
    const apart = page.element(1, { detached: true })
    const inner = apart.attachShadow('open').append(page.element(1, { detached: true }))
    const heard: string[] = []
    page.document.addEventListener('click', () => { heard.push('document') }, true)
    inner.dispatch('click')
    expect(heard).toEqual([])
    page.document.connect(apart)
    inner.dispatch('click')
    expect(heard).toEqual(['document'])
    expect(page.document.querySelectorAll('[onorivon]')).toEqual([apart])
  })

  it('gives a tree inside a tree the same: the document reads the outermost host as the target, and a closed tree between hides what is under it', () => {
    const page = new StandPage()
    const outerHost = page.element()
    const outerRoot = outerHost.attachShadow('closed')
    const innerHost = outerRoot.append(page.element(1, { detached: true }))
    const innerRoot = innerHost.attachShadow('open')
    const deep = innerRoot.append(page.element(1, { detached: true }))
    const seen: { target: unknown, path: unknown[] }[] = []
    page.document.addEventListener('click', (event) => { seen.push({ target: event.target, path: event.composedPath() }) }, true)
    deep.dispatch('click')
    expect(seen[0]?.target).toBe(outerHost)
    same(seen[0]?.path ?? [], [outerHost, page.document])
    const inside: unknown[] = []
    innerHost.addEventListener('click', (event) => { inside.push(event.target) })
    deep.dispatch('click')
    expect(inside).toEqual([innerHost])
  })
})

describe('the window in the path of an event fired at the document', () => {
  /** The order a page's listeners ran in at one document event: a letter for each, added in the order the case says. */
  function order (type: string, adds: readonly (readonly ['document' | 'window', boolean, string])[]): string[] {
    const page = new StandPage()
    const ran: string[] = []
    for (const [place, capture, letter] of adds) {
      const holder = place === 'window' ? page.window : page.document
      holder.addEventListener(type, () => { ran.push(letter) }, capture)
    }
    page.document.fire(type)
    return ran
  }

  it.each(['readystatechange', 'DOMContentLoaded'])('runs the window\'s capture listeners, then the document\'s capture listeners, then its others, at %s, whichever was added first', (type) => {
    expect(order(type, [['document', false, 'd'], ['document', true, 'C'], ['window', true, 'W']])).toEqual(['W', 'C', 'd'])
    expect(order(type, [['window', true, 'W'], ['document', true, 'C'], ['document', false, 'd']])).toEqual(['W', 'C', 'd'])
  })

  it('runs the window\'s listeners of the bubble phase last for an event that bubbles (DOMContentLoaded), and not at all for one that does not (readystatechange)', () => {
    expect(order('DOMContentLoaded', [['window', false, 'w'], ['document', false, 'd']])).toEqual(['d', 'w'])
    expect(order('readystatechange', [['window', false, 'w'], ['document', false, 'd']])).toEqual(['d'])
  })

  it('does not pass a load fired at the document to the window, which is where a page\'s own load is fired', () => {
    expect(order('load', [['window', true, 'W'], ['document', true, 'C']])).toEqual(['C'])
  })

  it('runs the capture listeners of the document before the others for an event a script dispatches at it, as at the target in a browser', () => {
    const page = new StandPage()
    const ran: string[] = []
    page.document.addEventListener('orivon-test', () => { ran.push('bubble') })
    page.window.addEventListener('orivon-test', () => { ran.push('window') }, true)
    page.document.addEventListener('orivon-test', () => { ran.push('capture') }, true)
    page.document.dispatchEvent(new Event('orivon-test'))
    expect(ran).toEqual(['window', 'capture', 'bubble'])
  })

  it('adds a listener once for one function and flag, takes it off again, and counts the listeners it holds apart from the handler properties', () => {
    const page = new StandPage()
    const listener = (): void => undefined
    page.window.addEventListener('DOMContentLoaded', listener, true)
    page.window.addEventListener('DOMContentLoaded', listener, true)
    page.window.addEventListener('DOMContentLoaded', listener)
    held(page.window).onload = () => undefined
    expect(page.window.listening()).toBe(2)
    page.window.removeEventListener('DOMContentLoaded', listener, true)
    expect(page.window.listening()).toBe(1)
  })

  it('has document.open() erase the listeners of the window with the document\'s and set the handler properties of the window to null, as the three engines do (/openhandler/)', () => {
    const page = new StandPage()
    page.window.addEventListener('DOMContentLoaded', () => undefined, true)
    held(page.window).onload = () => undefined
    page.document.open()
    expect(page.window.listening()).toBe(0)
    expect(held(page.window).onload).toBeNull()
  })

  it('lets a script list the handler properties an element and the window hold, as `for (name in element)` does in a browser', () => {
    const page = new StandPage()
    const element = page.element()
    const names = (target: object): string[] => { const found: string[] = []; for (const name in target) found.push(name); return found.filter((name) => name.startsWith('on')) }
    held(element).onclick = () => undefined
    expect(names(element)).toContain('onclick')
    expect(names(element)).toContain('ondblclick')
    expect(names(page.window)).toContain('onhashchange')
  })
})

describe('an observer told of an attribute', () => {
  const MARK = 'onorivon'
  /** A page with one observer that observes the document with `options`, and the records it was told of, a batch at a time. */
  function watched (options: Record<string, unknown>): { page: StandPage, batches: { type: string, target: unknown, oldValue: unknown, name: unknown }[][], observer: { takeRecords: () => unknown[] } } {
    const page = new StandPage()
    const batches: { type: string, target: unknown, oldValue: unknown, name: unknown }[][] = []
    const observer = new page.document.MutationObserver((records) => {
      batches.push(records.map((record) => ({ type: record.type, target: record.target, oldValue: record.oldValue, name: record.attributeName })))
    })
    observer.observe(page.document, options)
    return { page, batches, observer }
  }
  const FILTERED = { childList: true, subtree: true, attributes: true, attributeFilter: [MARK], attributeOldValue: true }

  it('is told, for an element in the page, of each change of the attribute it filters for, in order, with the value it had before each', () => {
    const { page, batches } = watched(FILTERED)
    const element = page.element(1)
    page.script(() => undefined)
    batches.length = 0
    page.script(() => {
      element.setAttribute(MARK, '2')
      element.setAttribute(MARK, '3')
      element.removeAttribute(MARK)
      element.setAttribute(MARK, '4')
    })
    expect(batches).toEqual([[
      { type: 'attributes', target: element, oldValue: '1', name: MARK },
      { type: 'attributes', target: element, oldValue: '2', name: MARK },
      { type: 'attributes', target: element, oldValue: '3', name: MARK },
      { type: 'attributes', target: element, oldValue: null, name: MARK }
    ]])
    expect(element.getAttribute(MARK)).toBe('4')
  })

  it('makes no record of another attribute, of one outside the page, of one in a shadow tree, or for an observer that did not ask for attributes, and no old value for one that did not ask for it', () => {
    const { page, batches } = watched(FILTERED)
    const element = page.element(1)
    const apart = page.element(1, { detached: true })
    const shadowed = element.attachShadow('open').append(page.element(1, { detached: true }))
    page.script(() => undefined)
    batches.length = 0
    page.script(() => {
      element.setAttribute('class', 'x')
      apart.setAttribute(MARK, '2')
      shadowed.setAttribute(MARK, '2')
    })
    expect(batches).toEqual([])
    const plain = watched({ childList: true, subtree: true })
    const other = plain.page.element(1)
    plain.page.script(() => undefined)
    plain.batches.length = 0
    plain.page.script(() => { other.setAttribute(MARK, '2') })
    expect(plain.batches).toEqual([])
    const noOld = watched({ attributes: true, attributeFilter: [MARK] })
    const third = noOld.page.element(1)
    noOld.page.script(() => { third.setAttribute(MARK, '2') })
    expect(noOld.batches).toEqual([[{ type: 'attributes', target: third, oldValue: null, name: MARK }]])
  })

  it('holds the records it has not told in takeRecords, which hands them back once and leaves the observer with nothing to be told', () => {
    const { page, batches, observer } = watched(FILTERED)
    const element = page.element(1)
    page.script(() => undefined)
    batches.length = 0
    page.document.checkpoint()
    element.setAttribute(MARK, '2')
    const taken = observer.takeRecords() as { type: string, oldValue: unknown }[]
    expect(taken.map((record) => [record.type, record.oldValue])).toEqual([['attributes', '1']])
    expect(observer.takeRecords()).toEqual([])
    page.document.drain()
    expect(batches).toEqual([])
  })

  it('tells the observers of an element added, and then changed, both records and in the order they happened', () => {
    const { page, batches } = watched(FILTERED)
    page.script(() => {
      const element = page.element(1)
      element.setAttribute(MARK, '2')
    })
    expect(batches.map((batch) => batch.map((record) => record.type))).toEqual([['childList', 'attributes']])
  })

  /** What an observer of the document with `FILTERED` is told, a batch at a time: each record as its type, the elements it adds and the elements it removes. */
  function told (page: StandPage): string[][] {
    const batches: string[][] = []
    new page.document.MutationObserver((records) => {
      batches.push(records.map((record) => `${record.type} +${String(record.addedNodes.length)} -${String(record.removedNodes.length)}`))
    }).observe(page.document, FILTERED)
    return batches
  }

  it('is told of an element that moves inside the page as of a removal and an addition of the same element, in one batch, and of its attribute change after them', () => {
    const page = new StandPage()
    const first = page.element()
    const second = page.element()
    const live = first.append(page.element(1))
    page.script(() => undefined)
    const batches = told(page)
    page.script(() => {
      page.move(live, second)
      live.setAttribute(MARK, '2')
    })
    expect(batches).toEqual([['childList +0 -1', 'childList +1 -0', 'attributes +0 -0']])
    expect(live.parentNode).toBe(second)
    expect(first.children).toEqual([])
  })

  it('makes no record of a change while the element is out of the page, and one addition when it is put back', () => {
    const page = new StandPage()
    const box = page.element()
    const live = box.append(page.element(1))
    const inner = live.append(page.element(1))
    page.script(() => undefined)
    const batches = told(page)
    page.script(() => { page.remove(live) })
    expect(batches).toEqual([['childList +0 -1']])
    expect(live.isConnected).toBe(false)
    expect(inner.isConnected).toBe(false)
    batches.length = 0
    page.script(() => {
      live.setAttribute(MARK, '2')
      inner.setAttribute(MARK, '2')
    })
    expect(batches).toEqual([])
    page.script(() => { box.append(live) })
    expect(batches).toEqual([['childList +1 -0']])
    expect(inner.isConnected).toBe(true)
    batches.length = 0
    page.script(() => { inner.setAttribute(MARK, '3') })
    expect(batches).toEqual([['attributes +0 -0']])
  })

  it('runs a file a script appended where it is appended: the observers are not told of what the script changed before it, only when the script ends', () => {
    const page = new StandPage()
    const live = page.element(1)
    page.script(() => undefined)
    const batches = told(page)
    const toldBefore: number[] = []
    page.globals.probe = (): void => { toldBefore.push(batches.length) }
    page.script(() => {
      live.setAttribute(MARK, '2')
      page.nested('probe()')
      toldBefore.push(batches.length)
    })
    expect(toldBefore).toEqual([0, 0])
    expect(batches).toEqual([['attributes +0 -0']])
  })
})
