// The early file: the file that listens on the document in the capture phase, since a load or an error does not bubble, and sets a row of the element that
// carries its marker as that element's event handler while the first event of its type passes. And the one list of the events it is for.
import { describe, expect, it } from 'vitest'
import { earlyFile } from '../src/bundle/page-early.ts'
import { EARLY_EVENTS, MARKER, eventOf, firesNothing, isEarly, isWindowEvent } from '../src/bundle/page-handlers.ts'
import { RECORD, StandPage, rowOf } from './page-stand.ts'
import type { Stand } from './page-stand.ts'

const held = (element: Stand): Record<string, unknown> => element as unknown as Record<string, unknown>

describe('the events the early file is for', () => {
  it('are these, and no others: the load and the error of every resource, and the media events a browser fires by itself as a resource loads or starts', () => {
    expect([...EARLY_EVENTS]).toEqual([
      'load', 'error', 'abort', 'loadstart', 'suspend', 'emptied', 'stalled', 'loadedmetadata', 'loadeddata', 'canplay', 'canplaythrough', 'durationchange', 'play', 'playing', 'waiting', 'ended'
    ])
  })

  it('are each one a page may write as an attribute, none twice', () => {
    expect(new Set(EARLY_EVENTS).size).toBe(EARLY_EVENTS.length)
    for (const event of EARLY_EVENTS) expect(eventOf(`on${event}`), event).toBe(event)
  })

  it.each(['click', 'input', 'change', 'submit', 'keydown', 'mouseover', 'progress', 'timeupdate', 'volumechange', 'ratechange', 'seeking', 'seeked', 'pause', 'resize', 'toggle', 'focus', 'animationstart', 'scroll'])(
    'leave out %s, which a person starts, which bubbles, which repeats for as long as a resource loads or plays, or which no resource fires',
    (event) => { expect(EARLY_EVENTS).not.toContain(event) }
  )
})

describe('a row for the early file', () => {
  it('is one of an element, never of the window, for one of these events', () => {
    expect(isEarly({ id: 1, event: 'load', window: false, code: 'x()' }, 'img')).toBe(true)
    expect(isEarly({ id: 1, event: 'load', window: true, code: 'x()' }, 'body')).toBe(false)
    expect(isEarly({ id: 1, event: 'click', window: false, code: 'x()' }, 'img')).toBe(false)
    expect(isWindowEvent('body', 'load')).toBe(true)
  })

  it.each(['html', 'head'])('is never one of <%s>, which fires none of these events itself', (tag) => {
    expect(firesNothing(tag)).toBe(true)
    expect(isEarly({ id: 1, event: 'load', window: false, code: 'x()' }, tag)).toBe(false)
  })

  it('is one of <body> for an event that is not the window\'s, as of any other element', () => {
    expect(firesNothing('body')).toBe(false)
    expect(isEarly({ id: 1, event: 'canplay', window: false, code: 'x()' }, 'body')).toBe(true)
  })
})

describe('the early file', () => {
  const rows = [rowOf('load'), rowOf('error', RECORD, 2)]

  it('is plain ASCII, names the marker, the rows\' code and its events, and leaves no name on the window', () => {
    const text = earlyFile('index.html', rows)
    expect(text).toMatch(/^[\n -~]*$/)
    expect(text).toContain(MARKER)
    expect(text).toContain(RECORD)
    expect(text).toContain('var types = ["load","error"];')
    expect(text).toContain('index.html')
    expect(text).not.toMatch(/window[.\[]/)
  })

  it('is the same bytes for the same rows, and other bytes for other rows', () => {
    expect(earlyFile('index.html', rows)).toBe(earlyFile('index.html', rows))
    expect(earlyFile('index.html', rows)).not.toBe(earlyFile('index.html', [rowOf('load')]))
    expect(earlyFile('index.html', rows)).not.toBe(earlyFile('about.html', rows))
  })

  it('listens on the document in the capture phase for each type of its rows once, however many rows name it, and for no other type', () => {
    const page = new StandPage()
    page.runEarly([rowOf('load', RECORD, 1), rowOf('load', RECORD, 2), rowOf('error', RECORD, 3)])
    expect(page.document.held()).toBe(3)
    for (const type of ['click', 'progress', 'timeupdate', 'toggle', 'loadeddata']) page.element(1).dispatch(type)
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

  it('sets a row of an element for its own type only: the other row of the element waits for its event or for the end of the page', () => {
    const page = new StandPage()
    page.runEarly([rowOf('load'), rowOf('error')])
    const element = page.element(1)
    element.dispatch('load')
    expect(typeof held(element).onload).toBe('function')
    expect(held(element).onerror).toBeNull()
    page.readParsed()
    expect(typeof held(element).onerror).toBe('function')
  })

  it('sets every row on every element that carries its number when the page has been read, takes its listeners off, and runs for no event of its own after', () => {
    const page = new StandPage()
    page.runEarly(rows)
    const one = page.element(1)
    const clone = page.element(1)
    const two = page.element(2)
    page.readParsed()
    expect(page.document.held()).toBe(0)
    for (const element of [one, clone]) expect(typeof held(element).onload).toBe('function')
    expect(typeof held(two).onerror).toBe('function')
    clone.dispatch('load')
    two.dispatch('error')
    expect(page.seen.map((ran) => ran.this)).toEqual([clone, two])
  })

  it('is told the page has been read once: an element made after it is set by nothing', () => {
    const page = new StandPage()
    page.runEarly(rows)
    page.readParsed()
    const late = page.element(1)
    page.readParsed()
    expect(held(late).onload).toBeNull()
  })
})
