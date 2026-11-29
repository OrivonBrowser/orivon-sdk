// The files `build` writes for the handlers of an element that fires an event by itself while the page is read (a load, an error, a media event), run against a
// stand-in browser (`page-stand.ts`) at the places their tags stand: the early file, ahead of the first such element, sets each row as its element's event
// handler while the first event of its type passes, and the handlers file at the end of the body holds the rows of the other events. The page is fitted by
// `fitPage`, so the files are the ones `build` writes. A handler runs once for each event, with the element as `this` and as `event.target`.
import { describe, expect, it } from 'vitest'
import { RECORD, StandPage, written } from './page-stand.ts'
import type { ElementOptions, Stand, StandEvent } from './page-stand.ts'

/** An element's event handler properties, as a page script reads and assigns them. */
const held = (element: Stand): Record<string, unknown> => element as unknown as Record<string, unknown>

/** One kind of element that fires an event by itself, the event its handler is written for, and the markup of it with the attribute's code. */
interface Kind {
  name: string
  event: string
  markup: (code: string) => string
  options?: ElementOptions
}
const KINDS: readonly Kind[] = [
  { name: 'a style sheet link', event: 'load', markup: (code) => `<link rel="stylesheet" href="a.css" onload="${code}">`, options: { rel: 'stylesheet' } },
  { name: 'a link that preloads a style sheet', event: 'load', markup: (code) => `<link rel="preload" as="style" href="a.css" onload="${code}">`, options: { rel: 'preload' } },
  { name: 'a script that loads', event: 'load', markup: (code) => `<script src="a.js" onload="${code}"></script>` },
  { name: 'a script that fails', event: 'error', markup: (code) => `<script src="a.js" onerror="${code}"></script>` },
  { name: 'an image that loads', event: 'load', markup: (code) => `<img src="a.png" onload="${code}">` },
  { name: 'an image that fails', event: 'error', markup: (code) => `<img src="a.png" onerror="${code}">` },
  { name: 'an iframe', event: 'load', markup: (code) => `<iframe src="a.html" onload="${code}"></iframe>` },
  { name: 'a video', event: 'loadeddata', markup: (code) => `<video src="a.mp4" onloadeddata="${code}"></video>` }
]
const PRELOAD = KINDS[1] as Kind
const IMAGE_LOAD = KINDS[4] as Kind
const IMAGE_ERROR = KINDS[5] as Kind

/**
 * A page of one element of the kind, its early file run and its element made, as a browser reads it. `end` is the end of the page: the handlers file runs and
 * `DOMContentLoaded` is told, once, however often it is called.
 */
function start (kind: Kind, code = RECORD, options: ElementOptions | undefined = kind.options): { page: StandPage, element: Stand, end: () => void } {
  const files = written(`<body>${kind.markup(code)}</body>`)
  const page = new StandPage()
  page.runText(files.ahead)
  const element = page.element(1, options)
  let ended = false
  return { page, element, end: () => { if (!ended) { ended = true; page.runText(files.end); page.readParsed() } } }
}

/** The events each handler was given, in order: the very objects, not equal ones. */
function expectEvents (page: StandPage, expected: readonly StandEvent[]): void {
  expect(page.seen).toHaveLength(expected.length)
  expected.forEach((event, at) => { expect(page.seen[at]?.event).toBe(event) })
}

