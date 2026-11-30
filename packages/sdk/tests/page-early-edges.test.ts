// The early file where a change of an element's marker reaches it by a way the observer's records do not give in order, and where the page as written differs from what the file
// can know. An element changed while it is out of the page and again as it is put back (the records name the first change as the old value of the second, and no record names
// the step before it), a file handed over by a script while the records of that script are not told yet (an inline script a script appended runs at once), and a marker whose
// file comes after the change, where an event both markers name with the same code is set again and the attribute as written is not. What the file cannot know, and the page as
// written reads otherwise (each case says what the page as written reads, and the engine page that read it): a function a script sets after a change no record names, and what
// an element held at a change, which the file compares by value at the hand-over. The stand: `page-stand-page.ts`.
import { describe, expect, it } from 'vitest'
import { MARKER } from '../src/bundle/page-handlers.ts'
import { buttons, finish, held, morph, say, started } from './page-early-support.ts'
import { written } from './page-stand-page.ts'
import type { StandPage } from './page-stand-page.ts'
import type { Stand } from './page-stand.ts'

/** The `on...` attributes of one button: each event of `own` with the letter its handler writes. */
const attrs = (own: Record<string, string>): string => Object.entries(own).map(([type, letter]) => `on${type}="${say(letter)}"`).join(' ')

/** A function a script of the page sets: it writes `letter` when it runs. */
const writes = (letters: string[], letter: string) => (): void => { letters.push(letter) }

describe('an element set for A, changed to B while it is out of the page, and given C as it is put back, in one batch', () => {
  /** A's button in a box, C's in a template; the button is taken out of the page, given B (no record), then put back and given C in one script; `known` is whether the document holds B's rows. The click and the double click that follow. */
  function sequence (a: Record<string, string>, b: Record<string, string>, c: Record<string, string>, known: boolean): string {
    const { page, letters, markers } = started(`<body><div><button ${attrs(a)}>a</button></div><template><button ${attrs(c)}>c</button></template></body>`)
    const other = written(`<body><button ${attrs(b)}>b</button></body>`)
    const box = page.element()
    const live = box.append(page.element(markers[0]))
    finish(page)
    if (known) page.runScript(other.early)
    page.script(() => { page.remove(live) })
    page.script(() => { live.setAttribute(MARKER, other.markers[0] ?? '') })
    page.script(() => {
      box.append(live)
      live.setAttribute(MARKER, markers[1] ?? '')
    })
    live.dispatch('click')
    live.dispatch('dblclick')
    letters.push('.')
    return letters.join('')
  }

  it('takes off an event only A names, and sets C\'s code for the one B and C name', () => {
    expect(sequence({ click: 'A', dblclick: 'D' }, { click: 'B' }, { click: 'C' }, true)).toBe('C.')
  })

  it('has the code B and C name, when A names the event with other code, run and not A\'s', () => {
    expect(sequence({ click: 'A' }, { click: 'X', dblclick: 'F' }, { click: 'X' }, true)).toBe('X.')
  })

  it('takes off an event only A names when B is a marker the document holds no rows for', () => {
    expect(sequence({ click: 'A', dblclick: 'D' }, { click: 'B' }, { click: 'C' }, false)).toBe('C.')
  })

  it('reads as before for A, B, A in one batch for an element that is in the page: A\'s events are A\'s', () => {
    const { page, letters, markers } = started(`<body><button ${attrs({ click: 'A', dblclick: 'D' })}>a</button><template><button ${attrs({ click: 'B' })}>b</button></template></body>`)
    const live = page.element(markers[0])
    finish(page)
    page.script(() => {
      live.setAttribute(MARKER, markers[1] ?? '')
      live.setAttribute(MARKER, markers[0] ?? '')
    })
    live.dispatch('click')
    live.dispatch('dblclick')
    letters.push('.')
    expect(letters.join('')).toBe('AD.')
  })
})

describe('a file handed over while a record of the script that hands it over waits', () => {
  // `page.nested` runs a file where a running script appends it, before that script ends and before any observer is told of what the script changed. A browser reaches that
  // only with no policy (the built site opened in an ordinary browser, a library that evaluates a fetched script synchronously): the policy a registered site is served under
  // refuses an inline script, so there the file is a `<script src>` that runs after the script that appended it has ended, and the case does not arise.
  it('applies the change the record holds before it looks at the element, so a function the script sets after it stays when the observer is told', () => {
    const { page, letters, markers } = started(`<body><button ${attrs({ click: 'A' })}>x</button></body>`)
    const other = written(`<body><button ${attrs({ dblclick: 'D' })}>y</button></body>`)
    const live = page.element(markers[0])
    finish(page)
    page.script(() => {
      live.setAttribute(MARKER, other.markers[0] ?? '')
      page.nested(other.early)
      held(live).onclick = () => { letters.push('R') }
    })
    live.dispatch('click')
    live.dispatch('dblclick')
    letters.push('.')
    expect(letters.join('')).toBe('RD.')
  })
})

