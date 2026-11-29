// The early file: the file that listens on the document in the capture phase, for as long as the page lives, and sets a row of an element that carries its marker as
// that element's event handler while the first event of its type passes the element or one inside it. And the handlers file's one line that tells it the body has been read.
import { describe, expect, it } from 'vitest'
import { earlyFile } from '../src/bundle/page-early.ts'
import { MARKER, READ_EVENT, eventOf, isEarly, isWindowEvent, listenerFile, noPlaceAhead } from '../src/bundle/page-handlers.ts'
import { RECORD, StandEvent, StandPage, rowOf } from './page-stand.ts'
import type { Stand } from './page-stand.ts'

const held = (element: Stand): Record<string, unknown> => element as unknown as Record<string, unknown>

describe('the events a row may be written for', () => {
  it.each(['load', 'error', 'abort', 'loadstart', 'suspend', 'emptied', 'stalled', 'loadedmetadata', 'loadeddata', 'canplay', 'canplaythrough', 'durationchange', 'play', 'playing', 'waiting', 'ended'])(
    'include %s, which an element fires by itself while the page is read',
    (event) => { expect(eventOf(`on${event}`), event).toBe(event) }
  )
})

describe('a row for the early file', () => {
  it.each(['load', 'error', 'canplay', 'click', 'input', 'change', 'submit', 'keydown', 'mouseover', 'progress', 'timeupdate', 'toggle', 'focus', 'scroll', 'animationstart'])(
    'is one of an element, whatever its event: %s',
    (event) => { expect(isEarly({ id: 1, event, window: false, code: 'x()' }, 'img'), event).toBe(true) }
  )

  it('is never one of the window, which is the handlers file\'s: a listener with the standard\'s result rules', () => {
    expect(isEarly({ id: 1, event: 'load', window: true, code: 'x()' }, 'body')).toBe(false)
    expect(isWindowEvent('body', 'load')).toBe(true)
    expect(isWindowEvent('body', 'click')).toBe(false)
  })

  it.each(['html', 'head'])('is never one of <%s>, which nothing can stand ahead of', (tag) => {
    expect(noPlaceAhead(tag)).toBe(true)
    expect(isEarly({ id: 1, event: 'load', window: false, code: 'x()' }, tag)).toBe(false)
    expect(isEarly({ id: 1, event: 'click', window: false, code: 'x()' }, tag)).toBe(false)
  })

  it('is one of <body> for an event that is not the window\'s, as of any other element', () => {
    expect(noPlaceAhead('body')).toBe(false)
    expect(isEarly({ id: 1, event: 'canplay', window: false, code: 'x()' }, 'body')).toBe(true)
    expect(isEarly({ id: 1, event: 'click', window: false, code: 'x()' }, 'body')).toBe(true)
  })
})

