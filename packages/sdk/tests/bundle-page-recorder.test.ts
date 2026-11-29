// fitPage and the recorder of a page: where its tag stands (right before the first element that holds a handler for an event a resource fires by itself,
// one tag a page, none without such a handler), the address it is written in, and what a second pass over the page does.
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { EARLY_EVENTS } from '../src/bundle/page-handlers.ts'
import { recorderFile } from '../src/bundle/page-recorder.ts'
import { fitPage, isFittedFile } from '../src/bundle/page.ts'
import { visitorOptions } from '../src/bundle/visitor.ts'

const digest = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 12)
const LINK = '<link rel="orivon-manifest" href=".well-known/orivon.json">'
/** The name of the recorder file of the page `stem`: its own text is constant, so one digest names it for every page. */
const recorderName = (stem = 'index'): string => `${stem}.recorder.${digest(recorderFile())}.js`
const tag = (name: string, up = './'): string => `<script src="${up}${name}"></script>`
const handlersOf = (fitted: ReturnType<typeof fitPage>): string => fitted.files.find((file) => file.path.includes('.handlers.'))?.path ?? ''
const PRELOAD = `<link rel="preload" as="style" href="a.css" onload="this.rel='stylesheet'">`
const MARKED = (id: number): string => `data-orivon-on="${String(id)}"`

