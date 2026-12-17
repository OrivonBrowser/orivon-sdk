// What docs/site-routing.md promises, held to the code it describes. The table of what an installed site answers is made
// here by asking the browser's own decision (the synced path.ts, through the functions `preview` uses) over a real folder
// walked as `hash` walks it, and the page must hold exactly that text between its two markers: when a sync moves the
// decision, this test fails and prints the table to paste, and no sentence of the page has to change. The per-framework
// table and the measured sentences are held to the rows `init` prints.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { isBundled, walkSite } from '../src/bundle/walk.ts'
import { loadCompat } from '../src/compat.ts'
import { FRAMEWORKS } from '../src/frameworks.ts'
import { answerRequest, holdSite, nearerFile } from '../src/preview/answer.ts'
import type { Answer, Held } from '../src/preview/answer.ts'
import * as words from '../src/words.ts'

/** The root of this repository, from this file's place. */
const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url))
const PAGE = 'docs/site-routing.md'
const BEGIN = '<!-- routing-table:begin -->'
const END = '<!-- routing-table:end -->'
const ORIGIN = 'http://127.0.0.1:4781'

/** The headers Chromium sends on a document navigation, as the browser's own test writes them. */
const PAGE_LOAD = { accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'upgrade-insecure-requests': '1' }

/** What the folder holds: a page at the root, a page that is a file, a page in a folder, a script, a name that needs an escape, the manifest and its ddoc, and two names no bundle holds. */
const FILES = ['index.html', 'contact.html', 'about/index.html', 'assets/app.js', 'docs/a b.css', '.well-known/orivon.json', '.well-known/orivon-ddoc.json', '.env', '.git/config']
/** The files of the second folder, whose entry is in a folder. */
const NESTED = ['app/index.html', '.well-known/orivon.json']

const made: string[] = []
afterAll(() => { for (const folder of made.splice(0)) rmSync(folder, { recursive: true, force: true }) })

/** A folder of `names` as `hash` walks it, held as an installed site holds it, with `entry` as its entry. */
function hold (names: readonly string[], entry: string): Held {
  const root = mkdtempSync(join(tmpdir(), 'orivon-sdk-routing-'))
  made.push(root)
  for (const name of names) {
    mkdirSync(dirname(join(root, name)), { recursive: true })
    writeFileSync(join(root, name), `${name}\n`)
  }
  const walked = walkSite(root)
  expect(walked.problems).toEqual([])
  return holdSite(walked.files, entry)
}

const MAIN = hold(FILES, 'index.html')
const IN_FOLDER = hold(NESTED, 'app/index.html')
const ask = (site: Held, path: string, headers: Record<string, string> = {}): Answer => answerRequest(site, `${ORIGIN}${path}`, new Headers(headers))

interface Row {
  kind: string
  path: string
  site?: Held
}

const ROWS: readonly Row[] = [
  { kind: 'The root', path: '/' },
  { kind: 'The root, when the entry is `app/index.html`', path: '/', site: IN_FOLDER },
  { kind: 'A hash route', path: '/#/about' },
  { kind: 'A file the site holds', path: '/assets/app.js' },
  { kind: 'A page that is a file in a folder', path: '/about/index.html' },
  { kind: 'A file whose name needs an escape', path: '/docs/a%20b.css' },
  { kind: 'The manifest', path: '/.well-known/orivon.json' },
  { kind: 'A route no file names', path: '/inbox/42' },
  { kind: 'A route with a dot in its query', path: '/people?name=jane.doe' },
  { kind: 'A route whose last part has a dot', path: '/people/jane.doe' },
  { kind: 'A page file, without its extension', path: '/contact' },
  { kind: 'A folder with an `index.html`', path: '/about/' },
  { kind: 'That folder, without its slash', path: '/about' },
  { kind: 'A folder with no `index.html`', path: '/docs/' },
  { kind: 'A file the site does not hold', path: '/missing.js' },
  { kind: 'A name the bundle leaves out', path: '/.env' }
]

/** The row of the table for an address, the root of the site whose entry is in the root folder when the address is `/`. */
const row = (path: string): Row => ROWS.find((one) => one.path === path && one.site === undefined) as Row

/** An answer as the table words it: the status, and the file when it is not the one the address names. */
function said (answer: Answer, path: string, entry: string): string {
  if (answer.status === 404) return '404'
  if (answer.status === 302) return `302 to \`${answer.location}\``
  if (answer.file.canonical === new URL(`${ORIGIN}${path}`).pathname) return '200, that file'
  return answer.file.relative === entry ? '200, the entry' : `200, \`${answer.file.relative}\``
}

