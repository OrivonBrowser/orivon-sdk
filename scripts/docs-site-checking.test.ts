// What docs/site-checking.md promises about `orivon-sdk check`, held to the command: every finding line the page prints is a line `check`
// printed over a small site, each section prints the line of its own kind, the levels and the exit codes are the command's, the lines
// `build` makes unnecessary are ones `fitPage` fixes, and every link to a heading of a page of docs/ leads to one.
import { createHash } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { fitPage } from '../packages/sdk/src/bundle/page.ts'
import { loadCompat } from '../packages/sdk/src/compat.ts'
import { serverOf } from '../packages/sdk/src/rules/reach-net.ts'
import { SDK_VERSION } from '../packages/sdk/src/version.ts'
import * as words from '../packages/sdk/src/words.ts'
import { MANIFEST_SCHEMA_FILE } from './sync/gen-manifest-schema.ts'
import { schemaProblems } from './sync/schema-validate.ts'
import type { Schema } from './sync/ts-schema.ts'
import { anchorsOf, cleanUp, code, fences, page, read, rows, runBuilt, runCheck, section, sitePage } from './docs-site-support.ts'
import type { Ran } from './docs-site-support.ts'

// Each scenario starts the executable, so a loaded machine needs more than the default wait.
vi.setConfig({ testTimeout: 300_000 })

const BUILD = { gate: 'off', build: { command: 'vite build', output: 'build' } }
const OTHER_HOST_PAGE = '<!doctype html>\n<html>\n<head>\n<link rel="orivon-manifest" href="../.well-known/orivon.json">\n<script type="module" src="./assets/app.js"></script>\n</head>\n<body></body>\n</html>\n'
const digest = (text: string): string => `sha256:${createHash('sha256').update(text).digest('hex')}`
/** The record `build` leaves in `.orivon/`, as one that no longer matches the manifest, and as one written before a build finished. */
const STALE_RECORD = JSON.stringify({ sdk: SDK_VERSION, out: 'dist', manifest: digest('another manifest'), output: digest(''), gate: { mode: 'off' }, site: `sha256:${'0'.repeat(64)}`, written: digest('') })
const UNFINISHED_RECORD = JSON.stringify({ unfinished: true, out: 'dist' })

/** Every small site the page speaks of, run once: what `check` prints for it is what the page may print. */
const ran: Record<string, Ran> = {}
let built: Ran = { code: 0, out: [] }

