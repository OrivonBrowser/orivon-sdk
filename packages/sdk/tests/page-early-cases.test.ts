// The pages a developer writes, fitted by `fitPage` and run in the stand-in browser (`page-stand.ts`): the early file in the head, an element's rows set as the page is read
// and before the next script runs, a window row set as the attribute set it, markup of another page that enters this one, and what stays different from the attribute. Each
// case is a page whose scripts and markup are written below in the order a browser reads them, and says the letters the page leaves, which the same page leaves with its
// `on...=` attributes as written (the three engines read each of these pages that way, as `page-stand.test.ts` and the proof project hold). The stand shows the order of
// listeners, properties, the observer and the capture listener; it shows no selector, no layout and no preload, which only a browser engine shows.
import { describe, expect, it } from 'vitest'
import { parse } from 'parse5'
import { markerOf } from '../src/bundle/page-handlers.ts'
import { fitPage } from '../src/bundle/page.ts'
import { StandErrorEvent } from './page-stand.ts'
import { StandPage, written } from './page-stand-page.ts'
import type { Stand } from './page-stand.ts'

/** An element's event handler properties, as a page script reads and assigns them. */
const held = (element: Stand): Record<string, unknown> => element as unknown as Record<string, unknown>

/** A page fitted, its file written, a stand whose globals hold the letter-keeper `siteMark` a row calls, and the letters in the order they come. */
function open (html: string): { page: StandPage, letters: string[], files: ReturnType<typeof written> } {
  const page = new StandPage()
  const letters: string[] = []
  page.globals.siteMark = (letter: string): void => { letters.push(letter) }
  return { page, letters, files: written(html) }
}

/** The click of a button the page's own script fires, as `.click()` does: it bubbles. */
const click = (element: Stand): void => { element.dispatch('click') }

describe('a listener a script adds, a script that reads the property, and a script that sets it to null', () => {
  it('order: a listener a script adds runs after the handler, and sees its return false', () => {
    const { page, letters, files } = open(`<body><button id="b" onclick="siteMark('H')">B</button><a id="a" href="#x" onclick="return false">A</a></body>`)
    page.runScript(files.early)
    const button = page.element(files.markers[0])
    const link = page.element(files.markers[1])
    page.script(() => {
      button.addEventListener('click', () => { letters.push('L') })
      link.addEventListener('click', (event) => { letters.push(event.defaultPrevented ? 'p' : 'n') })
    })
    page.readParsed()
    page.loaded()
    click(button)
    click(link)
    letters.push('.')
    expect(letters.join('')).toBe('HLp.')
  })

  it('wrap: a script that reads element.onclick gets the function, and wraps it', () => {
    const { page, letters, files } = open(`<body><button id="w" onclick="siteMark('o')">W</button></body>`)
    page.runScript(files.early)
    const button = page.element(files.markers[0])
    page.script(() => {
      const old = held(button).onclick as ((this: Stand, event: unknown) => unknown) | null
      letters.push(old === null ? 'N' : 'f')
      held(button).onclick = function (this: Stand, event: unknown) {
        letters.push('w')
        if (old !== null) old.call(this, event)
      }
    })
    page.readParsed()
    click(button)
    letters.push('.')
    expect(letters.join('')).toBe('fwo.')
  })

  it('null: element.onclick = null stays null, and removing the attribute takes nothing off, since the attribute is gone (said, not fixed)', () => {
    const { page, letters, files } = open(`<body><a id="r" href="#y" onclick="siteMark('i'); return false">R</a><button id="n" onclick="siteMark('x')">N</button></body>`)
    expect(files.text).not.toContain('onclick')
    page.runScript(files.early)
    const link = page.element(files.markers[0])
    const button = page.element(files.markers[1])
    page.script(() => {
      link.addEventListener('click', (event) => { event.preventDefault(); letters.push('j') })
      held(button).onclick = null
    })
    page.readParsed()
    page.loaded()
    click(link)
    click(button)
    letters.push('.')
    expect(letters.join('')).toBe('ij.')
  })

  it('does not set a row again that a script took off, whatever event or step comes after: not at DOMContentLoaded, not at the next event', () => {
    const { page, letters, files } = open(`<body><button onclick="siteMark('x')">N</button></body>`)
    page.runScript(files.early)
    const button = page.element(files.markers[0])
    page.script(() => { held(button).onclick = null })
    page.readParsed()
    click(button)
    click(button)
    expect(letters).toEqual([])
    expect(held(button).onclick).toBeNull()
  })

  it('shadow: an element a script moves into a shadow tree keeps its handler', () => {
    const { page, letters, files } = open(`<body><div id="host"></div><button id="s" onclick="siteMark('s')">S</button></body>`)
    page.runScript(files.early)
    const host = page.element()
    const button = page.element(files.markers[0])
    page.script(() => { host.attachShadow('open').append(button) })
    page.readParsed()
    page.loaded()
    click(button)
    letters.push('.')
    expect(letters.join('')).toBe('s.')
  })
})

