// The early file's observer stays for the life of the document, and every early file a document loads hands its rows to it. What the stand shows (`page-stand.ts`,
// `page-stand-watch.ts`, which hold the DOM standard's order of observers, microtasks and listeners): one observer and one set of listeners however many files are loaded,
// each row set once, a copy put in the page after it was read set when the script that put it there ends, `readystatechange` before the observer is told, an observer of the
// page made after the file, and a file loaded after `document.open()`, which erases the listeners of the document and of the window and the window's handler properties and leaves
// the observers: the stand shows it, and the engine calls agree (`/openhandler/` and the pages beside it: Chromium, Firefox and WebKit kept the observer and erased the listeners
// of the document and of the window, and the window's handlers read null). What only an engine shows, and the engine calls read: the batches a parser's records
// come in, and the moment of `readystatechange` in each engine. A row of the window is set only on the
// body the document's parser made (`readyState` `loading`, or the search made when the page has just been read), never on one that enters the page afterwards.
import { describe, expect, it } from 'vitest'
import { earlyFile } from '../src/bundle/page-early.ts'
import { RECORD, StandPage, rowOf, windowRow, written } from './page-stand-page.ts'
import { resetWork, work } from './page-stand.ts'
import type { Stand } from './page-stand.ts'

const held = (element: Stand): Record<string, unknown> => element as unknown as Record<string, unknown>
const KEY = Symbol.for('orivon.on')
const HEARD = ['readystatechange', 'DOMContentLoaded']

describe('one observer for the document, however many early files it loads', () => {
  it('makes one observer and one function on the document for the first file, and every later file adds neither an observer nor a WeakMap', () => {
    const page = new StandPage()
    expect(page.document.watch.observing()).toBe(0)
    page.runEarly([rowOf('click', RECORD, 1)])
    expect(page.document.watch.observing()).toBe(1)
    expect(typeof (page.document as unknown as Record<symbol, unknown>)[KEY]).toBe('function')
    page.runEarly([rowOf('click', RECORD, 2), rowOf('load', RECORD, 3)])
    page.runEarly([rowOf('input', RECORD, 4)])
    expect(page.document.watch.observing()).toBe(1)
    expect(page.weak).toHaveLength(3)
    expect(page.document.held()).toBe(3)
    expect(page.window.listening()).toBe(HEARD.length)
  })

  it('adds a listener for each event type once, and none for a file that holds only what the document holds', () => {
    const page = new StandPage()
    page.runEarly([rowOf('click', RECORD, 1), rowOf('load', RECORD, 2)])
    const count = page.document.held()
    page.runEarly([rowOf('click', RECORD, 1)])
    page.runEarly([rowOf('load', RECORD, 5), rowOf('click', RECORD, 6)])
    expect(page.document.held()).toBe(count)
    expect(page.document.passive('click')).toEqual([true])
  })

  it('sets each row once on an element, whichever file holds it and however often it is handed over: an element with no property of that name gets one listener', () => {
    const page = new StandPage()
    const element = page.element(7, { without: ['click'] })
    page.runEarly([rowOf('click', RECORD, 7)])
    page.runEarly([rowOf('click', RECORD, 7), rowOf('load', RECORD, 8)])
    page.runEarly([rowOf('click', RECORD, 7)])
    page.script(() => undefined)
    page.readParsed()
    element.dispatch('click')
    expect(page.seen).toHaveLength(1)
  })

  it('sets what a later file brings on the elements already in the page, as it is handed over, and on the ones that come after', () => {
    const page = new StandPage()
    page.runEarly([rowOf('click', RECORD, 1)])
    page.readParsed()
    page.loaded()
    const waiting = page.element(2)
    page.script(() => undefined)
    expect(held(waiting).onclick).toBeNull()
    page.runEarly([rowOf('click', RECORD, 2)])
    expect(typeof held(waiting).onclick).toBe('function')
    const later = page.element(2)
    page.script(() => undefined)
    expect(typeof held(later).onclick).toBe('function')
  })

  it('keeps one observer for a page that visits other pages without a load: the next page\'s head loads its file, and every element added after is looked at once', () => {
    const page = new StandPage()
    page.runEarly([rowOf('click', RECORD, 1)])
    page.readParsed()
    page.loaded()
    for (const visited of [2, 3, 4]) page.runEarly([rowOf('click', RECORD, visited)])
    expect(page.document.watch.observing()).toBe(1)
    const element = page.element(4)
    page.script(() => undefined)
    expect(typeof held(element).onclick).toBe('function')
  })
})

