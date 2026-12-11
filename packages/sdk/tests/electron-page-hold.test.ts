// One page of an Electron app made to wait for its main process: the boot script first, every script of the page held with the
// type the shim's page host releases, and the rest of the page as its author wrote it.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { visitorOptions } from '../src/bundle/visitor.ts'
import { HELD_KIND, HELD_LINK_REL, HELD_REL, HELD_TYPE, fetchLinksFor, holdPage, isBootFile } from '../src/electron/page-hold.ts'
import * as words from '../src/words.ts'
import { BOOT_SCRIPT, TOY } from './electron-support.ts'
import { SHIM } from './own-bundler-support.ts'

const BOOT = 'orivon-electron/boot.0123abcd.js'
const page = (head: string, body = ''): string => `<!doctype html>\n<html>\n<head>\n${head}</head>\n<body>\n${body}</body>\n</html>\n`

describe('a held page', () => {
  it('has the boot script ahead of its first code, and each script held in its place with a link that fetches its file', () => {
    const held = holdPage(readFileSync(join(TOY, 'index.html'), 'utf8'), 'index.html', BOOT)
    expect(held.findings).toEqual([])
    expect(held.files).toEqual([])
    expect(held.held).toBe(2)
    expect(held.text.split('\n')).toEqual([
      '<!doctype html>',
      '<html lang="en">',
      '<head>',
      '  <meta charset="utf-8">',
      '  <title>Toy notes</title>',
      `  <script src="${BOOT}"></script>`,
      '  <link rel="preload" as="script" href="classic.js">',
      '  <script type="orivon/held" data-orivon-type="classic" src="classic.js"></script>',
      '  <link rel="modulepreload" href="module.js">',
      '  <script type="orivon/held" data-orivon-type="module" src="module.js"></script>',
      '  <link rel="orivon-manifest" href=".well-known/orivon.json">',
      '</head>',
      '<body>',
      '  <h1>Toy notes</h1>',
      '  <p id="note">note: waiting</p>',
      '</body>',
      '</html>',
      ''
    ])
  })

  it('holds each link with its script for a boot that puts held links back once its gate has passed, so nothing is fetched while the page waits', () => {
    const held = holdPage(readFileSync(join(TOY, 'index.html'), 'utf8'), 'index.html', BOOT, 'held')
    expect(held.held).toBe(2)
    expect(held.text).toContain([
      `  <script src="${BOOT}"></script>`,
      '  <link rel="orivon/held" data-orivon-rel="preload" as="script" href="classic.js">',
      '  <script type="orivon/held" data-orivon-type="classic" src="classic.js"></script>',
      '  <link rel="orivon/held" data-orivon-rel="modulepreload" href="module.js">',
      '  <script type="orivon/held" data-orivon-type="module" src="module.js"></script>',
      ''
    ].join('\n'))
    expect(holdPage(held.text, 'index.html', BOOT, 'held')).toEqual({ text: held.text, files: [], findings: [], held: 2 })
    expect(fitPage(held.text, 'index.html').text).toBe(held.text)
    const kept = holdPage(page('<script src="/js/a.js" crossorigin="anonymous" integrity="sha256-abc"></script>\n'), 'index.html', BOOT, 'held')
    expect(kept.text).toContain('<link rel="orivon/held" data-orivon-rel="preload" as="script" href="/js/a.js" crossorigin="anonymous" integrity="sha256-abc">')
  })

  it('writes held links for a boot whose script reads the attribute that keeps a link\'s rel, and links that fetch at once for any other', () => {
    expect(HELD_REL).toBe(HELD_TYPE)
    expect(fetchLinksFor(`${BOOT_SCRIPT}link.rel = link.getAttribute('${HELD_LINK_REL}')\n`)).toBe('held')
    expect(fetchLinksFor(BOOT_SCRIPT)).toBe('preload')
    expect(holdPage(readFileSync(join(TOY, 'index.html'), 'utf8'), 'index.html', BOOT).text).toBe(holdPage(readFileSync(join(TOY, 'index.html'), 'utf8'), 'index.html', BOOT, 'preload').text)
  })

  it('is left as it is by a second pass, by the pages fitting, and takes the visitor page ahead of the boot', () => {
    const held = holdPage(readFileSync(join(TOY, 'index.html'), 'utf8'), 'index.html', BOOT)
    expect(holdPage(held.text, 'index.html', BOOT)).toEqual({ text: held.text, files: [], findings: [], held: 2 })
    expect(fitPage(held.text, 'index.html').text).toBe(held.text)
    const gated = fitPage(held.text, 'index.html', visitorOptions({ mode: 'page' })).text
    expect(gated.indexOf('orivon-gate/gate.js')).toBeGreaterThan(-1)
    expect(gated.indexOf('orivon-gate/gate.js')).toBeLessThan(gated.indexOf(BOOT))
    expect(gated.indexOf(BOOT)).toBeLessThan(gated.indexOf(HELD_TYPE))
  })

  it('points the boot tag it already has at the boot script of this build', () => {
    const held = holdPage(readFileSync(join(TOY, 'index.html'), 'utf8'), 'index.html', BOOT)
    const next = 'orivon-electron/boot.89abcdef.js'
    const again = holdPage(held.text, 'index.html', next)
    expect(again.text).toBe(held.text.replace(BOOT, next))
    expect(again.held).toBe(2)
  })

  it('moves a script written in the page into a file first, so the script it holds is one the policy lets run', () => {
    const held = holdPage(page('<title>t</title>\n', '<button onclick="go()">Go</button>\n<script>window.ready = true</script>\n<script type="module">\n  import "./app.js"\n</script>\n'), 'windows/about.html', BOOT)
    const [classic, module, early] = held.files.map((file) => file.path)
    expect(classic).toMatch(/^windows\/about\.inline\.[0-9a-f]{12}\.js$/)
    expect(module).toMatch(/^windows\/about\.inline\.[0-9a-f]{12}\.js$/)
    expect(early).toMatch(/^windows\/about\.early\.[0-9a-f]{12}\.js$/)
    const name = (path: string | undefined): string => (path ?? '').slice('windows/'.length)
    expect(held.text).toContain(`<script src="../${BOOT}"></script>\n<script src="./${name(early)}"></script>`)
    expect(held.text).toContain(`<link rel="preload" as="script" href="./${name(classic)}">\n<script type="orivon/held" data-orivon-type="classic" src="./${name(classic)}"></script>`)
    expect(held.text).toContain(`<link rel="modulepreload" href="./${name(module)}">\n<script type="orivon/held" data-orivon-type="module" src="./${name(module)}"></script>`)
    expect(held.held).toBe(2)
    expect(held.findings.map((finding) => finding.level)).toEqual(['hint'])
    expect(held.findings[0]?.what).toBe(words.pageEarlyMoved(1, early ?? ''))
  })

  it('holds a script whatever its attributes, keeps each of them, and leaves what is no code a browser runs', () => {
    const head = [
      '<script type="importmap">{ "imports": {} }</script>',
      '<script type="application/json" id="data">{}</script>',
      '<script src="/js/a.js" defer crossorigin="anonymous" integrity="sha256-abc" nonce="n1"></script>',
      '<script src="/js/old.js" nomodule></script>',
      '<script TYPE="text/javascript" src="/js/b.js" async></script>',
      '<script language="javascript" src="/js/c.js"></script>',
      ''
    ].join('\n')
    const lines = holdPage(page(head), 'index.html', BOOT).text.split('\n')
    expect(lines.slice(3, 14)).toEqual([
      `<script src="/${BOOT}"></script>`,
      '<script type="importmap">{ "imports": {} }</script>',
      '<script type="application/json" id="data">{}</script>',
      '<link rel="preload" as="script" href="/js/a.js" crossorigin="anonymous" integrity="sha256-abc">',
      '<script type="orivon/held" data-orivon-type="classic" src="/js/a.js" defer crossorigin="anonymous" integrity="sha256-abc" nonce="n1"></script>',
      '<script type="orivon/held" data-orivon-type="classic" src="/js/old.js" nomodule></script>',
      '<link rel="preload" as="script" href="/js/b.js">',
      '<script type="orivon/held" data-orivon-type="classic" src="/js/b.js" async></script>',
      '<link rel="preload" as="script" href="/js/c.js">',
      '<script type="orivon/held" data-orivon-type="classic" language="javascript" src="/js/c.js"></script>',
      '<link rel="orivon-manifest" href="/.well-known/orivon.json">'
    ])
  })

  it('places the boot at the end of the head of a page whose code is all in its body, and in a page that writes no head', () => {
    const inBody = holdPage(page('<title>t</title>\n', '<script src="app.js"></script>\n'), 'index.html', BOOT)
    expect(inBody.text).toContain(`<title>t</title>\n<link rel="orivon-manifest" href=".well-known/orivon.json">\n<script src="${BOOT}"></script>\n</head>`)
    const bare = holdPage('<!doctype html><html><body><script src="./page.js"></script></body></html>', 'index.html', BOOT)
    expect(bare.text).toBe(`<!doctype html><html><link rel="orivon-manifest" href=".well-known/orivon.json"><script src="${BOOT}"></script><body><link rel="preload" as="script" href="./page.js"><script type="orivon/held" data-orivon-type="classic" src="./page.js"></script></body></html>`)
  })

  it('leaves the scripts of the SDK\'s own as they are: the early file of the page, and the visitor page', () => {
    const fitted = fitPage(page('<script src="orivon-gate/core.js"></script><script src="orivon-gate/gate.js"></script>\n<script src="app.js"></script>\n', '<p onclick="go()">x</p>\n'), 'index.html')
    const held = holdPage(fitted.text, 'index.html', BOOT)
    expect(held.held).toBe(1)
    expect(held.text).toContain('<script src="orivon-gate/core.js"></script><script src="orivon-gate/gate.js"></script>')
    expect(held.text).toMatch(/<script src="\.\/index\.early\.[0-9a-f]{12}\.js"><\/script>/)
    expect(held.text).toContain('<script type="orivon/held" data-orivon-type="classic" src="app.js"></script>')
  })

  it('refuses a page whose <base> leads outside the site, and leaves it as written', () => {
    const text = page('<base href="https://cdn.example.com/app/">\n<script src="app.js"></script>\n')
    expect(holdPage(text, 'index.html', BOOT)).toEqual({ text, files: [], findings: [{ level: 'problem', file: 'index.html', what: words.electronPageBase(4) }], held: 0 })
  })

  it('writes the boot\'s address from the folder a <base> of the site names, for a tag placed after it', () => {
    const held = holdPage(page('<base href="assets/">\n<script src="app.js"></script>\n'), 'index.html', BOOT)
    expect(held.text).toContain(`<base href="assets/">\n<script src="../${BOOT}"></script>\n<link rel="preload" as="script" href="app.js">`)
  })

  it('knows the boot script by its name', () => {
    expect(isBootFile(BOOT)).toBe(true)
    expect(isBootFile('orivon-electron/main.0123abcd.js')).toBe(false)
    expect(isBootFile('js/boot.0123abcd.js')).toBe(false)
  })
})

