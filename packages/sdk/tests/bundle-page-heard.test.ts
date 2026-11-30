// The early file holds every row of an element, whatever its event, so that a handler moved out of an `on...=` attribute is in place when a script of the page fires
// its event while the page is still being read, and on a copy of the element that a script puts in the page. Run against a stand-in browser (`page-stand.ts`) with the
// file at the place its tag stands, in the head, ahead of the elements the parser makes. The page is fitted by `fitPage`, so the file is the one `build` writes. A handler
// runs once for each event, with the element as `this`.
import { describe, expect, it } from 'vitest'
import { RECORD, StandPage, written } from './page-stand-page.ts'
import type { Stand, StandEvent } from './page-stand.ts'
import type { ElementOptions } from './page-stand-page.ts'

/** An element's event handler properties, as a page script reads and assigns them. */
const held = (element: Stand): Record<string, unknown> => element as unknown as Record<string, unknown>

/** One kind of element a script or a person fires an event at, the event its handler is written for, whether the event goes up to the elements that hold it, and its markup. */
interface Kind {
  name: string
  event: string
  bubbles: boolean
  markup: (code: string) => string
  options?: ElementOptions
}
const KINDS: readonly Kind[] = [
  { name: 'a button', event: 'click', bubbles: true, markup: (code) => `<button type="button" onclick="${code}">go</button>` },
  { name: 'a field', event: 'input', bubbles: true, markup: (code) => `<input oninput="${code}">` },
  { name: 'a field', event: 'focus', bubbles: false, markup: (code) => `<input onfocus="${code}">` },
  { name: 'a paragraph', event: 'mouseover', bubbles: true, markup: (code) => `<p onmouseover="${code}">text</p>` },
  { name: 'a details', event: 'toggle', bubbles: false, markup: (code) => `<details ontoggle="${code}"><summary>s</summary></details>` },
  { name: 'a form', event: 'submit', bubbles: true, markup: (code) => `<form onsubmit="${code}"></form>` }
]

/** The events each handler was given, in order: the very objects, not equal ones. */
function expectEvents (page: StandPage, expected: readonly StandEvent[]): void {
  expect(page.seen).toHaveLength(expected.length)
  expected.forEach((event, at) => { expect(page.seen[at]?.event).toBe(event) })
}

/**
 * A page of one element of the kind, its early file run and its element made, as a browser reads it. `end` is the end of the page: it has been read, and `DOMContentLoaded`
 * is told, once, however often it is called.
 */
function start (kind: Kind, code = RECORD, options: ElementOptions | undefined = kind.options): { page: StandPage, element: Stand, end: () => void } {
  const files = written(`<body>${kind.markup(code)}</body>`)
  const page = new StandPage()
  page.runScript(files.early)
  const element = page.element(files.markers[0], options)
  let ended = false
  return { page, element, end: () => { if (!ended) { ended = true; page.readParsed() } } }
}