describe('a copy put in the page after it was read', () => {
  /** A page read to its end whose early file holds a click row for the marker 1, with a box a script puts copies in. */
  function loaded (): { page: StandPage, letters: string[], box: Stand, template: Stand } {
    const page = new StandPage()
    const letters: string[] = []
    page.globals.siteMark = (letter: string): void => { letters.push(letter) }
    const files = written(`<body><template><button onclick="siteMark('H')">c</button></template></body>`)
    page.runScript(files.early)
    const template = page.element(files.markers[0], { detached: true })
    const box = page.element()
    page.readParsed()
    page.loaded()
    return { page, letters, box, template }
  }

  it('has its handler when the script that put it there ends, with no event passing, and not before: the next task reads a function', () => {
    const { page, box, template } = loaded()
    let copy: Stand | undefined
    let inside: unknown
    page.script(() => {
      copy = box.append(template.clone())
      inside = held(copy).onclick
    })
    expect(inside).toBeNull()
    expect(typeof held(copy as Stand).onclick).toBe('function')
  })

  it('keeps a handler set to null in a microtask the script queued after it put the copy in the page: the handler was set before that microtask ran, so null stays', () => {
    const { page, letters, box, template } = loaded()
    let copy: Stand | undefined
    page.script(() => {
      copy = box.append(template.clone())
      page.microtask(() => { held(copy as Stand).onclick = null })
    })
    ;(copy as Stand).dispatch('click')
    letters.push('.')
    expect(letters.join('')).toBe('.')
  })

  it('has its handler removed by a script that removed the attribute and the marker before it put the copy in the page: the copy has none to set', () => {
    const { page, letters, box, template } = loaded()
    let copy: Stand | undefined
    page.script(() => {
      const bare = template.clone()
      bare.attributes.delete('onorivon')
      copy = box.append(bare)
    })
    ;(copy as Stand).dispatch('click')
    letters.push('.')
    expect(letters.join('')).toBe('.')
  })

  it('differs from the attribute in the script that put it there, as the docs say: a listener that script adds runs before the handler, and null that script sets does not stay', () => {
    const { page, letters, box, template } = loaded()
    let listened: Stand | undefined
    let off: Stand | undefined
    page.script(() => {
      listened = box.append(template.clone())
      listened.addEventListener('click', () => { letters.push('L') })
      off = box.append(template.clone())
      held(off).onclick = null
    })
    ;(listened as Stand).dispatch('click')
    ;(off as Stand).dispatch('click')
    letters.push('.')
    expect(letters.join('')).toBe('LHH.')
  })

  it('has a later script read a function, wrap it and add a listener that runs after it, as for an element of the page\'s source', () => {
    const { page, letters, box, template } = loaded()
    let copy: Stand | undefined
    page.script(() => { copy = box.append(template.clone()) })
    page.script(() => {
      const own = copy as Stand
      letters.push(typeof held(own).onclick === 'function' ? 'f' : 'N')
      own.addEventListener('click', () => { letters.push('L') })
    })
    ;(copy as Stand).dispatch('click')
    letters.push('.')
    expect(letters.join('')).toBe('fHL.')
  })
})

