// The early file follows an element's marker when a script changes it, and settles ahead of every listener of the page. A library that morphs a page (idiomorph, morphdom,
// Turbo's morph, htmx's, Alpine's) keeps an element in place and gives it the next page's attributes; the page as written then runs the new `on...=` attribute's code at once,
// and none for one that was removed. A fitted page holds those as one marker, `onorivon`, so the file is told of that attribute and applies, for each event, the rule the cases
// below hold, which is what the attributes as written do. What the stand shows (`page-stand.ts`, `page-stand-watch.ts`): the records an observer with an attribute filter and an
// old value is told, `takeRecords`, the window in the path of `readystatechange` and `DOMContentLoaded` and the order of the capture listeners. What only an engine shows, and
// the engine calls of the step read (`morph`, `morphoff`, `morphnew`, `morphimg`, `morphbody`, `capturersc` and the pages beside them): that a library's morph is such a change of
// the attribute, that the browser makes a record of it, and that a capture listener of the page at `readystatechange` runs ahead of a listener of the document in Firefox and WebKit.
import { describe, expect, it } from 'vitest'
import { MARKER } from '../src/bundle/page-handlers.ts'
import { StandPage, written } from './page-stand-page.ts'
import { resetWork, work } from './page-stand.ts'
import type { Stand } from './page-stand.ts'

const held = (element: Stand): Record<string, unknown> => element as unknown as Record<string, unknown>
const say = (letter: string): string => `siteMark('${letter}')`

/** A page as `build` writes it, its early file run in a stand whose handlers write the letters they are given. */
function started (html: string): { page: StandPage, letters: string[], markers: string[] } {
  const files = written(html)
  const page = new StandPage()
  const letters: string[] = []
  page.globals.siteMark = (letter: string): void => { letters.push(letter) }
  page.runScript(files.early)
  return { page, letters, markers: files.markers }
}

/** The page read to its end and loaded: what is added after this is a script's. */
function finish (page: StandPage): void {
  page.script(() => undefined)
  page.readParsed()
  page.loaded()
}

/** What idiomorph's `syncNodeFrom` and morphdom's `morphAttrs` do to an element kept in place: every attribute of the next one set where it differs, those it lacks removed. */
function morph (live: Stand, next: Stand): void {
  for (const [name, value] of next.attributes) if (live.getAttribute(name) !== value) live.setAttribute(name, value)
  for (const name of [...live.attributes.keys()]) if (!next.attributes.has(name)) live.removeAttribute(name)
}

/** The first page of the review's morph: a button with a handler and, in a template, the next page's button. */
const buttons = (live: string, next: string): string =>
  `<body><button${live === '' ? '' : ` onclick="${live}"`}>live</button><template><button${next === '' ? '' : ` onclick="${next}"`}>next</button></template></body>`