describe('the tag of the recorder', () => {
  it('stands in the head right before the first element that holds a handler for a load, and the handlers file stays at the end of the body', () => {
    const fitted = fitPage(`<head><title>t</title>${PRELOAD}</head><body><p>x</p></body>`, 'index.html')
    const handlers = handlersOf(fitted)
    expect(fitted.text).toBe(`<head><title>t</title>${tag(recorderName())}<link rel="preload" as="style" href="a.css" ${MARKED(1)}>${LINK}</head><body><p>x</p>${tag(handlers)}</body>`)
    expect(fitted.files.map((file) => file.path)).toEqual([recorderName(), handlers])
    expect(fitted.files[0]?.text).toBe(recorderFile())
  })

  it('stands in the body, right before the element, when the first such element is in the body', () => {
    const fitted = fitPage(`<head><title>t</title></head><body><p>x</p><img src="a.png" onerror="this.src='b.png'"><p>y</p></body>`, 'index.html')
    expect(fitted.text).toBe(`<head><title>t</title>${LINK}</head><body><p>x</p>${tag(recorderName())}<img src="a.png" ${MARKED(1)}><p>y</p>${tag(handlersOf(fitted))}</body>`)
  })

  it('is one tag a page, ahead of the first such element only, however many follow it', () => {
    const page = `<head>${PRELOAD}</head><body><img src="a.png" onerror="e()"><iframe src="f.html" onload="f()"></iframe><video src="v.mp4" onloadeddata="v()"></video></body>`
    const fitted = fitPage(page, 'index.html')
    expect(fitted.text.match(/\.recorder\./g)).toHaveLength(1)
    expect(fitted.text.indexOf(recorderName())).toBeLessThan(fitted.text.indexOf('<link rel="preload"'))
    expect(fitted.files.filter((file) => file.path.includes('.recorder.'))).toHaveLength(1)
  })

  it('stands right before the first such element, whatever kinds of handler stand ahead of it', () => {
    const page = '<body><button onclick="c()">b</button><img src="a.png" onerror="e()"><p onclick="d()">p</p></body>'
    const fitted = fitPage(page, 'index.html')
    expect(fitted.text).toBe(`${LINK}<body><button ${MARKED(1)}>b</button>${tag(recorderName())}<img src="a.png" ${MARKED(2)}><p ${MARKED(3)}>p</p>${tag(handlersOf(fitted))}</body>`)
  })

  it('is on a line of its own, as the element is indented, in a page written on several lines', () => {
    const fitted = fitPage('<html>\n<head>\n  <title>t</title>\n  <script src="a.js"></script>\n  <link rel="preload" as="style" href="a.css" onload="go()">\n</head>\n<body></body>\n</html>\n', 'index.html')
    expect(fitted.text).toContain(`  <script src="a.js"></script>\n  ${tag(recorderName())}\n  <link rel="preload" as="style" href="a.css" ${MARKED(1)}>\n`)
  })

  it.each(EARLY_EVENTS)('is written for a handler of %s on an element', (event) => {
    const fitted = fitPage(`<body><video src="v.mp4" on${event}="x()"></video></body>`, 'index.html')
    expect(fitted.files.map((file) => file.path.split('.')[1])).toEqual(['recorder', 'handlers'])
    expect(fitted.text).toContain(`${tag(recorderName())}<video src="v.mp4" ${MARKED(1)}>`)
  })

  it.each([
    ['a click', '<body><button onclick="c()">b</button></body>'],
    ['an event no resource fires by itself (toggle, progress, timeupdate, focus)', '<body><details ontoggle="a()"></details><video onprogress="b()" ontimeupdate="c()"></video><input onfocus="d()"></body>'],
    ['a load of the window, on <body>', '<body onload="start()"><p>x</p></body>'],
    ['a load of the window, on <frameset>', '<frameset onload="start()"><frame src="a.html"></frameset>'],
    ['an empty attribute', '<body><img src="a.png" onerror="  "></body>'],
    ['text in a template', '<body><template><img src="a.png" onerror="e()"></template></body>'],
    ['a name that is no event', '<body><img src="a.png" onerrorx="e()"></body>']
  ])('is not written, and the handlers file does not name it, for %s', (_name, page) => {
    const fitted = fitPage(page, 'index.html')
    expect(fitted.files.some((file) => file.path.includes('.recorder.'))).toBe(false)
    expect(fitted.text).not.toContain('.recorder.')
    for (const file of fitted.files) expect(file.text).not.toContain('__orivonEarlyEvents')
  })

  it('is written for a body that also holds a window load, which stays the window\'s', () => {
    const fitted = fitPage('<body onload="start()"><img src="a.png" onerror="e()"></body>', 'index.html')
    expect(fitted.text).toBe(`${LINK}<body ${MARKED(1)}>${tag(recorderName())}<img src="a.png" ${MARKED(2)}>${tag(handlersOf(fitted))}</body>`)
    expect(fitted.files[1]?.text).toContain('[1, "load", true,')
    expect(fitted.files[1]?.text).toContain('[2, "error", false,')
  })

  it('stands before the outermost <svg>, since a script written inside an svg is an SVG script that takes no src', () => {
    const fitted = fitPage('<body><p>x</p><svg width="9"><g><image href="a.png" onerror="e()"/></g></svg></body>', 'index.html')
    expect(fitted.text).toContain(`<p>x</p>${tag(recorderName())}<svg width="9"><g><image href="a.png" ${MARKED(1)}/></g></svg>`)
    const root = fitPage('<body><svg onload="init()"></svg></body>', 'index.html')
    expect(root.text).toContain(`${tag(recorderName())}<svg ${MARKED(1)}></svg>`)
  })

  it('stands right before an element in the HTML inside a <foreignObject>, which a script of HTML may stand in', () => {
    const fitted = fitPage('<body><svg><foreignObject><img src="a.png" onerror="e()"></foreignObject></svg></body>', 'index.html')
    expect(fitted.text).toContain(`<foreignObject>${tag(recorderName())}<img src="a.png" ${MARKED(1)}></foreignObject>`)
  })

  it('stands ahead of the element that is the first code too, after the text placed ahead of the first code and the manifest link', () => {
    const AHEAD = '<!--AHEAD-->'
    const fitted = fitPage('<head><script src="lib.js" onload="start()"></script></head>', 'index.html', { aheadOfCode: AHEAD })
    expect(fitted.text).toBe(`<head>${AHEAD}${tag(recorderName())}<script src="lib.js" ${MARKED(1)}></script>${LINK}</head>${tag(handlersOf(fitted))}`)
    const body = fitPage('<body><img src="a.png" onerror="e()"></body>', 'index.html', { firstInBody: '<!--BODY-->' })
    expect(body.text).toBe(`${LINK}<body><!--BODY-->${tag(recorderName())}<img src="a.png" ${MARKED(1)}>${tag(handlersOf(body))}</body>`)
  })

  it('is written in the folder of the page and named from the page, as the handlers file is, whatever the page is called', () => {
    const fitted = fitPage('<body><img src="a.png" onerror="e()"></body>', 'docs/guide/page.html')
    expect(fitted.files.map((file) => file.path)).toEqual([`docs/guide/${recorderName('page')}`, `docs/guide/${handlersOf(fitted).split('/').at(-1) ?? ''}`])
    expect(fitted.text).toContain(tag(recorderName('page')))
  })

  it('is written where the <base> before the element resolves, and where the page resolves for one after it', () => {
    const before = fitPage('<head><base href="/x/"></head><body><img src="a.png" onerror="e()"></body>', 'a/index.html')
    expect(before.files.map((file) => file.path.split('/')[0])).toEqual(['x', 'x'])
    const after = fitPage('<body><img src="a.png" onerror="e()"><base href="/x/"></body>', 'a/index.html')
    expect(after.files.map((file) => file.path)).toEqual([`a/${recorderName()}`, handlersOf(after)])
    expect(handlersOf(after).startsWith('x/')).toBe(true)
  })

  it('takes no file for a handler the page cannot fit: a <base> outside the site leaves the page as written', () => {
    const page = '<head><base href="https://cdn.example.com/"></head><body><img src="a.png" onerror="e()"></body>'
    expect(fitPage(page, 'index.html').files).toEqual([])
  })

  it('is the same bytes for the same page every time, and one file for two pages that stand in one folder, named from each', () => {
    const page = '<body><img src="a.png" onerror="e()"></body>'
    expect(fitPage(page, 'index.html')).toEqual(fitPage(page, 'index.html'))
    expect(fitPage(page, 'about.html').files[0]?.text).toBe(fitPage(page, 'index.html').files[0]?.text)
    expect(fitPage(page, 'about.html').files[0]?.path).toBe(recorderName('about'))
  })
})