describe('readystatechange before the observer is told', () => {
  const rows = [rowOf('click', RECORD, 1)]

  /** What a listener of the page added after the early file reads of the last element when `readystatechange` fires at `interactive`. */
  function reads (text: string, options: { late: boolean }): string {
    const page = new StandPage()
    page.runText(text)
    let read = '?'
    let last: Stand | undefined
    page.document.addEventListener('readystatechange', () => {
      if (page.document.readyState === 'interactive') read = typeof held(last as Stand).onclick === 'function' ? 'f' : 'N'
    })
    last = page.element(1)
    page.readParsed(options)
    return read
  }

  it('sets the last elements before a listener of the page runs: the file\'s own listener stands ahead of it, and searches the document', () => {
    const text = earlyFile('index.html', rows)
    expect(reads(text, { late: true })).toBe('f')
    expect(reads(text, { late: false })).toBe('f')
  })

  it('is what the stand shows only when it fires the event first, with no listener of the file for it: the page reads null, as it did when the file listened to nothing but the observer', () => {
    const without = earlyFile('index.html', rows).replace("    window.addEventListener('readystatechange', settle, true);\n", '')
    expect(without).not.toBe(earlyFile('index.html', rows))
    expect(reads(without, { late: true })).toBe('N')
    expect(reads(without, { late: false })).toBe('f')
  })

  /** How many attributes the file read for one element that was added last, when the page has been read in the order of Firefox and WebKit. */
  function attributesRead (text: string): number {
    const page = new StandPage()
    page.runText(text)
    page.element(1)
    resetWork()
    page.readParsed({ late: true })
    return work.read
  }

  it('takes the records the observer has not been told of: an element is looked at by the two searches (readystatechange and DOMContentLoaded) and not a third time for its record', () => {
    const text = earlyFile('index.html', rows)
    expect(attributesRead(text)).toBe(2)
    const keeping = text.replace('    follow(observer.takeRecords());\n', '')
    expect(keeping).not.toBe(text)
    expect(attributesRead(keeping)).toBe(3)
  })
})

describe('an observer of the page', () => {
  /** What a page's observer, which asks each element it is told of whether its handler is there, reads; `before` says whether it was made ahead of the early file. */
  function reads (before: boolean): string[] {
    const page = new StandPage()
    const letters: string[] = []
    const watch = (): void => {
      const seen = new page.document.MutationObserver((records) => {
        for (const record of records) for (const node of record.addedNodes) letters.push(typeof held(node).onclick === 'function' ? 'f' : 'N')
      })
      seen.observe(page.document)
    }
    if (before) page.script(watch)
    page.runEarly([rowOf('click', RECORD, 1)])
    if (!before) page.script(watch)
    page.element(1)
    page.script(() => undefined)
    return letters
  }

  it('made in a script behind the file, as the tag stands ahead of the page\'s own scripts, is told after the file\'s observer and reads the handler', () => {
    expect(reads(false)).toEqual(['f'])
  })

  it('made ahead of the file would be told first and read null: the order of the observers is the order they were made', () => {
    expect(reads(true)).toEqual(['N'])
  })
})

describe('a file loaded after document.open()', () => {
  it('puts back the listeners the document erased, so the rows of the first file are set again for an event, and the observer, which stayed, still tells it what is added', () => {
    const page = new StandPage()
    page.runEarly([rowOf('click', RECORD, 1)])
    page.readParsed()
    page.loaded()
    page.document.open()
    expect(page.document.held()).toBe(0)
    expect(page.window.listening()).toBe(0)
    page.runEarly([rowOf('load', RECORD, 2)])
    expect(page.document.held()).toBe(2)
    expect(page.window.listening()).toBe(HEARD.length)
    expect(page.document.watch.observing()).toBe(1)
    const element = page.element(1)
    element.dispatch('click')
    expect(page.seen).toHaveLength(1)
    const added = page.element(1)
    page.script(() => undefined)
    expect(typeof held(added).onclick).toBe('function')
  })
})

