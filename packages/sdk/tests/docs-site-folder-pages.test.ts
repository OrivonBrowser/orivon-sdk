// What docs/site-folder-pages.md promises, held to the code it describes. What Orivon answers for the two shapes of a second page
// (`about/index.html` and `about.html`) is asked of the browser's own decision over a real folder walked as `hash` walks it; the
// builds and versions it names are the ones the frameworks page says it built with; and the pages that point at it say what is
// true of what they point at. What was seen in Orivon itself (the status `fetch` reads, a reload in Nuxt, a click and back) is not
// decided by this repository: the page says so, with the version, and this file holds that the page says it as it was measured.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { MARKER } from '../src/bundle/page-handlers.ts'
import { walkSite } from '../src/bundle/walk.ts'
import { loadCompat } from '../src/compat.ts'
import { FRAMEWORKS } from '../src/frameworks.ts'
import { answerRequest, holdSite } from '../src/preview/answer.ts'
import type { Answer, Held } from '../src/preview/answer.ts'
import * as words from '../src/words.ts'
import { anchorsOf, page, read, section } from '../../../scripts/docs-site-support.ts'
import { buttons, finish, held, morph, say, started } from './page-early-support.ts'
import { written } from './page-stand-page.ts'
import type { StandPage } from './page-stand-page.ts'
import type { Stand } from './page-stand.ts'

const PAGE = 'docs/site-folder-pages.md'
const SWAPS = 'A library that swaps or morphs pages'
const PAGE_LINK = '[site-folder-pages.md](site-folder-pages.md)'
const ORIGIN = 'http://127.0.0.1:4781'
/** The headers Chromium sends on a document navigation, as the browser's own test writes them. */
const PAGE_LOAD = { accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'upgrade-insecure-requests': '1' }

const made: string[] = []
afterAll(() => { for (const folder of made.splice(0)) rmSync(folder, { recursive: true, force: true }) })

/** A folder of `names` as `hash` walks it, held as an installed site holds it. */
function hold (names: readonly string[]): Held {
  const root = mkdtempSync(join(tmpdir(), 'orivon-sdk-folder-pages-'))
  made.push(root)
  for (const name of names) {
    mkdirSync(dirname(join(root, name)), { recursive: true })
    writeFileSync(join(root, name), `${name}\n`)
  }
  const walked = walkSite(root)
  expect(walked.problems).toEqual([])
  return holdSite(walked.files, 'index.html')
}

/** A site whose second page is a folder, and one whose second page is a file. */
const FOLDER = hold(['index.html', 'about/index.html', '.well-known/orivon.json'])
const FILE = hold(['index.html', 'about.html', '.well-known/orivon.json'])

/** What Orivon answers: the status and the file or the move or the reason, to a page load or, with `load` false, to a script or a `fetch`. */
function ask (site: Held, path: string, load = true): string {
  const answer: Answer = answerRequest(site, `${ORIGIN}${path}`, new Headers(load ? PAGE_LOAD : {}))
  if (answer.status === 404) return `404 ${answer.reason}`
  return answer.status === 302 ? `302 ${answer.location}` : `200 ${answer.file.relative}`
}

const heading = async (title: string): Promise<string> => section(await page('site-folder-pages'), title)
/** Text as two pages that say the same thing compare it: no code marks, one space between words, no case. */
const plain = (text: string): string => text.replaceAll('`', '').replace(/\s+/g, ' ').toLowerCase()