/** The two answers of a row: to a page load, and to anything else. */
function answers (row: Row): [string, string] {
  const site = row.site ?? MAIN
  const entry = site === MAIN ? 'index.html' : 'app/index.html'
  return [said(ask(site, row.path, PAGE_LOAD), row.path, entry), said(ask(site, row.path), row.path, entry)]
}

/** The text between the markers of the page: what the decision answers now, under the words of the Orivon it was synced from. */
function generated (): string {
  const newest = loadCompat().at(-1)
  const orivon = newest === undefined ? words.doctorSyncedNone : words.doctorSyncedAt(newest.commit, newest.orivonVersion)
  const quoted = (names: readonly string[]): string => {
    const each = names.map((name) => `\`${name}\``)
    return each.length < 2 ? each.join('') : `${each.slice(0, -1).join(', ')} and ${each.at(-1) as string}`
  }
  const bundled = FILES.filter((name) => isBundled(name) && name !== '.well-known/orivon-ddoc.json')
  return [
    `Answers of ${orivon}, asked of a bundle of ${quoted(bundled)}. The folder also holds ${quoted(FILES.filter((name) => !isBundled(name)))}, which a bundle leaves out.`,
    '',
    '| A request for | Address | A page load gets | A script, a style sheet or `fetch()` gets |',
    '|---|---|---|---|',
    ...ROWS.map((row) => `| ${row.kind} | \`${row.path}\` | ${answers(row).join(' | ')} |`)
  ].join('\n')
}

const read = (path: string): Promise<string> => readFile(join(REPO_ROOT, path), 'utf8')
const page = (): Promise<string> => read(PAGE)

describe('site-routing.md, the table', () => {
  it('holds between its markers exactly what the synced decision answers for each kind of address, asked of a real folder', async () => {
    const text = await page()
    const from = text.indexOf(BEGIN)
    const to = text.indexOf(END)
    expect(from, 'the begin marker').toBeGreaterThan(-1)
    expect(to, 'the end marker').toBeGreaterThan(from)
    const held = text.slice(from + BEGIN.length, to).trim()
    expect(held, `replace what stands between the markers of ${PAGE} with:\n\n${generated()}\n`).toBe(generated())
  })

  it('has a page load answered for the root and a route, and a script answered 404 for the route', () => {
    expect(answers(row('/'))).toEqual(['200, the entry', '200, the entry'])
    expect(answers(row('/inbox/42'))).toEqual(['200, the entry', '404'])
    expect(answers(row('/contact'))).toEqual(['200, the entry', '404'])
  })

  it('answers a route with a dot in its last part 404 to a page load, and the same value in the query as a route', () => {
    expect(answers(row('/people/jane.doe'))).toEqual(['404', '404'])
    expect(answers(row('/people?name=jane.doe'))).toEqual(['200, the entry', '404'])
  })

  it('answers a file by its own name with that file, to a page load and to a script, with a query or an escape in it', () => {
    for (const path of ['/assets/app.js', '/assets/app.js?v=3', '/about/index.html', '/docs/a%20b.css', '/.well-known/orivon.json']) expect(answers({ kind: path, path }), path).toEqual(['200, that file', '200, that file'])
  })

  it('answers the address of a hash route as the root, since a browser never sends what follows the #', () => {
    expect(answers(row('/#/about'))).toEqual(answers(row('/')))
  })

  it('answers the root of a site whose entry is in a folder with a move to the entry, to a page load and to a script', () => {
    expect(answers(ROWS[1] as Row)).toEqual(['302 to `/app/index.html`', '302 to `/app/index.html`'])
  })

  it('answers a folder with its own index.html to a page load and to anything else, sends its address without the slash there with the query kept, and treats a folder with no index.html as a route', () => {
    expect(answers(row('/about/'))).toEqual(['200, `about/index.html`', '200, `about/index.html`'])
    expect(answers(row('/about'))).toEqual(['302 to `/about/`', '302 to `/about/`'])
    expect(answers({ kind: 'a folder, without its slash, with a query', path: '/about?tab=2' })).toEqual(['302 to `/about/?tab=2`', '302 to `/about/?tab=2`'])
    expect(answers(row('/docs/'))).toEqual(['200, the entry', '404'])
  })

  it('says no release of Orivon answers a folder with its own index.html only while the Orivon this SDK is synced to is no release', () => {
    expect(loadCompat().at(-1)?.orivonVersion, 'the synced Orivon is a release: the words that say "no release" of the folder rule (MULTI_PAGE, fwPlainRouting, docs/site-routing.md, site-folder-pages.md, cli-site.md, site-checking.md, traps-addresses.md) need a rewrite').toBeNull()
  })

  it('answers a name the bundle leaves out, and a file the site does not hold, 404 to both', () => {
    expect(answers(row('/missing.js'))).toEqual(['404', '404'])
    expect(answers(row('/.env'))).toEqual(['404', '404'])
    expect(ask(MAIN, '/.well-known/orivon-ddoc.json', PAGE_LOAD).status).toBe(404)
    expect(ask(MAIN, '/.git/config')).toMatchObject({ status: 404 })
    expect(ask(MAIN, '/.git/config', PAGE_LOAD)).toMatchObject({ status: 200, file: { relative: 'index.html' } })
  })

  it('answers a page file without its extension with the entry, never with the page file', () => {
    expect(ask(MAIN, '/contact', PAGE_LOAD)).toMatchObject({ status: 200, file: { relative: 'index.html' } })
    expect(ask(MAIN, '/contact.html', PAGE_LOAD)).toMatchObject({ status: 200, file: { relative: 'contact.html' } })
  })
})