describe.each(KINDS)('a $event handler on $name', (kind) => {
  it('runs once, with the element as this and as the event\'s target, for the event a script fires while the page is read, and the body being read does not run it again', () => {
    const { page, element, end } = start(kind)
    const fired = element.dispatch(kind.event)
    end()
    expectEvents(page, [fired])
    expect(page.seen[0]?.this).toBe(element)
    expect(page.seen[0]?.target).toBe(element)
  })

  it('runs for each later event: before the body has been read, at it and after it', () => {
    const { page, element, end } = start(kind)
    const first = element.dispatch(kind.event)
    const second = element.dispatch(kind.event)
    end()
    const third = element.dispatch(kind.event)
    expectEvents(page, [first, second, third])
    expect(page.seen.map((ran) => ran.this)).toEqual([element, element, element])
  })

  it('is the element\'s handler for its own event only: an event of another type runs nothing', () => {
    const { page, element, end } = start(kind)
    element.dispatch('keyup')
    end()
    element.dispatch('keyup')
    expect(page.seen).toHaveLength(0)
  })

  it('is set before the next script of the page runs, on an element that no event reached, so a property a script reads is a function; and it runs for the event that comes after', () => {
    const { page, element } = start(kind)
    expect(held(element)[`on${kind.event}`]).toBeNull()
    let read: unknown
    page.script(() => { read = held(element)[`on${kind.event}`] })
    expect(typeof read).toBe('function')
    expect(page.seen).toHaveLength(0)
    const fired = element.dispatch(kind.event)
    expectEvents(page, [fired])
  })

  it('is set when the page has been read, on an element no script followed', () => {
    const { page, element, end } = start(kind)
    expect(held(element)[`on${kind.event}`]).toBeNull()
    end()
    expect(typeof held(element)[`on${kind.event}`]).toBe('function')
    expect(page.seen).toHaveLength(0)
  })

  it('is set for an element the parser made even when no event ever reaches it', () => {
    const { page, element } = start(kind)
    page.readParsed()
    page.loaded()
    expect(typeof held(element)[`on${kind.event}`]).toBe('function')
  })

  it('runs for a copy of the element that a script puts in the page: at its first event and again at its second, and the element it was copied from still runs once for each of its own', () => {
    const { page, element, end } = start(kind)
    end()
    const copy = element.clone()
    page.document.connect(copy)
    const first = copy.dispatch(kind.event)
    const second = copy.dispatch(kind.event)
    const own = element.dispatch(kind.event)
    expectEvents(page, [first, second, own])
    expect(page.seen.map((ran) => ran.this)).toEqual([copy, copy, element])
  })

  it('runs for a copy made while the page is still being read, and for one the body being read finds in the page', () => {
    const { page, element, end } = start(kind)
    const early = element.clone()
    page.document.connect(early)
    const first = early.dispatch(kind.event)
    const late = element.clone()
    page.document.connect(late)
    end()
    expect(typeof held(late)[`on${kind.event}`]).toBe('function')
    expect(typeof held(early)[`on${kind.event}`]).toBe('function')
    const second = late.dispatch(kind.event)
    expectEvents(page, [first, second])
  })

  it('is not set again on an element that is put in the page twice: it runs once for each event', () => {
    const { page, element, end } = start(kind)
    end()
    const copy = element.clone()
    page.document.connect(copy)
    page.document.connect(copy)
    copy.dispatch(kind.event)
    copy.dispatch(kind.event)
    expect(page.seen).toHaveLength(2)
  })

  it('does not run for a copy that was never put in the page: an event at it never passes the document', () => {
    const { page, element, end } = start(kind)
    end()
    const apart = element.clone()
    apart.dispatch(kind.event)
    expect(page.seen).toHaveLength(0)
    expect(held(apart)[`on${kind.event}`]).toBeNull()
  })

  it('stops for the next event when it sets this.on<event> = null, whether the events come before the body has been read, at it or after it', () => {
    for (const early of [true, false]) {
      const { page, element, end } = start(kind, `this.on${kind.event} = null; ${RECORD}`)
      if (!early) end()
      const first = element.dispatch(kind.event)
      element.dispatch(kind.event)
      end()
      element.dispatch(kind.event)
      expectEvents(page, [first])
      expect(held(element)[`on${kind.event}`]).toBeNull()
    }
  })

  it('is not set again at the end of the body by a handler that took itself off, and is set on a copy of the element all the same', () => {
    const { page, element, end } = start(kind, `this.on${kind.event} = null; ${RECORD}`)
    const first = element.dispatch(kind.event)
    end()
    expect(held(element)[`on${kind.event}`]).toBeNull()
    const copy = element.clone()
    page.document.connect(copy)
    const second = copy.dispatch(kind.event)
    copy.dispatch(kind.event)
    element.dispatch(kind.event)
    expectEvents(page, [first, second])
    expect(page.seen.map((ran) => ran.this)).toEqual([element, copy])
  })

  it('runs the one function a script assigned before the first event, and leaves the row alone, for that event and every later one, the body being read included', () => {
    const { page, element, end } = start(kind)
    const own: string[] = []
    const mine = (): void => { own.push('mine') }
    held(element)[`on${kind.event}`] = mine
    element.dispatch(kind.event)
    end()
    element.dispatch(kind.event)
    expect(own).toEqual(['mine', 'mine'])
    expect(page.seen).toHaveLength(0)
    expect(held(element)[`on${kind.event}`]).toBe(mine)
  })

  it('is replaced by a function a script assigns after the row was set: the row no longer runs, and the property reads the new one', () => {
    const { page, element } = start(kind)
    element.dispatch(kind.event)
    const later: string[] = []
    const replacement = (): void => { later.push('later') }
    held(element)[`on${kind.event}`] = replacement
    element.dispatch(kind.event)
    expect(page.seen).toHaveLength(1)
    expect(later).toEqual(['later'])
    expect(held(element)[`on${kind.event}`]).toBe(replacement)
  })

  it('is a listener, and hears that same event, on an element that has no property of that name', () => {
    const { page, element, end } = start(kind, RECORD, { ...kind.options, without: [kind.event] })
    expect(`on${kind.event}` in element).toBe(false)
    const first = element.dispatch(kind.event)
    end()
    const second = element.dispatch(kind.event)
    expectEvents(page, [first, second])
    expect(page.seen.map((ran) => ran.this)).toEqual([element, element])
  })

  it('cancels the event on return false, as a property and as a listener, for the first event and every later one', () => {
    for (const options of [kind.options, { ...kind.options, without: [kind.event] }]) {
      const { page, element, end } = start(kind, `${RECORD}; return false`, options)
      expect(element.dispatch(kind.event).defaultPrevented).toBe(true)
      end()
      expect(element.dispatch(kind.event).defaultPrevented).toBe(true)
      expect(page.seen).toHaveLength(2)
    }
  })

  it('is not given what another element fired, whose marker is another one', () => {
    const { page, element, end } = start(kind)
    const other = page.element('0123456789abcdef')
    other.dispatch(kind.event)
    element.dispatch(kind.event)
    end()
    expect(page.seen).toHaveLength(1)
    expect(page.seen[0]?.this).toBe(element)
  })

  it('stays on the document for as long as the page lives, and leaves the window with no name of it', () => {
    const { page, element, end } = start(kind)
    const before = page.document.held()
    expect(before).toBeGreaterThan(0)
    element.dispatch(kind.event)
    end()
    expect(page.document.held()).toBe(before)
    expect(Object.keys(page.window)).toEqual(Object.keys(new StandPage().window))
  })
})

