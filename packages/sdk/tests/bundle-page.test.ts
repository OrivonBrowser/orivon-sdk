// fitPage: one page made to fit the policy a registered site is served under. Every expectation is the exact text.
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { earlyFile } from '../src/bundle/page-early.ts'
import { markerOf } from '../src/bundle/page-handlers.ts'
import { fitPage } from '../src/bundle/page.ts'
import { hint, warning } from '../src/findings.ts'
import * as words from '../src/words.ts'
import { StandPage, written } from './page-stand-page.ts'

const digest = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 12)
/** The name a script file gets: the page's name, `inline`, and twelve hex digits of the script's text. */
const scriptName = (stem: string, text: string): string => `${stem}.inline.${digest(text)}.js`
const LINK = '<link rel="orivon-manifest" href=".well-known/orivon.json">'
const tag = (name: string): string => `<script src="./${name}"></script>`

describe('the manifest link', () => {
  it('is written before </head>, as the line above it is indented, and nothing else of the page changes', () => {
    const page = '<!doctype html>\n<html>\n<head>\n  <title>t</title>\n  <script type="module" src="./a.js"></script>\n</head>\n<body></body>\n</html>\n'
    const fitted = fitPage(page, 'index.html')
    expect(fitted.text).toBe('<!doctype html>\n<html>\n<head>\n  <title>t</title>\n  <script type="module" src="./a.js"></script>\n  <link rel="orivon-manifest" href=".well-known/orivon.json">\n</head>\n<body></body>\n</html>\n')
    expect(fitted.text.replace('  <link rel="orivon-manifest" href=".well-known/orivon.json">\n', '')).toBe(page)
    expect(fitted.files).toEqual([])
    expect(fitted.findings).toEqual([])
  })

  it('is written bare in a page on one line', () => {
    expect(fitPage('<html><head><title>t</title></head><body>b</body></html>', 'index.html').text).toBe(`<html><head><title>t</title>${LINK}</head><body>b</body></html>`)
  })

  it.each([
    ['index.html', '.well-known/orivon.json'],
    ['about/index.html', '../.well-known/orivon.json'],
    ['docs/guide/deep/page.htm', '../../../.well-known/orivon.json']
  ])('leads from %s to the root by %s', (path, href) => {
    expect(fitPage('<head></head>', path).text).toBe(`<head><link rel="orivon-manifest" href="${href}"></head>`)
  })

  // A `<base>` that begins with `/` and stays in the site makes the page's form root (`addressFormOf`): the link is written from the root, which every such base reaches.
  it.each([
    ['<base href="/">', 'docs/guide/page.html', '/.well-known/orivon.json'],
    ['<base href="/docs/">', 'docs/guide/page.html', '/.well-known/orivon.json'],
    ['<base href="/docs/guide/index.html">', 'x/page.html', '/.well-known/orivon.json'],
    ['<base href="./">', 'a/b/page.html', '../../.well-known/orivon.json'],
    ['<base href="../">', 'a/b/page.html', '../.well-known/orivon.json'],
    ['<base href="">', 'a/page.html', '../.well-known/orivon.json'],
    ['<base target="_blank">', 'a/page.html', '../.well-known/orivon.json']
  ])('still resolves to the root under %s on %s, which it follows', (base, path, href) => {
    expect(fitPage(`<head>${base}</head>`, path).text).toBe(`<head>${base}<link rel="orivon-manifest" href="${href}"></head>`)
  })

  it('goes after a <base> that stands outside the head', () => {
    expect(fitPage('<head></head><body><base href="/x/"><p>b</p></body>', 'a/index.html').text).toBe('<head></head><body><base href="/x/"><link rel="orivon-manifest" href="/.well-known/orivon.json"><p>b</p></body>')
  })

  it('is written where a parser puts head content when the page has no </head>', () => {
    expect(fitPage('<title>t</title><p>hello', 'index.html').text).toBe(`<title>t</title>${LINK}<p>hello`)
    expect(fitPage('<title>t</title>', 'index.html').text).toBe(`<title>t</title>${LINK}`)
    expect(fitPage('<html><head><title>t</title><body><p>hello', 'index.html').text).toBe(`<html><head><title>t</title>${LINK}<body><p>hello`)
    expect(fitPage('<p>hello', 'index.html').text).toBe(`${LINK}<p>hello`)
    expect(fitPage('', 'index.html').text).toBe(LINK)
  })

  it.each([
    ['<link rel="orivon-manifest" href=".well-known/orivon.json">', 'index.html'],
    ['<link rel="icon orivon-manifest" href="/.well-known/orivon.json">', 'index.html'],
    ['<LINK REL="Orivon-Manifest" HREF="../.well-known/orivon.json?v=2">', 'a/index.html']
  ])('keeps the link a page has when it resolves to the manifest of the site: %s', (link, path) => {
    const page = `<head>${link}</head>`
    expect(fitPage(page, path)).toEqual({ text: page, files: [], findings: [] })
  })

  it('keeps a link that resolves to the manifest under the <base> of the page', () => {
    const page = '<head><base href="/"><link rel="orivon-manifest" href=".well-known/orivon.json"></head>'
    expect(fitPage(page, 'a/b/index.html').findings).toEqual([])
  })

  it.each([
    ['<link rel="orivon-manifest" href=".well-known/orivon.json">', 'a/index.html', '.well-known/orivon.json'],
    ['<link rel="orivon-manifest" href="https://example.com/.well-known/orivon.json">', 'index.html', 'https://example.com/.well-known/orivon.json'],
    ['<link rel="orivon-manifest" href="/other.json">', 'index.html', '/other.json'],
    ['<link rel="orivon-manifest">', 'index.html', '']
  ])('keeps a link that leads elsewhere and says so: %s', (link, path, href) => {
    const page = `<head>\n${link}</head>`
    const fitted = fitPage(page, path)
    expect(fitted.text).toBe(page)
    expect(fitted.findings).toEqual([warning(path, words.pageManifestLinkElsewhere(2, href))])
  })

  it('goes by the first link of the page: a second one is never looked at', () => {
    const page = '<head><link rel="orivon-manifest" href="/other.json"><link rel="orivon-manifest" href=".well-known/orivon.json"></head>'
    expect(fitPage(page, 'index.html')).toEqual({ text: page, files: [], findings: [warning('index.html', words.pageManifestLinkElsewhere(1, '/other.json'))] })
  })
})

