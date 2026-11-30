// The early file: the one file of a page's `on...=` attributes. Its observer of the document, which stays for the document's life, sets the rows of each element the parser makes, and
// of each a script adds, before the next script of the page runs; its listener on the document in the capture phase sets a row on an element that carries its marker as the first
// event of its type passes the element or one inside it; every early file the document loads hands its rows to the first's state, so a row is set once (`page-early-stays.test.ts`).
import { describe, expect, it } from 'vitest'
import { earlyFile } from '../src/bundle/page-early.ts'
import { MARKER, eventOf, isWindowEvent } from '../src/bundle/page-handlers.ts'
import { StandEvent } from './page-stand.ts'
import { RECORD, StandPage, rowOf, windowRow } from './page-stand-page.ts'
import type { Stand } from './page-stand.ts'

const held = (element: Stand): Record<string, unknown> => element as unknown as Record<string, unknown>

describe('the events a row may be written for', () => {
  it.each(['load', 'error', 'abort', 'loadstart', 'suspend', 'emptied', 'stalled', 'loadedmetadata', 'loadeddata', 'canplay', 'canplaythrough', 'durationchange', 'play', 'playing', 'waiting', 'ended'])(
    'include %s, which an element fires by itself while the page is read',
    (event) => { expect(eventOf(`on${event}`), event).toBe(event) }
  )

  it('are the window\'s for <body> and <frameset> when the event is one the window holds, and no element\'s otherwise', () => {
    expect(isWindowEvent('body', 'load')).toBe(true)
    expect(isWindowEvent('frameset', 'resize')).toBe(true)
    expect(isWindowEvent('body', 'click')).toBe(false)
    expect(isWindowEvent('img', 'load')).toBe(false)
  })
})

