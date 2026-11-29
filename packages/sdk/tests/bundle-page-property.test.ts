// The handlers file against a stand-in browser (`page-stand.ts`): a moved handler of an element is that element's own event handler, as its attribute was, so
// `this.onclick = null` detaches it and a later assignment replaces it; a handler of the window stays a listener that follows the browser's rule for what it
// returns. The rule that sets a row is the early file's too, and its cases for the events an element fires by itself are in `bundle-page-load.test.ts`.
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { RECORD, RECORD_ARGS, StandBeforeUnload, StandErrorEvent, StandEvent, StandPage, rowOf, windowRow } from './page-stand.ts'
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
    page.runHandlers([rowOf('click')])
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
    page.runHandlers([rowOf('click')])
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
    page.runHandlers([rowOf('click')])
    expect(held(button).onclick).toBe(own)
    button.dispatch('click')
    expect(mine).toEqual(['mine'])
    expect(page.seen).toHaveLength(0)
  })

  it('is not told from one a script never touched when the script set it to null on purpose: the row is attached (known, written in the file\'s comment)', () => {
    const page = new StandPage()
    const button = page.element(1)
    held(button).onclick = () => undefined
    held(button).onclick = null
    page.runHandlers([rowOf('click')])
    button.dispatch('click')
    expect(page.seen).toHaveLength(1)
  })

  it('runs after a listener the page added before the file ran and before one it adds later: the browser lists a property where it is first set', () => {
    const page = new StandPage()
    const button = page.element(1)
    const order: string[] = []
    button.addEventListener('click', () => { order.push(`before, after ${String(page.seen.length)} runs of the row`) })
    page.runHandlers([rowOf('click')])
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
    page.runHandlers([rowOf('click', 'return false')])
    expect(button.dispatch('click').defaultPrevented).toBe(true)
  })

  it.each([['nothing', 'return'], ['a string', 'return "x"'], ['0', 'return 0'], ['true', 'return true']])('does not cancel a click when the handler returns %s', (_name, code) => {
    const page = new StandPage()
    const button = page.element(1)
    page.runHandlers([rowOf('click', code)])
    expect(button.dispatch('click').defaultPrevented).toBe(false)
  })

  it('is a listener for an element that has no property of the name, which runs for each event', () => {
    const page = new StandPage()
    const button = page.element(1, { without: ['click'] })
    expect('onclick' in button).toBe(false)
    page.runHandlers([rowOf('click')])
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
    page.runHandlers([rowOf('submit')])
    const event = form.dispatch('submit')
    expectEvents(page, [event])
    expect(page.seen[0]?.this).toBe(form)
    expect(held(form).onsubmit).toBe(control)
    expect(form.stray).toEqual([])
  })

  it('cancels a submit on return false, as the attribute did', () => {
    const page = new StandPage()
    const { form } = formOf(page, 'submit')
    page.runHandlers([rowOf('submit', 'return false')])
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
    page.runHandlers([rowOf('click')])
    own.dispatch('click')
    expect(page.seen).toHaveLength(0)
    plain.dispatch('click')
    expect(page.seen).toHaveLength(1)
    expect(typeof held(plain).onclick).toBe('function')
  })
})