describe('inline scripts that run', () => {
  it('each becomes a file in the page folder and stays where it was, with a src', () => {
    const first = 'self.a = 1'
    const second = '\n  self.b = [1, 2]\n'
    const fitted = fitPage(`<head></head><body><script>${first}</script><p>x</p><script>${second}</script></body>`, 'docs/index.html')
    expect(fitted.text).toBe(`<head>${LINK.replace('href="', 'href="../')}</head><body><script src="./${scriptName('index', first)}"></script><p>x</p><script src="./${scriptName('index', second)}"></script></body>`)
    expect(fitted.files).toEqual([{ path: `docs/${scriptName('index', first)}`, text: first }, { path: `docs/${scriptName('index', second)}`, text: second }])
    expect(fitted.findings).toEqual([])
  })

  it('takes its name from the page, so about.html and about.htm give about.inline', () => {
    expect(fitPage('<script>x()</script>', 'a/about.html').files.map((file) => file.path)).toEqual([`a/${scriptName('about', 'x()')}`])
    expect(fitPage('<script>x()</script>', 'about.htm').files.map((file) => file.path)).toEqual([scriptName('about', 'x()')])
  })

  it('gives equal scripts one file and the same name on every pass', () => {
    const page = '<script>same()</script><p>x</p><script>same()</script>'
    const fitted = fitPage(page, 'index.html')
    expect(fitted.files).toEqual([{ path: scriptName('index', 'same()'), text: 'same()' }])
    expect(fitted.text.match(/src="\.\/index\.inline\.[0-9a-f]{12}\.js"/g)).toHaveLength(2)
    expect(fitPage(page, 'index.html')).toEqual(fitted)
  })

  it('drops async, defer, integrity and nonce from a classic script and keeps every other attribute as written', () => {
    const fitted = fitPage('<script id="x" async defer nonce="n" integrity="sha384-x" data-k=v>c()</script>', 'index.html')
    expect(fitted.text).toBe(`<script id="x" data-k=v src="./${scriptName('index', 'c()')}"></script>${LINK}`)
    expect(fitPage('<script ASYNC = "" DEFER=defer>c()</script>', 'index.html').text).toBe(`<script src="./${scriptName('index', 'c()')}"></script>${LINK}`)
  })

  it('keeps async on a module script, and its type as written', () => {
    expect(fitPage('<script type="module" async nonce=n>m()</script>', 'index.html').text).toBe(`<script type="module" async src="./${scriptName('index', 'm()')}"></script>${LINK}`)
    expect(fitPage('<script TYPE="Text/JavaScript" language="x">j()</script>', 'index.html').text).toBe(`<script TYPE="Text/JavaScript" language="x" src="./${scriptName('index', 'j()')}"></script>${LINK}`)
  })

  it.each([
    ['', true], ['type=""', true], ['type="text/javascript"', true], ['type=" application/javascript "', true], ['type="module"', true],
    ['type="text/ecmascript"', true], ['language="javascript"', true], ['language=""', true],
    ['type="application/json"', false], ['type="application/ld+json"', false], ['type="text/template"', false], ['type="text/babel"', false],
    ['type="text/javascript; charset=utf-8"', false], ['type="MODULE"', true]
  ])('%s: a script that %s', (attributes, runs) => {
    const page = `<script ${attributes}>{"a": 1}</script>`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.files.length === 1).toBe(runs)
    if (!runs) expect(fitted.text).toBe(`${page}${LINK}`)
  })

  it('leaves a script with a src and an empty script alone, and moves no text that is only blanks', () => {
    const page = '<script src="./a.js"></script><script src=""></script><script></script><script>  \n </script>'
    expect(fitPage(page, 'index.html')).toEqual({ text: `${page}${LINK}`, files: [], findings: [] })
  })

  it('keeps the order of the scripts of a page: the same tags in the same places, no async or defer added', () => {
    const page = '<script src="a.js"></script><script>one()</script><script src="b.js" defer></script><script>two()</script><script src="c.js" async></script>'
    const fitted = fitPage(page, 'index.html')
    expect(fitted.text).toBe(`<script src="a.js"></script><script src="./${scriptName('index', 'one()')}"></script><script src="b.js" defer></script><script src="./${scriptName('index', 'two()')}"></script><script src="c.js" async></script>${LINK}`)
  })

  it('puts the file where the <base> of the page resolves, and a script ahead of the base where the page does', () => {
    const fitted = fitPage('<script>before()</script><base href="/"><script>after()</script>', 'a/b/page.html', { form: 'root' })
    expect(fitted.text).toBe(`<script src="/a/b/${scriptName('page', 'before()')}"></script><base href="/"><script src="/${scriptName('page', 'after()')}"></script>${LINK.replace('href="', 'href="/')}`)
    expect(fitted.files.map((file) => file.path)).toEqual([`a/b/${scriptName('page', 'before()')}`, scriptName('page', 'after()')])
  })

  it('puts the file of a module beside what its relative imports name', () => {
    const module = "import { run } from './sibling.js'\nrun()\n"
    expect(fitPage(`<script type="module">${module}</script>`, 'app/index.html').files).toEqual([{ path: `app/${scriptName('index', module)}`, text: module }])
  })

  it('names what a script reads that a file answers otherwise', () => {
    const fitted = fitPage('<head></head>\n<script>var s = document.currentScript</script>\n<script type="module">console.log(import.meta.url)</script>\n<script>document\n.currentScript; import.meta</script>', 'index.html')
    expect(fitted.findings).toEqual([
      hint('index.html', words.pageCurrentScript(2)),
      hint('index.html', words.pageImportMeta(3)),
      hint('index.html', words.pageCurrentScript(4)),
      hint('index.html', words.pageImportMeta(4))
    ])
  })
})