describe('a script changes the attributes of an element that stays, as a morph does', () => {
  /** The live button and the next page's, the page read; `act` is the script that morphs; the click that follows writes its letter, and `.` ends. */
  function click (html: string, act: (live: Stand, next: Stand, page: StandPage) => void): string {
    const { page, letters, markers } = started(html)
    const live = page.element(markers[0])
    const next = page.element(markers[1], { detached: true })
    finish(page)
    page.script(() => { act(live, next, page) })
    live.dispatch('click')
    letters.push('.')
    return letters.join('')
  }

  it('runs the next page\'s code and not the old one: an onclick that changed (/morph/)', () => {
    expect(click(buttons(say('A'), say('B')), morph)).toBe('B.')
  })

  it('runs nothing when the next element has no handler: the one the page removed no longer runs (/morphoff/)', () => {
    expect(click(buttons(say('A'), ''), morph)).toBe('.')
  })

  it('runs the new handler of an element that had none (/morphnew/)', () => {
    const { page, letters, markers } = started(buttons('', say('B')))
    const live = page.element()
    const next = page.element(markers[0], { detached: true })
    finish(page)
    page.script(() => { morph(live, next) })
    live.dispatch('click')
    letters.push('.')
    expect(letters.join('')).toBe('B.')
  })

  it('takes the handler off whatever holds it: a function a script of the page set there too', () => {
    const { page, letters, markers } = started(buttons(say('A'), ''))
    const live = page.element(markers[0])
    const next = page.element(markers[1], { detached: true })
    finish(page)
    page.script(() => { held(live).onclick = () => { letters.push('R') } })
    live.dispatch('click')
    page.script(() => { morph(live, next) })
    live.dispatch('click')
    letters.push('.')
    expect(letters.join('')).toBe('R.')
  })

  it('runs the later code whatever held the property: a function a script set, then an attribute that changed', () => {
    const { page, letters, markers } = started(buttons(say('A'), say('B')))
    const live = page.element(markers[0])
    const next = page.element(markers[1], { detached: true })
    finish(page)
    page.script(() => { held(live).onclick = () => { letters.push('R') } })
    page.script(() => { morph(live, next) })
    live.dispatch('click')
    letters.push('.')
    expect(letters.join('')).toBe('B.')
  })

  it('has an image whose error runs the old row run the new one at its next error (/morphimg/)', () => {
    const { page, letters, markers } = started(`<body><img onerror="${say('A')}"><template><img onerror="${say('B')}"></template></body>`)
    const live = page.element(markers[0])
    const next = page.element(markers[1], { detached: true })
    finish(page)
    live.dispatch('error')
    page.script(() => { morph(live, next) })
    live.dispatch('error')
    letters.push('.')
    expect(letters.join('')).toBe('AB.')
  })

  it('removes the marker: nothing runs, as when the attribute is removed', () => {
    expect(click(buttons(say('A'), say('B')), (live) => { live.removeAttribute(MARKER) })).toBe('.')
  })

  it('gives an element that had no marker the handler of the marker it is given, as setting the attribute does', () => {
    const { page, letters, markers } = started(buttons('', say('B')))
    const live = page.element()
    finish(page)
    page.script(() => { live.setAttribute(MARKER, markers[0] ?? '') })
    live.dispatch('click')
    letters.push('.')
    expect(letters.join('')).toBe('B.')
  })

  it('applies each change of one script in turn: A, then B, then A again sets A\'s handler again, as the attribute written again does, though it took itself off', () => {
    const { page, letters, markers } = started(buttons(`${say('A')}; this.onclick = null`, say('B')))
    const live = page.element(markers[0])
    finish(page)
    live.dispatch('click')
    live.dispatch('click')
    page.script(() => {
      live.setAttribute(MARKER, markers[1] ?? '')
      live.setAttribute(MARKER, markers[0] ?? '')
    })
    live.dispatch('click')
    letters.push('.')
    expect(letters.join('')).toBe('AA.')
  })

  it('applies a change of the script that fires an event at once: the click that follows the morph in the same script runs the new code', () => {
    const { page, letters, markers } = started(buttons(say('A'), say('B')))
    const live = page.element(markers[0])
    const next = page.element(markers[1], { detached: true })
    finish(page)
    page.script(() => {
      morph(live, next)
      live.dispatch('click')
    })
    letters.push('.')
    expect(letters.join('')).toBe('B.')
  })

  it('leaves the others alone when only the marker changes: setting it to the value it has changes nothing, and another attribute makes no record at all', () => {
    const { page, letters, markers } = started(`<body><button onclick="${say('A')}; this.onclick = null">x</button></body>`)
    const live = page.element(markers[0])
    finish(page)
    live.dispatch('click')
    resetWork()
    page.script(() => {
      for (let at = 0; at < 20; at += 1) live.setAttribute('class', `c${String(at)}`)
    })
    expect(work.read).toBe(0)
    page.script(() => { live.setAttribute(MARKER, markers[0] ?? '') })
    live.dispatch('click')
    letters.push('.')
    expect(letters.join('')).toBe('A.')
  })
})