describe('site-routing.md, the page load', () => {
  it('is Sec-Fetch-Mode: navigate, or, where that header is missing, Upgrade-Insecure-Requests: 1 with an Accept that names text/html', () => {
    expect(ask(MAIN, '/inbox/42', { 'sec-fetch-mode': 'navigate' }).status).toBe(200)
    expect(ask(MAIN, '/inbox/42', { 'upgrade-insecure-requests': '1', accept: 'text/html' }).status).toBe(200)
    expect(ask(MAIN, '/inbox/42', { 'sec-fetch-mode': 'cors', 'upgrade-insecure-requests': '1', accept: 'text/html' }).status).toBe(404)
    expect(ask(MAIN, '/inbox/42', { accept: 'text/html' }).status).toBe(404)
  })

  it('is spelled so in the page, with the curl header that asks as one', async () => {
    const text = await page()
    expect(text).toContain('`Sec-Fetch-Mode: navigate`')
    expect(text).toContain('`Upgrade-Insecure-Requests: 1` with an `Accept` that names `text/html`')
    expect(text).toContain("curl -H 'Sec-Fetch-Mode: navigate' http://127.0.0.1:4781/inbox/42")
  })
})

describe('site-routing.md, what preview prints and which Orivon the table is', () => {
  it('shows the line preview prints for a route, and for a file the folder lacks, as its words write them', async () => {
    const text = await page()
    for (const line of [words.previewRequest('GET', '/inbox/42', 200, 'index.html', words.previewWhyRoute), words.previewRequest('GET', '/missing.js', 404)]) expect(text, line).toContain(line)
  })

  it('says `preview` names, once, the file a page asked for below a route that the site holds nearer the root, and `build` writes its own addresses to match each page', async () => {
    const text = await page()
    for (const part of ['`preview` says once, when it answers 404 for a file the site holds nearer the root, that a page asked for its relative files below that address', '`build` writes its addresses in the form of the page\'s own files ([below](#addresses-of-scripts-and-style-sheets))']) expect(text, part).toContain(part)
    expect(nearerFile(MAIN, '/inbox/assets/app.js', new Headers())).toBe('assets/app.js')
    expect(nearerFile(MAIN, '/inbox/42/docs/a%20b.css?v=1', new Headers())).toBe('docs/a b.css')
    expect(nearerFile(MAIN, '/inbox/missing.js', new Headers())).toBeUndefined()
    expect(nearerFile(MAIN, '/inbox/assets/app.js', new Headers(PAGE_LOAD))).toBeUndefined()
  })

  it('says `dev` passes every address but the manifest through to the dev server, as the page of the commands says', async () => {
    expect(await read('docs/site-dev.md')).toContain('passes the rest through')
    expect(await read('docs/site-dev.md')).toContain('answers `/.well-known/orivon.json` with the manifest composed from `orivon.json`')
    expect(await page()).toContain('`orivon-sdk dev` passes every address but the manifest through to your dev server, which answers routes as your framework does, so only `preview` answers as the table does')
  })

  it('names the three places the Orivon is read from, and says the table follows the sync', async () => {
    const text = await page()
    expect(text).toContain('`orivon-sdk --version`')
    expect(text).toContain('`orivon-sdk doctor`')
    expect(text).toContain('the first line `preview` prints')
    expect(text).toContain('so the table is written again when the SDK is synced to another Orivon')
  })
})

