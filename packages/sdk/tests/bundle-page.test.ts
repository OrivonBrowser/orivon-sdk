// fitPage: one page made to fit the policy a registered site is served under. Every expectation is the exact text.
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { hint, warning } from '../src/findings.ts'
import * as words from '../src/words.ts'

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

  it('are set again in the files of a page, found by a marker attribute, and say what is not kept: the early file holds the rows of every element, the handlers file tells it the body has been read', () => {
    const page = `<head>${handler("this.media='all'")}</head><body><button id="go" onclick="count(); return false">Go</button></body>`
    const fitted = fitPage(page, 'index.html')
    const [early, handlers] = fitted.files
    expect(fitted.files).toHaveLength(2)
    expect(early?.path).toMatch(/^index\.early\.[0-9a-f]{12}\.js$/)
    expect(handlers?.path).toMatch(/^index\.handlers\.[0-9a-f]{12}\.js$/)
    expect(early?.text).toBe(`// The on... attributes of index.html, set on the elements marked data-orivon-on as the first event of each passes, for as long as the page lives, and on every one of them when the body has been read.
(function () {
  var rows = [
    [1, "load", false, function (event) {
this.media='all'
    }],
    [2, "click", false, function (event) {
count(); return false
    }]
  ];
  var types = ["load","click"];
  // The rows of each element, by the number of its marker.
  var byId = new Map();
  rows.forEach(function (row) {
    var key = String(row[0]);
    if (!byId.has(key)) byId.set(key, []);
    byId.get(key).push(row);
  });
  // Runs a row's function as a browser runs an event handler: this is the element, and a result of false cancels the event.
  function call (row, target, event) {
    if (row[3].call(target, event) === false) event.preventDefault();
  }
  // An element's row becomes its own event handler, as its attribute was; it is a listener for the window and for an element whose property of that name is
  // missing or reads neither null nor a function (a form's control of that name), and it is left alone when a script of the page set a function already.
  function set (row, target) {
    var name = 'on' + row[1];
    var current = !row[2] && name in target ? target[name] : undefined;
    if (typeof current === 'function') return;
    if (current === null) target[name] = row[3];
    else target.addEventListener(row[1], function (event) { call(row, this, event); });
  }
  // What was set or left alone, by element and row. A WeakMap lets an element that leaves the page be collected; a copy of an element is another element, so its
  // rows are set at its first event; a handler that took itself off (this.onclick = null) is never set again.
  var done = new WeakMap();
  function once (row, target) {
    var kept = done.get(target);
    if (kept === undefined) {
      kept = [];
      done.set(target, kept);
    }
    if (kept.indexOf(row) >= 0) return;
    kept.push(row);
    set(row, target);
  }
  // The rows of one element that carries the marker: for the events of one type, or for every type when none is given.
  function rowsOf (target, type) {
    var id = typeof target.getAttribute === 'function' ? target.getAttribute('data-orivon-on') : null;
    var list = id === null ? undefined : byId.get(id);
    if (list === undefined) return;
    list.forEach(function (row) {
      if (type === undefined || row[1] === type) once(row, target);
    });
  }
  // The nodes an event goes through, its target first: the path the event reports, which holds the elements of an open shadow tree (the document reads their host as
  // the target), or, for an event that reports none, the target and the nodes that hold it. A closed tree shows the document its host only.
  function pathOf (event) {
    if (typeof event.composedPath === 'function') return event.composedPath();
    var path = [];
    for (var node = event.target; node; node = node.parentNode) path.push(node);
    return path;
  }
  // An event passes the document in the capture phase before the listeners of its target, whether or not it bubbles, so the rows of its target and of each element that
  // holds it are set in time for the browser to run them for this very event. The listener is passive, so it never holds up a scroll or a touch. An event that does not
  // leave a shadow tree never passes the document.
  function hear (event) {
    var path = pathOf(event);
    for (var i = 0; i < path.length; i++) rowsOf(path[i], event.type);
  }
  types.forEach(function (type) { document.addEventListener(type, hear, { capture: true, passive: true }); });
  // Every row of every marked element that is in the page.
  function read () {
    var all = document.querySelectorAll('[data-orivon-on]');
    for (var i = 0; i < all.length; i++) rowsOf(all[i]);
  }
  document.addEventListener('orivon-body-read', read);
  document.addEventListener('DOMContentLoaded', read);
})();
`)
    expect(handlers?.text).toBe(`// The body of index.html has been read: the early file sets its rows on every element that is in the page.
document.dispatchEvent(new Event('orivon-body-read'));
`)
    expect(fitted.text).toBe(`<head>${tag(early?.path ?? '')}<link rel="stylesheet" href="a.css" media="print" data-orivon-on="1">${LINK}</head><body><button id="go" data-orivon-on="2">Go</button>${tag(handlers?.path ?? '')}</body>`)
    expect(fitted.findings).toEqual([hint('index.html', words.pageEarlyMoved(2, early?.path ?? ''))])
  })

  it('are set again by the early file alone for a page with only a click handler, and the handlers file is the one line that tells it the body has been read', () => {
    const fitted = fitPage('<body><button id="go" onclick="count(); return false">Go</button></body>', 'index.html')
    expect(fitted.files).toHaveLength(2)
    expect(fitted.files[0]?.text.startsWith(`// The on... attributes of index.html, set on the elements marked data-orivon-on as the first event of each passes, for as long as the page lives, and on every one of them when the body has been read.
(function () {
  var rows = [
    [1, "click", false, function (event) {
count(); return false
    }]
  ];
  var types = ["click"];
`)).toBe(true)
    expect(fitted.files[0]?.text).toBe(`// The on... attributes of index.html, set on the elements marked data-orivon-on as the first event of each passes, for as long as the page lives, and on every one of them when the body has been read.
(function () {
  var rows = [
    [1, "click", false, function (event) {
count(); return false
    }]
  ];
  var types = ["click"];
  // The rows of each element, by the number of its marker.
  var byId = new Map();
  rows.forEach(function (row) {
    var key = String(row[0]);
    if (!byId.has(key)) byId.set(key, []);
    byId.get(key).push(row);
  });
  // Runs a row's function as a browser runs an event handler: this is the element, and a result of false cancels the event.
  function call (row, target, event) {
    if (row[3].call(target, event) === false) event.preventDefault();
  }
  // An element's row becomes its own event handler, as its attribute was; it is a listener for the window and for an element whose property of that name is
  // missing or reads neither null nor a function (a form's control of that name), and it is left alone when a script of the page set a function already.
  function set (row, target) {
    var name = 'on' + row[1];
    var current = !row[2] && name in target ? target[name] : undefined;
    if (typeof current === 'function') return;
    if (current === null) target[name] = row[3];
    else target.addEventListener(row[1], function (event) { call(row, this, event); });
  }
  // What was set or left alone, by element and row. A WeakMap lets an element that leaves the page be collected; a copy of an element is another element, so its
  // rows are set at its first event; a handler that took itself off (this.onclick = null) is never set again.
  var done = new WeakMap();
  function once (row, target) {
    var kept = done.get(target);
    if (kept === undefined) {
      kept = [];
      done.set(target, kept);
    }
    if (kept.indexOf(row) >= 0) return;
    kept.push(row);
    set(row, target);
  }
  // The rows of one element that carries the marker: for the events of one type, or for every type when none is given.
  function rowsOf (target, type) {
    var id = typeof target.getAttribute === 'function' ? target.getAttribute('data-orivon-on') : null;
    var list = id === null ? undefined : byId.get(id);
    if (list === undefined) return;
    list.forEach(function (row) {
      if (type === undefined || row[1] === type) once(row, target);
    });
  }
  // The nodes an event goes through, its target first: the path the event reports, which holds the elements of an open shadow tree (the document reads their host as
  // the target), or, for an event that reports none, the target and the nodes that hold it. A closed tree shows the document its host only.
  function pathOf (event) {
    if (typeof event.composedPath === 'function') return event.composedPath();
    var path = [];
    for (var node = event.target; node; node = node.parentNode) path.push(node);
    return path;
  }
  // An event passes the document in the capture phase before the listeners of its target, whether or not it bubbles, so the rows of its target and of each element that
  // holds it are set in time for the browser to run them for this very event. The listener is passive, so it never holds up a scroll or a touch. An event that does not
  // leave a shadow tree never passes the document.
  function hear (event) {
    var path = pathOf(event);
    for (var i = 0; i < path.length; i++) rowsOf(path[i], event.type);
  }
  types.forEach(function (type) { document.addEventListener(type, hear, { capture: true, passive: true }); });
  // Every row of every marked element that is in the page.
  function read () {
    var all = document.querySelectorAll('[data-orivon-on]');
    for (var i = 0; i < all.length; i++) rowsOf(all[i]);
  }
  document.addEventListener('orivon-body-read', read);
  document.addEventListener('DOMContentLoaded', read);
})();
`)
    expect(fitted.files[1]?.text).toBe(`// The body of index.html has been read: the early file sets its rows on every element that is in the page.
document.dispatchEvent(new Event('orivon-body-read'));
`)
  })

  it('run as the attributes ran: this is the element, event is the event, and return false cancels it', () => {
    const fitted = fitPage('<body><a id="a" href="#x" onclick="seen.push(this.id, event.type); return false" onfocus="seen.push(\'focus\')"></a></body>', 'index.html')
    const early = fitted.files.find((file) => file.path.includes('.early.'))?.text ?? ''
    const handlers = fitted.files.find((file) => file.path.includes('.handlers.'))?.text ?? ''
    const seen: unknown[] = []
    const listeners = new Map<string, (this: unknown, event: unknown) => void>()
    let added = 0
    const element = { id: 'a', parentNode: null, getAttribute: () => '1', addEventListener: (type: string, listener: (this: unknown, event: unknown) => void) => { added += 1; listeners.set(type, listener) } }
    const queried: string[] = []
    const heard = new Map<string, ((event: unknown) => void)[]>()
    const fakeDocument = {
      addEventListener: (type: string, listener: (event: unknown) => void) => { heard.set(type, [...heard.get(type) ?? [], listener]) },
      dispatchEvent: (event: { type: string }) => { for (const listener of heard.get(event.type) ?? []) listener(event) },
      querySelectorAll: (selector: string) => { queried.push(selector); return [element] }
    }
    class FakeEvent { readonly type: string; constructor (type: string) { this.type = type } }
    new Function('document', 'window', 'Event', 'seen', early)(fakeDocument, {}, FakeEvent, seen)
    expect(queried).toEqual([])
    new Function('document', 'window', 'Event', 'seen', handlers)(fakeDocument, {}, FakeEvent, seen)
    fakeDocument.dispatchEvent({ type: 'DOMContentLoaded' })
    expect(queried).toEqual(['[data-orivon-on]', '[data-orivon-on]'])
    expect(added).toBe(2)
    let cancelled = 0
    listeners.get('click')?.call(element, { type: 'click', preventDefault: () => { cancelled += 1 } })
    listeners.get('focus')?.call(element, { type: 'focus', preventDefault: () => { cancelled += 10 } })
    expect(seen).toEqual(['a', 'click', 'focus'])
    expect(cancelled).toBe(1)
  })

  it('go to the window for the events a <body> attribute stands for there, and to the early file for the others', () => {
    const fitted = fitPage('<body onload="ready()" onclick="c()" onresize="r()">', 'index.html')
    const early = fitted.files.find((file) => file.path.includes('.early.'))?.text ?? ''
    const handlers = fitted.files.find((file) => file.path.includes('.handlers.'))?.text ?? ''
    expect(handlers).toContain('[1, "load", true, function (event) {\nready()\n    }]')
    expect(handlers).toContain('[1, "resize", true, function (event) {\nr()\n    }]')
    expect(handlers).not.toContain('"click"')
    expect(early).toContain('[1, "click", false, function (event) {\nc()\n    }]')
    expect(early).not.toContain('"load"')
    expect(fitted.text.startsWith(`${LINK}${tag(fitted.files.find((file) => file.path.includes('.early.'))?.path ?? '')}<body data-orivon-on="1">`)).toBe(true)
  })

  it('decode the attribute as a browser does, and leave an empty one, a name that is no event, and text in a template that declares a shadow root alone', () => {
    const page = '<body><b onclick="a(&quot;q&quot;)" ONMOUSEOVER=\'b("&amp;")\' onboarding="yes" onkeyup=" "></b><div><template shadowrootmode="open"><i onclick="t()"></i></template></div></body>'
    const fitted = fitPage(page, 'index.html')
    expect(fitted.text).toContain('<b onboarding="yes" onkeyup=" " data-orivon-on="1"></b><div><template shadowrootmode="open"><i onclick="t()"></i></template></div>')
    expect(fitted.files[0]?.text).toContain('[1, "click", false, function (event) {\na("q")\n    }]')
    expect(fitted.files[0]?.text).toContain('[1, "mouseover", false, function (event) {\nb("&")\n    }]')
    const inTemplate = fitPage('<body><template><i onclick="t(&quot;q&quot;)"></i></template></body>', 'index.html')
    expect(inTemplate.files[0]?.text).toContain('[1, "click", false, function (event) {\nt("q")\n    }]')
  })

  it('keep the handler of a script element beside the move of its text', () => {
    const fitted = fitPage('<script onerror="bad()">run()</script>', 'index.html')
    expect(fitted.text).toBe(`${tag(fitted.files[1]?.path ?? '')}<script src="./${scriptName('index', 'run()')}" data-orivon-on="1"></script>${LINK}${tag(fitted.files[2]?.path ?? '')}`)
    expect(fitted.files.map((file) => file.path.split('.')[1])).toEqual(['inline', 'early', 'handlers'])
  })

  it('go at the end of the document when the page has no </body>, and where the <base> resolves', () => {
    expect(fitPage('<p onclick="a()">x</p>\n', 'a/p.html').text).toMatch(/^<link rel="orivon-manifest" href="..\/\.well-known\/orivon\.json"><script src="\.\/p\.early\.[0-9a-f]{12}\.js"><\/script><p data-orivon-on="1">x<\/p>\n<script src="\.\/p\.handlers\.[0-9a-f]{12}\.js"><\/script>\n$/)
    expect(fitPage('<base href="/"><p onclick="a()">x</p></body>', 'a/p.html').files.map((file) => file.path)).toEqual([expect.stringMatching(/^p\.early\./), expect.stringMatching(/^p\.handlers\./)])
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