describe('an event both markers name, with the code the same', () => {
  const once = `onclick="${say('A')}; this.onclick = null"`
  const html = `<body><button ${once} onfocus="${say('F')}">x</button><template><button ${once}>y</button></template></body>`

  it('leaves a handler that took itself off off: it is not set again, and the event the next marker lacks is taken off', () => {
    const { page, letters, markers } = started(html)
    const live = page.element(markers[0])
    const next = page.element(markers[1], { detached: true })
    finish(page)
    live.dispatch('click')
    live.dispatch('focus')
    page.script(() => { morph(live, next) })
    live.dispatch('click')
    live.dispatch('focus')
    letters.push('.')
    expect(letters.join('')).toBe('AF.')
  })

  it('leaves a handler a script replaced replaced', () => {
    const { page, letters, markers } = started(html)
    const live = page.element(markers[0])
    const next = page.element(markers[1], { detached: true })
    finish(page)
    page.script(() => { held(live).onclick = () => { letters.push('R') } })
    page.script(() => { morph(live, next) })
    live.dispatch('click')
    letters.push('.')
    expect(letters.join('')).toBe('R.')
  })

  it('has the handler it left run, once, for the first event after the change when none came before it', () => {
    const { page, letters, markers } = started(html)
    const live = page.element(markers[0])
    const next = page.element(markers[1], { detached: true })
    finish(page)
    page.script(() => { morph(live, next) })
    live.dispatch('click')
    live.dispatch('click')
    letters.push('.')
    expect(letters.join('')).toBe('A.')
  })
})

describe('a row that went in as a listener', () => {
  it('is taken off, so the old row runs no more, and the new row runs as a listener in its place', () => {
    const { page, letters, markers } = started(buttons(say('A'), say('B')))
    const live = page.element(markers[0], { shadowed: { click: 'a control named onclick' } })
    const next = page.element(markers[1], { detached: true })
    finish(page)
    live.dispatch('click')
    page.script(() => { morph(live, next) })
    live.dispatch('click')
    letters.push('.')
    expect(letters.join('')).toBe('AB.')
  })

  it('is taken off for a marker that names no such event, and nothing runs', () => {
    const { page, letters, markers } = started(buttons(say('A'), ''))
    const live = page.element(markers[0], { shadowed: { click: 'a control named onclick' } })
    const next = page.element(markers[1], { detached: true })
    finish(page)
    page.script(() => { morph(live, next) })
    live.dispatch('click')
    letters.push('.')
    expect(letters.join('')).toBe('.')
  })

  it('is not added twice when the same change reaches an element that was added and changed before the observer was told', () => {
    const { page, letters, markers } = started(buttons(say('A'), say('B')))
    let live: Stand | undefined
    page.script(() => {
      live = page.element(markers[0], { shadowed: { click: 'a control named onclick' } })
      live.setAttribute(MARKER, markers[1] ?? '')
    })
    ;(live as Stand).dispatch('click')
    letters.push('.')
    expect(letters.join('')).toBe('B.')
  })
})

describe('an element added and then changed before the observer is told', () => {
  it('has the handler of the marker it has when the script ends, and the one the old marker named alone taken off', () => {
    const html = `<body><button onclick="${say('A')}" onfocus="${say('F')}">x</button><template><button onclick="${say('B')}">y</button></template></body>`
    const { page, letters, markers } = started(html)
    let live: Stand | undefined
    page.script(() => {
      live = page.element(markers[0])
      live.setAttribute(MARKER, markers[1] ?? '')
    })
    ;(live as Stand).dispatch('click')
    ;(live as Stand).dispatch('focus')
    letters.push('.')
    expect(letters.join('')).toBe('B.')
  })

  it('has the later code over a function the script set between the two, as the attribute has', () => {
    const { page, letters, markers } = started(buttons(say('A'), say('B')))
    let live: Stand | undefined
    page.script(() => {
      live = page.element(markers[0])
      held(live).onclick = () => { letters.push('R') }
      live.setAttribute(MARKER, markers[1] ?? '')
    })
    ;(live as Stand).dispatch('click')
    letters.push('.')
    expect(letters.join('')).toBe('B.')
  })
})