describe.each(KINDS.filter((kind) => kind.bubbles))('a $event handler on $name, for an event of an element inside it', (kind) => {
  /** The page of an element of the kind that holds a span, which holds a second span. */
  function nested (code = RECORD): { page: StandPage, element: Stand, child: Stand, deep: Stand, end: () => void } {
    const files = written(`<body>${kind.markup(code)}</body>`)
    const page = new StandPage()
    page.runScript(files.early)
    const element = page.element(files.markers[0], kind.options)
    const child = element.append(page.element())
    const deep = child.append(page.element())
    return { page, element, child, deep, end: () => { page.readParsed() } }
  }

  it('runs for the event of a child, with this the element and event.target the child, while the page is read, and again at the body\'s end and after it', () => {
    const { page, element, child, end } = nested()
    const first = child.dispatch(kind.event)
    end()
    const second = child.dispatch(kind.event)
    expectEvents(page, [first, second])
    expect(page.seen.map((ran) => ran.this)).toEqual([element, element])
    expect(page.seen.map((ran) => ran.target)).toEqual([child, child])
  })

  it('runs once for the event of a child\'s child, and the row of the element is set on the way, once', () => {
    const { page, element, deep } = nested()
    const fired = deep.dispatch(kind.event)
    deep.dispatch('keyup')
    expectEvents(page, [fired])
    expect(page.seen[0]?.this).toBe(element)
    expect(page.seen[0]?.target).toBe(deep)
  })

  it('stops for the next event of a child when it sets this.on<event> = null', () => {
    const { page, child, end } = nested(`this.on${kind.event} = null; ${RECORD}`)
    const first = child.dispatch(kind.event)
    child.dispatch(kind.event)
    end()
    child.dispatch(kind.event)
    expectEvents(page, [first])
  })

  it('runs for the event of an element put inside it by a script, a copy of the child included', () => {
    const { page, element, child, end } = nested()
    end()
    const copy = child.clone()
    element.append(copy)
    const fired = copy.dispatch(kind.event)
    expectEvents(page, [fired])
    expect(page.seen[0]?.this).toBe(element)
  })
})