describe('a row of the window, and the body that is the parser\'s', () => {
  const rows = [windowRow('load', RECORD, 1), rowOf('click', RECORD, 1)]
  const hasLoad = (page: StandPage): boolean => typeof held(page.window).onload === 'function'

  it('is set for the body read while the document is loading, with the rows of an element', () => {
    const page = new StandPage()
    page.runEarly(rows)
    const body = page.element(1, { body: true })
    page.script(() => undefined)
    expect(hasLoad(page)).toBe(true)
    page.readParsed()
    page.loaded()
    page.window.dispatch('load')
    expect(page.seen.map((ran) => ran.this)).toEqual([page.window])
    expect(typeof held(body).onclick).toBe('function')
  })

  it('is set at the search made at readystatechange for a page with no script, in the order of Firefox and WebKit, where the observer is told after it', () => {
    const text = earlyFile('index.html', rows)
    const at = (file: string): string => {
      const page = new StandPage()
      page.runText(file)
      let read = '?'
      page.document.addEventListener('readystatechange', () => {
        if (page.document.readyState === 'interactive') read = hasLoad(page) ? 'f' : 'N'
      })
      page.element(1, { body: true })
      page.readParsed({ late: true })
      return read
    }
    expect(at(text)).toBe('f')
    const without = text.replace("    reading = document.readyState === 'interactive';\n", '')
    expect(without).not.toBe(text)
    expect(at(without)).toBe('N')
  })

  it('is not set for a body that enters the page after DOMContentLoaded with a marker the document holds: it gets the rows of an element, as the body of the next page does', () => {
    const page = new StandPage()
    page.runEarly([rowOf('click', RECORD, 9)])
    page.readParsed()
    page.loaded()
    page.runEarly(rows)
    const next = page.element(1, { body: true })
    page.script(() => undefined)
    expect(hasLoad(page)).toBe(false)
    expect(typeof held(next).onclick).toBe('function')
    page.window.dispatch('load')
    expect(page.seen).toHaveLength(0)
  })

  it('is not set by a later file handed over after the page was read, for the body that is there', () => {
    const page = new StandPage()
    page.runEarly([rowOf('click', RECORD, 9)])
    const body = page.element(1, { body: true })
    page.readParsed()
    page.loaded()
    page.runEarly(rows)
    expect(hasLoad(page)).toBe(false)
    expect(typeof held(body).onclick).toBe('function')
  })

  it('is set for a body that a script writes after document.open(), which makes the document loading again', () => {
    const page = new StandPage()
    page.runEarly(rows)
    page.readParsed()
    page.loaded()
    page.document.open()
    page.runEarly(rows)
    page.element(1, { body: true })
    page.script(() => undefined)
    expect(hasLoad(page)).toBe(true)
  })

  it('is not set for a body that a deferred script swaps in between interactive and DOMContentLoaded when the observer is told of it, and the search at DOMContentLoaded does not set it either', () => {
    const page = new StandPage()
    page.runEarly(rows)
    page.document.readyState = 'interactive'
    page.document.fire('readystatechange')
    page.element(1, { body: true })
    page.script(() => undefined)
    page.document.fire('DOMContentLoaded')
    expect(hasLoad(page)).toBe(false)
  })

  it('is set at the DOMContentLoaded search for a body that enters between interactive and DOMContentLoaded before the observer is told of it: said, not closed', () => {
    const page = new StandPage()
    page.runEarly(rows)
    page.document.readyState = 'interactive'
    page.document.fire('readystatechange')
    page.element(1, { body: true })
    expect(hasLoad(page)).toBe(false)
    page.document.fire('DOMContentLoaded')
    expect(hasLoad(page)).toBe(true)
  })

  it('leaves window.onload = f of a script replacing <body onload>, as the attribute does', () => {
    const page = new StandPage()
    page.runEarly(rows)
    page.element(1, { body: true })
    let ran = ''
    page.script(() => { held(page.window).onload = () => { ran += 'W' } })
    page.readParsed()
    page.loaded()
    page.window.dispatch('load')
    expect(ran).toBe('W')
    expect(page.seen).toHaveLength(0)
  })
})