describe('what cannot be moved', () => {
  it('says so for an inline import map, inline speculation rules and a javascript: address, with the line', () => {
    const page = '<head>\n<script type="importmap">{"imports":{}}</script>\n<script type="speculationrules">{}</script>\n</head>\n<a href="javascript:void(0)">a</a>\n<form action=" JavaScript:go()"></form>\n<iframe src="java\nscript:1"></iframe>'
    const fitted = fitPage(page, 'x/index.html')
    expect(fitted.text).toBe(page.replace('</head>', `<link rel="orivon-manifest" href="../.well-known/orivon.json">\n</head>`))
    expect(fitted.files).toEqual([])
    expect(fitted.findings).toEqual([
      warning('x/index.html', words.pageImportMap(2)),
      warning('x/index.html', words.pageSpeculationRules(3)),
      warning('x/index.html', words.pageJavascriptAddress(5, 'a', 'href')),
      warning('x/index.html', words.pageJavascriptAddress(6, 'form', 'action')),
      warning('x/index.html', words.pageJavascriptAddress(7, 'iframe', 'src'))
    ])
  })

  it('leaves a page whose <base> points outside the site exactly as it is and says why', () => {
    const page = '<head>\n<base href="https://cdn.example.com/app/">\n<script>x()</script>\n<script type="importmap">{}</script></head>\n<body onload="go()"></body>'
    const fitted = fitPage(page, 'index.html', { aheadOfCode: '<!--A-->' })
    expect(fitted.text).toBe(page)
    expect(fitted.files).toEqual([])
    expect(fitted.findings).toEqual([warning('index.html', words.pageBaseOutside(2, 'https://cdn.example.com/app/')), warning('index.html', words.pageImportMap(4))])
    expect(fitPage('<base href="//other.example/"><script>x()</script>', 'index.html').text).toBe('<base href="//other.example/"><script>x()</script>')
    expect(fitPage('<base href="data:text/html,x"><script>x()</script>', 'index.html').text).toBe('<base href="data:text/html,x"><script>x()</script>')
  })

  it('does not move a script that is never closed, which no browser runs, and says so', () => {
    const page = '<head></head><body><script>unfinished = 1\n'
    const fitted = fitPage(page, 'index.html')
    expect(fitted.text).toBe(`<head>${LINK}</head><body><script>unfinished = 1\n`)
    expect(fitted.files).toEqual([])
    expect(fitted.findings).toEqual([warning('index.html', words.pageUnclosedScript(1))])
  })
})