describe('the window\'s rows, for the document\'s body', () => {
  const body = (code: string): string => `<body onhashchange="${code}"><p>text</p></body>`

  /** The body read while the document loads, the page read, a script that gives the body what `act` says, and the window's `hashchange`. */
  function hash (first: string, act: (body: Stand, page: StandPage, markers: string[]) => void, others: readonly string[] = []): string {
    const { page, letters, markers } = started(first)
    for (const other of others) page.runScript(written(other).early)
    const live = page.element(markers[0], { body: true })
    finish(page)
    page.script(() => { act(live, page, markers) })
    page.window.dispatch('hashchange')
    letters.push('.')
    return letters.join('')
  }
  const nextBody = (page: StandPage, html: string): Stand => page.element(written(html).markers[0], { detached: true })

  it('takes the window\'s handler off when the next body has none (/morphbody/, off)', () => {
    const other = '<body onresize="siteMark(\'R\')"></body>'
    expect(hash(body(say('A')), (live, page) => { morph(live, nextBody(page, other)) }, [other])).toBe('.')
  })

  it('runs the next body\'s window handler when the document holds its rows, as a library that merges the next page\'s head does (/morphbody/)', () => {
    const other = body(say('B'))
    expect(hash(body(say('A')), (live, page) => { morph(live, nextBody(page, other)) }, [other])).toBe('B.')
  })

  it('takes the window\'s handler off for a marker the document holds no rows for (/morphbody/, as the review writes it: the next page\'s file is never loaded), and sets none', () => {
    const other = body(say('B'))
    const { page, letters, markers } = started(body(say('A')))
    const live = page.element(markers[0], { body: true })
    finish(page)
    const stranger = page.element(written(other).markers[0], { detached: true })
    page.script(() => { morph(live, stranger) })
    page.window.dispatch('hashchange')
    letters.push('.')
    expect(letters.join('')).toBe('.')
  })

  it('gives the window the handler of a marker given to a body that had none, whenever the page was read', () => {
    const other = body(say('B'))
    const { page, letters } = started(`<body><p>text</p><button onclick="${say('A')}">x</button></body>`)
    page.runScript(written(other).early)
    const live = page.element(undefined, { body: true })
    finish(page)
    page.script(() => { live.setAttribute(MARKER, written(other).markers[0] ?? '') })
    page.window.dispatch('hashchange')
    letters.push('.')
    expect(letters.join('')).toBe('B.')
  })

  it('leaves the window\'s handler as it is when the next body names it with the same code: one that took itself off stays off, and one a script replaced stays', () => {
    const once = `onhashchange="${say('A')}; this.onhashchange = null"`
    const first = `<body ${once} onresize="${say('R')}"><p>text</p></body>`
    const other = `<body ${once}><p>text</p></body>`
    const run = (replace: boolean): string => {
      const { page, letters, markers } = started(first)
      page.runScript(written(other).early)
      const live = page.element(markers[0], { body: true })
      const target = page.element(written(other).markers[0], { detached: true })
      finish(page)
      page.window.dispatch('hashchange')
      if (replace) page.script(() => { held(page.window).onhashchange = () => { letters.push('W') } })
      page.script(() => { morph(live, target) })
      page.window.dispatch('hashchange')
      page.window.dispatch('resize')
      letters.push('.')
      return letters.join('')
    }
    expect(run(false)).toBe('A.')
    expect(run(true)).toBe('AW.')
  })

  it('follows the table on the window for document.body alone: an element given the body\'s marker, and then none, leaves the window\'s handler as it is', () => {
    const { page, letters, markers } = started(body(say('A')))
    page.element(markers[0], { body: true })
    const span = page.element()
    finish(page)
    page.script(() => { span.setAttribute(MARKER, markers[0] ?? '') })
    page.script(() => { span.removeAttribute(MARKER) })
    page.window.dispatch('hashchange')
    letters.push('.')
    expect(letters.join('')).toBe('A.')
  })

  it('gives a body that enters the page after it was read no row of the window, as before: only a change of the marker of an element in the document follows the table', () => {
    const other = body(say('B'))
    const { page, letters, markers } = started(body(say('A')))
    page.element(markers[0], { body: true })
    finish(page)
    page.runScript(written(other).early)
    page.script(() => { page.element(written(other).markers[0], { body: true }) })
    page.window.dispatch('hashchange')
    letters.push('.')
    expect(letters.join('')).toBe('A.')
  })
})

