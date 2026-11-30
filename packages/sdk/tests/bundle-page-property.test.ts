// The early file against a stand-in browser (`page-stand.ts`): a moved handler of an element is that element's own event handler, as its attribute was, so
// `this.onclick = null` detaches it and a later assignment replaces it; a handler of the window is the window's own, which the browser calls by its rule for what it
// returns. Its cases for the events an element fires by itself are in `bundle-page-load.test.ts`.
import { describe, expect, it } from 'vitest'
import { markerOf } from '../src/bundle/page-handlers.ts'
import { fitPage } from '../src/bundle/page.ts'
import { StandBeforeUnload, StandErrorEvent, StandEvent } from './page-stand.ts'
import { RECORD, RECORD_ARGS, StandPage, rowOf, windowRow } from './page-stand-page.ts'
import type { Stand } from './page-stand.ts'

/** An element's event handler properties, as a page script reads and assigns them. */
const held = (element: Stand): Record<string, unknown> => element as unknown as Record<string, unknown>
/** The events each handler was given, in order: the very objects, not equal ones. */
function expectEvents (page: StandPage, expected: readonly StandEvent[]): void {
  expect(page.seen).toHaveLength(expected.length)
  expected.forEach((event, at) => { expect(page.seen[at]?.event).toBe(event) })
}

describe('the event handler property of an element that a row was moved into', () => {
  it('reads null before the file and the row\'s function after it, which is called with the element as this', () => {
    const page = new StandPage()
    const button = page.element(1)
    expect(held(button).onclick).toBeNull()
    page.runEarly([rowOf('click')])
    expect(typeof held(button).onclick).toBe('function')
    const event = new StandEvent('click')
    const read = held(button).onclick as (this: Stand, event: StandEvent) => unknown
    read.call(button, event)
    expectEvents(page, [event])
    expect(page.seen[0]?.this).toBe(button)
  })

  it('is replaced by a function a script assigns later: the row no longer runs, and the property reads the new one', () => {
    const page = new StandPage()
    const button = page.element(1)
    page.runEarly([rowOf('click')])
    const later: string[] = []
    const replacement = (): void => { later.push('later') }
    held(button).onclick = replacement
    button.dispatch('click')
    expect(later).toEqual(['later'])
    expect(page.seen).toHaveLength(0)
    expect(held(button).onclick).toBe(replacement)
  })

  it('is left as a script set it before the file ran: the row is not attached, and the script\'s function runs', () => {
    const page = new StandPage()
    const button = page.element(1)
    const mine: string[] = []
    const own = (): void => { mine.push('mine') }
    held(button).onclick = own
    page.runEarly([rowOf('click')])
    expect(held(button).onclick).toBe(own)
    button.dispatch('click')
    expect(mine).toEqual(['mine'])
    expect(page.seen).toHaveLength(0)
  })

  it('is not told from one a script never touched when the script set it to null on purpose before the file ran: the row is attached', () => {
    const page = new StandPage()
    const button = page.element(1)
    held(button).onclick = () => undefined
    held(button).onclick = null
    page.runEarly([rowOf('click')])
    button.dispatch('click')
    expect(page.seen).toHaveLength(1)
  })

  it('runs after a listener the page added before the file ran and before one it adds later: the browser lists a property where it is first set', () => {
    const page = new StandPage()
    const button = page.element(1)
    const order: string[] = []
    button.addEventListener('click', () => { order.push(`before, after ${String(page.seen.length)} runs of the row`) })
    page.runEarly([rowOf('click')])
    button.addEventListener('click', () => { order.push(`after, after ${String(page.seen.length)} runs of the row`) })
    button.dispatch('click')
    expect(order).toEqual(['before, after 0 runs of the row', 'after, after 1 runs of the row'])
  })

  it.each([
    ['a property', [] as string[], true],
    ['a listener, for an element with no property of that name', ['click'], false]
  ])('cancels a click on return false, through %s', (_name, without, hasProperty) => {
    const page = new StandPage()
    const button = page.element(1, { without })
    expect('onclick' in button).toBe(hasProperty)
    page.runEarly([rowOf('click', 'return false')])
    expect(button.dispatch('click').defaultPrevented).toBe(true)
  })

  it.each([['nothing', 'return'], ['a string', 'return "x"'], ['0', 'return 0'], ['true', 'return true']])('does not cancel a click when the handler returns %s', (_name, code) => {
    const page = new StandPage()
    const button = page.element(1)
    page.runEarly([rowOf('click', code)])
    expect(button.dispatch('click').defaultPrevented).toBe(false)
  })

  it('is a listener for an element that has no property of the name, which runs for each event', () => {
    const page = new StandPage()
    const button = page.element(1, { without: ['click'] })
    expect('onclick' in button).toBe(false)
    page.runEarly([rowOf('click')])
    const first = button.dispatch('click')
    const second = button.dispatch('click')
    expectEvents(page, [first, second])
  })
})

