// The early file where a change of an element's marker reaches it by a way the observer's records do not give in order, and where the page as written differs from what the file
// can know. An element changed while it is out of the page and again as it is put back (the records name the first change as the old value of the second, and no record names
// the step before it), a file handed over by a script while the records of that script are not told yet (an inline script a script appended runs at once), and a marker whose
// file comes after the change, where an event both markers name with the same code is set again and the attribute as written is not. The stand: `page-stand-page.ts`.
import { describe, expect, it } from 'vitest'
import { MARKER } from '../src/bundle/page-handlers.ts'
import { finish, held, say, started } from './page-early-support.ts'
import { written } from './page-stand-page.ts'
import type { StandPage } from './page-stand-page.ts'
import type { Stand } from './page-stand.ts'

/** The `on...` attributes of one button: each event of `own` with the letter its handler writes. */
const attrs = (own: Record<string, string>): string => Object.entries(own).map(([type, letter]) => `on${type}="${say(letter)}"`).join(' ')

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