describe('a row of the window', () => {
  it('winload: window.onload = f in a script of the body replaces the handler of <body onload>', () => {
    const { page, letters, files } = open(`<html><head></head><body onload="siteMark('B')"><p>x</p></body></html>`)
    page.runScript(files.early)
    page.element(files.markers[0], { body: true })
    page.script(() => { held(page.window).onload = () => { letters.push('W') } })
    page.readParsed()
    page.loaded()
    page.window.dispatch('load')
    expect(letters.join('')).toBe('W')
  })

  it('winhead: <body onload> replaces a window.onload a script of the head set, and runs', () => {
    const { page, letters, files } = open(`<html><head></head><body onload="siteMark('B')"><p>x</p></body></html>`)
    page.script(() => { held(page.window).onload = () => { letters.push('h') } })
    page.runScript(files.early)
    page.element(files.markers[0], { body: true })
    page.readParsed()
    page.loaded()
    page.window.dispatch('load')
    expect(letters.join('')).toBe('B')
  })

  it('winspan: a <span> that carries the body\'s marker leaves a window.onload a script set after <body> was read standing, and is given the body\'s rows of an element', () => {
    const { page, letters, files } = open(`<html><head></head><body onload="siteMark('B')" onclick="siteMark('c')"><p>x</p><script src="a.js"></script></body></html>`)
    page.runScript(files.early)
    page.element(files.markers[0], { body: true })
    page.script(() => { held(page.window).onload = () => { letters.push('W') } })
    const span = page.element(files.markers[0])
    page.script(() => undefined)
    page.readParsed()
    page.loaded()
    page.window.dispatch('load')
    click(span)
    letters.push('.')
    expect(letters.join('')).toBe('Wc.')
  })

  it.each([
    ['<body>', `<body onload="siteMark('B')"><p>x</p></body>`],
    ['<frameset>', `<frameset onload="siteMark('B')"><frame src="a.html"></frameset>`]
  ])('is still the window\'s handler for %s, the element document.body is', (_name, body) => {
    const { page, letters, files } = open(`<html><head></head>${body}</html>`)
    page.runScript(files.early)
    page.element(files.markers[0], { body: true })
    page.readParsed()
    page.loaded()
    page.window.dispatch('load')
    expect(letters.join('')).toBe('B')
  })

  it('is the window\'s handler as the attribute made it: this is the window, and the function of an error handler has the five parameters', () => {
    const { page, files } = open(`<html><head></head><body onerror="seen.push({ this: this, args: [event, source, lineno, colno, error] }); return true"></body></html>`)
    page.runScript(files.early)
    page.element(files.markers[0], { body: true })
    page.readParsed()
    const failure = new Error('x')
    const event = new StandErrorEvent('boom', 'a.js', 4, 9, failure)
    page.window.dispatch('error', event)
    expect(page.seen[0]?.this).toBe(page.window)
    expect(page.seen[0]?.args?.slice(1)).toEqual(['a.js', 4, 9, failure])
    expect(event.defaultPrevented).toBe(true)
  })
})

describe('what <html> and <body> hold', () => {
  it('root: the rows of <html> and of <body> itself run for a click of a button, after the button\'s', () => {
    const { page, letters, files } = open(`<html onclick="siteMark('h')"><head></head><body onclick="siteMark('b')"><button id="x" onclick="siteMark('x')">X</button></body></html>`)
    const html = page.element(files.markers[0])
    page.runScript(files.early)
    const body = html.append(page.element(files.markers[1]))
    const button = body.append(page.element(files.markers[2]))
    page.readParsed()
    page.loaded()
    click(button)
    letters.push('.')
    expect(letters.join('')).toBe('xbh.')
  })
})

describe('the scope of the code of an attribute', () => {
  it('scope: done(), read() and set(1) reach the page\'s own functions of those names', () => {
    const { page, letters, files } = open(`<body><button onclick="done()">A</button><button onclick="read()">B</button><button onclick="set(1)">C</button></body>`)
    for (const name of ['done', 'read', 'set']) page.globals[name] = () => { letters.push(name[0] as string) }
    page.runScript(files.early)
    const buttons = files.markers.map((marker) => page.element(marker))
    page.readParsed()
    for (const button of buttons) click(button)
    letters.push('.')
    expect(letters.join('')).toBe('drs.')
  })
})