describe('a form that holds a control named like an event handler, whose property of that name reads the control and not null', () => {
  const formOf = (page: StandPage, type: string): { form: Stand, control: Stand } => {
    const control = page.element()
    return { form: page.element(1, { shadowed: { [type]: control } }), control }
  }

  it('gets its row as a listener: it runs on the event, with the form as this, and nothing is assigned to the property', () => {
    const page = new StandPage()
    const { form, control } = formOf(page, 'submit')
    expect('onsubmit' in form).toBe(true)
    page.runEarly([rowOf('submit')])
    const event = form.dispatch('submit')
    expectEvents(page, [event])
    expect(page.seen[0]?.this).toBe(form)
    expect(held(form).onsubmit).toBe(control)
    expect(form.stray).toEqual([])
  })

  it('cancels a submit on return false, as the attribute did', () => {
    const page = new StandPage()
    const { form } = formOf(page, 'submit')
    page.runEarly([rowOf('submit', 'return false')])
    expect(form.dispatch('submit').defaultPrevented).toBe(true)
  })

  it('is the same for the early file, which hears the form\'s event while it passes, once, and the next one too', () => {
    const page = new StandPage()
    const { form } = formOf(page, 'load')
    page.runEarly([rowOf('load')])
    const first = form.dispatch('load')
    const second = form.dispatch('load')
    expectEvents(page, [first, second])
    expect(form.stray).toEqual([])
  })

  it('is told from an element whose property reads a function, which is left alone, and one that reads null, which is assigned', () => {
    const page = new StandPage()
    const own = page.element(1)
    held(own).onclick = () => undefined
    const plain = page.element(1)
    page.runEarly([rowOf('click')])
    own.dispatch('click')
    expect(page.seen).toHaveLength(0)
    plain.dispatch('click')
    expect(page.seen).toHaveLength(1)
    expect(typeof held(plain).onclick).toBe('function')
  })
})