describe('the early file', () => {
  const rows = [rowOf('load'), rowOf('error', RECORD, 2)]

  it('is plain ASCII, names the marker, the rows\' code, its events and the event the handlers file tells it with, and leaves no name on the window', () => {
    const text = earlyFile('index.html', rows)
    expect(text).toMatch(/^[\n -~]*$/)
    expect(text).toContain(MARKER)
    expect(text).toContain(RECORD)
    expect(text).toContain('var types = ["load","error"];')
    expect(text).toContain(`'${READ_EVENT}'`)
    expect(text).toContain('index.html')
    expect(text).not.toMatch(/window[.\[]/)
  })

  it('is the same bytes for the same rows, and other bytes for other rows', () => {
    expect(earlyFile('index.html', rows)).toBe(earlyFile('index.html', rows))
    expect(earlyFile('index.html', rows)).not.toBe(earlyFile('index.html', [rowOf('load')]))
    expect(earlyFile('index.html', rows)).not.toBe(earlyFile('about.html', rows))
  })

  it('listens on the document in the capture phase, and passively, for each type of its rows once, however many rows name it, and for no other type', () => {
    const page = new StandPage()
    page.runEarly([rowOf('load', RECORD, 1), rowOf('load', RECORD, 2), rowOf('click', RECORD, 3)])
    expect(page.document.held()).toBe(2 + 2)
    expect(page.document.passive('load')).toEqual([true])
    expect(page.document.passive('click')).toEqual([true])
    for (const type of ['input', 'progress', 'timeupdate', 'toggle', 'loadeddata']) page.element(1).dispatch(type)
    expect(page.seen).toHaveLength(0)
  })

  it('sets a row on the element that carries its number as the first event of its type passes, and the browser runs it for that event, once', () => {
    const page = new StandPage()
    page.runEarly(rows)
    const first = page.element(1)
    const second = page.element(2)
    expect(held(first).onload).toBeNull()
    const fired = first.dispatch('load')
    expect(page.seen).toHaveLength(1)
    expect(page.seen[0]?.event).toBe(fired)
    expect(page.seen[0]?.this).toBe(first)
    expect(held(second).onerror).toBeNull()
    expect(typeof held(first).onload).toBe('function')
  })

  it('sets a row of an element for its own type only: the other row of the element waits for its event or for the body to be read', () => {
    const page = new StandPage()
    page.runEarly([rowOf('load'), rowOf('error')])
    const element = page.element(1)
    element.dispatch('load')
    expect(typeof held(element).onload).toBe('function')
    expect(held(element).onerror).toBeNull()
    page.runTell()
    expect(typeof held(element).onerror).toBe('function')
  })

  it('sets the rows of each element of the event\'s path that carries a marker, the target and the elements that hold it: a click on a span inside a marked button reaches the button', () => {
    const page = new StandPage()
    page.runEarly([rowOf('click', RECORD, 1), rowOf('click', RECORD, 2), rowOf('click', RECORD, 3)])
    const outer = page.element(1)
    const middle = outer.append(page.element())
    const inner = middle.append(page.element(2))
    const aside = page.element(3)
    const fired = inner.dispatch('click')
    expect(page.seen.map((ran) => [ran.this, ran.target])).toEqual([[inner, inner], [outer, inner]])
    expect(page.seen.map((ran) => ran.event)).toEqual([fired, fired])
    expect(held(aside).onclick).toBeNull()
  })

  it('does not set the row of an element that holds the target for an event of another type', () => {
    const page = new StandPage()
    page.runEarly([rowOf('click', RECORD, 1), rowOf('input', RECORD, 1)])
    const outer = page.element(1)
    const inner = outer.append(page.element())
    inner.dispatch('click')
    expect(typeof held(outer).onclick).toBe('function')
    expect(held(outer).oninput).toBeNull()
  })

  it('sets every row on every element that carries a number when the handlers file tells it the body has been read, once for each, and again for what was made since at the end of the page', () => {
    const page = new StandPage()
    page.runEarly(rows)
    const one = page.element(1)
    const clone = page.element(1)
    const two = page.element(2)
    page.runTell()
    for (const element of [one, clone]) expect(typeof held(element).onload).toBe('function')
    expect(typeof held(two).onerror).toBe('function')
    const late = page.element(1)
    page.readParsed()
    expect(typeof held(late).onload).toBe('function')
    clone.dispatch('load')
    two.dispatch('error')
    late.dispatch('load')
    expect(page.seen.map((ran) => ran.this)).toEqual([clone, two, late])
  })

  it('sets every row when the page has been read even if nothing told it before: the one event is the handlers file\'s, and DOMContentLoaded is the same for a page that has no such file', () => {
    const page = new StandPage()
    page.runEarly(rows)
    const one = page.element(1)
    page.readParsed()
    expect(typeof held(one).onload).toBe('function')
  })

  it('keeps listening for as long as the page lives: an element made after the page was read is set as its first event passes, and runs for it', () => {
    const page = new StandPage()
    page.runEarly(rows)
    const held0 = page.document.held()
    page.runTell()
    page.readParsed()
    expect(page.document.held()).toBe(held0)
    const late = page.element(1)
    expect(held(late).onload).toBeNull()
    const fired = late.dispatch('load')
    expect(page.seen.map((ran) => ran.event)).toEqual([fired])
    late.dispatch('load')
    expect(page.seen).toHaveLength(2)
  })

  it('never sets a handler again that took itself off, not at the end of the body, not at DOMContentLoaded and not for a later event; a copy is another element and is set', () => {
    const page = new StandPage()
    page.runEarly([rowOf('click', `this.onclick = null; ${RECORD}`)])
    const element = page.element(1)
    element.dispatch('click')
    page.runTell()
    page.readParsed()
    element.dispatch('click')
    expect(held(element).onclick).toBeNull()
    expect(page.seen).toHaveLength(1)
    const copy = element.clone()
    page.document.connect(copy)
    copy.dispatch('click')
    copy.dispatch('click')
    expect(page.seen.map((ran) => ran.this)).toEqual([element, copy])
  })

  it('keeps what it set or left alone by element in a WeakMap, so that an element that leaves the page can be collected, and in nothing else it makes', () => {
    const page = new StandPage()
    page.runEarly(rows)
    expect(page.weak).toHaveLength(1)
    const element = page.element(1)
    expect(page.weak[0]?.has(element)).toBe(false)
    element.dispatch('load')
    expect(page.weak[0]?.has(element)).toBe(true)
    const other = page.element(1)
    expect(page.weak[0]?.has(other)).toBe(false)
    expect(earlyFile('index.html', rows)).not.toMatch(/var done = \[\]/)
  })

  it('leaves alone, for good, a function a script assigned before the first event, whichever event or tell reaches the element first', () => {
    const page = new StandPage()
    page.runEarly([rowOf('click', RECORD, 1), rowOf('input', RECORD, 1)])
    const element = page.element(1)
    const mine = (): void => undefined
    held(element).onclick = mine
    page.runTell()
    element.dispatch('click')
    expect(held(element).onclick).toBe(mine)
    expect(page.seen).toHaveLength(0)
    expect(typeof held(element).oninput).toBe('function')
  })

  it('is not troubled by an event whose target says nothing of a marker: the document itself, a node with no getAttribute, or no target at all', () => {
    const page = new StandPage()
    page.runEarly(rows)
    const odd = page.element(1)
    Object.assign(odd, { getAttribute: undefined })
    expect(() => odd.dispatch('load')).not.toThrow()
    expect(page.seen).toHaveLength(0)
  })
})

describe('the early file and an element of a shadow tree', () => {
  /** A host in the page with a shadow tree of the mode, and a copy of a marked element put in the tree: an element in no page of its own, which a query of the document never finds. */
  function treeOf (page: StandPage, mode: 'open' | 'closed', marker = 1): { host: Stand, copy: Stand } {
    const host = page.element()
    const copy = host.attachShadow(mode).append(page.element(marker, { detached: true }))
    return { host, copy }
  }

  it('sets the row of a copy put in an open tree as the first event that leaves the tree passes, and the browser runs it for that event and for each later one', () => {
    const page = new StandPage()
    page.runEarly([rowOf('click')])
    const { copy } = treeOf(page, 'open')
    const first = copy.dispatch('click')
    const second = copy.dispatch('click')
    expect(page.seen.map((ran) => ran.event)).toEqual([first, second])
    expect(page.seen.map((ran) => ran.this)).toEqual([copy, copy])
    expect(page.seen.map((ran) => ran.target)).toEqual([copy, copy])
  })

  it('sets the rows of every element of the path that carries a marker, the ones inside the tree, the host and the ones that hold it', () => {
    const page = new StandPage()
    page.runEarly([rowOf('click', RECORD, 1), rowOf('click', RECORD, 2), rowOf('click', RECORD, 3)])
    const holder = page.element(3)
    const host = holder.append(page.element(2))
    const copy = host.attachShadow('open').append(page.element(1, { detached: true }))
    copy.dispatch('click')
    expect(page.seen.map((ran) => ran.this)).toEqual([copy, host, holder])
    expect(page.seen.map((ran) => ran.target)).toEqual([copy, host, host])
  })

  it('hears nothing of an event that stays in the tree: the row is not set, nothing runs, and neither the end of the body nor DOMContentLoaded reaches into the tree', () => {
    const page = new StandPage()
    page.runEarly([rowOf('click'), rowOf('change', RECORD, 1)])
    const { copy } = treeOf(page, 'open')
    copy.dispatch('click', new StandEvent('click', false))
    copy.dispatch('change')
    page.runTell()
    page.readParsed()
    expect(page.seen).toHaveLength(0)
    expect(held(copy).onclick).toBeNull()
    expect(held(copy).onchange).toBeNull()
  })

  it('runs a row only from the first event that leaves the tree: what came before it was missed, and what comes after it is run', () => {
    const page = new StandPage()
    page.runEarly([rowOf('click')])
    const { copy } = treeOf(page, 'open')
    copy.dispatch('click', new StandEvent('click', false))
    expect(page.seen).toHaveLength(0)
    const leaving = copy.dispatch('click')
    const after = copy.dispatch('click', new StandEvent('click', false))
    expect(page.seen.map((ran) => ran.event)).toEqual([leaving, after])
  })

  it('does not reach an element of a closed tree, for any event, and the row of its host is set by an event inside the tree with the host as the target', () => {
    const page = new StandPage()
    page.runEarly([rowOf('click', RECORD, 1), rowOf('click', RECORD, 2)])
    const { host, copy } = treeOf(page, 'closed')
    host.attributes.set('data-orivon-on', '2')
    const fired = copy.dispatch('click')
    expect(held(copy).onclick).toBeNull()
    expect(page.seen.map((ran) => ran.this)).toEqual([host])
    expect(page.seen[0]?.target).toBe(host)
    expect(page.seen[0]?.event).toBe(fired)
  })

  it('reads the path from the event when it has one, and walks parentNode from its target when it has none: the same elements for an element of the page', () => {
    for (const path of [true, false]) {
      const page = new StandPage()
      page.runEarly([rowOf('click', RECORD, 1), rowOf('click', RECORD, 2)])
      const outer = page.element(1)
      const inner = outer.append(page.element(2))
      const event = new StandEvent('click')
      if (!path) Object.defineProperty(event, 'composedPath', { value: undefined })
      inner.dispatch('click', event)
      expect(page.seen.map((ran) => ran.this), `with a path: ${String(path)}`).toEqual([inner, outer])
    }
  })

  it('walks from the target alone for an event that has no path, which is the host for a tree: nothing inside it', () => {
    const page = new StandPage()
    page.runEarly([rowOf('click')])
    const { copy } = treeOf(page, 'open')
    const event = new StandEvent('click')
    Object.defineProperty(event, 'composedPath', { value: undefined })
    copy.dispatch('click', event)
    expect(page.seen).toHaveLength(0)
  })
})

describe('the handlers file that tells the early file', () => {
  it('is one line when the page has no other row: the event the early file listens for, dispatched at the document', () => {
    const text = listenerFile('index.html', [], true)
    expect(text).toBe(`// The body of index.html has been read: the early file sets its rows on every element that is in the page.\ndocument.dispatchEvent(new Event('${READ_EVENT}'));\n`)
    expect(text).toMatch(/^[\n -~]*$/)
  })

  it('sets its own rows first and tells the early file last, so the page is read in both files when the event reaches it', () => {
    const text = listenerFile('index.html', [{ id: 1, event: 'load', window: true, code: 'ready()' }], true)
    expect(text).toContain('[1, "load", true, function (event) {\nready()\n    }]')
    expect(text.indexOf('set(row, targets[i])')).toBeLessThan(text.indexOf('dispatchEvent'))
    expect(text).toContain(`  document.dispatchEvent(new Event('${READ_EVENT}'));\n})([\n    [1, "load", true, function (event) {\nready()\n    }]\n]);\n`)
  })

  it('is the file it was, and tells nothing, when the page has no early file', () => {
    const text = listenerFile('index.html', [rowOf('click')])
    expect(text).not.toContain('dispatchEvent')
    expect(text).not.toContain(READ_EVENT)
  })

  it('tells the early file the body has been read, when it runs: a row of an element not yet set is set', () => {
    const page = new StandPage()
    page.runEarly([rowOf('click')])
    const element = page.element(1)
    expect(held(element).onclick).toBeNull()
    page.runText(listenerFile('index.html', [], true))
    expect(typeof held(element).onclick).toBe('function')
    expect(page.seen).toHaveLength(0)
  })
})