describe('events an element fires by itself while the page is read', () => {
  it('self: a preload link in the head, a script, an image and a details each run their row, and the link\'s row, which takes itself off, runs once', () => {
    const { page, letters, files } = open(
      `<head><link rel="preload" as="style" href="late.css" onload="this.onload = null; this.rel = 'stylesheet'; siteMark('p')"></head>` +
      `<body><script src="loaded.js" onload="siteMark('j')"></script><img src="missing.png" alt="" onerror="siteMark('e')"><details open ontoggle="siteMark('t')"><summary>More</summary></details></body>`
    )
    page.runScript(files.early)
    const [link, script, image, details] = files.markers.map((marker) => page.element(marker)) as [Stand, Stand, Stand, Stand]
    page.script(() => undefined)
    for (const [element, type] of [[link, 'load'], [script, 'load'], [image, 'error'], [details, 'toggle']] as const) element.dispatch(type)
    link.dispatch('load')
    page.readParsed()
    page.loaded()
    if ((link as unknown as { rel: string }).rel === 'stylesheet') letters.push('s')
    letters.push('.')
    expect([...letters].sort().join('')).toBe('.ejpst')
    expect(letters.filter((letter) => letter === 'p')).toEqual(['p'])
  })
})

describe('a click a script fires, and a copy a script puts in the page', () => {
  it('clone: a click while the page is read (o), at load (l) and on a copy put in the page (a) runs the handler; a copy never put in the page is not reached', () => {
    const { page, letters, files } = open(`<body><button type="button" id="first" onclick="siteMark(this.id === 'first' ? 'o' : this.id === 'later' ? 'l' : this.isConnected ? 'a' : 'c')">Press</button></body>`)
    page.runScript(files.early)
    const first = Object.assign(page.element(files.markers[0]), { id: 'first' })
    page.script(() => { click(first) })
    page.readParsed()
    page.loaded()
    const added = Object.assign(first.clone(), { id: 'added' })
    page.document.connect(added)
    click(added)
    first.id = 'later'
    click(first)
    const apart = Object.assign(first.clone(), { id: 'apart' })
    click(apart)
    letters.push('.')
    expect(letters.join('')).toBe('oal.')
  })

  it('written: a copy of a template\'s content that a script puts in the page while it is read has its row set before the next script runs', () => {
    const { page, letters, files } = open(`<body><template id="t"><button type="button" id="k" onclick="siteMark('k')">K</button></template><div id="box"></div><script src="write.js"></script></body>`)
    page.runScript(files.early)
    const content = page.element(files.markers[0], { detached: true })
    const box = page.element()
    let copy: Stand | undefined
    page.script(() => { copy = box.append(content.clone()) })
    let read = ''
    page.script(() => { read = typeof held(copy as Stand).onclick === 'function' ? 'f' : 'N' })
    page.readParsed()
    page.loaded()
    click(copy as Stand)
    letters.push('.')
    expect(`${read}${letters.join('')}`).toBe('fk.')
  })

  it('does not set the row of a copy a script has just put in the page for the script that put it there: it is set when that script ends, before the next script', () => {
    const { page, files } = open(`<body><template id="t"><button onclick="siteMark('k')">K</button></template><div id="box"></div></body>`)
    page.runScript(files.early)
    const content = page.element(files.markers[0], { detached: true })
    const box = page.element()
    let inside: unknown
    page.script(() => {
      const copy = box.append(content.clone())
      inside = held(copy).onclick
    })
    expect(inside).toBeNull()
  })
})