describe('a handler of the window (<body onbeforeunload>, <body onerror>), which is the window\'s own handler, called by the browser\'s rules', () => {
  /** A page whose <body> holds the row, the element made before the file runs, as the elements of the head are. */
  function windowPage (event: string, code: string): StandPage {
    const page = new StandPage()
    page.element(1, { body: true })
    page.runEarly([windowRow(event, code)])
    return page
  }

  it('cancels a beforeunload that returns a string and gives it as the return value that asks the person', () => {
    const page = windowPage('beforeunload', 'return "Leave?"')
    const event = new StandBeforeUnload()
    page.window.dispatch('beforeunload', event)
    expect(event.defaultPrevented).toBe(true)
    expect(event.returnValue).toBe('Leave?')
  })

  it('leaves a beforeunload that returns nothing, or null, as it was', () => {
    for (const code of ['return', 'return null', RECORD]) {
      const page = windowPage('beforeunload', code)
      const event = new StandBeforeUnload()
      page.window.dispatch('beforeunload', event)
      expect(event.defaultPrevented, code).toBe(false)
      expect(event.returnValue, code).toBe('')
    }
  })

  it('keeps the return value a listener set already, and cancels all the same', () => {
    const page = windowPage('beforeunload', 'event.returnValue = "mine"; return "Leave?"')
    const event = new StandBeforeUnload()
    page.window.dispatch('beforeunload', event)
    expect(event.defaultPrevented).toBe(true)
    expect(event.returnValue).toBe('mine')
  })

  it('takes any value that is not null as the browser does, false included: it is made a string', () => {
    const page = windowPage('beforeunload', 'return false')
    const event = new StandBeforeUnload()
    page.window.dispatch('beforeunload', event)
    expect(event.defaultPrevented).toBe(true)
    expect(event.returnValue).toBe('false')
  })

  it('leaves a beforeunload that is no BeforeUnloadEvent alone, whatever the handler returns: a browser makes the result a string or null, so false is never seen', () => {
    for (const code of ['return "Leave?"', 'return false', 'return true']) {
      expect(windowPage('beforeunload', code).window.dispatch('beforeunload').defaultPrevented, code).toBe(false)
    }
  })

  it('is called for an error event with the message, the file, the line, the column and the error, and true cancels it', () => {
    const failure = new Error('x')
    const page = windowPage('error', `${RECORD_ARGS}; return true`)
    const event = new StandErrorEvent('boom', 'a.js', 4, 9, failure)
    page.window.dispatch('error', event)
    const ran = page.seen[0]
    expect(ran?.args).toHaveLength(5)
    expect(ran?.args?.slice(0, 4)).toEqual(['boom', 'a.js', 4, 9])
    expect(ran?.args?.[4]).toBe(failure)
    expect(ran?.named).toEqual(ran?.args)
    expect(ran?.this).toBe(page.window)
    expect(event.defaultPrevented).toBe(true)
  })

  it('is not cancelled by false when the event is an error event, nor by a value that is not true', () => {
    for (const code of ['return false', 'return 1', 'return "yes"', 'return']) {
      const event = new StandErrorEvent()
      windowPage('error', code).window.dispatch('error', event)
      expect(event.defaultPrevented, code).toBe(false)
    }
  })

  it('is called with the event alone when an error event is no ErrorEvent, and false cancels it as for any other', () => {
    const page = windowPage('error', `${RECORD_ARGS}; return false`)
    const event = page.window.dispatch('error')
    expect(page.seen[0]?.args).toHaveLength(1)
    expect(page.seen[0]?.args?.[0]).toBe(event)
    expect(event.defaultPrevented).toBe(true)
  })

  it('is the window\'s property: it reads the row\'s function, a later assignment replaces it, and this.onload = null inside it detaches it', () => {
    const page = windowPage('load', `this.onload = null; ${RECORD}`)
    expect(typeof (page.window as unknown as Record<string, unknown>).onload).toBe('function')
    page.window.dispatch('load')
    page.window.dispatch('load')
    expect(page.seen).toHaveLength(1)
    expect((page.window as unknown as Record<string, unknown>).onload).toBeNull()
  })
})