describe('site-routing.md, addresses from the root and relative addresses', () => {
  it('asks for a file from the root of the site at every depth, and for a relative one beside the route, which the site answers 404 at two parts', async () => {
    const asked = (route: string, address: string): string => new URL(address, `${ORIGIN}${route}`).pathname
    expect(asked('/inbox/42', '/assets/app.js')).toBe('/assets/app.js')
    expect(asked('/about', './assets/app.js')).toBe('/assets/app.js')
    expect(asked('/inbox/42', './assets/app.js')).toBe('/inbox/assets/app.js')
    expect(ask(MAIN, '/assets/app.js').status).toBe(200)
    expect(ask(MAIN, '/inbox/assets/app.js').status).toBe(404)
    expect(ask(MAIN, '/inbox/42', PAGE_LOAD)).toMatchObject({ status: 200, file: { relative: 'index.html' } })
    const text = await page()
    for (const part of ['(`/assets/app.js`, what Vite, Next.js, Nuxt and Astro write with no setting)', 'Seen with a Vite project and React Router, routes `/`, `/about` and `/inbox/42`, typed, reloaded and by a click, in `preview` and installed.', 'With relative addresses (`./assets/app.js`) only a route of one part works', 'A route of two parts was not run with another framework\'s build, nor through `dev`.', 'At `/inbox/42` the address `./assets/app.js` is read as `/inbox/assets/app.js`, a file the site lacks and answered 404 to a script']) expect(text, part).toContain(part)
  })

  it('says what the browser is not sent, and that a gateway path leaves the site for an address from the root and showed no route of a history router with either kind', async () => {
    expect(words.fwViteRouting).toContain('hash routing (/#/inbox/42) keeps its route after the #, which no server is sent, so it needs no rule anywhere')
    expect(words.fwViteRouting).toContain("under a gateway's /ipfs/<cid>/ no history router showed a route with either kind of address")
    const text = await page()
    expect(text).toContain('what follows the `#` never reaches a server, so the root is answered and your router reads it, with either kind of address')
    expect(text).toContain('a history router showed no route with either kind of address (seen with Kubo 0.43.2, Vite and React Router: the router has none for `/ipfs/<cid>/`). A hash router under a path was not run.')
    expect(text).toContain('an address from the root leaves the site: the file is not found and the page stays blank')
    expect(text).toContain("The addresses `build` adds to a page ([which](visitor-page.md#what-build-writes)) follow the scripts the page runs, else its style sheets. A page with no file of its own gets them relative, lost at `/inbox/42`: `check` hints at it, and `<base href=\"/\">` first in `<head>`, which says the site stands at the root of its address, makes `build` write them from the root.")
    expect(new URL('/assets/app.js', `${ORIGIN}/ipfs/bafy/`).pathname).toBe('/assets/app.js')
  })

  it('says `check` hints at a relative entry for a project with a `build`, and links the pages that hold the costs and the deep link', async () => {
    const text = await page()
    expect(text).toContain('`check` hints at it for a project with a `build` ([site-checking.md](site-checking.md#the-other-findings))')
    expect(words.reachEntryRelative('./assets/app.js', 6)).toContain('(section Addresses of scripts and style sheets of docs/site-routing.md of the SDK)')
    expect(text).toContain('[site-frameworks.md](site-frameworks.md#opening-under-a-path) says what each costs')
    expect(text).toContain('[site-publishing.md](site-publishing.md#deep-links-in-another-browser)')
  })

  /** Per framework row: how the page names the setting, and the words of the row the page's cell must be made of. */
  const SETTINGS: Record<string, { shown: string, fragments: readonly string[] }> = {
    next: { shown: "`assetPrefix: '.'` in `next.config.*`, for the production build only", fragments: ["assetPrefix: '.'", 'for the production build only'] },
    nuxt: { shown: 'none that opens it under a path: `NUXT_APP_BASE_URL=./` in the environment of the build writes relative addresses and the site works at the root of an origin only', fragments: ['NUXT_APP_BASE_URL=./', 'root of an origin'] },
    sveltekit: { shown: '`paths.relative` left at its default, `true`', fragments: ['paths.relative'] },
    astro: { shown: "`build: { assetsPrefix: '.' }` in `astro.config.*`", fragments: ["assetsPrefix: '.'", 'astro.config.*'] },
    'react-router': { shown: "`base: './'` in `vite.config.ts`", fragments: ["base: './'", 'vite.config.ts'] },
    gatsby: { shown: 'none: Gatsby documents `pathPrefix` for a sub-path only', fragments: ['pathPrefix'] },
    angular: { shown: '`<base href="./">` in `src/index.html`', fragments: ['<base href="./">', 'src/index.html'] },
    cra: { shown: '`"homepage": "."` in `package.json`', fragments: ['"homepage": "."', 'package.json'] },
    parcel: { shown: '`--public-url ./` passed in the build command', fragments: ['--public-url ./', 'in the build command'] },
    vite: { shown: "`base: './'` in `vite.config.*`", fragments: ["base: './'", 'vite.config.*'] },
    plain: { shown: 'every address written without a leading slash', fragments: ['without a leading slash'] }
  }

  it('has one row for each framework `init` knows, in the order `init` has them, each cell made of the words of the part of its row about opening under a path', async () => {
    const text = await page()
    expect(Object.keys(SETTINGS)).toEqual(FRAMEWORKS.map((row) => row.id))
    let from = 0
    for (const row of FRAMEWORKS) {
      const setting = SETTINGS[row.id] as { shown: string, fragments: readonly string[] }
      const line = `| ${row.name} | ${setting.shown}${row.confirmed ? '' : ' (not confirmed)'} |`
      const at = text.indexOf(line, from)
      expect(at, line).toBeGreaterThanOrEqual(from)
      from = at
      for (const fragment of setting.fragments) {
        expect(setting.shown, row.id).toContain(fragment)
        expect(row.underPath, row.id).toContain(fragment)
      }
    }
    expect(text).toContain('| Framework | Setting that makes asset addresses relative |')
  })

  it('names the rows `init` does not confirm', async () => {
    const names = FRAMEWORKS.filter((row) => !row.confirmed).map((row) => row.name).join(' and ')
    expect(names).toBe('Gatsby and Angular')
    expect(await page()).toContain(`The rows of ${names} are not confirmed against the framework's current documentation`)
  })

  /** A framework row, the part of it that says a thing, and the sentence of the page that says it. */
  const MEASURED: readonly (readonly [id: string, part: 'underPath' | 'routing', said: string, sentence: string])[] = [
    ['next', 'underPath', "with no assetPrefix every _next address is root-absolute, and the site works at the root of an origin (a name) and not under a path (a gateway's /ipfs/<cid>/)", 'Next.js with no `assetPrefix`'],
    ['astro', 'underPath', "with no setting the site works at the root of an origin (a name) and not under a path (a gateway's /ipfs/<cid>/)", 'Astro with no setting'],
    ['nuxt', 'underPath', 'makes the site work at the root of an origin (a name) and does not open it under a path', 'Nuxt works at the root of an origin only'],
    ['nuxt', 'underPath', 'so a later chunk and a reload answer 404', 'Nuxt works at the root of an origin only'],
    ['next', 'underPath', 'a page at the root of the site, or one that is a file beside _next/ (about.html), finds its files', 'a page that is a file beside the asset folder (`about.html` beside `_next/`)'],
    ['next', 'underPath', 'a page in a folder (about/index.html, which trailingSlash: true writes) is blank', 'A page in a folder is blank'],
    ['next', 'underPath', 'set trailingSlash: false, which withOrivon otherwise sets to true, and Next writes about.html beside _next/', 'set `trailingSlash: false` in Next.js (`withOrivon` sets `true` where the config sets none)'],
    ['astro', 'underPath', 'and a page in a folder (about/index.html) is blank', 'A page in a folder is blank'],
    ['astro', 'underPath', "about.html, which build.format: 'file' writes where the default, 'directory', writes about/index.html", "give Astro `build.format: 'file'`"],
    ['next', 'underPath', 'addresses of public/ files written in components (/next.svg) and the icon stay root-absolute', '`public/` file named in a component'],
    ['astro', 'underPath', 'addresses a page writes itself (/favicon.svg) stay root-absolute', '`public/` file named in a component']
  ]

  it.each(MEASURED)('says of %s what its %s clause says: %s', async (id, part, fragment, sentence) => {
    const row = FRAMEWORKS.find((one) => one.id === id)
    expect(row?.[part]).toContain(fragment)
    expect(await page()).toContain(sentence)
  })

  it('asks the browser for a script a page in a folder names relatively, and finds the site holds no such file', () => {
    const asked = new URL('./_astro/page.js', `${ORIGIN}/about/`).pathname
    expect(asked).toBe('/about/_astro/page.js')
    expect(ask(MAIN, asked).status).toBe(404)
    expect(new URL('./_astro/page.js', `${ORIGIN}/contact.html`).pathname).toBe('/_astro/page.js')
  })
})