describe('a handler of the window (<body onbeforeunload>, <body onerror>), which stays a listener of the file\'s', () => {
  it('cancels a beforeunload that returns a string and gives it as the return value that asks the person', () => {
    const page = new StandPage()
    page.runHandlers([windowRow('beforeunload', 'return "Leave?"')])
    const event = new StandBeforeUnload()
    page.window.dispatch('beforeunload', event)
    expect(event.defaultPrevented).toBe(true)
    expect(event.returnValue).toBe('Leave?')
  })

  it('leaves a beforeunload that returns nothing, or null, as it was', () => {
    for (const code of ['return', 'return null', RECORD]) {
      const page = new StandPage()
      page.runHandlers([windowRow('beforeunload', code)])
      const event = new StandBeforeUnload()
      page.window.dispatch('beforeunload', event)
      expect(event.defaultPrevented, code).toBe(false)
      expect(event.returnValue, code).toBe('')
    }
  })

  it('keeps the return value a listener set already, and cancels all the same', () => {
    const page = new StandPage()
    page.runHandlers([windowRow('beforeunload', 'event.returnValue = "mine"; return "Leave?"')])
    const event = new StandBeforeUnload()
    page.window.dispatch('beforeunload', event)
    expect(event.defaultPrevented).toBe(true)
    expect(event.returnValue).toBe('mine')
  })

  it('takes any value that is not null as the browser does, false included: it is made a string', () => {
    const page = new StandPage()
    page.runHandlers([windowRow('beforeunload', 'return false')])
    const event = new StandBeforeUnload()
    page.window.dispatch('beforeunload', event)
    expect(event.defaultPrevented).toBe(true)
    expect(event.returnValue).toBe('false')
  })

  it('leaves a beforeunload that is no BeforeUnloadEvent alone, whatever the handler returns: a browser makes the result a string or null, so false is never seen', () => {
    for (const code of ['return "Leave?"', 'return false', 'return true']) {
      const page = new StandPage()
      page.runHandlers([windowRow('beforeunload', code)])
      expect(page.window.dispatch('beforeunload').defaultPrevented, code).toBe(false)
    }
  })

  it('is called for an error event with the message, the file, the line, the column and the error, and true cancels it', () => {
    const page = new StandPage()
    const failure = new Error('x')
    page.runHandlers([windowRow('error', `${RECORD_ARGS}; return true`)])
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
      const page = new StandPage()
      page.runHandlers([windowRow('error', code)])
      const event = new StandErrorEvent()
      page.window.dispatch('error', event)
      expect(event.defaultPrevented, code).toBe(false)
    }
  })

  it('is called with the event alone when an error event is no ErrorEvent, and false cancels it as for any other', () => {
    const page = new StandPage()
    page.runHandlers([windowRow('error', `${RECORD_ARGS}; return false`)])
    const event = page.window.dispatch('error')
    expect(page.seen[0]?.args).toHaveLength(1)
    expect(page.seen[0]?.args?.[0]).toBe(event)
    expect(event.defaultPrevented).toBe(true)
  })

  it('is no property of the window: it is added to the window and no listener on it is replaced', () => {
    const page = new StandPage()
    page.runHandlers([windowRow('load'), windowRow('load', RECORD, 2)])
    page.window.dispatch('load')
    expect(page.seen).toHaveLength(2)
    expect('onload' in page.window).toBe(false)
  })
})

describe('the files `build` writes, run in the stand', () => {
  const run = (html: string): Record<string, string | undefined> => {
    const fitted = fitPage(html, 'index.html')
    return Object.fromEntries(fitted.files.map((file) => [file.path.split('.')[1] ?? '', file.text]))
  }

  it('writes the five parameters of a window error handler, and the one of every other, each row in the file it belongs to', () => {
    const files = run('<body onerror="a(source)" onload="b()"><img onerror="c()"></body>')
    expect(files.handlers).toContain('[1, "error", true, function (event, source, lineno, colno, error) {\na(source)\n    }]')
    expect(files.handlers).toContain('[1, "load", true, function (event) {\nb()\n    }]')
    expect(files.early).toContain('[2, "error", false, function (event) {\nc()\n    }]')
    expect(files.handlers).not.toContain('c()')
    expect(files.early).not.toContain('b()')
  })

  it('leaves the processing of a window\'s error and beforeunload out of the file of a page that has neither, and out of the early file always', () => {
    const plain = run('<body onload="b()"><button onclick="c()"></button></body>').handlers ?? ''
    expect(plain).not.toContain('ErrorEvent')
    expect(plain).not.toContain('beforeunload')
    expect(run('<body onerror="b()"></body>').handlers).toContain('ErrorEvent')
    expect(run('<body onbeforeunload="return 1"></body>').handlers).toContain('returnValue')
    expect(run('<body onerror="b()"><img onerror="c()"></body>').early).not.toContain('ErrorEvent')
  })

  it('leaves no name on the window in any file', () => {
    for (const page of ['<body><img onerror="a()"></body>', '<body><button onclick="a()"></button></body>', '<body onload="a()"><img onload="b()"></body>']) {
      for (const text of Object.values(run(page))) {
        expect(text, page).not.toMatch(/window\.[A-Za-z_]+ *=/)
      }
    }
  })

  it('writes the set rule once for each file, the same text: a property that reads null is assigned, a function is left alone, anything else is a listener', () => {
    const files = run('<body onresize="r()"><img onerror="a()"><button onclick="b()"></button></body>')
    const rule = (text: string | undefined): string => /function set \(row, target\) \{[\s\S]*?\n  \}\n/.exec(text ?? '')?.[0] ?? ''
    expect(rule(files.early)).not.toBe('')
    expect(rule(files.early)).toBe(rule(files.handlers))
  })
})