describe('markup of another page that a script puts in this one', () => {
  /** A button whose row says whose code ran and for which element (`id` is the element's own). */
  const button = (id: string, code: string): string => `<button id="${id}" onclick="siteMark(this.id + ':${code}')">${id}</button>`
  const THIS = `<body>${button('a', 'A')}</body>`
  const NEXT = `<body>${button('b', 'B')}${button('a2', 'A')}</body>`
  /** An element of the page with the marker a fitted page gave it, and the id its markup gave it. */
  const made = (page: StandPage, marker: string | undefined, id: string): Stand => Object.assign(page.element(marker), { id })

  it('swap: the body of another page put in place runs the row this page holds too, and never another page\'s row', () => {
    const { page, letters, files } = open(THIS)
    const next = written(NEXT)
    page.runScript(files.early)
    made(page, files.markers[0], 'a')
    page.readParsed()
    page.loaded()
    click(made(page, next.markers[0], 'b'))
    click(made(page, next.markers[1], 'a2'))
    letters.push('.')
    expect(letters.join(' ')).toBe('a2:A .')
  })

  it('visit: the next page\'s head merged first loads its early file, then its body is put in place: both rows run, each once for an event', () => {
    const { page, letters, files } = open(THIS)
    const next = written(NEXT)
    page.runScript(files.early)
    made(page, files.markers[0], 'a')
    page.readParsed()
    page.loaded()
    page.runScript(next.early)
    const b = made(page, next.markers[0], 'b')
    const a2 = made(page, next.markers[1], 'a2')
    click(b)
    click(a2)
    expect(letters.join(' ')).toBe('b:B a2:A')
    click(a2)
    expect(letters.join(' ')).toBe('b:B a2:A a2:A')
  })

  it('visit: a second file that holds a row the first holds sets it once, whichever file hears the event first', () => {
    for (const order of ['this first', 'next first']) {
      const { page, letters, files } = open(THIS)
      const next = written(NEXT)
      page.runScript(order === 'this first' ? files.early : next.early)
      page.readParsed()
      page.loaded()
      page.runScript(order === 'this first' ? next.early : files.early)
      click(made(page, next.markers[1], 'a2'))
      expect(letters, order).toEqual(['a2:A'])
    }
  })

  it('an include: a header written in another page of the site, put in this one by a script, runs nothing of this page\'s', () => {
    const { page, letters, files } = open(`<body>${button('host', 'H')}</body>`)
    const header = written(`<body>${button('nav', 'N')}</body>`)
    page.runScript(files.early)
    made(page, files.markers[0], 'host')
    page.readParsed()
    page.loaded()
    click(made(page, header.markers[0], 'nav'))
    expect(letters).toEqual([])
  })

  it('does not run this page\'s code for another page\'s element that a count would have given the same number', () => {
    const { page, letters, files } = open(`<body>${button('one', 'first')}</body>`)
    const other = written(`<body>${button('two', 'other')}</body>`)
    page.runScript(files.early)
    made(page, files.markers[0], 'one')
    page.readParsed()
    page.loaded()
    click(made(page, other.markers[0], 'two'))
    expect(letters).toEqual([])
    expect(other.markers[0]).not.toBe(files.markers[0])
  })
})

describe('a marker is made from the rows of its element', () => {
  it('is the first 16 hex digits of the SHA-256 of the rows in the order of the attributes: the event, whether it is the window\'s, the code', async () => {
    const { createHash } = await import('node:crypto')
    const rows = [{ event: 'click', window: false, code: "siteMark('A')" }, { event: 'load', window: true, code: 'b()' }]
    const text = `click\u00000\u0000siteMark('A')\nload\u00001\u0000b()`
    expect(markerOf(rows)).toBe(createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 16))
    expect(markerOf(rows)).toBe(markerOf([...rows]))
    expect(markerOf(rows)).not.toBe(markerOf([...rows].reverse()))
    expect(markerOf([{ event: 'load', window: true, code: 'b()' }])).not.toBe(markerOf([{ event: 'load', window: false, code: 'b()' }]))
  })

  it('is the same on every page and under every name: the same attributes give the same marker, so a copy of a built page gives the one it had', () => {
    const one = written(`<body><button onclick="go()" onfocus="f()">x</button></body>`, 'index.html')
    const two = written(`<html><body><p>y</p><i onfocus="f()" onclick="go()">z</i></body></html>`, 'docs/about.html')
    expect(one.markers[0]).toMatch(/^[0-9a-f]{16}$/)
    expect(two.markers[0]).not.toBe(one.markers[0])
    const same = written(`<div><b onclick="go()" onfocus="f()">q</b></div>`, 'a/b/c.html')
    expect(same.markers[0]).toBe(one.markers[0])
    expect(written(`<body><button onclick="go()" onfocus="f()">x</button></body>`, 'other.html').markers[0]).toBe(one.markers[0])
  })

  it('is held once in the file however many elements carry it, and each element carries it', () => {
    const fitted = written(`<body><button onclick="go()">a</button><button onclick="go()">b</button><i onclick="stop()">c</i></body>`)
    expect(fitted.markers).toHaveLength(3)
    expect(fitted.markers[0]).toBe(fitted.markers[1])
    expect(fitted.markers[2]).not.toBe(fitted.markers[0])
    expect(fitted.early?.match(/go\(\)/g)).toHaveLength(1)
    expect(fitted.early?.match(/\n {4}\["[0-9a-f]{16}", "click", false,/g)).toHaveLength(2)
  })

  it('replaces an onorivon the source already carries on an element that holds rows, never writes a second one, and leaves one on an element with no row, which sets nothing', () => {
    const html = `<body><div id="old" onorivon="1">old</div><button id="both" onorivon="7" onclick="go('both')">b</button><button id="new" onclick="go('new')">n</button></body>`
    const fitted = fitPage(html, 'index.html')
    const tags = [...fitted.text.matchAll(/<(div|button)\b[^>]*>/g)].map((found) => found[0])
    expect(tags[0]).toBe('<div id="old" onorivon="1">')
    for (const tag of tags.slice(1)) expect(tag.match(/onorivon/g)).toHaveLength(1)
    expect(tags[1]).toMatch(/^<button id="both" onorivon="[0-9a-f]{16}">$/)
    expect(tags[1]).not.toContain('="7"')
    expect(fitted.text).not.toContain('data-orivon-on')
    const { page, letters, files } = open(html)
    page.runScript(files.early)
    const old = page.element(files.markers[0])
    page.readParsed()
    click(old)
    expect(letters).toEqual([])
    expect(held(old).onclick).toBeNull()
  })

  it('writes no data-orivon-on, and takes one the source carries for an attribute like any other, left where it is written', () => {
    const fitted = fitPage(`<body><button data-orivon-on="1" onclick="go()">b</button></body>`, 'index.html')
    expect(fitted.text).toMatch(/<button data-orivon-on="1" onorivon="[0-9a-f]{16}">/)
  })

  it('gives the elements a fitted page held and the one added by hand beside them each their own marker, and a second file for the new one', () => {
    const first = fitPage(`<body><button id="was" onclick="go('was')">w</button></body>`, 'index.html')
    const edited = first.text.replace('</body>', `<a id="added" href="#" onclick="go('added')">a</a></body>`)
    const again = fitPage(edited, 'index.html')
    const was = MARKED_OF(first.text)[0]
    const markers = MARKED_OF(again.text)
    expect(markers).toHaveLength(2)
    expect(markers[0]).toBe(was)
    expect(markers[1]).not.toBe(was)
    expect(again.files.map((file) => file.text).join('')).toContain("go('added')")
    expect(again.files.map((file) => file.text).join('')).not.toContain("go('was')")
  })
})