describe('a body morphed before the next page\'s file has loaded (/morphbodylate/)', () => {
  const next = (more = ''): string => `<body onhashchange="${say('B')}"${more}><p>text</p></body>`
  const first = `<body onhashchange="${say('A')}"><p>text</p></body>`
  const markerOf = (html: string): string => written(html).markers[0] ?? ''

  /** The page read with its body, and the body morphed to the marker of `html`, whose file the document does not hold; the file is what a later script tag hands over. */
  function morphed (html: string): { page: StandPage, letters: string[], live: Stand, file: string | undefined } {
    const { page, letters, markers } = started(first)
    const live = page.element(markers[0], { body: true })
    const stranger = page.element(markerOf(html), { detached: true })
    finish(page)
    page.script(() => { morph(live, stranger) })
    return { page, letters, live, file: written(html).early }
  }

  it('has the window run each row of the next body when its file is handed over, and nothing between (the rows of the old body are gone)', () => {
    const html = next(` onresize="${say('Z')}"`)
    const { page, letters, file } = morphed(html)
    page.window.dispatch('hashchange')
    page.window.dispatch('resize')
    expect(held(page.window).onhashchange).toBeNull()
    letters.push('/')
    page.runScript(file)
    page.window.dispatch('hashchange')
    page.window.dispatch('resize')
    letters.push('.')
    expect(letters.join('')).toBe('/BZ.')
  })

  it('leaves a function a script set on the window since the morph, and sets the rows whose property is still empty', () => {
    const html = next(` onresize="${say('Z')}"`)
    const { page, letters, file } = morphed(html)
    page.script(() => { held(page.window).onhashchange = () => { letters.push('R') } })
    page.runScript(file)
    page.window.dispatch('hashchange')
    page.window.dispatch('resize')
    letters.push('.')
    expect(letters.join('')).toBe('RZ.')
  })

  it('sets a row once: a handler that took itself off is not set again by a later hand-over', () => {
    const html = `<body onhashchange="${say('B')}; this.onhashchange = null"><p>text</p></body>`
    const { page, letters, file } = morphed(html)
    page.runScript(file)
    page.window.dispatch('hashchange')
    page.runScript(written(`<body onhashchange="${say('D')}"><p>text</p></body>`).early)
    page.window.dispatch('hashchange')
    letters.push('.')
    expect(letters.join('')).toBe('B.')
  })

  it('has the rows of a known marker when the marker changed again before the hand-over, and none from the file that comes after', () => {
    const known = next().replace(say('B'), say('K'))
    const { page, letters, live, file } = morphed(next())
    page.runScript(written(known).early)
    page.script(() => { live.setAttribute(MARKER, markerOf(known)) })
    page.runScript(file)
    page.window.dispatch('hashchange')
    letters.push('.')
    expect(letters.join('')).toBe('K.')
  })

  it('has no row when the marker was taken off again before the hand-over', () => {
    const { page, letters, live, file } = morphed(next())
    page.script(() => { live.removeAttribute(MARKER) })
    page.runScript(file)
    page.window.dispatch('hashchange')
    letters.push('.')
    expect(letters.join('')).toBe('.')
  })

  it('follows the latest marker: the file of the one it was changed from sets nothing, the file of the one it holds sets its rows', () => {
    const later = next().replace(say('B'), say('C'))
    const { page, letters, live, file } = morphed(next())
    page.script(() => { live.setAttribute(MARKER, markerOf(later)) })
    page.runScript(file)
    page.window.dispatch('hashchange')
    letters.push('/')
    page.runScript(written(later).early)
    page.window.dispatch('hashchange')
    letters.push('.')
    expect(letters.join('')).toBe('/C.')
  })

  it('gives no row of the window to a body swapped in whose file is handed over afterwards', () => {
    const { page, letters, markers } = started(first)
    page.element(markers[0], { body: true })
    finish(page)
    page.script(() => { page.element(markerOf(next()), { body: true }) })
    page.runScript(written(next()).early)
    page.window.dispatch('hashchange')
    letters.push('.')
    expect(letters.join('')).toBe('A.')
  })

  it('gives no row to a body swapped in for the one that was morphed, though it carries the marker', () => {
    const { page, letters, file } = morphed(next())
    page.script(() => { page.element(markerOf(next()), { body: true }) })
    page.runScript(file)
    page.window.dispatch('hashchange')
    letters.push('.')
    expect(letters.join('')).toBe('.')
  })

  it('sets nothing when the file handed over does not hold the marker, and still sets the rows when the file that does comes', () => {
    const { page, letters, file } = morphed(next())
    page.runScript(written(`<body onhashchange="${say('D')}"><p>text</p></body>`).early)
    page.window.dispatch('hashchange')
    letters.push('/')
    page.runScript(file)
    page.window.dispatch('hashchange')
    letters.push('.')
    expect(letters.join('')).toBe('/B.')
  })
})

