// The recorder: a constant file that listens on the document in the capture phase, since a load or an error does not bubble, and keeps the events of the
// elements that carry the marker of a moved handler, until the handlers file takes them. And the one list of the events it keeps.
import { describe, expect, it } from 'vitest'
import { EARLY_EVENTS, MARKER, RECORDER_NAME, eventOf, isEarly, isWindowEvent } from '../src/bundle/page-handlers.ts'
import { recorderFile } from '../src/bundle/page-recorder.ts'
import { StandPage } from './page-stand.ts'

describe('the events the recorder keeps', () => {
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

  it('stand for a row of an element, never for a row of the window', () => {
    expect(isEarly({ id: 1, event: 'load', window: false, code: 'x()' })).toBe(true)
    expect(isEarly({ id: 1, event: 'load', window: true, code: 'x()' })).toBe(false)
    expect(isEarly({ id: 1, event: 'click', window: false, code: 'x()' })).toBe(false)
    expect(isWindowEvent('body', 'load')).toBe(true)
  })
})

describe('the recorder file', () => {
  const page = (): StandPage => {
    const made = new StandPage()
    made.runRecorder()
    return made
  }

  it('is one constant text, in plain ASCII, that names the marker and the one name on window', () => {
    expect(recorderFile()).toBe(recorderFile())
    expect(recorderFile()).toMatch(/^[\n -~]*$/)
    expect(recorderFile()).toContain(MARKER)
    expect(recorderFile()).toContain(RECORDER_NAME)
    for (const event of EARLY_EVENTS) expect(recorderFile()).toContain(JSON.stringify(event))
  })

  it('keeps, in the order they fired, the events of the elements that carry the marker, and leaves it on window under one name', () => {
    const made = page()
    const first = made.element(1)
    const second = made.element(2)
    const one = first.dispatch('load')
    const two = second.dispatch('error')
    const three = first.dispatch('loadeddata')
    expect(made.recorded()?.events).toHaveLength(3)
    expect([0, 1, 2].map((at) => made.recorded()?.events[at])).toEqual([one, two, three])
    expect(made.recorded()?.events[0]).toBe(one)
    expect(Object.keys(made.window).filter((key) => key.startsWith('__'))).toEqual([RECORDER_NAME])
  })

  it('does not keep an event of an element with no marker', () => {
    const made = page()
    made.element().dispatch('load')
    expect(made.recorded()?.events).toEqual([])
  })

  it.each(['click', 'progress', 'timeupdate', 'toggle'])('does not keep an event of the type %s', (type) => {
    const made = page()
    made.element(1).dispatch(type)
    expect(made.recorded()?.events).toEqual([])
  })

  it('listens on the document in the capture phase, for each of the events, and never at the element', () => {
    const made = page()
    expect(made.document.held()).toBe(EARLY_EVENTS.length)
    const element = made.element(1)
    for (const event of EARLY_EVENTS) element.dispatch(event)
    expect(made.recorded()?.events.map((event) => event.type)).toEqual([...EARLY_EVENTS])
  })

  it('stops when the handlers file asks, and what it has kept stays in the list the file took', () => {
    const made = page()
    const element = made.element(1)
    const before = element.dispatch('load')
    const taken = made.recorded()
    taken?.stop()
    expect(made.document.held()).toBe(0)
    element.dispatch('load')
    expect(taken?.events).toHaveLength(1)
    expect(taken?.events[0]).toBe(before)
  })

  it('does nothing the second time it runs, when a page names it twice: the first recorder keeps its list', () => {
    const made = page()
    const element = made.element(1)
    const first = element.dispatch('load')
    made.runRecorder()
    expect(made.document.held()).toBe(EARLY_EVENTS.length)
    expect(made.recorded()?.events).toHaveLength(1)
    expect(made.recorded()?.events[0]).toBe(first)
  })

  it('keeps an event whose target does not answer to hasAttribute (the document, a window) out of its list', () => {
    const made = page()
    const bare = made.element(1)
    Object.assign(bare, { hasAttribute: undefined })
    bare.dispatch('load')
    expect(made.recorded()?.events).toEqual([])
  })
})