describe('site-folder-pages.md, which Orivon it holds for', () => {
  it('opens with who it is for, says which Orivon it holds for and that no release answers a folder with its index.html, and links the pages it leans on by an anchor each has', async () => {
    const text = await read(PAGE)
    expect(text.startsWith('# Pages in folders, and a library that swaps pages\n\nFor a developer whose framework writes a second page as `about/index.html` or as `about.html`, and who wants to know what Orivon answers for each address of it and what a library that swaps or morphs pages does to a moved `on...=` handler.\n')).toBe(true)
    expect(text).toContain('[A library that swaps or morphs pages](#a-library-that-swaps-or-morphs-pages) was measured otherwise, as it says.')
    expect(anchorsOf(text)).toContain('a-library-that-swaps-or-morphs-pages')
    expect(text).toContain('Everything here holds for the Orivon this SDK version is synced to ([versioning.md](versioning.md#the-orivon-it-is-synced-to)), which answers a folder of an installed site with its own `index.html`; no release of Orivon does yet.')
    expect(text).toContain('seven builds, one scaffold of each, with a first page and a second, built on Linux with Node 24.22.3 and opened in Orivon on Linux, through `orivon-sdk preview` and as an installed site')
    for (const [target, fragment] of [['versioning', 'the-orivon-it-is-synced-to'], ['site-frameworks', 'opening-under-a-path'], ['site-routing', 'addresses-of-scripts-and-style-sheets']] as const) {
      expect(text).toContain(`(${target}.md#${fragment})`)
      expect(anchorsOf(await page(target)), `${target}#${fragment}`).toContain(fragment)
    }
    expect(text).toContain('[site-routing.md](site-routing.md) is the table of answers; [site-frameworks.md](site-frameworks.md) says how each framework is built.')
  })

  it('says no release answers a folder with its own index.html only while the Orivon this SDK is synced to is no release', () => {
    expect(loadCompat().at(-1)?.orivonVersion, `the synced Orivon is a release: the words that say "no release" of the folder rule (${PAGE} among them) need a rewrite`).toBeNull()
  })

  it('has the sections it promises, in order', async () => {
    const text = await read(PAGE)
    expect([...text.matchAll(/^## (.+)$/gm)].map((match) => match[1])).toEqual(['What a page built as a folder shows', 'A page built as a file', 'What `fetch` reads', "Nuxt's router", SWAPS, 'What was not measured'])
  })
})

describe('site-folder-pages.md, a page built as a folder', () => {
  it('names the five builds that wrote a folder, each version the frameworks page says it built with, and the setting that makes Next.js and SvelteKit write one', async () => {
    const text = await heading('What a page built as a folder shows')
    const frameworks = await page('site-frameworks')
    for (const row of [
      '| No framework, a project that links `about/` and `../` | `about/index.html` |',
      "| Astro 7.4.13, its default `build.format: 'directory'` | `about/index.html` |",
      '| Nuxt 4.7.0, the default `nuxt generate` | `about/index.html`, `200.html`, `404.html` |',
      '| Next.js 16.4.6 with `trailingSlash: true` beside `output: "export"` in `next.config.ts` | `about/index.html`, `404/index.html`, `_not-found/index.html` |',
      "| SvelteKit 3.4.1 with `export const trailingSlash = 'always';` in `src/routes/+layout.ts` | `about/index.html` |"
    ]) expect(text, row).toContain(row)
    for (const version of ['7.4.13', '4.7.0', '16.4.6', '3.4.1']) expect(frameworks, version).toContain(version)
    expect(words.fwAstroRouting).toContain("'directory', the default, writes about/index.html")
    expect(FRAMEWORKS.find((row) => row.id === 'next')?.underPath).toContain('set trailingSlash: false, which withOrivon otherwise sets to true, and Next writes about.html beside _next/')
    expect(words.fwAstroRouting).toContain("build.format: 'file' writes about.html")
  })

  it('has Orivon answer a folder with its own index.html, move its address without the slash to the one with it, keep the query, and answer the file by its own name', () => {
    for (const load of [true, false]) {
      expect(ask(FOLDER, '/about/', load), `/about/ ${String(load)}`).toBe('200 about/index.html')
      expect(ask(FOLDER, '/about/?x=1', load), `/about/?x=1 ${String(load)}`).toBe('200 about/index.html')
      expect(ask(FOLDER, '/about', load), `/about ${String(load)}`).toBe('302 /about/')
      expect(ask(FOLDER, '/about?x=1', load), `/about?x=1 ${String(load)}`).toBe('302 /about/?x=1')
      expect(ask(FOLDER, '/about/index.html', load), `/about/index.html ${String(load)}`).toBe('200 about/index.html')
    }
    expect(ask(FOLDER, '/about.html')).toBe('404 not in the pinned asset set')
    expect(ask(FOLDER, '/about.html', false)).toBe('404 not in the pinned asset set')
  })

  it('says what the five showed at each address, what a link to the folder does, and that `check` warned and every page showed', async () => {
    const text = await heading('What a page built as a folder shows')
    for (const part of [
      'In each of the five Orivon answered as below, in `preview` and in the installed site, to an address typed in the address bar and to a reload there, and the page that showed had its script run and its style applied:',
      '| `/about/`, and `/about/?x=1` | `about/index.html` |',
      '| `/about` | a move to `/about/` (302), and the page ends at `/about/` |',
      '| `/about/index.html` | the same file |',
      '| `/about.html` | 404: no such file was built |',
      "A link to the page, back, and the link again worked in all five: Astro's plain anchors to `/about` and to `/about/` are carried to `/about/`, and the links of Nuxt, Next.js and SvelteKit are their routers', which move the page with no request.",
      'A relative `about/` from the first page already ends in the slash; a plain link to `/about` works at the cost of one move, and a script that fetches it should ask for `/about/` (below).',
      '`check` warns of a page in a folder in each of the five; at this Orivon every one of those pages showed, and what the warning says of a release was not run.'
    ]) expect(text, part).toContain(part)
  })
})

describe('site-folder-pages.md, a page built as a file', () => {
  it('has Orivon answer /about and /about/ with the entry, /about/index.html 404 and /about.html the page, to a page load; and 404 to a script for the first two', () => {
    for (const path of ['/about', '/about/', '/about/?x=1']) expect(ask(FILE, path), path).toBe('200 index.html')
    expect(ask(FILE, '/about/index.html')).toBe('404 not in the pinned asset set')
    expect(ask(FILE, '/about.html')).toBe('200 about.html')
    expect(ask(FILE, '/about', false)).toBe('404 not in the pinned asset set')
    expect(ask(FILE, '/about/', false)).toBe('404 not a valid canonical asset path')
    expect(ask(FILE, '/about.html', false)).toBe('200 about.html')
  })

  it('says which builds write the file, what each address shows, why the entry of SvelteKit shows no script at /about/, and what to link', async () => {
    const text = await heading('A page built as a file')
    for (const part of [
      'Next.js with `trailingSlash: false` and SvelteKit by default write the second page as `about.html`. At this Orivon, in both, typed and reloaded:',
      '| `/about`, `/about/` and `/about/?x=1` | the entry: the first page shows at the address |',
      '| `/about/index.html` | 404 |',
      '| `/about.html` | the page, with its script and style |',
      "A click on the router's link to `/about` shows the page, and back and a second click worked; a reload there shows the first page at `/about`.",
      "A link written with the closing slash shows the first page too, and in SvelteKit's build with no script and no style: its entry names its files by relative addresses (`./_app/...`), which at `/about/` lead into `/about/_app/...` and answer 404, where Next.js's entry names them from the root and shows both.",
      '`check` says nothing of either build (`0 problems, 0 warnings`).',
      "Link `/about.html`, let the router take the click, or build the folder: `trailingSlash: 'always'` for SvelteKit, `trailingSlash: true` for Next.js, which `withOrivon` sets where the config sets none, where a page in a folder is blank once a site is built to open under a path ([Opening under a path](site-frameworks.md#opening-under-a-path))."
    ]) expect(text, part).toContain(part)
    expect(new URL('./_app/start.js', `${ORIGIN}/about/`).pathname).toBe('/about/_app/start.js')
    expect(ask(FILE, '/about/_app/start.js', false)).toBe('404 not in the pinned asset set')
    expect(new URL('./_app/start.js', `${ORIGIN}/about`).pathname).toBe('/_app/start.js')
    expect(FRAMEWORKS.find((row) => row.id === 'sveltekit')?.routing).toContain('its prerendered pages refer to their files by relative addresses')
  })
})

describe('site-folder-pages.md, what `fetch` reads', () => {
  it('has the decision move /about to /about/ for a script and a fetch as for a page load, so a fetch follows the move; the status the page reads is the browser\'s, said as measured', async () => {
    expect(ask(FOLDER, '/about', false)).toBe('302 /about/')
    expect(ask(FOLDER, '/about/', false)).toBe('200 about/index.html')
    expect(ask(FOLDER, '/inbox/42', false)).toBe('404 not in the pinned asset set')
    const text = await heading('What `fetch` reads')
    for (const part of [
      "A page asked for six addresses of an Astro build (a folder) and of a SvelteKit default build (a file), through `preview` and installed. The folder rows read the same body, the second page's, followed from `/about` to `/about/`:",
      '| `/about/` | 200, the page | 200, the page | 404 |',
      '| `/about` and `/about?x=1` | 200, the page | 302, the page | 404 |',
      '| `/about/index.html` | 200 | 200 | 404 |',
      '| `/about.html` | 404 | 404 | 200 |',
      '| `/inbox/42` | 404 | 404 | 404 |',
      'The move was followed in both (the response was marked as redirected, to `/about/` or, with the query kept, to `/about/?x=1`), and the body was the page\'s.',
      'What differs is the status the page reads: `preview` reports 200, the final answer, and an installed site reports 302, since the browser hands a page the redirect\'s status with the final body.',
      '`response.ok` is true for 200 and false for 302, so a branch that tests it is taken only installed (the page\'s `ok` was not read separately).',
      'Ask for a folder with its closing slash, which reads 200 in both, and write a link a script follows by `fetch` the same way.',
      'A file build answers 404 to `fetch(\'/about\')` and to `fetch(\'/about/\')`; the second body reads `Orivon: not a valid canonical asset path`.'
    ]) expect(text, part).toContain(part)
    expect(words.previewWhyFolderMoved).toBe('a folder: the address moves to the one with a closing slash')
  })
})

describe("site-folder-pages.md, Nuxt's router", () => {
  it('says the router rewrites a typed /about/index.html, a reload goes to /about/, and the build with a file still ends on the first page, as the two sentences that point here say', async () => {
    const text = await heading("Nuxt's router")
    for (const part of [
      "Nuxt's router rewrites a typed `/about/index.html` to `/about` and shows the page (in `preview` and installed). A reload at `/about`, there or after a click on Nuxt's link, goes to `/about/` and shows the page.",
      'Built with `NUXT_APP_BASE_URL=./`, `crawlLinks: false` and the route `/about`, which writes `about.html` ([site-frameworks.md](site-frameworks.md#opening-under-a-path)), a reload at `/about` ends on the first page at `/`: Orivon answered the entry and the router put the first page at `/`.'
    ]) expect(text, part).toContain(part)
    expect(ask(FOLDER, '/about')).toBe('302 /about/')
    expect(ask(FILE, '/about')).toBe('200 index.html')
    const nuxt = FRAMEWORKS.find((row) => row.id === 'nuxt')
    expect(nuxt?.routing).toContain("(a reload of /about in orivon-sdk preview, for a second page built as the file about.html) the visitor ends on the first page at /; the default build, which writes about/index.html, ends a reload at /about on the about page at /about/")
    expect(words.fwNuxtRouting).toBe(nuxt?.routing)
    const frameworks = await read('docs/site-frameworks.md')
    expect(frameworks).toContain('a click again worked in `preview` and installed, and a reload at `/about` ended on that page at `/about/` (' + PAGE_LINK + ').')
    expect(frameworks).toContain("(a reload at `/about` of a second page built as the file `about.html`, in `preview` and installed) the visitor ends on the first page at `/`")
  })
})

// The section on a library that swaps or morphs pages says what the early file does with a moved handler, as the CHANGELOG records it for the three engines. Each sentence is held
// as words, since the engines' pages are not run by this repository; where the stand shows a sentence cheaply it is asked too, and where a case of the early file's own tests holds it
// the case is named: `page-early-marker.test.ts` (the table of a morph by event, `a script changes the attributes of an element that stays`; `an event both markers name, with the
// code the same`; the window's rows for the body, `the window's rows, for the document's body`; a file that comes after the morph, `a body morphed before the next page's file has
// loaded` and `a marker changed to one the document holds no rows for`) and `page-early-edges.test.ts` (the change a script makes while it runs, taken when it ends; a function set
// after a change no record names, `a function a script sets after a change no record names`; what an element held, compared by value, `what an element held at a change is compared
// by value`; the same code with the file late, `a marker changed to one whose file comes late`).
describe('site-folder-pages.md, a library that swaps or morphs pages', () => {
  it('says who it is for, and what was opened, in which engines and with what', async () => {
    const text = await heading(SWAPS)
    for (const part of [
      "For a site that goes from page to page with no load, with a library that swaps a body in, one that morphs the page (idiomorph, morphdom, Turbo's morph, htmx's, Alpine's) or an include of another page's markup, and that writes `on...=` attributes.",
      "Each line below was opened in Chromium, Firefox and WebKit, the same in all three unless it says, but for the one of what is not closed that says otherwise; the morphs three rounds each, on pages fitted by `build` whose script changes an element's attributes as a morph does."
    ]) expect(text, part).toContain(part)
  })

  it("says what becomes of the markup of another page put in this one, as the policy page said it: the very same row runs, another page's row nothing, unless its early file was loaded", async () => {
    expect(await heading(SWAPS)).toContain("Markup of another page put in this one (an include, a swap of the body, a morph): its handler runs where this page holds the very same row, and another page's row runs nothing here, unless that page's early file was loaded (a library that merges the next page's head loads it).")
    const { page: stand, letters, markers } = started(`<body><button onclick="${say('A')}">a</button></body>`)
    finish(stand)
    const same = written(`<body><button onclick="${say('A')}">b</button></body>`)
    const other = written(`<body><button onclick="${say('B')}">c</button></body>`)
    expect(same.markers[0]).toBe(markers[0])
    expect(other.markers[0]).not.toBe(markers[0])
    const put = (marker: string | undefined): Stand => {
      let live: Stand | undefined
      stand.script(() => { live = stand.element(marker) })
      return live as Stand
    }
    put(same.markers[0]).dispatch('click')
    put(other.markers[0]).dispatch('click')
    letters.push('/')
    stand.runScript(other.early)
    put(other.markers[0]).dispatch('click')
    letters.push('.')
    expect(letters.join('')).toBe('A/B.')
  })

  it('says what an element a library morphs does for each event, as the three rows of a table, and that the handlers of a built page are one attribute', async () => {
    const text = await heading(SWAPS)
    for (const part of [
      "An element a library morphs stays in the page and takes the next page's attributes; in a built page its handlers are one attribute, `onorivon`. Each event is set as the attributes as written would leave it:",
      '| The event is named by | Its handler becomes |',
      '| The old page only | None, whatever holds it, a function a script set there included |',
      "| The new page only, or both with other code | The new page's code, whatever held the property |",
      '| Both, with the same code | As it is: one that took itself off, or that a script replaced, stays so |'
    ]) expect(text, part).toContain(part)
    expect(words.pageEarlyMoved(1, 'x.js')).toContain('an onorivon attribute in HTML a script puts in the page runs this page')
    const { page: stand, letters, markers } = started(`<body><button onclick="${say('A')}; this.onclick = null" onfocus="${say('F')}" ondblclick="${say('D')}">x</button><template><button onclick="${say('A')}; this.onclick = null" ondblclick="${say('X')}">y</button></template></body>`)
    const live = stand.element(markers[0])
    const next = stand.element(markers[1], { detached: true })
    finish(stand)
    live.dispatch('click')
    stand.script(() => { morph(live, next) })
    for (const type of ['click', 'focus', 'dblclick']) live.dispatch(type)
    letters.push('.')
    expect(letters.join('')).toBe('AX.')
  })

  it('says when the change takes effect, and the stand has an event fired in the morphing script run the new code', async () => {
    expect(await heading(SWAPS)).toContain('The change takes effect before the next event, and at the latest when the script that morphed ends.')
    const { page: stand, letters, markers } = started(buttons(say('A'), say('B')))
    const live = stand.element(markers[0])
    const next = stand.element(markers[1], { detached: true })
    finish(stand)
    stand.script(() => {
      morph(live, next)
      live.dispatch('click')
    })
    letters.push('.')
    expect(letters.join('')).toBe('B.')
  })

  it('says what the next page\'s early file does when it loads after the morph, or never does', async () => {
    const text = await heading(SWAPS)
    for (const part of [
      "The next page's early file may load after the morph (head scripts appended and not awaited).",
      "Until it has, the element keeps none of the old page's handlers and has none of the next page's; then each is set where the property is as it was when the script that morphed ended, and what a script set since stays.",
      "A morph to a page whose early file never loads takes the old handlers off and sets none, where the page as written runs the next page's."
    ]) expect(text, part).toContain(part)
    const { page: stand, letters, markers } = started(`<body><button ondblclick="${say('D')}">x</button></body>`)
    const next = written(`<body><button onclick="${say('B')}">y</button></body>`)
    const live = stand.element(markers[0])
    finish(stand)
    stand.script(() => { held(live).onclick = () => { letters.push('R') } })
    stand.script(() => { live.setAttribute(MARKER, next.markers[0] ?? '') })
    live.dispatch('dblclick')
    live.dispatch('click')
    letters.push('/')
    stand.runScript(next.early)
    live.dispatch('dblclick')
    live.dispatch('click')
    letters.push('.')
    expect(letters.join('')).toBe('R/B.')
  })

  it('says the one thing a script can trip on, and the stand replaces a function the morphing script sets after the morph and leaves one a callback sets when it has ended', async () => {
    expect(await heading(SWAPS)).toContain("A function the script that morphs sets on the element after the morph, for an event the next page's attribute names, is replaced by the attribute's when that script ends, or when the next page's early file loads if that is later. Set it in a callback that runs once that script has ended, and it stays.")
    const reads = (after: 'same' | 'later' | 'callback'): string => {
      const { page: stand, letters, markers } = started(buttons(say('A'), say('B')))
      const live = stand.element(markers[0])
      const next = stand.element(markers[1], { detached: true })
      finish(stand)
      const set = (): void => { held(live).onclick = () => { letters.push('R') } }
      stand.script(() => {
        morph(live, next)
        if (after === 'same') set()
        if (after === 'callback') stand.microtask(set)
      })
      if (after === 'later') stand.script(set)
      live.dispatch('click')
      letters.push('.')
      return letters.join('')
    }
    expect(reads('same')).toBe('B.')
    expect(reads('later')).toBe('R.')
    expect(reads('callback')).toBe('R.')
  })

  it('says a body swapped in sets no handler of the window, as the three engines read it, and a body that is morphed follows the rule of an element, on the window', async () => {
    expect(await heading(SWAPS)).toContain("A `<body>` swapped in sets no handler of the window (`onresize`) in the three engines; its attribute as written sets none in Chromium and WebKit and sets the window's handler in Firefox. A body that is morphed follows the rule of an element, on the window.")
    const body = (code: string): string => `<body onhashchange="${code}"><p>text</p></body>`
    const other = written(body(say('B')))
    const run = (act: (live: Stand, stand: StandPage, marker: string | undefined) => void): string => {
      const { page: stand, letters, markers } = started(body(say('A')))
      stand.runScript(other.early)
      const live = stand.element(markers[0], { body: true })
      finish(stand)
      stand.script(() => { act(live, stand, other.markers[0]) })
      stand.window.dispatch('hashchange')
      letters.push('.')
      return letters.join('')
    }
    expect(run((_live, stand, marker) => { stand.element(marker, { body: true }) })).toBe('A.')
    expect(run((live, _stand, marker) => { live.setAttribute(MARKER, marker ?? '') })).toBe('B.')
  })

  it('says what is not closed, each as the record of the change says it, and marks as opened in no browser only the one the three engines were not asked', async () => {
    const text = await heading(SWAPS)
    for (const part of [
      "Not closed: a handler the file added as a listener, as it does when the element's property of that name is a form's control, comes behind the page's own listeners after a change;",
      "`document.open()`, a write and `close()` in one script lose the window's rows of the body that was written;",
      'an `onorivon` attribute removed from an element in a subtree that was out of the page is not met until an event passes the element, whose handler is then taken off in time for that event (shown by the SDK\'s tests, opened in no browser);',
      "Firefox keeps a function a script set on the window when the body's attribute is removed, and the file takes it off as Chromium and WebKit do;",
      'what an element held at a change to a marker whose file has not loaded is compared by value, so a function a script set and took off, or took off and set again (the same function), before the file comes reads as untouched and the next page\'s code is set;',
      "and when the next page's file comes after the change, an event both pages name with the same code is set again where the page as written leaves it alone, so a handler that took itself off (`onclick = null`) comes back and a function a script had set before the morph is replaced.",
      'A function a script sets on an element after a library changed its attributes while the element was out of the page or in a shadow tree is replaced by the next page\'s code, or taken off where that page does not name the event, when the element is put back or an event passes it: set it once the element is back in the page, or with `addEventListener`.'
    ]) expect(text, part).toContain(part)
    expect(text.match(/opened in no browser/g), 'one sentence is marked').toHaveLength(1)
  })

  it('has the stand read what the paragraph tells a developer to do after a change made out of the page: a function set once the element is back stays, and so does a listener added while it was out', () => {
    const reads = (set: 'before' | 'after' | 'listener'): string => {
      const { page: stand, letters, markers } = started(`<body><div><button onclick="${say('A')}" ondblclick="${say('D')}">a</button></div><template><button onclick="${say('B')}">b</button></template></body>`)
      const box = stand.element()
      const live = box.append(stand.element(markers[0]))
      finish(stand)
      stand.script(() => { stand.remove(live) })
      stand.script(() => { live.setAttribute(MARKER, markers[1] ?? '') })
      if (set === 'before') stand.script(() => { held(live).onclick = () => { letters.push('R') } })
      if (set === 'listener') stand.script(() => { live.addEventListener('click', () => { letters.push('L') }) })
      stand.script(() => { box.append(live) })
      if (set === 'after') stand.script(() => { held(live).onclick = () => { letters.push('R') } })
      live.dispatch('click')
      live.dispatch('dblclick')
      letters.push('.')
      return letters.join('')
    }
    expect(reads('before')).toBe('B.')
    expect(reads('after')).toBe('R.')
    expect(reads('listener')).toBe('BL.')
  })
})

describe('site-folder-pages.md, what was not measured', () => {
  it('lists what the measurement did not reach, and says nothing it did not show', async () => {
    const text = await heading('What was not measured')
    for (const part of [
      "- A library itself, and Orivon, for [a library that swaps or morphs pages](#a-library-that-swaps-or-morphs-pages): its pages were opened in Chromium, Firefox and WebKit, and change an element's attributes with a script, as a morph does.",
      '- A release of Orivon: none answers a folder with its own `index.html`. Only the Orivon this SDK is synced to was run.',
      '- Windows and macOS: every browser run was on Linux.',
      '- Nuxt with `ssr: false`, and with `router.options.hashMode: true`.',
      "- Astro with `build.format: 'file'`, which writes `about.html`.",
      '- A page in a folder built with a path setting (`assetPrefix`, `NUXT_APP_BASE_URL`): [site-routing.md](site-routing.md#addresses-of-scripts-and-style-sheets) says what it costs.',
      '- A route whose last part has a dot, in a build with a folder page.',
      '- Opening the site by `ipfs://` or a name.',
      "- A typed `/about?x=1`: the move that keeps the query was seen by `fetch('/about?x=1')` only.",
      '- Another version of a framework, another scaffold, and a framework not named above.'
    ]) expect(text, part).toContain(part)
  })
})

describe('the pages that point at site-folder-pages.md', () => {
  it('has site-routing.md point at it from the line that says what a framework writes, and keep the sentence the Astro row is held to', async () => {
    const text = await read('docs/site-routing.md')
    expect(text).toContain(`- **What a framework writes,** \`about.html\` or \`about/index.html\` by its settings, is in ${PAGE_LINK}, with what Orivon answers for each. The next section says why that matters.`)
    expect(text).toContain("give Astro `build.format: 'file'`")
  })

  it('has site-frameworks.md point at it from the sentence of the Nuxt section that says where a reload at /about ends', async () => {
    expect(section(await read('docs/site-frameworks.md'), 'Nuxt')).toContain(`a reload at \`/about\` ended on that page at \`/about/\` (${PAGE_LINK})`)
  })

  it('has the traps row of a history router say where the entry answers and where a folder does, and point at the two pages for the rest', async () => {
    const traps = plain(await read('skills/orivon-web3site/traps-addresses.md'))
    for (const part of [
      'a history router (/about)',
      'reload and a followed link work: orivon answers the entry for an address that names no file or built folder, and your own fetch of it answers 404, as does a route whose last part has a dot (/people/jane.doe)',
      'see docs/site-routing.md and docs/site-folder-pages.md'
    ]) expect(traps, part).toContain(part)
  })

  it('has the skill list the page among the long form, and the README list it', async () => {
    expect(await read('skills/orivon-web3site/SKILL.md')).toContain('`docs/site-repeatable-builds.md`, `docs/site-folder-pages.md`,')
    const readme = await read('README.md')
    expect(readme).toContain('| | [Pages and routes of a site](docs/site-routing.md), [in folders](docs/site-folder-pages.md) | Know which file Orivon answers for an address of an installed site |')
  })
})