beforeAll(async () => {
  const jobs: Promise<void>[] = []
  const start = (name: string, running: Promise<Ran>): void => { jobs.push(running.then((one) => { ran[name] = one })) }
  const fonts = '<link rel="stylesheet" href="https://fonts.acme.dev/css">'
  const image = '<img src="https://img.acme.dev/a.png">'
  const fetches = { 'app.js': 'fetch("https://api.acme.dev/v1/items");const m="See https://docs.acme.dev/x";a({href:"https://www.acme.dev/"});throw Error("https://react.dev/errors/1")' }
  const scripts = '<script>window.cart = []</script>\n<script type="importmap">{"imports":{"a":"/a.js"}}</script>\n<script src="https://cdn.acme.dev/lib.js"></script>'
  start('clipboard', runCheck({ 'index.html': sitePage() }, { capabilities: { clipboard: { read: true } } }))
  start('nested', runCheck({ 'index.html': sitePage() }, { capabilities: { net: { https: { connectt: ['api.acme.dev:443'] } } } }))
  start('values', runCheck({ 'index.html': sitePage() }, { capabilities: { fs: { quotaBytes: 'plenty' } } }))
  start('listen', runCheck({ 'index.html': sitePage() }, { capabilities: { net: { tcp: { listen: { local: ['*'] } } } } }))
  start('hosts', runCheck({ 'index.html': sitePage() }, { capabilities: { net: { https: { connect: ['*.acme.dev:443', '*.co.uk:443'] } } } }))
  start('scripts', runCheck({ 'index.html': sitePage(scripts, '<button onclick="buy()">Buy</button>') }))
  start('servers', runCheck({ 'index.html': sitePage(fonts, image), ...fetches }))
  start('declared', runCheck({ 'index.html': sitePage(fonts, image), ...fetches }, { capabilities: { net: { https: { connect: ['img.acme.dev:443'] } } } }))
  start('folder', runCheck({ 'index.html': sitePage(), 'about/index.html': OTHER_HOST_PAGE }))
  start('visitor', runCheck({ 'index.html': sitePage() }, { config: { site: 'site' } }))
  start('missingRecord', runCheck({ 'index.html': sitePage() }, { config: BUILD }))
  start('changed', runCheck({ 'index.html': sitePage(), '/.orivon/build.json': STALE_RECORD }, { config: BUILD }))
  start('unfinished', runCheck({ 'index.html': sitePage(), '/.orivon/build.json': UNFINISHED_RECORD }, { config: BUILD }))
  start('noLink', runCheck({ 'index.html': '<!doctype html>\n<title>x</title>\n<p>hi\n' }))
  start('other', runCheck({ 'index.html': sitePage('', '<img src="/a.png">'), '_redirects': '/ /index.html', 'CNAME': 'example.com', 'x.js': 'a', 'x.js.gz': 'b', 'm.js': 'c', 'm.js.map': 'd'.repeat(400) }))
  const icon = '<img src="/a.png">'
  start('roots', runCheck({ 'index.html': sitePage('', icon), 'about.html': sitePage('', icon) }))
  start('links', runCheck({ 'index.html': sitePage('', '<a href="/about">about</a>'), 'about.html': sitePage('', '<a href="/">home</a>') }))
  start('unlisted', runCheck({ 'index.html': sitePage(), 'x.js': 'a' }, { unlisted: true }))
  start('warned', runCheck({ 'index.html': sitePage('<script type="speculationrules">{}</script>', '<a href="javascript:void(0)">x</a>') }))
  start('unchecked', runCheck({ 'index.html': sitePage('', '<img src="./nothing.png"><img src="wss://live.acme.dev/a.png">') }))
  const gateTags = '<script src="orivon-gate/core.js"></script><script src="orivon-gate/gate.js"></script>'
  start('carrier', runCheck({ 'index.html': sitePage(gateTags), 'orivon-gate/core.js': 'a', 'orivon-gate/gate.js': 'b' }, { config: { site: 'site' } }))
  const made = runBuilt({ 'index.html': '<!doctype html>\n<html>\n<head>\n<title>x</title>\n<script>window.cart = []</script>\n<meta name="cart" content="on">\n<script>window.total = 0</script>\n</head>\n<body></body>\n</html>\n' })
  jobs.push(made.then((one) => { built = one.built; ran['built'] = one.checked }))
  const relativeEntry = runBuilt({ 'index.html': sitePage('<script type="module" src="./assets/app.js"></script>'), 'assets/app.js': 'a' })
  jobs.push(relativeEntry.then((one) => { ran['relativeEntry'] = one.checked }))
  start('integration', runCheck({ 'index.html': sitePage() }, { config: { site: 'site' }, manifest: { integrations: [{ type: 'search', id: 'engine', name: 'Engine', url: 'https://search.acme.dev/?q=%s' }] } }))
  await Promise.all(jobs)
}, 120_000)

afterAll(cleanUp)

const lines = (name: string): string[] => (ran[name] as Ran).out

/** The one line of a run that matches, so a page that shows it shows what the command printed. */
function lineOf (name: string, pattern: RegExp): string {
  const found = lines(name).filter((line) => pattern.test(line))
  expect(found, `${name} ${String(pattern)}`).toHaveLength(1)
  return found[0] as string
}

