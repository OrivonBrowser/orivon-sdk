// `check` and `build` read a page's own files with one reading (`decidingFiles`), so no page loses the files `build` wrote at a route while `check` is quiet,
// and no hint names a file a browser never fetches. The pages are the rows of the table in `bundle/page-head.ts` and the cases a review found beside it
// (`page-form-rows.ts`); the project is one with a `build`, whose manifest names the page as its entry, and `build` is `fitPage` with the visitor page's options.
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import type { FittedPage } from '../src/bundle/page.ts'
import { baseFolder, folderOf } from '../src/bundle/page-head.ts'
import { visitorOptions } from '../src/bundle/visitor.ts'
import type { ProjectSettings } from '../src/project.ts'
import type { Finding } from '../src/findings.ts'
import { reachRules } from '../src/rules/reach.ts'
import { pageReferences } from '../src/rules/reach-refs.ts'
import * as words from '../src/words.ts'
import { ALL_ROWS, pageOf } from './page-form-rows.ts'
import type { Row } from './page-form-rows.ts'
import { CONFIG, REAL, TABLE, memorySite } from './support.ts'

const OPTIONS = visitorOptions({ mode: 'page', address: 'mysite.eth' })
const BUILD: ProjectSettings = { ...CONFIG, build: { command: 'vite build', output: 'dist' } }
/** An address of more than one part a router writes, deeper than any folder a page stands in here. */
const ROUTE = '/inbox/a/b/c/d'
const VISITOR_FILES = { 'orivon-gate/core.js': '', 'orivon-gate/gate.js': '', '.well-known/orivon.json': '{}' }

const pathOf = (row: Row): string => row.path ?? 'index.html'
/** How many folders the file at `path` stands below the root. */
const depthOf = (path: string): number => path.split('/').length - 1
/** The hint for an entry that names no file of its own, said from the entry's folder. */
const isNothing = (finding: Finding): boolean => finding.what === words.reachEntryNothingTellsAt(depthOf(finding.file))
const isEntryHint = (finding: Finding): boolean => isNothing(finding) || finding.what.startsWith('the entry page loads its own scripts')

/** What `build` makes of the row's page, and what `check` says of the folder it makes (the project is the page, its files and the SDK's). */
function built (row: Row, entry: string = pathOf(row), files: Record<string, string> = {}): { fitted: FittedPage, hints: Finding[] } {
  const fitted = fitPage(pageOf(row), pathOf(row), OPTIONS)
  const site = memorySite({ [pathOf(row)]: fitted.text, ...Object.fromEntries(fitted.files.map((file) => [file.path, file.text])), ...VISITOR_FILES, ...files })
  const found = reachRules({ manifest: { orivonApiVersion: 0, id: 'com.example.site', name: 'Site', version: '1.0.0', entry }, site, config: BUILD, target: REAL, entries: TABLE, definedHere: new Set<string>() })
  return { fitted, hints: found.filter(isEntryHint) }
}

/** Where `address`, written at `at` in a page whose first `<base href>` is `base`, leads when the page is answered at `docPath`: an address before the base resolves against the page, one after it against the base. */
function lead (address: string, at: number, base: { at: number, href: string } | undefined, docPath: string): string {
  const doc = new URL(`https://site.example${docPath}`)
  const against = base !== undefined && base.at < at ? new URL(base.href, doc) : doc
  return decodeURIComponent(new URL(address, against).pathname)
}

const firstBase = (text: string): { at: number, href: string } | undefined => {
  const found = /<base\b[^>]*\bhref="([^"]*)"/.exec(text)
  return found === null ? undefined : { at: found.index, href: found[1] as string }
}

/** The addresses of what `build` wrote of its own into the page (the visitor page's tags, the link to the manifest, the moved files), each with where it stands. */
function builtAddresses (text: string): { address: string, at: number }[] {
  const found: { address: string, at: number }[] = []
  for (const tag of text.matchAll(/<(script|link)\b([^>]*)>/g)) {
    const address = /\b(?:src|href)="([^"]*)"/.exec(tag[2] ?? '')?.[1]
    if (address !== undefined && (/orivon-gate\//.test(address) || /orivon-manifest/.test(tag[2] ?? '') || /\.(?:inline|handlers|early)\.[0-9a-f]{12}\.js$/.test(address))) found.push({ address, at: tag.index })
  }
  return found
}