describe('the address of the recorder file', () => {
  const ROOT = '<script src="/app.js"></script>'
  const RELATIVE = '<script src="./app.js"></script>'
  const IMG = '<img src="a.png" onerror="e()">'

  it.each([
    ['from the root, as the page\'s own scripts are', ROOT, 'index.html', `/${recorderName()}`, true],
    ['from the root, in a folder', ROOT, 'docs/guide/page.html', `/docs/guide/${recorderName('page')}`, true],
    ['relative, beside the page', RELATIVE, 'index.html', `./${recorderName()}`, false],
    ['relative, in a folder', RELATIVE, 'docs/guide/page.html', `./${recorderName('page')}`, false],
    ['from the root under a root <base>', '<base href="/">', 'docs/page.html', `/${recorderName('page')}`, true]
  ])('follows the form of the page: %s', (_name, own, path, address, root) => {
    const fitted = fitPage(`<head>${own}</head><body>${IMG}</body>`, path)
    expect(fitted.text).toContain(`<script src="${address}"></script><img`)
    const handlers = /<script src="([^"]*\.handlers\.[0-9a-f]{12}\.js)"/.exec(fitted.text)?.[1] ?? ''
    expect(handlers.startsWith('/')).toBe(root)
  })

  it('takes the form the caller asks for, as the dev proxy asks for the relative one', () => {
    const fitted = fitPage(`<head>${ROOT}</head><body>${IMG}</body>`, 'docs/page.html', { form: 'relative' })
    expect(fitted.text).toContain(`<script src="./${recorderName('page')}"></script><img`)
  })

  it('follows it with the visitor page placed, as the visitor page\'s own tags do', () => {
    const fitted = fitPage(`<head>${ROOT}</head><body>${IMG}</body>`, 'index.html', visitorOptions({ mode: 'page', address: 'mysite.eth' }))
    expect(fitted.text).toContain(`<script src="/orivon-gate/core.js"></script>`)
    expect(fitted.text).toContain(`<script src="/${recorderName()}"></script><img`)
  })
})

describe('a page fitted again', () => {
  it('is unchanged the second time, and writes no file: what moved no longer holds an attribute', () => {
    const page = `<head><title>t</title>${PRELOAD}</head><body><img src="a.png" onerror="this.src='b.png'"><button onclick="c()">b</button></body>`
    const once = fitPage(page, 'index.html')
    const twice = fitPage(once.text, 'index.html')
    expect(twice).toEqual({ text: once.text, files: [], findings: [] })
  })

  it('is unchanged by a pass without the visitor page, after one that placed it', () => {
    const page = '<head><script src="/app.js"></script></head><body><img src="a.png" onerror="e()"></body>'
    const once = fitPage(page, 'index.html', visitorOptions({ mode: 'page', address: 'mysite.eth' }))
    expect(fitPage(once.text, 'index.html').text).toBe(once.text)
  })
})

describe('the files a page is fitted into', () => {
  it.each([
    ['index.inline.0123456789ab.js', true],
    ['docs/page.handlers.0123456789ab.js', true],
    ['index.recorder.0123456789ab.js', true],
    ['a b/caf%C3%A9.recorder.0123456789ab.js', true],
    ['index.recorder.0123456789a.js', false],
    ['index.recorder.0123456789ab.mjs', false],
    ['index.recorders.0123456789ab.js', false],
    ['recorder.0123456789ab.js', false],
    ['index.early.0123456789ab.js', false]
  ])('are told by isFittedFile: %s is %s', (path, fitted) => {
    expect(isFittedFile(path)).toBe(fitted)
  })

  it('include the recorder file the page names, whichever form it is written in', () => {
    for (const form of ['root', 'relative'] as const) {
      const fitted = fitPage('<body><img src="a.png" onerror="e()"></body>', 'a/index.html', { form })
      for (const file of fitted.files) expect(isFittedFile(file.path), file.path).toBe(true)
    }
  })
})