describe('an element moved, or changed out of the page, as a library does it', () => {
  const once = `onclick="${say('A')}; this.onclick = null"`

  /** A button in the first of two list items whose handler took itself off at its first click, and the next page's button; `act` moves it and morphs it, and the clicks follow. */
  function moved (act: (live: Stand, next: Stand, page: StandPage, second: Stand) => void): string {
    const { page, letters, markers } = started(`<body><ul><li><button ${once} ondblclick="${say('D')}">x</button></li><li>two</li></ul><template><button ${once}>y</button></template></body>`)
    const second = page.element()
    const live = page.element().append(page.element(markers[0]))
    const next = page.element(markers[1], { detached: true })
    finish(page)
    live.dispatch('click')
    page.script(() => { act(live, next, page, second) })
    live.dispatch('click')
    live.dispatch('dblclick')
    letters.push('.')
    return letters.join('')
  }

  it('leaves a handler that took itself off off when the element is moved and its marker changed in one script (/movemorph/)', () => {
    expect(moved((live, next, page, second) => { page.move(live, second); morph(live, next) })).toBe('A.')
    expect(moved((live, next, page, second) => { morph(live, next); page.move(live, second) })).toBe('A.')
  })

  it('runs the next page\'s code and not the old one for an element morphed while it was out of the page, once it is put back (/detached/)', () => {
    const { page, letters, markers } = started(`<body><div><button onclick="${say('A')}" ondblclick="${say('D')}">x</button></div><template><button onclick="${say('B')}">y</button></template></body>`)
    const box = page.element()
    const live = box.append(page.element(markers[0]))
    const next = page.element(markers[1], { detached: true })
    finish(page)
    page.script(() => { page.remove(live) })
    page.script(() => { morph(live, next) })
    page.script(() => { box.append(live) })
    live.dispatch('click')
    live.dispatch('dblclick')
    letters.push('.')
    expect(letters.join('')).toBe('B.')
  })

  it('takes the handlers off an element whose marker was removed while it was out of the page, when it is put back; for one inside a subtree put back, when an event passes it', () => {
    const { page, letters, markers } = started(`<body><div><button onclick="${say('A')}">x</button></div><p><button onclick="${say('A')}">y</button></p></body>`)
    const box = page.element()
    const live = box.append(page.element(markers[0]))
    const inner = page.element().append(page.element(markers[1]))
    finish(page)
    page.script(() => { page.remove(live) })
    page.script(() => { live.removeAttribute(MARKER) })
    page.script(() => { box.append(live) })
    live.dispatch('click')
    letters.push('.')
    expect(letters.join('')).toBe('.')
    page.script(() => { page.remove(inner.parentNode as Stand) })
    page.script(() => { inner.removeAttribute(MARKER) })
    page.script(() => { box.append(inner.parentNode as Stand) })
    inner.dispatch('click')
    letters.push('.')
    expect(letters.join('')).toBe('..')
  })

  it('applies a change made inside an open shadow tree, which no observer is told of, in time for the event that passes the element (/shadowmorph/)', () => {
    const { page, letters, markers } = started(buttons(say('A'), say('B')))
    const live = page.element().attachShadow('open').append(page.element(markers[0], { detached: true }))
    const next = page.element(markers[1], { detached: true })
    finish(page)
    live.dispatch('click')
    page.script(() => { morph(live, next) })
    live.dispatch('click')
    letters.push('.')
    expect(letters.join('')).toBe('AB.')
  })
})