describe('the early file', () => {
  const rows = [rowOf('load'), rowOf('error', RECORD, 2)]

  it('is plain ASCII, names the marker, the rows\' code and the page, and holds the rows as the argument of its own function', () => {
    const text = earlyFile('index.html', rows)
    expect(text).toMatch(/^[\n -~]*$/)
    expect(text).toContain(MARKER)
    expect(text).toContain(RECORD)
    expect(text).toContain('index.html')
    expect(text).toContain(`})([\n    ["1", "load", false, function (event) {\n${RECORD}\n    }],\n    ["2", "error", false, function (event) {\n${RECORD}\n    }]\n]);\n`)
  })

  it('is the same bytes for the same rows, and other bytes for other rows or another page', () => {
    expect(earlyFile('index.html', rows)).toBe(earlyFile('index.html', rows))
    expect(earlyFile('index.html', rows)).not.toBe(earlyFile('index.html', [rowOf('load')]))
    expect(earlyFile('index.html', rows)).not.toBe(earlyFile('about.html', rows))
  })

  it('listens on the document in the capture phase, and passively, for each type of the rows of an element once, however many rows name it, and for no other type', () => {
    const page = new StandPage()
    page.runEarly([rowOf('load', RECORD, 1), rowOf('load', RECORD, 2), rowOf('click', RECORD, 3), windowRow('resize', RECORD, 4)])
    expect(page.document.held()).toBe(2)
    expect(page.window.listening()).toBe(2)
    expect(page.document.passive('load')).toEqual([true])
    expect(page.document.passive('click')).toEqual([true])
    for (const type of ['input', 'progress', 'timeupdate', 'toggle', 'loadeddata', 'resize']) page.element(1).dispatch(type)
    expect(page.seen).toHaveLength(0)
  })

  it('sets a row on the element that carries its marker as the first event of its type passes, and the browser runs it for that event, once', () => {
    const page = new StandPage()
    page.runEarly(rows)
    const first = page.element(1, { unseen: true })
    const second = page.element(2, { unseen: true })
    expect(held(first).onload).toBeNull()
    const fired = first.dispatch('load')
    expect(page.seen).toHaveLength(1)
    expect(page.seen[0]?.event).toBe(fired)
    expect(page.seen[0]?.this).toBe(first)
    expect(held(second).onerror).toBeNull()
    expect(typeof held(first).onload).toBe('function')
  })

  it('sets a row of an element for its own type only while the page is read by events: the other row of the element waits for its event or for the page to be read', () => {
    const page = new StandPage()
    page.runEarly([rowOf('load'), rowOf('error')])
    const element = page.element(1, { unseen: true })
    element.dispatch('load')
    expect(typeof held(element).onload).toBe('function')
    expect(held(element).onerror).toBeNull()
    page.readParsed()
    expect(typeof held(element).onerror).toBe('function')
  })

  it('sets the rows of each element of the event\'s path that carries a marker, the target and the elements that hold it: a click on a span inside a marked button reaches the button', () => {
    const page = new StandPage()
    page.runEarly([rowOf('click', RECORD, 1), rowOf('click', RECORD, 2), rowOf('click', RECORD, 3)])
    const outer = page.element(1, { unseen: true })
    const middle = outer.append(page.element(undefined, { unseen: true }))
    const inner = middle.append(page.element(2, { unseen: true }))
    const aside = page.element(3, { unseen: true })
    const fired = inner.dispatch('click')
    expect(page.seen.map((ran) => [ran.this, ran.target])).toEqual([[inner, inner], [outer, inner]])
    expect(page.seen.map((ran) => ran.event)).toEqual([fired, fired])
    expect(held(aside).onclick).toBeNull()
  })

  it('does not set the row of an element that holds the target for an event of another type', () => {
    const page = new StandPage()
    page.runEarly([rowOf('click', RECORD, 1), rowOf('input', RECORD, 1)])
    const outer = page.element(1, { unseen: true })
    const inner = outer.append(page.element(undefined, { unseen: true }))
    inner.dispatch('click')
    expect(typeof held(outer).onclick).toBe('function')
    expect(held(outer).oninput).toBeNull()
  })

  it('takes the records the observer has not told before it looks at the path: an event a script fires right after it added an element finds every row of the element set', () => {
    const page = new StandPage()
    page.runEarly([rowOf('click', RECORD, 1), rowOf('input', RECORD, 1)])
    page.script(() => {
      const added = page.element(1)
      added.dispatch('click')
      expect(typeof held(added).oninput).toBe('function')
      expect(page.seen).toHaveLength(1)
    })
  })

  it('sets no row for a marker it does not hold: an element of another page that carries one is left as it is', () => {
    const page = new StandPage()
    page.runEarly(rows)
    const other = page.element('ffffffffffffffff')
    page.script(() => undefined)
    other.dispatch('load')
    page.readParsed()
    expect(page.seen).toHaveLength(0)
    expect(held(other).onload).toBeNull()
  })

  it('keeps listening for as long as the page lives: a copy made after the page was read is set as its first event passes, and runs for it and for each later one', () => {
    const page = new StandPage()
    page.runEarly(rows)
    page.readParsed()
    page.loaded()
    const listeners = page.document.held()
    const late = page.element(1)
    expect(held(late).onload).toBeNull()
    const fired = late.dispatch('load')
    expect(page.seen.map((ran) => ran.event)).toEqual([fired])
    late.dispatch('load')
    expect(page.seen).toHaveLength(2)
    expect(page.document.held()).toBe(listeners)
  })

  it('never sets a handler again that took itself off, not for the page being read, not at DOMContentLoaded and not for a later event; a copy is another element and is set', () => {
    const page = new StandPage()
    page.runEarly([rowOf('click', `this.onclick = null; ${RECORD}`)])
    const element = page.element(1)
    element.dispatch('click')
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

  it('leaves alone, for good, a function a script assigned before the row was set, whichever event or step reaches the element first', () => {
    const page = new StandPage()
    page.runEarly([rowOf('click', RECORD, 1), rowOf('input', RECORD, 1)])
    const element = page.element(1)
    const mine = (): void => undefined
    held(element).onclick = mine
    page.readParsed()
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

  it('leaves no name on the window, and keeps what it set in the three WeakMaps the first file makes, which every early file of the page uses', () => {
    const page = new StandPage()
    page.runEarly(rows)
    expect(Object.keys(page.window)).toEqual(Object.keys(new StandPage().window))
    expect(page.weak).toHaveLength(3)
    page.runEarly([rowOf('load', RECORD, 9)])
    expect(page.weak).toHaveLength(3)
  })
})

describe('the early file while the page is read', () => {
  const rows = [rowOf('click', RECORD, 1), rowOf('input', RECORD, 1), rowOf('load', RECORD, 2)]

  it('sets the rows of an element the parser made before the next script of the page runs, so a script reads the handler and what it adds runs after it', () => {
    const page = new StandPage()
    page.runEarly(rows)
    const element = page.element(1)
    expect(held(element).onclick).toBeNull()
    const order: string[] = []
    let read: unknown
    page.script(() => {
      read = held(element).onclick
      element.addEventListener('click', () => { order.push(`listener after ${String(page.seen.length)} runs of the row`) })
    })
    expect(typeof read).toBe('function')
    element.dispatch('click')
    expect(order).toEqual(['listener after 1 runs of the row'])
    expect(typeof held(element).oninput).toBe('function')
  })

  it('does not set a row for the script that put the element in the page: it is told after the script ends', () => {
    const page = new StandPage()
    page.runEarly(rows)
    const box = page.element()
    let inside: unknown
    page.script(() => {
      const copy = box.append(page.element(1, { detached: true }))
      inside = held(copy).onclick
    })
    expect(inside).toBeNull()
    page.script(() => undefined)
  })

  it('sets what the document holds when it runs: an element of the head, or <html>, made before it', () => {
    const page = new StandPage()
    const html = page.element(1)
    const link = html.append(page.element(2))
    page.runEarly(rows)
    expect(typeof held(html).onclick).toBe('function')
    expect(typeof held(link).onload).toBe('function')
  })

  it('sets the marked elements inside a tree that was added at once, and each marked element once, whatever depth it is at', () => {
    const page = new StandPage()
    page.runEarly(rows)
    const box = page.element()
    const tree = page.element(undefined, { detached: true })
    const inner = tree.append(page.element(undefined, { detached: true })).append(page.element(1, { detached: true }))
    const sibling = tree.append(page.element(2, { detached: true }))
    box.append(tree)
    expect(held(inner).onclick).toBeNull()
    page.script(() => undefined)
    expect(typeof held(inner).onclick).toBe('function')
    expect(typeof held(sibling).onload).toBe('function')
    inner.dispatch('click')
    expect(page.seen).toHaveLength(1)
  })

  it('sets what is left when the page has been read and goes on observing: an element added after it has its handler when the script that added it ends, with no event passing', () => {
    const page = new StandPage()
    page.runEarly(rows)
    const element = page.element(1)
    page.readParsed()
    expect(typeof held(element).onclick).toBe('function')
    page.loaded()
    const later = page.element(1)
    page.script(() => undefined)
    expect(typeof held(later).onclick).toBe('function')
    expect(page.seen).toHaveLength(0)
    later.dispatch('click')
    expect(page.seen).toHaveLength(1)
  })

  it('makes no observer of its own when it is loaded after the page was read: it hands its rows to the document\'s, which sets what the document holds and what is added after', () => {
    const page = new StandPage()
    page.runEarly([rowOf('load', RECORD, 9)])
    page.readParsed()
    page.loaded()
    const element = page.element(1)
    page.runEarly(rows)
    expect(typeof held(element).onclick).toBe('function')
    expect(page.document.watch.observing()).toBe(1)
    const added = page.element(1)
    page.script(() => undefined)
    expect(typeof held(added).onclick).toBe('function')
  })

  it('sets a row of the window when its element is read, as the attribute set it: it replaces what a script set before and is replaced by what a script sets after', () => {
    const page = new StandPage()
    held(page.window).onload = () => { page.seen.push({ this: 'head', event: new StandEvent('load') }) }
    page.runEarly([windowRow('load', RECORD, 5)])
    page.element(5, { body: true })
    page.script(() => undefined)
    page.window.dispatch('load')
    expect(page.seen.map((ran) => ran.this)).toEqual([page.window])
    held(page.window).onload = () => { page.seen.push({ this: 'later', event: new StandEvent('load') }) }
    page.window.dispatch('load')
    expect(page.seen.map((ran) => ran.this)).toEqual([page.window, 'later'])
  })

  it('shares what it set with every other early file the document loads: a row two files hold is set once, whichever file hears the event', () => {
    for (const order of [[1, 2], [2, 1]]) {
      const page = new StandPage()
      page.readParsed()
      page.loaded()
      for (const file of order) page.runEarly(file === 1 ? [rowOf('click', RECORD, 7)] : [rowOf('click', RECORD, 7), rowOf('load', RECORD, 8)])
      const element = page.element(7)
      element.dispatch('click')
      element.dispatch('click')
      expect(page.seen, order.join()).toHaveLength(2)
    }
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

  it('hears nothing of an event that stays in the tree: the row is not set, nothing runs, and neither the observer nor DOMContentLoaded reaches into the tree', () => {
    const page = new StandPage()
    page.runEarly([rowOf('click'), rowOf('change', RECORD, 1)])
    const { copy } = treeOf(page, 'open')
    copy.dispatch('click', new StandEvent('click', false))
    copy.dispatch('change')
    page.script(() => undefined)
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
    host.attributes.set('onorivon', '2')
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

describe('the marker is the attribute onorivon', () => {
  /** An element in the page that carries `value` under the attribute `name`, as markup a script put in the page does. */
  function carrying (page: StandPage, name: string, value: string): Stand {
    const element = page.element()
    element.attributes.set(name, value)
    return element
  }

  it('finds an element by that attribute alone: the same value under data-orivon-on sets nothing while the page is read, not for a click and not for an event the element fires by itself', () => {
    const page = new StandPage()
    page.runEarly([rowOf('click', RECORD, 1), rowOf('error', RECORD, 1)])
    const named = carrying(page, 'onorivon', '1')
    const old = carrying(page, 'data-orivon-on', '1')
    page.script(() => undefined)
    expect(typeof held(named).onclick).toBe('function')
    expect(held(old).onclick).toBeNull()
    expect(held(old).onerror).toBeNull()
    old.dispatch('error')
    old.dispatch('click')
    page.readParsed()
    old.dispatch('click')
    expect(page.seen).toHaveLength(0)
    named.dispatch('click')
    expect(page.seen.map((ran) => ran.this)).toEqual([named])
  })

  it('finds a copy put in the page after it was read by that attribute alone, as the first event that passes it, and sets nothing for the same value under data-orivon-on', () => {
    const page = new StandPage()
    page.runEarly([rowOf('click', RECORD, 1), rowOf('error', RECORD, 1)])
    page.readParsed()
    page.loaded()
    const old = carrying(page, 'data-orivon-on', '1')
    const named = carrying(page, 'onorivon', '1')
    page.script(() => undefined)
    old.dispatch('error')
    old.dispatch('click')
    expect(page.seen).toHaveLength(0)
    expect(held(old).onclick).toBeNull()
    named.dispatch('click')
    expect(page.seen.map((ran) => ran.this)).toEqual([named])
  })

  it('is the attribute the stand writes for an element of a case, so that a case and the file read one name', () => {
    expect(new StandPage().element(3).attributes.get('onorivon')).toBe('3')
    expect(MARKER).toBe('onorivon')
  })

  it('is never an event: the name is no event handler, so that every reader of on... attributes takes it for the marker and never for code', () => {
    expect(eventOf('onorivon')).toBeUndefined()
    expect(eventOf(MARKER)).toBeUndefined()
  })
})

describe('a row of the window', () => {
  const rows = [windowRow('load', RECORD, 5), rowOf('click', RECORD, 5)]

  it('is set when the element that carries its marker is the document\'s body, and for no other element', () => {
    const page = new StandPage()
    page.runEarly(rows)
    const other = page.element(5)
    page.script(() => undefined)
    expect(held(page.window).onload).toBeNull()
    const body = page.element(5, { body: true })
    page.script(() => undefined)
    expect(typeof held(page.window).onload).toBe('function')
    page.window.dispatch('load')
    expect(page.seen.map((ran) => ran.this)).toEqual([page.window])
    expect(typeof held(other).onclick).toBe('function')
    expect(typeof held(body).onclick).toBe('function')
  })

  it('is not set by the sweep at the file\'s start or at DOMContentLoaded for an element that is not the body, which gets the rows of an element', () => {
    const page = new StandPage()
    const before = page.element(5)
    page.runEarly(rows)
    expect(held(page.window).onload).toBeNull()
    const during = page.element(5)
    page.readParsed()
    expect(held(page.window).onload).toBeNull()
    expect(typeof held(before).onclick).toBe('function')
    expect(typeof held(during).onclick).toBe('function')
  })

  it('is set when the body was in the page before the file ran: the file looks at what the document holds', () => {
    const page = new StandPage()
    page.element(5, { body: true })
    page.runEarly(rows)
    expect(typeof held(page.window).onload).toBe('function')
  })
})