describe('a marker changed to one whose file comes late, with an event both markers name with the same code: the page as written differs', () => {
  const once = `onclick="${say('S')}; this.onclick = null"`
  const next = written(`<body><button ${once}>y</button></body>`)

  /** The first page's button, its marker changed to the next page's, whose file is not loaded, then the file handed over; `before` is what happens to the button first. */
  function afterwards (before: (live: Stand, page: StandPage, letters: string[]) => void): string {
    const { page, letters, markers } = started(`<body><button ${once} ondblclick="${say('D')}">x</button></body>`)
    const live = page.element(markers[0])
    finish(page)
    before(live, page, letters)
    page.script(() => { live.setAttribute(MARKER, next.markers[0] ?? '') })
    page.runScript(next.early)
    live.dispatch('click')
    letters.push('.')
    return letters.join('')
  }

  it('sets the event again where the page as written leaves it alone (the attribute did not change): a handler that took itself off before the change comes back', () => {
    expect(afterwards((live) => { live.dispatch('click') })).toBe('SS.')
  })

  it('has the attribute\'s code replace a function the script that changed the marker set after the change, which the file cannot tell from one set before it (/notclosedafter/: R. as written)', () => {
    const { page, letters, markers } = started(`<body><button ${attrs({ dblclick: 'D' })}>x</button></body>`)
    const live = page.element(markers[0])
    finish(page)
    page.script(() => {
      live.setAttribute(MARKER, next.markers[0] ?? '')
      held(live).onclick = () => { letters.push('R') }
    })
    page.runScript(next.early)
    live.dispatch('click')
    letters.push('.')
    expect(letters.join('')).toBe('S.')
  })

  it('has the attribute\'s code replace a function a script set before the change, where the page as written keeps the function', () => {
    expect(afterwards((live, page, letters) => { page.script(() => { held(live).onclick = () => { letters.push('R') } }) })).toBe('S.')
  })
})

// A change no record names (an element out of the page, one in an open shadow tree) is applied when the file next meets the element, as if made then, so a function a script set
// between the change and that moment is taken for what the old marker left. The attribute as written replaced the handler at the change, so there a later function stays. A script of
// its own after a change the observer is told of does keep its function (the case above): the difference is the record. The engine pages (`/detachedafter/`, `/detachedoff/`,
// `/shadowafter/`) read the page as written, no policy, and the page fitted by `build`, in Chromium, Firefox and WebKit, three rounds each, as these cases read.
describe('a function a script sets after a change no record names: the page as written keeps it, the file replaces it, or takes it off, when it meets the element', () => {
  /**
   * A's button (click A, double click D) in a box is taken out of the page and given B's marker (click B) with no record, `set` runs in a script of its own, and the button is
   * put back; the click and the double click that follow. `known` is whether the document holds B's rows when the button is put back, or B's file is handed over after.
   */
  function outOfPage (set: (live: Stand, letters: string[]) => void, known: boolean): string {
    const { page, letters, markers } = started(`<body><div><button ${attrs({ click: 'A', dblclick: 'D' })}>a</button></div></body>`)
    const other = written(`<body><button ${attrs({ click: 'B' })}>b</button></body>`)
    const box = page.element()
    const live = box.append(page.element(markers[0]))
    finish(page)
    if (known) page.runScript(other.early)
    page.script(() => { page.remove(live) })
    page.script(() => { live.setAttribute(MARKER, other.markers[0] ?? '') })
    page.script(() => { set(live, letters) })
    page.script(() => { box.append(live) })
    if (!known) page.runScript(other.early)
    live.dispatch('click')
    live.dispatch('dblclick')
    letters.push('.')
    return letters.join('')
  }

  it('replaces the function with the new marker\'s code where the new marker names the event (/detachedafter/: R. as written, B. fitted)', () => {
    expect(outOfPage((live, letters) => { held(live).onclick = writes(letters, 'R') }, true)).toBe('B.')
  })

  it('does the same when the new marker\'s file is handed over after the element is put back', () => {
    expect(outOfPage((live, letters) => { held(live).onclick = writes(letters, 'R') }, false)).toBe('B.')
  })

  it('takes the function off where only the old marker names the event (/detachedoff/: BQ. as written, B. fitted)', () => {
    expect(outOfPage((live, letters) => { held(live).ondblclick = writes(letters, 'Q') }, true)).toBe('B.')
  })

  it('replaces the function a script sets in an open shadow tree after the change, when an event passes the element (/shadowafter/: AR. as written, AB. fitted)', () => {
    const { page, letters, markers } = started(buttons(say('A'), say('B')))
    const live = page.element().attachShadow('open').append(page.element(markers[0], { detached: true }))
    const next = page.element(markers[1], { detached: true })
    finish(page)
    live.dispatch('click')
    page.script(() => { morph(live, next) })
    page.script(() => { held(live).onclick = writes(letters, 'R') })
    live.dispatch('click')
    letters.push('.')
    expect(letters.join('')).toBe('AB.')
  })
})