describe('a marker changed to one the document holds no rows for, and the file that holds them handed over later', () => {
  const first = `<body><button ondblclick="${say('D')}">x</button></body>`
  const next = written(`<body><button onclick="${say('B')}">y</button></body>`)

  /** The first page's button, given `onclick` by a script, its marker changed to the next page's, whose file is not loaded; `then` is what follows, and the file is handed over. */
  function button (then: (live: Stand, page: StandPage, letters: string[]) => void, set = true): string {
    const { page, letters, markers } = started(first)
    const live = page.element(markers[0])
    finish(page)
    if (set) page.script(() => { held(live).onclick = () => { letters.push('R') } })
    page.script(() => { live.setAttribute(MARKER, next.markers[0] ?? '') })
    then(live, page, letters)
    page.runScript(next.early)
    live.dispatch('click')
    letters.push('.')
    return letters.join('')
  }

  it('has the next page\'s code replace a function a script set before the change, as the attribute as written does (/notclosedel/)', () => {
    expect(button(() => undefined)).toBe('B.')
  })

  it('leaves a function a script set after the change and before the file is handed over (/notclosedafter/)', () => {
    expect(button((live, page, letters) => { page.script(() => { held(live).onclick = () => { letters.push('R') } }) }, false)).toBe('R.')
  })

  it('leaves a handler a script took off since the change off: null where a function was', () => {
    expect(button((live, page) => { page.script(() => { held(live).onclick = null }) })).toBe('.')
  })

  it('leaves a function a script set since the change in place of the one that was there', () => {
    expect(button((live, page, letters) => { page.script(() => { held(live).onclick = () => { letters.push('S') } }) })).toBe('S.')
  })

  it('has the rows of the marker the element holds when the file comes after the marker changed twice, and none from the file of the first', () => {
    const { page, letters, markers } = started(first)
    const live = page.element(markers[0])
    const later = written(`<body><button onclick="${say('C')}">z</button></body>`)
    finish(page)
    page.script(() => { held(live).onclick = () => { letters.push('R') } })
    page.script(() => { live.setAttribute(MARKER, next.markers[0] ?? '') })
    page.script(() => { live.setAttribute(MARKER, later.markers[0] ?? '') })
    page.runScript(next.early)
    live.dispatch('click')
    letters.push('/')
    page.runScript(later.early)
    live.dispatch('click')
    letters.push('.')
    expect(letters.join('')).toBe('R/C.')
  })

  it('does the same for the window of the body (/notclosedwin/)', () => {
    const body = (code: string, event = 'hashchange'): string => `<body on${event}="${code}"><p>text</p></body>`
    const other = written(body(say('B')))
    const run = (after: (page: StandPage, letters: string[]) => void, set = true): string => {
      const { page, letters, markers } = started(body(say('Z'), 'resize'))
      const live = page.element(markers[0], { body: true })
      finish(page)
      if (set) page.script(() => { held(page.window).onhashchange = () => { letters.push('R') } })
      page.script(() => { live.setAttribute(MARKER, other.markers[0] ?? '') })
      after(page, letters)
      page.runScript(other.early)
      page.window.dispatch('hashchange')
      letters.push('.')
      return letters.join('')
    }
    expect(run(() => undefined)).toBe('B.')
    expect(run((page, letters) => { page.script(() => { held(page.window).onhashchange = () => { letters.push('R') } }) }, false)).toBe('R.')
    expect(run((page) => { page.script(() => { held(page.window).onhashchange = null }) })).toBe('.')
    expect(run((page, letters) => { page.script(() => { held(page.window).onhashchange = () => { letters.push('S') } }) })).toBe('S.')
  })

  it('has the rows of the marker the body holds when its marker changed twice before the files come, for the window too', () => {
    const body = (code: string): string => `<body onhashchange="${code}"><p>text</p></body>`
    const [one, two] = [written(body(say('B'))), written(body(say('C')))]
    const { page, letters, markers } = started(`<body onresize="${say('Z')}"><p>text</p></body>`)
    const live = page.element(markers[0], { body: true })
    finish(page)
    page.script(() => { held(page.window).onhashchange = () => { letters.push('R') } })
    page.script(() => { live.setAttribute(MARKER, one.markers[0] ?? '') })
    page.script(() => { live.setAttribute(MARKER, two.markers[0] ?? '') })
    page.runScript(one.early)
    page.window.dispatch('hashchange')
    letters.push('/')
    page.runScript(two.early)
    page.window.dispatch('hashchange')
    letters.push('.')
    expect(letters.join('')).toBe('R/C.')
  })
})

describe('the file is handed over after the change', () => {
  it('sets the rows of a marker a later file brings on the element a script gave it', () => {
    const { page, letters, markers } = started(buttons(say('A'), ''))
    const other = written(buttons(say('B'), ''))
    const live = page.element(markers[0])
    finish(page)
    page.script(() => { live.setAttribute(MARKER, other.markers[0] ?? '') })
    live.dispatch('click')
    page.runScript(other.early)
    live.dispatch('click')
    letters.push('.')
    expect(letters.join('')).toBe('B.')
  })
})