describe('the file `build` writes, run in the stand', () => {
  const run = (html: string): string => fitPage(html, 'index.html').files.find((file) => file.path.includes('.early.'))?.text ?? ''

  it('writes the five parameters of a window error handler, and the one of every other', () => {
    const file = run('<body onerror="a(source)" onload="b()"><img onerror="c()"></body>')
    const body = markerOf([{ event: 'error', window: true, code: 'a(source)' }, { event: 'load', window: true, code: 'b()' }])
    const img = markerOf([{ event: 'error', window: false, code: 'c()' }])
    expect(file).toContain(`["${body}", "error", true, function (event, source, lineno, colno, error) {\na(source)\n    }]`)
    expect(file).toContain(`["${body}", "load", true, function (event) {\nb()\n    }]`)
    expect(file).toContain(`["${img}", "error", false, function (event) {\nc()\n    }]`)
  })

  it('leaves the processing of a window\'s error and beforeunload results to the browser: it holds none of its own, whatever the page', () => {
    for (const page of ['<body onload="b()"><button onclick="c()"></button></body>', '<body onerror="b()"></body>', '<body onbeforeunload="return 1"></body>']) {
      const file = run(page)
      expect(file, page).not.toContain('ErrorEvent')
      expect(file, page).not.toContain('returnValue')
    }
  })

  it('leaves no name on the window in the file: it assigns the window\'s handlers by their name and nothing else', () => {
    for (const page of ['<body><img onerror="a()"></body>', '<body><button onclick="a()"></button></body>', '<body onload="a()"><img onload="b()"></body>']) {
      expect(run(page), page).not.toMatch(/window\.[A-Za-z_]+ *=/)
    }
  })

  it('writes the set rule once: a property that reads null is assigned, a function is left alone, anything else is a listener', () => {
    const file = run('<body onresize="r()"><img onerror="a()"><button onclick="b()"></button></body>')
    expect(file.match(/function set \(row, target, forced\)/g)).toHaveLength(1)
  })
})

describe('the tag of the early file and an <html> or <head> that holds a handler', () => {
  const LINK = '<link rel="orivon-manifest" href=".well-known/orivon.json">'
  const earlies = (fitted: ReturnType<typeof fitPage>): number => fitted.files.filter((file) => file.path.includes('.early.')).length
  const MARKED = (event: string, code: string): string => `onorivon="${markerOf([{ event, window: false, code }])}"`

  it('does not stand before <head>: a script ahead of it would make the parser drop the attributes of the page\'s own <head> tag, so it is the last thing in the head', () => {
    const fitted = fitPage('<html><head onerror="a()" profile="x"><title>t</title></head><body></body></html>', 'index.html')
    expect(earlies(fitted)).toBe(1)
    expect(fitted.text).toBe(`<html><head profile="x" ${MARKED('error', 'a()')}><title>t</title>${LINK}<script src="./${fitted.files[0]?.path ?? ''}"></script></head><body></body></html>`)
    expect(fitted.files[0]?.text).toContain('"error", false,')
  })

  it('does not stand before <html>, which fires none of them', () => {
    const fitted = fitPage('<html onload="a()"><head></head><body></body></html>', 'index.html')
    expect(fitted.text.startsWith(`<html ${MARKED('load', 'a()')}>`)).toBe(true)
    expect(fitted.files.map((file) => file.path.split('.')[1])).toEqual(['early'])
  })

  it('stands in the head, after both, when <html> and <head> hold such a handler ahead of the first element that can fire one: the one file holds the three rows', () => {
    const fitted = fitPage('<html onload="a()"><head onerror="b()"></head><body><img src="a.png" onerror="c()"></body></html>', 'index.html')
    expect(earlies(fitted)).toBe(1)
    expect(fitted.text).toBe(
      `<html ${MARKED('load', 'a()')}><head ${MARKED('error', 'b()')}>${LINK}<script src="./${fitted.files[0]?.path ?? ''}"></script></head><body><img src="a.png" ${MARKED('error', 'c()')}></body></html>`
    )
    const early = fitted.files[0]?.text
    for (const [event, code] of [['load', 'a()'], ['error', 'b()'], ['error', 'c()']] as const) expect(early).toContain(`["${markerOf([{ event, window: false, code }])}", "${event}", false,`)
  })

  it('moves the handler of <html> and <head> as a property, which a browser would leave unheard too', () => {
    const fitted = fitPage('<html onload="a()"><head onerror="b()"></head><body></body></html>', 'index.html')
    expect(fitted.files[0]?.text).toContain('"load", false, function (event) {\na()\n    }]')
    expect(fitted.files[0]?.text).toContain('"error", false, function (event) {\nb()\n    }]')
  })
})