describe.each(KINDS)('a $event handler on $name', (kind) => {
  it('runs once, with the element as this and as the event\'s target, for the event it fired before the end of the page', () => {
    const { page, element, end } = start(kind)
    const fired = element.dispatch(kind.event)
    end()
    expectEvents(page, [fired])
    expect(page.seen[0]?.this).toBe(element)
    expect(page.seen[0]?.target).toBe(element)
  })

  it('runs again for each later event: before the end of the page, at it and after it', () => {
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
    element.dispatch('click')
    end()
    element.dispatch('click')
    expect(page.seen).toHaveLength(0)
    expect(typeof held(element)[`on${kind.event}`]).toBe('function')
  })

  it('stops for the next event when it sets this.on<event> = null, whether the events come before the end of the page or after it', () => {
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

  it('is not set again at the end of the page by a handler that took itself off', () => {
    const { page, element, end } = start(kind, `this.on${kind.event} = null; ${RECORD}`)
    const first = element.dispatch(kind.event)
    end()
    expect(held(element)[`on${kind.event}`]).toBeNull()
    element.dispatch(kind.event)
    expectEvents(page, [first])
  })

  it('runs the one function a script assigned before the first event, and leaves the row alone, for that event and every later one', () => {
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

  it('is set when the page has been read, for an element whose event never fired, and runs for the event that comes after', () => {
    const { page, element, end } = start(kind)
    expect(held(element)[`on${kind.event}`]).toBeNull()
    end()
    expect(typeof held(element)[`on${kind.event}`]).toBe('function')
    expect(page.seen).toHaveLength(0)
    const fired = element.dispatch(kind.event)
    expectEvents(page, [fired])
  })

  it('leaves the document with none of the early file\'s listeners, and the window with no name of it, once the page has been read', () => {
    const { page, element, end } = start(kind)
    expect(page.document.held()).toBeGreaterThan(0)
    element.dispatch(kind.event)
    end()
    expect(page.document.held()).toBe(0)
    expect(Object.keys(page.window)).toEqual(Object.keys(new StandPage().window))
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

  it('is not given what another element fired, whose marker is another number', () => {
    const { page, element, end } = start(kind)
    const other = page.element(2)
    other.dispatch(kind.event)
    element.dispatch(kind.event)
    end()
    expect(page.seen).toHaveLength(1)
    expect(page.seen[0]?.this).toBe(element)
    other.dispatch(kind.event)
    expect(page.seen).toHaveLength(1)
  })

  it('is set on each element that carries its marker, as the clones of an element do, and runs for each one\'s events', () => {
    const { page, element, end } = start(kind)
    const clone = page.element(1, kind.options)
    const fromElement = element.dispatch(kind.event)
    end()
    const fromClone = clone.dispatch(kind.event)
    expectEvents(page, [fromElement, fromClone])
    expect(page.seen.map((ran) => ran.this)).toEqual([element, clone])
  })

  it('runs for two elements of the kind, whatever order their events come in, each handler once for each event', () => {
    const files = written(`<body>${kind.markup(RECORD)}${kind.markup(RECORD)}</body>`)
    const page = new StandPage()
    page.runText(files.ahead)
    const first = page.element(1, kind.options)
    const second = page.element(2, kind.options)
    const one = second.dispatch(kind.event)
    const two = first.dispatch(kind.event)
    const three = second.dispatch(kind.event)
    page.runText(files.end)
    page.readParsed()
    const four = first.dispatch(kind.event)
    expect(page.seen.map((ran) => [ran.this, ran.event])).toEqual([[second, one], [first, two], [second, three], [first, four]])
  })
})

describe('the early file, as a browser reads the page', () => {
  it('sets nothing for an element that carries no marker, and goes on after an event whose target cannot say what it carries', () => {
    const files = written(`<body><img src="a.png" onerror="${RECORD}"></body>`)
    const page = new StandPage()
    page.runText(files.ahead)
    const bare = page.element()
    const odd = page.element(1)
    Object.assign(odd, { getAttribute: undefined })
    const marked = page.element(1)
    expect(() => odd.dispatch('error')).not.toThrow()
    bare.dispatch('error')
    expect(page.seen).toHaveLength(0)
    marked.dispatch('error')
    expect(page.seen).toHaveLength(1)
  })

  it('hears an event its own handler fires at its element, once each', () => {
    const { page, element } = start(IMAGE_ERROR, `${RECORD}; if (seen.length < 3) this.dispatch('error')`)
    element.dispatch('error')
    expect(page.seen).toHaveLength(3)
    expect(new Set(page.seen.map((ran) => ran.event)).size).toBe(3)
  })

  it('switches a preload link on its own load, and ignores the load of the style sheet it became when the handler took itself off', () => {
    const { page, element } = start(PRELOAD, `this.onload = null; this.rel = 'stylesheet'; ${RECORD}`)
    element.dispatch('load')
    expect(element.rel).toBe('stylesheet')
    element.dispatch('load')
    expect(page.seen).toHaveLength(1)
  })

  it('tells the two loads of a preload link that does not take itself off apart by what the link is at each', () => {
    const { page, element } = start(PRELOAD, "seen.push({ rel: this.rel }); this.rel = 'stylesheet'")
    element.dispatch('load')
    element.dispatch('load')
    expect(page.seen as unknown[]).toEqual([{ rel: 'preload' }, { rel: 'stylesheet' }])
  })

  it('lets the guard of an image fallback stop after its first error, wherever the errors come: before the end of the page, at it and after it', () => {
    const guard = `this.onerror = null; this.src = 'fallback.png'; ${RECORD}`
    for (const after of [[false, false, false], [false, true, true], [true, true, true]]) {
      const { page, element, end } = start(IMAGE_ERROR, guard)
      for (const ended of after) {
        if (ended) end()
        element.dispatch('error')
      }
      expect(page.seen, after.join()).toHaveLength(1)
    }
  })

  it('runs for an image reloaded from the address of its first load, each load once, told apart by the events', () => {
    const { page, element, end } = start(IMAGE_LOAD)
    const first = element.dispatch('load')
    end()
    const second = element.dispatch('load')
    expectEvents(page, [first, second])
  })
})

describe('a handler of the page that is not for an event an element fires by itself', () => {
  it('is for the handlers file alone: a click is heard once the file has run, and a page that holds only it has no early file', () => {
    const files = written(`<body><button onclick="${RECORD}">Go</button></body>`)
    expect(files.ahead).toBeUndefined()
    const page = new StandPage()
    const button = page.element(1)
    button.dispatch('click')
    page.runText(files.end)
    expect(page.seen).toHaveLength(0)
    button.dispatch('click')
    button.dispatch('click')
    expect(page.seen.map((ran) => ran.event.type)).toEqual(['click', 'click'])
  })

  it('is not hurt by an early row on the same element: both are set, each from its own file', () => {
    const files = written(`<body><img src="a.png" onerror="${RECORD}" onclick="${RECORD}"></body>`)
    const page = new StandPage()
    page.runText(files.ahead)
    const image = page.element(1)
    image.dispatch('error')
    expect(page.seen.map((ran) => ran.event.type)).toEqual(['error'])
    page.runText(files.end)
    page.readParsed()
    image.dispatch('click')
    image.dispatch('error')
    expect(page.seen.map((ran) => ran.event.type)).toEqual(['error', 'click', 'error'])
  })

  it('is, for the window (<body onload>), a listener the handlers file adds, and the early file is not for it', () => {
    const files = written(`<body onload="${RECORD}"><p>x</p></body>`)
    expect(files.ahead).toBeUndefined()
    const page = new StandPage()
    page.runText(files.end)
    page.window.dispatch('load')
    page.window.dispatch('load')
    expect(page.seen).toHaveLength(2)
  })
})