describe('settle, with an attribute record not told yet', () => {
  /** What a listener of the page, which reads the handler of the element when `readystatechange` fires at `interactive`, finds: the letter its handler writes, or `N`. */
  function reads (late: boolean, capture: 'none' | 'document' | 'window'): string {
    const { page, letters, markers } = started(buttons(say('A'), say('B')))
    const live = page.element(markers[0])
    page.script(() => undefined)
    live.setAttribute(MARKER, markers[1] ?? '')
    let read = '?'
    const listener = (): void => {
      if (page.document.readyState !== 'interactive') return
      const handler = held(live).onclick
      if (typeof handler !== 'function') { read = 'N'; return }
      handler.call(live, undefined)
      read = letters[letters.length - 1] ?? '?'
    }
    if (capture === 'window') page.window.addEventListener('readystatechange', listener, true)
    else page.document.addEventListener('readystatechange', listener, capture === 'document')
    page.readParsed({ late })
    return read
  }

  it('applies the change before a listener of the page reads the handler, in the order of Firefox and WebKit and in the order of Chromium', () => {
    expect(reads(true, 'none')).toBe('B')
    expect(reads(false, 'none')).toBe('B')
  })

  it('applies it before a capture listener of the document too, and before one of the window added after the file\'s', () => {
    expect(reads(true, 'document')).toBe('B')
    expect(reads(true, 'window')).toBe('B')
  })
})

describe('the file settles ahead of every listener of the page', () => {
  const rows = `<body><button onclick="${say('H')}">x</button></body>`

  /** What a listener of the page reads of the last element, at the event, when the page is read in the order of Firefox and WebKit: `f` for a function, `N` for null. */
  function reads (type: 'readystatechange' | 'DOMContentLoaded', place: 'document' | 'window', capture: boolean): string {
    const { page, markers } = started(rows)
    let read = '?'
    const last = page.element(markers[0])
    const listener = (): void => {
      if (type === 'readystatechange' && page.document.readyState !== 'interactive') return
      read = typeof held(last).onclick === 'function' ? 'f' : 'N'
    }
    const holder = place === 'window' ? page.window : page.document
    holder.addEventListener(type, listener, capture)
    page.readParsed({ late: true })
    return read
  }

  it.each(['readystatechange', 'DOMContentLoaded'] as const)('runs before a listener of the document added for the capture phase, and before one of the window, at %s', (type) => {
    expect(reads(type, 'document', true)).toBe('f')
    expect(reads(type, 'window', true)).toBe('f')
  })

  it.each(['readystatechange', 'DOMContentLoaded'] as const)('runs before a listener of the document added for the bubble phase at %s', (type) => {
    expect(reads(type, 'document', false)).toBe('f')
  })

  it('listens on the window for the two events, in the capture phase, once, and on the document for the types of the rows only', () => {
    const { page } = started(rows)
    expect(page.window.listening()).toBe(2)
    expect(page.window.listening('readystatechange')).toBe(1)
    expect(page.window.listening('DOMContentLoaded')).toBe(1)
    expect(page.document.held()).toBe(1)
    page.runScript(written(`<body><button onclick="${say('G')}">y</button></body>`).early)
    expect(page.window.listening()).toBe(2)
    expect(page.document.held()).toBe(1)
  })

  it('puts back what document.open() erased, the window\'s listeners with the document\'s', () => {
    const { page } = started(rows)
    page.readParsed()
    page.loaded()
    page.document.open()
    expect(page.window.listening()).toBe(0)
    page.runScript(written(`<body><button onclick="${say('G')}">y</button></body>`).early)
    expect(page.window.listening()).toBe(2)
  })
})

describe('what the change keeps', () => {
  it('holds every element\'s records in the three WeakMaps the file makes (what it set, the marker it set for, what it held at a change), however many times a marker changes', () => {
    const { page, markers } = started(buttons(say('A'), say('B')))
    const live = page.element(markers[0])
    finish(page)
    for (let at = 0; at < 10; at += 1) page.script(() => { live.setAttribute(MARKER, markers[at % 2 === 0 ? 1 : 0] ?? '') })
    expect(page.weak).toHaveLength(3)
  })
})