describe.each(KINDS.filter((kind) => !kind.bubbles))('a $event handler on $name, for an event of an element inside it', (kind) => {
  it('does not run for it, as a browser does not run the attribute: the event stays at its target', () => {
    const files = written(`<body>${kind.markup(RECORD)}</body>`)
    const page = new StandPage()
    page.runScript(files.early)
    const element = page.element(files.markers[0], kind.options)
    const child = element.append(page.element())
    child.dispatch(kind.event)
    page.readParsed()
    child.dispatch(kind.event)
    expect(page.seen).toHaveLength(0)
  })
})

describe('the handlers of one element', () => {
  const page = '<body><button type="button" onclick="seen.push({ this: this, event: event, target: event.target })" ondblclick="seen.push({ this: this, event: event, target: event.target })">go</button></body>'

  it('are each set as the first event of their own type passes while the page is read, and the one whose event has not come yet is set when the page has been read', () => {
    const files = written(page)
    const stand = new StandPage()
    stand.runScript(files.early)
    const button = stand.element(files.markers[0], { unseen: true })
    button.dispatch('click')
    expect(typeof held(button).onclick).toBe('function')
    expect(held(button).ondblclick).toBeNull()
    stand.readParsed()
    expect(typeof held(button).ondblclick).toBe('function')
    const second = button.dispatch('dblclick')
    expect(stand.seen.map((ran) => ran.event.type)).toEqual(['click', 'dblclick'])
    expect(stand.seen[1]?.event).toBe(second)
  })

  it('are both set before the next script of the page runs when no event comes first', () => {
    const files = written(page)
    const stand = new StandPage()
    stand.runScript(files.early)
    const button = stand.element(files.markers[0])
    stand.script(() => undefined)
    expect(typeof held(button).onclick).toBe('function')
    expect(typeof held(button).ondblclick).toBe('function')
  })

  it('are set once each for an element, however many events of their type pass it and from wherever', () => {
    const files = written(page)
    const stand = new StandPage()
    stand.runScript(files.early)
    const button = stand.element(files.markers[0])
    const child = button.append(stand.element())
    for (let round = 0; round < 3; round += 1) {
      button.dispatch('click')
      child.dispatch('click')
    }
    expect(stand.seen).toHaveLength(6)
  })
})

describe('a page with a window row and an element row', () => {
  it('holds both in the one file: the window\'s row is the window\'s handler once <body> is read, and the element\'s is set as its element is', () => {
    const files = written(`<body onload="${RECORD}"><button type="button" onclick="${RECORD}">go</button></body>`)
    expect(files.early).toContain('"load", true')
    const stand = new StandPage()
    stand.runScript(files.early)
    stand.element(files.markers[0], { body: true })
    const button = stand.element(files.markers[1])
    expect(held(button).onclick).toBeNull()
    stand.script(() => undefined)
    expect(typeof held(button).onclick).toBe('function')
    expect(typeof held(stand.window).onload).toBe('function')
    stand.window.dispatch('load')
    button.dispatch('click')
    expect(stand.seen.map((ran) => ran.event.type)).toEqual(['load', 'click'])
  })
})