describe('the tag of the early file and an <html> or <head> that holds a handler for an event of its list', () => {
  const LINK = '<link rel="orivon-manifest" href=".well-known/orivon.json">'
  const earlies = (fitted: ReturnType<typeof fitPage>): number => fitted.files.filter((file) => file.path.includes('.early.')).length

  it('does not stand before <head>: a script ahead of it would make the parser drop the attributes of the page\'s own <head> tag', () => {
    const fitted = fitPage('<html><head onerror="a()" profile="x"><title>t</title></head><body></body></html>', 'index.html')
    expect(earlies(fitted)).toBe(0)
    expect(fitted.text).toBe(`<html><head profile="x" data-orivon-on="1"><title>t</title>${LINK}</head><body><script src="./${fitted.files[0]?.path ?? ''}"></script></body></html>`)
    expect(fitted.files[0]?.text).toContain('[1, "error", false,')
  })

  it('does not stand before <html>, which fires none of them', () => {
    const fitted = fitPage('<html onload="a()"><head></head><body></body></html>', 'index.html')
    expect(earlies(fitted)).toBe(0)
    expect(fitted.text.startsWith('<html data-orivon-on="1">')).toBe(true)
    expect(fitted.files.map((file) => file.path.split('.')[1])).toEqual(['handlers'])
  })

  it('stands before the first element that can fire one, when <html> and <head> hold such a handler ahead of it, and those two stay in the handlers file', () => {
    const fitted = fitPage('<html onload="a()"><head onerror="b()"></head><body><img src="a.png" onerror="c()"></body></html>', 'index.html')
    expect(earlies(fitted)).toBe(1)
    expect(fitted.text.startsWith('<html data-orivon-on="1"><head data-orivon-on="2">')).toBe(true)
    const early = fitted.files.find((file) => file.path.includes('.early.'))
    expect(fitted.text).toContain(`<script src="./${early?.path ?? ''}"></script><img src="a.png" data-orivon-on="3">`)
    expect(early?.text).toContain('[3, "error", false,')
    expect(early?.text).not.toContain('[1,')
    expect(early?.text).not.toContain('[2,')
    const handlers = fitted.files.find((file) => file.path.includes('.handlers.'))
    expect(handlers?.text).toContain('[1, "load", false,')
    expect(handlers?.text).toContain('[2, "error", false,')
  })

  it('still moves the handler of <html> and <head> as a property, which a browser would leave unheard too', () => {
    const fitted = fitPage('<html onload="a()"><head onerror="b()"></head><body></body></html>', 'index.html')
    expect(fitted.files[0]?.text).toContain('[1, "load", false, function (event) {\na()\n    }]')
    expect(fitted.files[0]?.text).toContain('[2, "error", false, function (event) {\nb()\n    }]')
  })
})