describe('site-checking.md, the lines it prints', () => {
  it('prints only lines that `check` printed over a small site, each as one line', async () => {
    const printed = new Set(Object.values(ran).flatMap((one) => one.out))
    const shown = fences(await page('site-checking')).flatMap(({ body }) => body.split('\n')).filter((line) => /^(?:problem|warning|hint) /.test(line))
    expect(shown.length).toBeGreaterThanOrEqual(12)
    for (const line of shown) expect(printed.has(line), line).toBe(true)
  })

  it('prints, for each kind of finding of its sections, the line `check` printed for it', async () => {
    const text = await page('site-checking')
    const kinds: [string, RegExp][] = [
      ['clipboard', /^problem \.well-known\/orivon\.json: capabilities\.clipboard is not a key/],
      ['scripts', /^problem index\.html: line 5: this inline script, "window\.cart = \[\]"/],
      ['scripts', /^problem index\.html: line 10: the onclick attribute of <button>/],
      ['scripts', /^problem index\.html: line 6: an inline import map/],
      ['scripts', /^problem index\.html: line 7: this script is loaded from another host/],
      ['servers', /^warning index\.html: line 8: loads from the server img\.acme\.dev:443/],
      ['servers', /^warning index\.html: line 5: a style sheet loads from the server fonts\.acme\.dev:443/],
      ['servers', /^hint app\.js: scripts of this site hold addresses at the start of a string \(api\.acme\.dev\)/],
      ['folder', /^warning about\/index\.html: line 5: this page loads "\.\/assets\/app\.js", which is "about\/assets\/app\.js"/],
      ['visitor', /^hint index\.html: has no visitor page/],
      ['missingRecord', /^problem \.orivon\/build\.json: is missing/],
      ['changed', /^problem \.orivon\/build\.json: the manifest from orivon\.json, package\.json and the plugins .* changed/],
      ['unfinished', /^problem \.orivon\/build\.json: says the last orivon-sdk build/]
    ]
    for (const [name, pattern] of kinds) expect(text, String(pattern)).toContain(lineOf(name, pattern))
  })

  it('names a key at any level, and reads keys, value shapes, and a "*" where a listen or a bind takes ports or in a host', async () => {
    const text = await page('site-checking')
    expect(lineOf('nested', /capabilities\.net\.https\.connectt is not a key/)).toMatch(/^problem /)
    expect(text).toContain('capabilities.net.https.connectt')
    expect(lineOf('values', /^problem /)).toContain('capabilities.fs.quotaBytes is "plenty"')
    expect(lineOf('listen', /^problem \.well-known\/orivon\.json:1: capabilities\.net\.tcp\.listen\.local\[0\] is "\*"/)).toContain('a listen takes a port or a range of ports')
    expect(lines('hosts').filter((line) => /^problem /.test(line))).toEqual([`problem .well-known/orivon.json:1: ${words.hostPublicSuffix('capabilities.net.https.connect[1]', '*.co.uk:443', 'co.uk', '*.example.co.uk:443')}`])
    expect(text).toContain('`check` reads keys, the shape of each value, and a `*` in a listen, a bind or a host ([site-manifest.md](site-manifest.md#other-servers))')
    expect(text).toContain('`manifest.schema.json` of `orivon-contracts` checks keys and types')
  })

  it('shows the summary and the closing line the command ends with, and the policy the pages are served under', async () => {
    const text = await page('site-checking')
    expect(text).toContain(words.siteSummary([], 2, 0))
    expect(text).toContain(words.SITE_CLOSING)
    expect(lines('scripts').slice(-2)).toEqual([words.siteSummary([], 4, 0), words.SITE_CLOSING])
    const policy = loadCompat().at(-1)?.pagePolicy?.scriptSources ?? []
    expect(text).toContain(`script-src ${policy.join(' ')}`)
  })
})