describe('on... attributes', () => {
  const handler = (code: string): string => `<link rel="stylesheet" href="a.css" media="print" onload="${code}">`
  /** The marker an element gets that held these rows. */
  const markerFor = (...rows: [event: string, code: string][]): string => markerOf(rows.map(([event, code]) => ({ event, window: false, code })))

  it('are set again by one file of a page, found by a marker attribute, and say what is not kept: the file holds the rows of every element, and its tag stands in the head ahead of the first element that holds one', () => {
    const page = `<head>${handler("this.media='all'")}</head><body><button id="go" onclick="count(); return false">Go</button></body>`
    const fitted = fitPage(page, 'index.html')
    const [early] = fitted.files
    const M1 = markerFor(['load', "this.media='all'"])
    const M2 = markerFor(['click', 'count(); return false'])
    expect(fitted.files).toHaveLength(1)
    expect(early?.path).toMatch(/^index\.early\.[0-9a-f]{12}\.js$/)
    expect(early?.text).toBe(`// The on... attributes of index.html, set on each element marked onorivon as it is read or put in the page.
(function (rows) {
  // The document's state is made by the first early file it loads and kept for its life. A later file (a library that merges the next page's head loads the next page's)
  // hands its rows to the function the first put on the document under this key, and does nothing else. A later version of this file whose function takes anything else
  // must use another key.
  var key = Symbol.for('orivon.on');
  if (typeof document[key] === 'function') {
    document[key](rows);
    return;
  }
  // The rows of each marker, and the events the rows of an element are for.
  var byMarker = new Map();
  var types = [];
  // Runs a row's function as a browser runs an event handler: this is the element, and a result of false cancels the event.
  function call (row, target, event) {
    if (row[3].call(target, event) === false) event.preventDefault();
  }
  // A row of the window (<body onload>) becomes the window's handler when its element is read, as its attribute made it, and only when that element is the document's body
  // (the <frameset> of a frameset page) and the document's parser made it: any other element that carries the body's marker, and a body that enters the page after it was
  // read (the next page's, swapped in by a library that visits pages), is given the body's rows of an element and never a handler of the window, as its attribute gives none
  // in Chromium and WebKit (Firefox sets the attribute's). The parser's body is the one read while the document is loading, which a document.write after the load makes
  // true again, and the one the search made when the page has just been read finds (reading), for a page whose last elements the observer is told of after readystatechange.
  // A body that enters between interactive and DOMContentLoaded is left alone when the observer was told of it, and set at the search made at DOMContentLoaded when it was
  // not told yet. A row of an element becomes its own event handler, unless a script of the page set a function already; it is a listener for an element whose property of
  // that name is missing or reads neither null nor a function (a form's control of that name). forced is for a change of an element's marker: the row is the handler
  // whatever holds the property, and the window's row is set at any time, since the element is in the page.
  var reading = false;
  function set (row, target, forced) {
    var name = 'on' + row[1];
    if (row[2]) {
      if (target === document.body && (forced || reading || document.readyState === 'loading')) window[name] = row[3];
      return;
    }
    var current = name in target ? target[name] : undefined;
    if (typeof current === 'function' && !forced) return;
    if (current === null || typeof current === 'function') {
      target[name] = row[3];
      return;
    }
    var kept = done.get(target);
    var id = row[0] + ' ' + row[1];
    var listener = typeof kept.get(id) === 'function' ? kept.get(id) : function (event) { call(row, this, event); };
    kept.set(id, listener);
    target.addEventListener(row[1], listener);
  }
  // What was set, by element and row, so that a row is set once on an element, and a handler that took itself off, or that a script set to null, is never set again: the
  // listener this file added for the row, or null when the row became the element's property or the window's. A WeakMap lets an element that leaves the page be collected;
  // a copy of an element is another element.
  var done = new WeakMap();
  function keep (target) {
    var kept = done.get(target);
    if (kept === undefined) {
      kept = new Map();
      done.set(target, kept);
    }
    return kept;
  }
  function once (row, target) {
    var kept = keep(target);
    var id = row[0] + ' ' + row[1];
    if (kept.has(id)) return;
    kept.set(id, null);
    set(row, target, false);
  }
  // The rows of one element that carries a marker the document holds: for the events of one type, or every row when none is given.
  function rowsOf (target, type) {
    var marker = typeof target.getAttribute === 'function' ? target.getAttribute('onorivon') : null;
    var list = marker === null ? undefined : byMarker.get(marker);
    if (list === undefined) return;
    list.forEach(function (row) {
      if (type === undefined || (row[1] === type && !row[2])) once(row, target);
    });
  }
  // An event passes the document in the capture phase before the listeners of its target, whether or not it bubbles, so the rows of its target and of each element that
  // holds it are set in time for the browser to run them for this very event. The records not yet told come first, so a change a script made just before it fired the event
  // is applied before the rows are looked at. The path is the event's own: it holds the elements of an open shadow tree for an event that leaves the tree, and none for
  // one that stays in it or for an element of a closed tree. The listener is passive, so it never holds up a scroll or a touch.
  function hear (event) {
    look(observer.takeRecords());
    var path = typeof event.composedPath === 'function' ? event.composedPath() : [];
    if (path.length > 0) {
      for (var i = 0; i < path.length; i++) rowsOf(path[i], event.type);
    } else {
      for (var node = event.target; node; node = node.parentNode) rowsOf(node, event.type);
    }
  }
  // Every row of every marked element that is in the page.
  function sweep () {
    var marked = document.querySelectorAll('[onorivon]');
    for (var i = 0; i < marked.length; i++) rowsOf(marked[i]);
  }
  // The rows of an element a record names as added, and of the marked elements inside it: only what was added is looked at, so the cost of a page read or changed in many
  // steps is that of its elements and not of its elements once for each step.
  function take (node) {
    rowsOf(node);
    if (node.firstElementChild === null) return;
    var marked = node.querySelectorAll('[onorivon]');
    for (var i = 0; i < marked.length; i++) rowsOf(marked[i]);
  }
  // The rows of a marker by event, the window's apart from an element's, for the table of a change.
  function byEvent (marker) {
    var list = marker === null ? undefined : byMarker.get(marker);
    var map = new Map();
    if (list !== undefined) list.forEach(function (row) { map.set((row[2] ? 'window ' : 'element ') + row[1], row); });
    return map;
  }
  // A row as the element's own, whatever holds the property, and whatever listener this file added for it kept: the row is the handler.
  function put (row, target) {
    var kept = keep(target);
    var id = row[0] + ' ' + row[1];
    if (!kept.has(id)) kept.set(id, null);
    set(row, target, true);
  }
  // A row's listener, when this file added one, taken off the element and forgotten. Whether there was one is the result.
  function release (row, target) {
    var kept = done.get(target);
    var id = row[0] + ' ' + row[1];
    var listener = kept === undefined ? undefined : kept.get(id);
    if (kept !== undefined) kept.delete(id);
    if (typeof listener !== 'function') return false;
    target.removeEventListener(row[1], listener);
    return true;
  }
  // A row taken off, as removing its attribute takes the handler off: the window's property for a row of the window on the body, else the listener this file added for it, else
  // the element's property set to null, whatever holds it, a function a script of the page set there included.
  function off (row, target) {
    if (release(row, target)) return;
    var name = 'on' + row[1];
    if (row[2]) {
      if (target === document.body) window[name] = null;
    } else if (name in target) {
      target[name] = null;
    }
  }
  // The body whose marker a script changed to one the document holds no rows for, with that marker: the latest such change, since any later change of the body's marker
  // replaces it or clears it. The file that holds the marker's rows may be loaded later (a library that morphs a page appends the next page's head scripts and morphs the body
  // at once), and hand sets the window's rows then.
  var lone = null;
  // A script changed the marker of target from before to after, either null or one the document holds no rows for (which names no event). For each event: one only
  // the old marker names is taken off; one only the new names, or both name with other code (the two functions read as different text), has the later code as its handler; one both
  // name with the same code is left as it is, and what was recorded of it is carried to the new marker, so a handler that took itself off or that a script replaced stays so.
  function change (target, before, after) {
    if (before === after) return;
    if (target === document.body) lone = after !== null && !byMarker.has(after) ? { body: target, marker: after } : null;
    var was = byEvent(before);
    var now = byEvent(after);
    was.forEach(function (row, key) {
      var next = now.get(key);
      if (next === undefined) {
        off(row, target);
      } else if (String(next[3]) !== String(row[3])) {
        release(row, target);
        put(next, target);
      } else {
        var kept = done.get(target);
        var id = row[0] + ' ' + row[1];
        if (kept !== undefined && kept.has(id)) {
          kept.set(next[0] + ' ' + next[1], kept.get(id));
          kept.delete(id);
        }
      }
    });
    now.forEach(function (row, key) {
      if (!was.has(key)) put(row, target);
    });
  }
  // The changes of a marker a batch of records names, in order: a record's change is from the value it holds (the attribute before it) to the value the next record of the same
  // element holds, or the attribute now for the last one, so changes made one after another in one script (A, B, then A again) are each applied.
  function follow (records) {
    var later = new Map();
    var steps = [];
    for (var i = records.length - 1; i >= 0; i--) {
      if (records[i].type !== 'attributes') continue;
      var target = records[i].target;
      steps[i] = [target, records[i].oldValue, later.has(target) ? later.get(target) : target.getAttribute('onorivon')];
      later.set(target, records[i].oldValue);
    }
    steps.forEach(function (step) { change(step[0], step[1], step[2]); });
  }
  // The elements a batch of records names as added, each once, and none that another element of the batch holds, since that one's search reaches it, and then the changes
  // of a marker, which find an element added and changed in one script with the rows of the marker it has now.
  function look (records) {
    var added = new Set();
    var changed = false;
    records.forEach(function (record) {
      if (record.type === 'attributes') changed = true;
      for (var i = 0; i < record.addedNodes.length; i++) {
        if (record.addedNodes[i].nodeType === 1) added.add(record.addedNodes[i]);
      }
    });
    added.forEach(function (node) {
      if (!added.has(node.parentNode)) take(node);
    });
    if (changed) follow(records);
  }
  // The one observer of the document, for its life: the browser tells it what the parser made, what a script added and each change of a marker, before the next script runs and
  // ahead of any observer the page makes after this file.
  var observer = new MutationObserver(look);
  // Firefox and WebKit fire readystatechange at interactive before they tell the observer of the last elements, and what the records not yet told name as added is all in the
  // document, so one search of the document stands for reading them. The changes of a marker they hold are not in the document's state yet and are made first.
  function settle () {
    reading = document.readyState === 'interactive';
    follow(observer.takeRecords());
    sweep();
    reading = false;
  }
  // The remembered body, when a file has handed over the rows of its marker and it is still the document's body and carries the marker: each row of the window of that marker
  // becomes the window's handler where the property is empty, as its attribute would have made it when the script gave it, and is recorded as any row is; a function a script
  // set since is later than the attribute and stays. The body is forgotten then, and also when it is no longer the document's body (one that enters the page gets no row of the window).
  function adopt () {
    if (lone === null) return;
    var body = document.body;
    if (body !== lone.body) {
      lone = null;
      return;
    }
    var list = byMarker.get(lone.marker);
    if (list === undefined || body.getAttribute('onorivon') !== lone.marker) return;
    lone = null;
    list.forEach(function (row) {
      if (!row[2]) return;
      var name = 'on' + row[1];
      keep(body).set(row[0] + ' ' + row[1], null);
      if (window[name] === null || window[name] === undefined) window[name] = row[3];
    });
  }
  // The rows a file hands over: those of a marker the document does not hold are added. Each event of the rows gets its listener on the document, and the two events of the page's
  // reading theirs on the window in the capture phase, where they run ahead of every listener of the document in either phase (both events are fired at the document, whose
  // path holds the window): adding one again does nothing, and puts back what document.open() erased, observing again does nothing new for a document already observed, and
  // one search of the document sets every row held, after the window's rows of a body a script gave this file's marker.
  function hand (more) {
    var fresh = new Map();
    more.forEach(function (row) {
      if (byMarker.has(row[0])) return;
      if (!fresh.has(row[0])) fresh.set(row[0], []);
      fresh.get(row[0]).push(row);
    });
    fresh.forEach(function (list, marker) {
      byMarker.set(marker, list);
      list.forEach(function (row) {
        if (!row[2] && types.indexOf(row[1]) < 0) types.push(row[1]);
      });
    });
    types.forEach(function (type) { document.addEventListener(type, hear, { capture: true, passive: true }); });
    window.addEventListener('readystatechange', settle, true);
    window.addEventListener('DOMContentLoaded', settle, true);
    observer.observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['onorivon'], attributeOldValue: true });
    adopt();
    sweep();
  }
  document[key] = hand;
  hand(rows);
})([
    ["${M1}", "load", false, function (event) {
this.media='all'
    }],
    ["${M2}", "click", false, function (event) {
count(); return false
    }]
]);
`)
    expect(fitted.text).toBe(`<head>${tag(early?.path ?? '')}<link rel="stylesheet" href="a.css" media="print" onorivon="${M1}">${LINK}</head><body><button id="go" onorivon="${M2}">Go</button></body>`)
    expect(fitted.findings).toEqual([hint('index.html', words.pageEarlyMoved(2, early?.path ?? ''))])
  })

  it('are set again by the same file for a page with only a click handler, and nothing is written at the end of the body', () => {
    const fitted = fitPage('<body><button id="go" onclick="count(); return false">Go</button></body>', 'index.html')
    expect(fitted.files).toHaveLength(1)
    expect(fitted.files[0]?.text).toBe(earlyFile('index.html', [{ marker: markerFor(['click', 'count(); return false']), event: 'click', window: false, code: 'count(); return false' }]))
    expect(fitted.files[0]?.text.startsWith('// The on... attributes of index.html, set on each element marked onorivon as it is read or put in the page.\n(function (rows) {\n')).toBe(true)
    expect(fitted.text).toBe(`${LINK}${tag(fitted.files[0]?.path ?? '')}<body><button id="go" onorivon="${markerFor(['click', 'count(); return false'])}">Go</button></body>`)
  })

  it('run as the attributes ran: this is the element, event is the event, and return false cancels it', () => {
    const files = written('<body><a id="a" href="#x" onclick="seen.push(this.id, event.type); return false" onfocus="seen.push(\'focus\')"></a></body>')
    const page = new StandPage()
    page.runScript(files.early)
    const element = Object.assign(page.element(files.markers[0]), { id: 'a' })
    page.readParsed()
    const click = element.dispatch('click')
    const focus = element.dispatch('focus')
    expect(page.seen).toEqual(['a', 'click', 'focus'])
    expect(click.defaultPrevented).toBe(true)
    expect(focus.defaultPrevented).toBe(false)
    expect(files.markers).toEqual([markerFor(['click', "seen.push(this.id, event.type); return false"], ['focus', "seen.push('focus')"])])
  })

  it('go to the window for the events a <body> attribute stands for there, and to the elements for the others, all in the one file', () => {
    const fitted = fitPage('<body onload="ready()" onclick="c()" onresize="r()">', 'index.html')
    const early = fitted.files.find((file) => file.path.includes('.early.'))?.text ?? ''
    const window = (event: string, code: string): string => `["${markerOf([{ event: 'load', window: true, code: 'ready()' }, { event: 'click', window: false, code: 'c()' }, { event: 'resize', window: true, code: 'r()' }])}", "${event}", true, function (event) {\n${code}\n    }]`
    expect(fitted.files).toHaveLength(1)
    expect(early).toContain(window('load', 'ready()'))
    expect(early).toContain(window('resize', 'r()'))
    expect(early).toContain(`["${markerOf([{ event: 'load', window: true, code: 'ready()' }, { event: 'click', window: false, code: 'c()' }, { event: 'resize', window: true, code: 'r()' }])}", "click", false, function (event) {\nc()\n    }]`)
    expect(fitted.text.startsWith(`${LINK}${tag(fitted.files[0]?.path ?? '')}<body onorivon="`)).toBe(true)
  })

  it('decode the attribute as a browser does, and leave an empty one, a name that is no event, and text in a template that declares a shadow root alone', () => {
    const page = '<body><b onclick="a(&quot;q&quot;)" ONMOUSEOVER=\'b("&amp;")\' onboarding="yes" onkeyup=" "></b><div><template shadowrootmode="open"><i onclick="t()"></i></template></div></body>'
    const fitted = fitPage(page, 'index.html')
    const marker = markerFor(['click', 'a("q")'], ['mouseover', 'b("&")'])
    expect(fitted.text).toContain(`<b onboarding="yes" onkeyup=" " onorivon="${marker}"></b><div><template shadowrootmode="open"><i onclick="t()"></i></template></div>`)
    expect(fitted.files[0]?.text).toContain(`["${marker}", "click", false, function (event) {\na("q")\n    }]`)
    expect(fitted.files[0]?.text).toContain(`["${marker}", "mouseover", false, function (event) {\nb("&")\n    }]`)
    const inTemplate = fitPage('<body><template><i onclick="t(&quot;q&quot;)"></i></template></body>', 'index.html')
    expect(inTemplate.files[0]?.text).toContain(`["${markerFor(['click', 't("q")'])}", "click", false, function (event) {\nt("q")\n    }]`)
  })

  it('keep the handler of a script element beside the move of its text', () => {
    const fitted = fitPage('<script onerror="bad()">run()</script>', 'index.html')
    expect(fitted.files.map((file) => file.path.split('.')[1])).toEqual(['inline', 'early'])
    expect(fitted.text).toBe(`${tag(fitted.files[1]?.path ?? '')}<script src="./${scriptName('index', 'run()')}" onorivon="${markerFor(['error', 'bad()'])}"></script>${LINK}`)
  })

  it('stand where the head ends, whether the page has a </body>, and where the <base> resolves', () => {
    expect(fitPage('<p onclick="a()">x</p>\n', 'a/p.html').text).toMatch(/^<link rel="orivon-manifest" href="..\/\.well-known\/orivon\.json"><script src="\.\/p\.early\.[0-9a-f]{12}\.js"><\/script><p onorivon="[0-9a-f]{16}">x<\/p>\n$/)
    expect(fitPage('<base href="/"><p onclick="a()">x</p></body>', 'a/p.html').files.map((file) => file.path)).toEqual([expect.stringMatching(/^p\.early\./)])
  })
})