// What an element held when its marker changed to one the document holds no rows for is kept as the functions its `on...` properties hold, and compared by value when the file
// comes: a function set again, or set and taken off, between the two reads as untouched, so the next page's code is set. The page as written replaced the property at the change
// and so keeps what a script did since (`/samefnlater/`, `/emptythen/`: the three engines, as written and fitted, three rounds each). A second change before the file comes keeps what
// the first change's attribute replaced; no browser opened that one: it is the stand's reading.
describe('what an element held at a change is compared by value, and a second change before the file comes keeps a function the first change\'s attribute replaced', () => {
  const next = written(`<body><button ${attrs({ click: 'B' })}>y</button></body>`)

  /**
   * The first page's button (double click D); `before` and `after` run in scripts of their own around the change of its marker to the next page's, whose file is not loaded, each given
   * the one function the case writes `R` with; then the file is handed over and the button clicked.
   */
  function afterTheChange (before: (live: Stand, fn: () => void) => void, after: (live: Stand, fn: () => void) => void): string {
    const { page, letters, markers } = started(`<body><button ${attrs({ dblclick: 'D' })}>x</button></body>`)
    const fn = writes(letters, 'R')
    const live = page.element(markers[0])
    finish(page)
    page.script(() => { before(live, fn) })
    page.script(() => { live.setAttribute(MARKER, next.markers[0] ?? '') })
    page.script(() => { after(live, fn) })
    page.runScript(next.early)
    live.dispatch('click')
    letters.push('.')
    return letters.join('')
  }

  it('sets the next page\'s code where a function a script took off and set again reads as untouched (/samefnlater/: R. as written, B. fitted)', () => {
    expect(afterTheChange(
      (live, fn) => { held(live).onclick = fn },
      (live, fn) => {
        held(live).onclick = null
        held(live).onclick = fn
      }
    )).toBe('B.')
  })

  it('sets the next page\'s code where a function a script set and took off reads as untouched (/emptythen/: . as written, B. fitted)', () => {
    expect(afterTheChange(
      () => undefined,
      (live, fn) => {
        held(live).onclick = fn
        held(live).onclick = null
      }
    )).toBe('B.')
  })

  /** A's button (click A) given a function for the double click, then B's marker (double click D, no file), then `again`; the double click. */
  function twice (again: (live: Stand, markers: string[]) => void): string {
    const { page, letters, markers } = started(`<body><button ${attrs({ click: 'A' })}>a</button><template><button ${attrs({ click: 'C' })}>c</button></template></body>`)
    const other = written(`<body><button ${attrs({ dblclick: 'D' })}>b</button></body>`)
    const live = page.element(markers[0])
    finish(page)
    page.script(() => { held(live).ondblclick = writes(letters, 'R') })
    page.script(() => { live.setAttribute(MARKER, other.markers[0] ?? '') })
    page.script(() => { again(live, markers) })
    live.dispatch('dblclick')
    letters.push('.')
    return letters.join('')
  }

  it('keeps a function the first change\'s attribute replaced when the marker changes again to one the document holds (the stand only: . as written, R.)', () => {
    expect(twice((live, markers) => { live.setAttribute(MARKER, markers[1] ?? '') })).toBe('R.')
  })

  it('keeps it when the marker is removed instead (the stand only: . as written, R.)', () => {
    expect(twice((live) => { live.removeAttribute(MARKER) })).toBe('R.')
  })
})
