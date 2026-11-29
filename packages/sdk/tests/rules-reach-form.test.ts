// `check` and `build` read a page's own files with one reading (`decidingFiles`), so no page loses the files `build` wrote at a route while `check` is quiet,
// and no hint names a file a browser never fetches. The pages are the rows of the table in `bundle/page-head.ts` and the cases a review found beside it
// (`page-form-rows.ts`); the project is one with a `build`, whose manifest names the page as its entry, and `build` is `fitPage` with the visitor page's options.
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import type { FittedPage } from '../src/bundle/page.ts'
import { baseFolder, folderOf } from '../src/bundle/page-head.ts'
import { visitorOptions } from '../src/bundle/visitor.ts'
import type { Config } from '../src/config.ts'
import type { Finding } from '../src/findings.ts'
import { reachRules } from '../src/rules/reach.ts'
import * as words from '../src/words.ts'
import { ALL_ROWS, pageOf } from './page-form-rows.ts'
import type { Row } from './page-form-rows.ts'
import { CONFIG, REAL, TABLE, memorySite } from './support.ts'

const OPTIONS = visitorOptions({ mode: 'page', address: 'mysite.eth' })
const BUILD: Config = { ...CONFIG, build: { command: 'vite build', output: 'dist' } }
/** An address of more than one part a router writes, deeper than any folder a page stands in here. */
const ROUTE = '/inbox/a/b/c/d'
const VISITOR_FILES = { 'orivon-gate/core.js': '', 'orivon-gate/gate.js': '', '.well-known/orivon.json': '{}' }

const pathOf = (row: Row): string => row.path ?? 'index.html'
const isEntryHint = (finding: Finding): boolean => finding.what === words.reachEntryNothingTells || finding.what.startsWith('the entry page loads its own scripts')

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
    if (address !== undefined && (/orivon-gate\//.test(address) || /orivon-manifest/.test(tag[2] ?? '') || /\.(?:inline|handlers|recorder)\.[0-9a-f]{12}\.js$/.test(address))) found.push({ address, at: tag.index })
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
    const said = hints.map((finding) => (finding.what === words.reachEntryNothingTells ? 'nothing' : 'relative'))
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
    if (hints.some((finding) => finding.what === words.reachEntryNothingTells)) expect(lostAtRoute(row, fitted)).not.toEqual([])
    for (const finding of hints.filter((one) => one.what !== words.reachEntryNothingTells)) {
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