/** The markers of a fitted page in the order of its elements. */
const MARKED_OF = (text: string): string[] => [...text.matchAll(/onorivon="([^"]*)"/g)].map((found) => found[1] as string)

describe('what the file puts in the page', () => {
  /** The first element child of `node`, and its tag name. */
  const firstElement = (node: { childNodes?: { nodeName: string, tagName?: string, childNodes?: unknown[] }[] }): { nodeName: string, tagName?: string, childNodes?: { nodeName: string }[] } | undefined =>
    node.childNodes?.find((child) => child.tagName !== undefined) as { nodeName: string, tagName?: string, childNodes?: { nodeName: string }[] } | undefined

  it('first: nothing is written into the body, so the first child of the body and of a list are the elements the page wrote', () => {
    const fitted = fitPage(`<head><link rel="stylesheet" href="first.css"></head><body><ul>\n  <li id="l1" onclick="z()">one</li>\n  <li id="l2">two</li>\n</ul></body>`, 'index.html')
    const document = parse(fitted.text) as unknown as { childNodes: { tagName?: string, childNodes: { tagName?: string, childNodes: { tagName?: string }[] }[] }[] }
    const html = document.childNodes.find((node) => node.tagName === 'html')
    const body = html?.childNodes.find((node) => node.tagName === 'body')
    expect(body?.childNodes.filter((node) => node.tagName !== undefined).map((node) => node.tagName)).toEqual(['ul'])
    expect(fitted.text.slice(fitted.text.indexOf('<body'))).not.toContain('<script')
    expect(firstElement(body as never)?.tagName).toBe('ul')
  })

  it('writes no line end inside a <pre>, and none beside the text of a paragraph: the text of each reads as it was written', () => {
    for (const html of ['<pre id="p">\n<span onclick="copy()">npm install</span>\n</pre>', '<pre id="p">\n  first line\n  <a onclick="go()">second</a>\n</pre>', '<p>Press\n<button onclick="go()">this</button></p>']) {
      const page = `<!doctype html><html><head></head><body>\n${html}\n</body></html>`
      const texts = (source: string): string => {
        const parts: string[] = []
        const walk = (node: { nodeName: string, value?: string, childNodes?: unknown[] }): void => {
          if (node.nodeName === '#text') parts.push(node.value ?? '')
          for (const child of node.childNodes ?? []) walk(child as never)
        }
        walk(parse(source) as never)
        return parts.join('')
      }
      expect(texts(fitPage(page, 'index.html').text), html).toBe(texts(page))
    }
  })
})