describe('site-checking.md, what each section says', () => {
  it('names, in its first table, the words of the line each section is about', async () => {
    const text = await page('site-checking')
    const table = rows(text)
    const lineWords: [string, string][] = [['is not a key', 'clipboard'], ['will not run in Orivon', 'scripts'], ['loads from the server', 'servers'], ['no such file is there', 'folder'], ['has no visitor page', 'visitor'], ['.orivon/build.json', 'missingRecord']]
    expect(table.map((row) => code(row[1]))).toEqual(lineWords.map(([phrase]) => phrase))
    for (const [phrase, name] of lineWords) expect(lines(name).some((line) => line.includes(phrase)), phrase).toBe(true)
    expect(table.map((row) => /\(#([a-z-]+)\)/.exec(row[0] as string)?.[1])).toEqual(anchorsOf(text).slice(1, 7))
  })

  it('reads the site folder of the project, and says for a page it does not check what it does not read', async () => {
    expect(await page('cli-site')).toContain('(`<out>` for a project with a `build`, else `site`)')
    expect(lines('unchecked').filter((line) => /^(?:problem|warning)/.test(line))).toEqual([])
    expect(serverOf('wss://live.acme.dev/')).toBeUndefined()
    const text = section(await page('site-checking'), 'A file a page loads that the folder lacks')
    expect(text).toContain('Images and fonts are not checked.')
    expect(section(await page('site-checking'), 'A server the manifest does not declare')).toContain('A `wss:` address is not judged either, since `https.connect` opens no WebSocket.')
  })

  it('asks for the visitor page of a site with no integration and no build only', () => {
    expect(lines('visitor').some((line) => line.includes('has no visitor page'))).toBe(true)
    expect(lines('integration').some((line) => line.includes('has no visitor page'))).toBe(false)
  })

  it('has the schema check types', async () => {
    const schema = JSON.parse(await read(MANIFEST_SCHEMA_FILE)) as Schema
    expect(schemaProblems(schema, { orivonApiVersion: 0, id: 'com.acme.shop', name: 'Acme shop', version: '0.1.0', entry: 'index.html', capabilities: { fs: { quotaBytes: 'plenty' } } })).toEqual(['$.capabilities.fs.quotaBytes must be number'])
    expect(await read('packages/contracts/README.md')).toContain('`manifest.schema.json`: a JSON Schema for the manifest')
  })
})

describe('site-checking.md, levels and exit codes', () => {
  it('names the three levels and gives exit 1 to a problem only', async () => {
    const table = rows(await page('site-checking').then((text) => text.slice(text.indexOf('| Level'))))
    expect(table.map((row) => row[0])).toEqual(['`problem`', '`warning`', '`hint`'])
    expect(table.map((row) => row[2])).toEqual(['1', '0', '0'])
    for (const name of ['clipboard', 'scripts', 'missingRecord', 'changed', 'unfinished']) expect(ran[name]?.code, name).toBe(1)
    for (const name of ['servers', 'declared', 'folder', 'visitor', 'noLink', 'other']) expect(ran[name]?.code, name).toBe(0)
  })

  it('stops at a stale build with that one line and no other', () => {
    for (const name of ['missingRecord', 'changed', 'unfinished']) expect(lines(name), name).toHaveLength(1)
  })

  it('has a declared server silence the one finding about it, and the scripts of a site name none once the manifest has a net', () => {
    expect(lines('declared').filter((line) => /api\.acme\.dev|img\.acme\.dev/.test(line))).toEqual([])
    expect(lines('declared').some((line) => line.includes('fonts.acme.dev:443'))).toBe(true)
  })

  it('names in a script the addresses that start a string, and leaves out a mention, a link and what a library writes in its messages', async () => {
    expect(lineOf('servers', /scripts of this site hold addresses/)).toContain('(api.acme.dev)')
    const text = section(await page('site-checking'), 'A server the manifest does not declare')
    for (const left of ['the middle of a string', 'the value of an `href` or `link`', 'https://react.dev/errors/', 'a host the site never fetches from needs nothing']) expect(text, left).toContain(left)
  })

  it('says the addresses from the root once for the whole site, with the first address, its file and its line, as a hint and never a warning', async () => {
    expect(lines('roots').filter((line) => /^(?:warning|hint) /.test(line))).toEqual([lineOf('roots', /^hint about\.html: this site writes its addresses from the root, the first, "\/a\.png", on line 8: /)])
    expect(lines('roots').filter((line) => line.startsWith('warning '))).toEqual([])
    expect(ran['roots']?.code).toBe(0)
    expect(section(await page('site-checking'), 'The other findings')).toContain('A site that writes its addresses from the root is said once for the whole site, with the first address, its file and its line')
  })

  it('counts no link of a page for an address from the root, and says nothing of a project with no build for its entry page', async () => {
    expect(lines('links').filter((line) => /^(?:warning|hint|problem) /.test(line))).toEqual([])
    expect(lines('relativeEntry').filter((line) => /^hint index\.html: the entry page loads/.test(line))).toHaveLength(1)
    expect(lines('roots').some((line) => line.includes('the entry page loads'))).toBe(false)
    const text = section(await page('site-checking'), 'The other findings')
    expect(text).toContain("a page's own links (`<a href=\"/about\">`) are not counted")
    expect(text).toContain('a project with no `build` is not asked')
    expect(text).toContain('A page in a folder is warned of because no release of Orivon answers a folder with its own `index.html` yet, as the Orivon this SDK is synced to does')
    expect(text).toContain('answered with the entry, which then asks for its own files below that address and gets none')
    expect(text).toContain('The hint for an entry page with no file of its own says that `<base href="/">` first in `<head>` makes `build` write its addresses from the root; a `<base href="/">` after the page\'s first code does not reach what stands before it, and the page gets the hint. Both entry hints read the page the manifest\'s `entry` names, `index.html` where it names none.')
    expect(words.reachEntryNothingTells).toContain('<base href="/"> as the first thing in <head> says the site stands at the root of its address, and build then writes them from the root')
    expect(text).toContain('An entry in a folder gets the count from its folder: one folder down, an address of more than two parts.')
    expect(words.reachEntryNothingTellsAt(1)).toContain('an address of more than 2 parts')
    expect(text).toContain('the entry page is left out of that warning, since the root moves to it')
  })

  it('lists the levels of the other findings as the command prints them', async () => {
    const table = rows(section(await page('site-checking'), 'The other findings'))
    const found: Record<string, [string, RegExp][]> = {
      'A page with no `<link rel="orivon-manifest">`': [['noLink', /has no <link rel="orivon-manifest"/]],
      'A site that writes its addresses from the root, or a `<base href="/">`': [['other', /^hint index\.html: this site writes its addresses from the root, the first, "\/a\.png"/], ['roots', /^hint about\.html: this site writes its addresses from the root/]],
      'An entry page of a project with a `build` whose own scripts or style sheets are relative addresses': [['relativeEntry', /^hint index\.html: the entry page loads its own scripts or style sheets by relative addresses, the first, ".\/assets\/app\.js", on line 6/]],
      'An entry page of a project with a `build` that loads no script or style sheet of its own through a tag or an `@import`, so what `build` wrote into it is relative': [['built', /^hint index\.html: the entry page loads no script or style sheet of its own through a tag or an @import, so the addresses build wrote into it/]],
      'A page in a folder, such as `about/index.html`': [['folder', /1 page stands in a folder/]],
      'A file of the folder that `assets` does not list: run `orivon-sdk hash`': [['unlisted', /x\.js is in the site folder but not in assets: run orivon-sdk hash/]],
      'A page that loads the visitor page while a file of its seven is not in the folder: copy it again from `orivon-site`': [['carrier', /^warning index\.html: loads the visitor page, whose seven files are copied together from the gate\/ folder of orivon-site, and orivon-gate\/gate\.css is not in the site folder/]],
      'A project with a `build` whose `gate` names no `address`, so a visitor on an ordinary domain is never offered "Open in Orivon"': [['built', /^hint orivon\.json: gate has no address, so a visitor on an ordinary domain is offered the download and a copy of the address, never Open in Orivon/]],
      'A file written for another host (`netlify.toml`, `CNAME`), a `.gz` or `.br` copy beside its file, source maps over a quarter of the bundle': [['other', /^hint CNAME: /], ['other', /^hint x\.js\.gz: /], ['other', /source maps \(\.map files\)/]],
      '`_redirects`, which Orivon does not read': [['other', /^hint _redirects: _redirects is not read by Orivon/]]
    }
    expect(table.map((row) => row[0])).toEqual(Object.keys(found))
    for (const [what, level] of table) {
      for (const [name, pattern] of found[what as string] ?? []) expect(lineOf(name, pattern).split(' ')[0], `${what}: ${String(pattern)}`).toBe(level)
    }
  })
})

describe('site-checking.md, what `build` fixes by itself', () => {
  const inline = sitePage('<script>window.cart = []</script>', '<button onclick="buy()">Buy</button>')

  it('moves an inline script and an on... attribute into files and has nothing left to say about them', () => {
    const fit = fitPage(inline, 'index.html')
    expect(fit.files.length).toBeGreaterThan(0)
    expect(fit.text).not.toMatch(/window\.cart|onclick/)
    expect(fit.findings.filter((finding) => finding.level !== 'hint')).toEqual([])
  })

  it('adds self to a meta policy that lacks it, and writes the link to the manifest', () => {
    const meta = '<!doctype html>\n<html>\n<head>\n<meta http-equiv="Content-Security-Policy" content="script-src \'sha256-AAAA\'">\n<script>1</script>\n</head>\n<body></body>\n</html>\n'
    const fit = fitPage(meta, 'index.html')
    expect(fit.text).toContain("script-src 'self' 'sha256-AAAA'")
    expect(fit.text).toContain('<link rel="orivon-manifest"')
  })

  it.each([
    ['an inline import map', '<script type="importmap">{"imports":{}}</script>', words.pageImportMap(5)],
    ['a javascript: address', '', words.pageJavascriptAddress(8, 'a', 'href')],
    ['speculation rules', '<script type="speculationrules">{}</script>', words.pageSpeculationRules(5)],
    ['a base that points outside the site', '<base href="https://cdn.acme.dev/app/">', words.pageBaseOutside(5, 'https://cdn.acme.dev/app/')]
  ])('warns of %s and leaves it as written', (_name, head, expected) => {
    const body = head === '' ? '<a href="javascript:void(0)">x</a>' : ''
    const fit = fitPage(sitePage(head, body), 'index.html')
    expect(fit.findings.map((finding) => `${finding.level} ${finding.what}`)).toContain(`warning ${expected}`)
  })

  it('says nothing of a script of another host, which `check` says as a problem', () => {
    const fit = fitPage(sitePage('<script src="https://cdn.acme.dev/lib.js"></script>'), 'index.html')
    expect(fit.findings.map((finding) => finding.what).join('\n')).not.toContain('cdn.acme.dev')
    expect(lines('scripts').some((line) => line.startsWith('problem ') && line.includes('"https://cdn.acme.dev/lib.js"'))).toBe(true)
  })

  it('has `check` say a javascript: address and speculation rules as warnings, and the import map and the remote script as problems', () => {
    expect(lineOf('warned', /javascript: address/)).toMatch(/^warning /)
    expect(lineOf('warned', /speculation rules/)).toMatch(/^warning /)
    expect(lineOf('scripts', /an inline import map/)).toMatch(/^problem /)
    expect(lineOf('scripts', /loaded from another host/)).toMatch(/^problem /)
  })

  it('has `check` find nothing in a page after the fitting, and prints the line the page quotes for it', async () => {
    const fit = fitPage(inline, 'index.html')
    const ranned = await runCheck({ 'index.html': fit.text, ...Object.fromEntries(fit.files.map((file) => [file.path, file.text])) })
    expect(ranned.out.filter((line) => /^(?:problem|warning|hint) /.test(line))).toEqual([])
    expect(words.buildPrepared(1, 2, 0)).toBe('Prepared 1 page: inline scripts moved into 2 files')
    expect(built.out).toContain('Prepared 1 page: inline scripts moved into 2 files')
    expect(built.code).toBe(0)
    expect(lines('built').filter((line) => /^(?:problem|warning) /.test(line))).toEqual([])
    expect(section(await page('site-checking'), 'What `build` fixes by itself')).toContain('(`Prepared 1 page: inline scripts moved into 2 files`)')
  })

  it('hints a moved script that reads document.currentScript for its src or text, keeps it or passes it on, and not one that reads its place in the page', async () => {
    const said = (script: string): string[] => fitPage(sitePage(`<script>${script}</script>`), 'index.html').findings.map((finding) => finding.what)
    for (const script of ['x(document.currentScript.src)', 'x(document.currentScript.text)', 'var s = document.currentScript', 'load(document.currentScript)']) expect(said(script), script).toEqual([words.pageCurrentScript(5)])
    for (const script of ['document.currentScript.parentElement.append(x)', 'x(document.currentScript.dataset.id)', 'document.currentScript.remove()']) expect(said(script), script).toEqual([])
    expect(section(await page('site-checking'), 'What `build` fixes by itself')).toContain('reads `document.currentScript` for what the move changed (its `src` or its text), keeps the element in a variable or passes it on')
  })

  it('ends the sentence of a built folder with the command that fixes it', () => {
    expect(words.pageInlineScript(5, 'x', true)).toContain('run orivon-sdk build again')
    expect(words.pageHandlerAttribute(8, 'button', 'onclick', true)).toContain('run orivon-sdk build again')
  })
})

describe('the links of the two pages', () => {
  it.each(['site-checking', 'site-manifest'])('%s.md links only to headings that exist', async (name) => {
    const text = await page(name)
    const own = anchorsOf(text)
    for (const match of text.matchAll(/\]\((?:([a-z-]+)\.md)?#([a-z0-9_-]+)\)/g)) {
      const anchors = match[1] === undefined ? own : anchorsOf(await page(match[1]))
      expect(anchors, match[0]).toContain(match[2])
    }
  })
})