/** The built addresses a request at `ROUTE` does not find: they lead to no file `build` wrote or the SDK holds. */
function lostAtRoute (row: Row, fitted: FittedPage): string[] {
  const files = new Set([...Object.keys(VISITOR_FILES), ...fitted.files.map((file) => file.path)])
  const base = firstBase(fitted.text)
  return builtAddresses(fitted.text).filter(({ address, at }) => !files.has(lead(address, at, base, ROUTE).slice(1))).map(({ address }) => address)
}

/** The address a hint names as the first of the page's own, and the line it says. */
function named (finding: Finding): { address: string, line: number } {
  const found = /the first, "([^"]*)", on line (\d+)/.exec(finding.what)
  return { address: found?.[1] ?? '', line: Number(found?.[2]) }
}

describe('what `check` says of the entry page, for each page the table and the review\'s cases hold', () => {
  it.each(ALL_ROWS)('says $hint for $name', (row) => {
    const { hints } = built(row)
    const said = hints.map((finding) => (isNothing(finding) ? 'nothing' : 'relative'))
    expect(said).toEqual(row.hint === 'none' ? [] : [row.hint])
    expect(hints.map((finding) => finding.file)).toEqual(hints.map(() => pathOf(row)))
    for (const address of row.neverFetched ?? []) for (const finding of hints) expect(finding.what, address).not.toContain(address)
  })

  it.each(ALL_ROWS)('leaves no file of build\'s lost at a route while it says nothing: $name', (row) => {
    const { fitted, hints } = built(row)
    if (lostAtRoute(row, fitted).length > 0) expect(hints, 'build\'s files are lost at a route').toHaveLength(1)
  })

  it.each(ALL_ROWS)('says nothing is lost only where something is: $name', (row) => {
    const { fitted, hints } = built(row)
    if (hints.some(isNothing)) expect(lostAtRoute(row, fitted)).not.toEqual([])
    for (const finding of hints.filter((one) => !isNothing(one))) {
      const { address, line } = named(finding)
      const at = [...fitted.text.matchAll(new RegExp(address.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'))].map((one) => one.index).find((index) => fitted.text.slice(0, index).split('\n').length === line)
      expect(at, `${address} is written on line ${String(line)}`).toBeDefined()
      expect(lead(address, at as number, firstBase(fitted.text), ROUTE), `${address} is lost at a route`).not.toBe(lead(address, at as number, firstBase(fitted.text), `/${pathOf(row)}`))
    }
  })

  it('gives every page of the table and of the review, as the entry of a project with a build, whose form is relative and that has no <base> leading out of its own folder, exactly one of the two hints', () => {
    const wrong: string[] = []
    for (const row of ALL_ROWS) {
      const { fitted, hints } = built(row)
      const base = firstBase(fitted.text)
      const leaving = base !== undefined && baseFolder(base.href, folderOf(pathOf(row))) !== folderOf(pathOf(row))
      if (row.form === 'relative' && !leaving && hints.length !== 1) wrong.push(`${row.name}: ${String(hints.length)} hints`)
    }
    expect(wrong).toEqual([])
    expect(ALL_ROWS.filter((row) => row.form === 'relative').length).toBeGreaterThan(15)
  })
})

describe('the entry page the manifest names', () => {
  const rowAt = (head: string): Row => ({ name: 'entry', head, form: 'relative', hint: 'none' })
  const ONE = rowAt('<script src="./app.js"></script>')

  it('is the page `check` reads, as `preview` serves it: a hint for a relative own file of an entry in a folder, and none for the other page', () => {
    const other = fitPage(pageOf(rowAt('<script src="./other.js"></script>')), 'index.html', OPTIONS).text
    const inFolder = built(ONE, 'app/index.html', {})
    expect(inFolder.hints).toEqual([])
    const row: Row = { ...ONE, path: 'app/index.html' }
    const { hints } = built(row, 'app/index.html', { 'index.html': other, 'app/app.js': '', 'other.js': '' })
    expect(hints.map((finding) => [finding.file, named(finding).address])).toEqual([['app/index.html', './app.js']])
  })

  it('reads index.html when the manifest names no entry, and says nothing when the entry it names is not in the site', () => {
    const row: Row = { ...ONE, path: 'index.html' }
    expect(built(row, 'index.html').hints.map((finding) => finding.file)).toEqual(['index.html'])
    expect(built(row, 'missing.html').hints).toEqual([])
    const noEntry = reachRules({ manifest: { orivonApiVersion: 0, id: 'com.example.site', name: 'Site', version: '1.0.0' }, site: memorySite({ 'index.html': fitPage(pageOf(row), 'index.html', OPTIONS).text, ...VISITOR_FILES }), config: BUILD, target: REAL, entries: TABLE, definedHere: new Set<string>() })
    expect(noEntry.filter(isEntryHint).map((finding) => finding.file)).toEqual(['index.html'])
  })
})

describe('a <base> whose href begins with a character the URL parser drops, which `build` and `check` read as one rule', () => {
  const pageWith = (href: string): string => pageOf({ name: 'base', head: `<script>before()</script><base href="${href}"><script src="./y.js"></script>`, form: 'root', hint: 'none' })
  const hintsFor = (href: string): Finding[] => built({ name: 'base', head: `<script>before()</script><base href="${href}"><script src="./y.js"></script>`, form: 'root', hint: 'none' }).hints

  it.each([
    ['a vertical tab', '\u000b/docs/'],
    ['a control character', '\u0001/'],
    ['several control characters and a space', '\u0001\u001f /'],
    ['a tab', '\t/docs/'],
    ['a line feed', '\n/docs/'],
    ['a form feed', '\f/docs/'],
    ['a carriage return', '\r/docs/'],
    ['a space', ' /docs/']
  ])('is rooted for `build`, which writes every address from the root, and for `check`, which does not say the entry hint: %s then a path', (_name, href) => {
    expect(fitPage(pageWith(href), 'index.html', OPTIONS).text).toContain('<script src="/orivon-gate/core.js">')
    expect(pageReferences(pageWith(href), { path: 'index.html' }).deciding?.map((one) => one.reached)).toEqual([true])
    expect(hintsFor(href)).toEqual([])
  })

  it.each([
    ['a vertical tab then a relative path', '\u000b./docs/'],
    ['a control character then a name', '\u0001docs/']
  ])('is not rooted for either reader, which both say as the page is written: %s', (_name, href) => {
    expect(fitPage(pageWith(href), 'index.html', OPTIONS).text).toContain('<script src="orivon-gate/core.js">')
    expect(pageReferences(pageWith(href), { path: 'index.html' }).deciding?.map((one) => one.reached)).toEqual([false])
    expect(hintsFor(href).map((finding) => named(finding).address)).toEqual(['./y.js'])
  })

  it('reads a scheme with a tab inside it as the parser does, a base that leaves the page, so a relative address after it is not told as lost', () => {
    const href = 'ht\ttps://other.example/'
    expect(fitPage(pageWith(href), 'index.html', OPTIONS).text, '`build` writes nothing under a base that leaves the site').not.toContain('orivon-gate/core.js')
    expect(pageReferences(pageWith(href), { path: 'index.html' }).deciding?.map((one) => one.reached)).toEqual([true])
    expect(hintsFor(href)).toEqual([])
  })
})

describe('the hint for an entry with no file of its own, said from the entry\'s folder', () => {
  const INLINE: Omit<Row, 'path'> = { name: 'inline', head: '<script>go()</script>', form: 'relative', hint: 'nothing' }
  const pathAt = (depth: number): string => `${Array.from({ length: depth }, (_, at) => `d${String(at)}/`).join('')}index.html`

  it.each([0, 1, 2, 3])('gives an example that is lost and a count that finds it one part fewer, for an entry %i folders down', (depth) => {
    const path = pathAt(depth)
    const { fitted, hints } = built({ ...INLINE, path })
    expect(hints.map((finding) => finding.what)).toEqual([words.reachEntryNothingTellsAt(depth)])
    const said = (hints[0] as Finding).what
    const example = /such as (\S+),/.exec(said)?.[1] ?? 'missing'
    const asked = /below that address \((\S+)\)/.exec(said)?.[1] ?? 'missing'
    const tag = /<script src="([^"]*orivon-gate\/core\.js)">/.exec(fitted.text)?.[1] ?? 'missing'
    expect(said).toContain(`an address of more than ${depth === 0 ? 'one part' : `${String(depth + 1)} parts`} with no file`)
    expect(example.split('/').length - 1, 'the example has one part more than the count').toBe(depth + 2)
    expect(lead(tag, 0, undefined, example), 'asked at the example').toBe(asked)
    expect(Object.keys(VISITOR_FILES)).not.toContain(asked.slice(1))
    expect(lead(tag, 0, undefined, example.slice(0, example.lastIndexOf('/'))), 'asked one part fewer').toBe('/orivon-gate/core.js')
  })
})