describe('the marker of a held script', () => {
  it('is the type and the attribute the shim\'s page host looks for', (context) => {
    const seams = join(SHIM, 'src/shim-electron/seams.ts')
    if (!existsSync(seams)) context.skip(`the shim at ${SHIM} has no src/shim-electron/seams.ts: set ORIVON_SHIM_ROOT to a shim that has it`)
    const text = readFileSync(seams, 'utf8')
    expect(/export const HELD_SCRIPT_TYPE = '([^']+)'/.exec(text)?.[1]).toBe(HELD_TYPE)
    expect(/export const HELD_KIND_ATTRIBUTE = '([^']+)'/.exec(text)?.[1]).toBe(HELD_KIND)
  })

  it('is, for a held link, the rel and the attribute the shim\'s boot puts back, once the shim declares them', (context) => {
    const seams = join(SHIM, 'src/shim-electron/seams.ts')
    const text = existsSync(seams) ? readFileSync(seams, 'utf8') : ''
    const rel = /export const HELD_LINK_REL = '([^']+)'/.exec(text)?.[1]
    const attribute = /export const HELD_LINK_REL_ATTRIBUTE = '([^']+)'/.exec(text)?.[1]
    if (rel === undefined && attribute === undefined) context.skip(`the shim at ${SHIM} declares no held link (HELD_LINK_REL, HELD_LINK_REL_ATTRIBUTE in src/shim-electron/seams.ts): its boot leaves the links of a held page to the browser`)
    expect(rel).toBe(HELD_REL)
    expect(attribute).toBe(HELD_LINK_REL)
  })
})