describe('a <meta> policy', () => {
  const policy = (content: string, quote = '"'): string => `<head><meta http-equiv="Content-Security-Policy" content=${quote}${content}${quote}></head><body><script>a()</script></body>`
  const moved = (path: string): string => `<script src="./${scriptName(path, 'a()')}"></script>`

  it("gets 'self' in its script-src when the files the scripts became would be refused, and a hint", () => {
    const fitted = fitPage(`\n${policy("script-src 'sha256-AB='; object-src 'none'")}`, 'index.html')
    expect(fitted.text).toBe(`\n<head><meta http-equiv="Content-Security-Policy" content="script-src 'self' 'sha256-AB='; object-src 'none'">${LINK}</head><body>${moved('index')}</body>`)
    expect(fitted.findings).toEqual([hint('index.html', words.pageMetaPolicyPatched(2))])
    expect(fitPage(policy("default-src 'none'; SCRIPT-SRC 'unsafe-inline'"), 'index.html').text).toContain(`content="default-src 'none'; SCRIPT-SRC 'self' 'unsafe-inline'"`)
    expect(fitPage(policy('script-src &#39;sha256-AB=&#39;', "'"), 'index.html').text).toContain("content='script-src &#39;self&#39; &#39;sha256-AB=&#39;'")
  })

  it('is left as written when it has a self or a star, no script-src, or nothing was moved', () => {
    for (const content of ["script-src 'self'", 'script-src *', "default-src 'none'", "object-src 'none'; script-src-elem 'self'"]) {
      expect(fitPage(policy(content), 'index.html').findings).toEqual([])
      expect(fitPage(policy(content), 'index.html').text).toContain(`content="${content}"`)
    }
    const quiet = '<head><meta http-equiv="content-security-policy" content="script-src \'sha256-AB=\'"></head><script src="a.js"></script>'
    expect(fitPage(quiet, 'index.html')).toEqual({ text: quiet.replace('</head>', `${LINK}</head>`), files: [], findings: [] })
  })

  it("is only warned of when its script-src has 'strict-dynamic', which ignores 'self'", () => {
    const page = policy("script-src 'nonce-x' 'strict-dynamic'")
    const fitted = fitPage(page, 'index.html')
    expect(fitted.text).toContain(`content="script-src 'nonce-x' 'strict-dynamic'"`)
    expect(fitted.findings).toEqual([warning('index.html', words.pageMetaPolicyStrictDynamic(1))])
  })
})

describe('the places the visitor page takes', () => {
  const AHEAD = '<!--AHEAD-->'
  const BODY = '<!--BODY-->'
  const place = (page: string): string => fitPage(page, 'index.html', { aheadOfCode: AHEAD, firstInBody: BODY }).text

  it('places nothing when neither text is given', () => {
    expect(fitPage('<head><script src="a.js"></script></head><body></body>', 'index.html').text).toBe(`<head><script src="a.js"></script>${LINK}</head><body></body>`)
  })

  it.each([
    ['<head><script src="a.js"></script></head>', `<head>${AHEAD}<script src="a.js"></script>`],
    ['<head><style>a{}</style><script src="a.js"></script></head>', `<head>${AHEAD}<style>a{}</style>`],
    ['<head><link rel="stylesheet" href="a.css"><script src="a.js"></script></head>', `<head>${AHEAD}<link rel="stylesheet" href="a.css">`],
    ['<head><link rel="modulepreload" href="a.js"><link rel="stylesheet" href="a.css"></head>', `<head>${AHEAD}<link rel="modulepreload" href="a.js">`],
    ['<head><link rel="preload" as="script" href="a.js"></head>', `<head>${AHEAD}<link rel="preload" as="script" href="a.js">`],
    ['<head><link rel="preload" as="AUDIO" href="a.mp3"><link rel="icon" href="i.png"><meta name="a"></head><body><p>x</p><style>x{}</style>', `<p>x</p>${AHEAD}<style>`],
    ['<head><link rel="preload" as="AUDIO" href="a.mp3"><link rel="icon" href="i.png"><meta name="a"></head><body><p>x</p>', `<meta name="a">${AHEAD}${LINK}</head>`],
    ['<head><title>t</title></head><body><div></div><script src="a.js"></script></body>', `<div></div>${AHEAD}<script src="a.js">`],
    ['<head><title>t</title></head><body><template><script>x</script></template><!-- <script>c</script> --><textarea><script>t</script></textarea></body>', `<head><title>t</title>${AHEAD}${LINK}</head>`]
  ])('puts the first text ahead of the first thing that runs or loads code: %s', (page, expected) => {
    expect(place(page)).toContain(expected)
  })

  it('puts the second text first in <body>, where a parser would start it when the page writes no tag', () => {
    expect(place('<head></head><body class="a"><p>x</p></body>')).toContain(`<body class="a">${BODY}<p>x</p>`)
    expect(place('<head></head><p>x</p>')).toContain(`</head>${BODY}<p>x</p>`)
    expect(fitPage('<title>t</title>\n<p>x</p>', 'index.html', { firstInBody: BODY }).text).toBe(`<title>t</title>\n${LINK}\n${BODY}<p>x</p>`)
    expect(place('<head></head><body></body>')).toContain(`<body>${BODY}</body>`)
    expect(place('<head></head>')).toContain(`</head>${BODY}`)
    expect(place('')).toBe(`${AHEAD}${LINK}${BODY}`)
  })

  it('places the first text before the manifest link when both stand at the end of <head>', () => {
    expect(place('<head><title>t</title></head>')).toBe(`<head><title>t</title>${AHEAD}${LINK}</head>${BODY}`)
  })
})
