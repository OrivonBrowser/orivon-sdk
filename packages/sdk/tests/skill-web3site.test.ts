// What the pages of skills/orivon-web3site/ say, held to what the command prints and answers. The lines the first-run page quotes are
// the lines `init`, `build`, `check` and `dev` print, asked of a real project and of the words; each sentence the two traps pages
// (traps.md, and traps-addresses.md for the addresses and routes) quote is in the words of the command or of a framework's row, or is
// the answer of the code that decides it, and the row on a morph is what the early file does in its test stand; and what the
// publishing page says `pack` writes is what `pack` wrote. The shape of the folder is held by scripts/pages.test.ts.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PAGE_LIMIT_BYTES } from '../../../scripts/check-size.ts'
import { MARKER } from '../src/bundle/page-handlers.ts'
import { walkSite } from '../src/bundle/walk.ts'
import { FRAMEWORKS } from '../src/frameworks.ts'
import { main } from '../src/main.ts'
import { answerRequest, holdSite } from '../src/preview/answer.ts'
import * as words from '../src/words.ts'
import { NOT_IN_ORIVON } from '../src/words/shared.ts'
import { finish, held, morph, say, started } from './page-early-support.ts'
import { written } from './page-stand-page.ts'
import { INVITE_LINE, withoutInvite } from './init-invite-support.ts'

const ROOT = join(import.meta.dirname, '..', '..', '..')
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8')
const SKILL = 'skills/orivon-web3site'
const skill = (name: string): string => read(`${SKILL}/${name}`)

/** Text as two pages that say the same thing compare it: no code marks, one space between words, no case. */
const plain = (text: string): string => text.replaceAll('`', '').replace(/\s+/g, ' ').toLowerCase()

/** The lines of the first fenced block under `## <title>` of a page. */
function blockUnder (text: string, title: string): string[] {
  const start = text.indexOf(`\n## ${title}`)
  expect(start, title).toBeGreaterThan(-1)
  const fence = text.indexOf('```\n', start)
  const end = text.indexOf('\n```', fence + 4)
  return text.slice(fence + 4, end).split('\n')
}

/** A line with each number and each 64-digit hash as a placeholder, so a run's lines compare with the example's. */
const shape = (line: string): string => line.replace(/<64 hex>|[0-9a-f]{64}/g, '#').replace(/\d+/g, 'N').replace(/\bfiles?\b/g, 'file')

interface Ran {
  code: number
  out: string[]
  err: string[]
}

async function run (cwd: string, ...argv: string[]): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const code = await main(argv, { cwd, env: { PATH: dirname(process.execPath) }, out: (line) => out.push(line), err: (line) => err.push(line) })
  return { code, out, err }
}

const made: string[] = []
afterAll(() => { for (const folder of made.splice(0)) rmSync(folder, { recursive: true, force: true }) })

function write (root: string, files: Readonly<Record<string, string>>): void {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true })
    writeFileSync(join(root, name), text)
  }
}

function folder (files: Readonly<Record<string, string>>): string {
  const root = mkdtempSync(join(tmpdir(), 'orivon-sdk-skill-'))
  made.push(root)
  write(root, files)
  return root
}

const PACKAGE = JSON.stringify({ name: 'my-shop', version: '1.2.3', scripts: { build: 'tsc -b && vite build', dev: 'vite' }, devDependencies: { vite: '^8.0.0' } })
const BUILT_PAGE = '<!doctype html>\n<html>\n<head>\n<title>Shop</title>\n<script>window.cart = []</script>\n<script>window.total = 0</script>\n</head>\n<body></body>\n</html>\n'

/**
 * The flag that makes `init` write the project's own build script as its build, so the project is built by that command: the runs
 * below put a built folder in place and run `build --no-run`, which a project built through Vite has no use for.
 */
const OWN_BUILD = ['--build', 'npm run build']

let project = ''
let framework = ''
let init: Ran
let initFramework: Ran
let again: Ran
let built: Ran
let checked: Ran
let packed: Ran

beforeAll(async () => {
  project = folder({ 'package.json': PACKAGE, '.gitignore': 'node_modules\n' })
  init = await run(project, 'init', ...OWN_BUILD)
  again = await run(project, 'init', ...OWN_BUILD)
  framework = folder({ 'package.json': PACKAGE, '.gitignore': 'node_modules\n' })
  initFramework = await run(framework, 'init')
  write(project, { 'dist/index.html': BUILT_PAGE })
  built = await run(project, 'build', '--no-run')
  checked = await run(project, 'check')
  packed = await run(project, 'pack')
}, 60_000)

/** What `init` wrote into the `orivon.json` of the project the first run is made in. */
interface ProjectFile { build: { command: string, output: string }, start: { command: string, url: string } }
function projectFile (): ProjectFile {
  return JSON.parse(readFileSync(join(project, 'orivon.json'), 'utf8')) as ProjectFile
}

describe('first-run.md, what each command prints', () => {
  const page = skill('first-run.md')

  it('quotes the lines init prints for a Vite project, up to the commands it says come next', () => {
    const quoted = blockUnder(page, '2. `orivon-sdk init`')
    const vite = FRAMEWORKS.find((row) => row.id === 'vite') as (typeof FRAMEWORKS)[number]
    expect(quoted).toEqual([
      words.initDetected(vite.name, words.initByDependency('vite')),
      words.initWroteSite(['orivon.json']),
      INVITE_LINE,
      words.initAddressesLine(words.ADDRESSES_FROM_ROOT),
      words.initRoutingLine(vite.routing),
      words.initIgnored(['dist/', '.orivon/*', '!.orivon/visitor-page/'])
    ])
    expect(initFramework.code).toBe(0)
    expect(initFramework.out.slice(0, quoted.length)).toEqual(quoted)
    expect(initFramework.out[quoted.length]).toBe('Next:')
    expect(vite.confirmed).toBe(true)
  })

  it('says init writes the framework alone for a framework the SDK builds itself, and the build and start of a framework built by its commands, which it writes when asked for them by a flag', () => {
    expect(withoutInvite(JSON.parse(readFileSync(join(framework, 'orivon.json'), 'utf8')) as Record<string, unknown>)).toEqual({ framework: 'vite' })
    expect([projectFile().build.command, projectFile().start.command]).toEqual(['npm run build', 'npm run dev'])
    expect(init.out).toContain(words.initBuildLine('npm run build', 'dist'))
    expect(page).toContain('For a project whose `orivon.json` holds `framework` alone, it starts the project\'s own Vite or Next.js and prints what `docs/site-start.md` shows')
    expect(page).toContain('For a project whose `orivon.json` holds `framework` alone, `build` runs the project\'s own Vite or Next.js and no command of yours')
    expect(page).toContain('For Vite, and React, Vue and Svelte on it, and Next.js, which the SDK builds itself, `orivon.json` holds `framework` alone')
    expect(page).toContain('In a Next.js project `build` first names each setting `next.config.*` or `package.json` still lacks, with the line to add.')
    expect(page).toContain('the `build` and `start` sections')
  })

  it('says init writes orivon.json, whose manifest takes its id, name and version from package.json, adds .orivon/ to the .gitignore it finds, and stops with exit 1 when orivon.json is there', () => {
    const manifest = JSON.parse(readFileSync(join(project, 'dist/.well-known/orivon.json'), 'utf8')) as Record<string, unknown>
    expect([manifest['id'], manifest['name'], manifest['version']]).toEqual(['my-shop', 'my-shop', '1.2.3'])
    expect(readFileSync(join(project, '.gitignore'), 'utf8')).toContain('.orivon/*\n!.orivon/visitor-page/\n')
    expect(Object.keys(projectFile())).toEqual(['framework', 'build', 'start', 'gate'])
    expect(again.code).toBe(1)
    expect([...again.out, ...again.err].join('\n')).toContain(words.initFileExists)
  })

  it('names the folder each framework copies as it is: static for SvelteKit and Gatsby, public for the others that have one', () => {
    const folders = Object.fromEntries(FRAMEWORKS.filter((row) => row.publicDir !== undefined).map((row) => [row.id, row.publicDir]))
    expect(Object.entries(folders).filter(([, name]) => name === 'static').map(([id]) => id).sort()).toEqual(['gatsby', 'sveltekit'])
    expect(Object.entries(folders).filter(([, name]) => name !== 'static' && name !== 'public')).toEqual([])
    expect(page).toContain('(`public/`, or `static/` in SvelteKit and Gatsby)')
    const plainRow = FRAMEWORKS.find((row) => row.id === 'plain') as (typeof FRAMEWORKS)[number]
    expect(plainRow.site).toEqual(['site', 'public', 'www', 'docs'])
    expect(plainRow.unlessScript).toBe('build')
    expect(page).toContain('has an `index.html` in `site/`, `public/`, `www/` or `docs/` and no `build` script')
  })

  it('says a framework init does not know is asked for its build command and folder, as flags, and that a missing one is exit 2 without a terminal', async () => {
    const other = folder({ 'package.json': JSON.stringify({ name: 'odd', version: '0.1.0', scripts: { build: 'make' } }) })
    const ran = await run(other, 'init', '--yes')
    expect(ran.code).toBe(2)
    expect(ran.err.join('\n')).toContain(words.initNeedsAnswers(['--output']))
    expect(page).toContain('A folder with no framework, no pages and no `build` script gets a new project instead')
    expect(words.initSiteFlagUnknown('x')).toContain('--build, --output, --dev and --dev-url')
    expect(words.initDevPair).toContain('--dev and --dev-url together')
    expect(words.initUnconfirmed('Angular')).toContain('check it there before you rely on it')
    expect(FRAMEWORKS.filter((row) => !row.confirmed).map((row) => row.id)).toEqual(['gatsby', 'angular'])
    expect(page).toContain('"check it there before you rely on it"')
  })

  it('quotes the lines of dev: the command, where it answers and the address to open, with the dev server between', () => {
    const quoted = blockUnder(page, '4. `orivon-sdk dev`, while you edit')
    expect(quoted).toEqual([words.devStarting(projectFile().start.command), ...words.startOwnCommand('site'), "  (the dev server's own lines)", words.devAnswersAt('http://localhost:5173'), words.startReady('http://127.0.0.1:4780'), words.devStops(true)])
    expect(words.devStops(false)).toContain('leaves your dev server running')
    expect(page).toContain('`orivon-sdk dev --no-run` expects it at `start.url` and starts nothing')
  })

  it('quotes the lines of build, which a real build over two inline scripts prints in the same shape', () => {
    const quoted = blockUnder(page, '5. `orivon-sdk build`')
    expect(built.code).toBe(0)
    expect(quoted[0]).toBe(words.buildRunning(projectFile().build.command))
    expect(quoted[1]).toBe(words.buildCopied('dist', 'dist', 14))
    expect(quoted[2]).toBe(words.buildPrepared(1, 2, 0))
    expect(quoted[3]).toBe(words.buildVisitor(1, 'page'))
    expect(quoted[4]).toMatch(new RegExp(`^${words.ORIVON_CARD_HASH_LABEL} sha256:<64 hex> · \\d+ files · \\d+ bytes$`))
    expect(built.out.map(shape)).toEqual(quoted.slice(1).map(shape))
  })

  it('quotes the two lines that end a check of a site, and a check of a built site says them last', () => {
    const quoted = blockUnder(page, '6. `orivon-sdk check`')
    expect(quoted).toEqual([words.siteSummary([], 0, 0), words.SITE_CLOSING])
    expect(checked.code).toBe(0)
    expect(checked.out.slice(-2)).toEqual(quoted)
    expect(checked.out.filter((line) => line.includes(words.reachVisitorNoAddress))).toHaveLength(1)
    expect(checked.out).toContain(`hint index.html: ${words.reachEntryNothingTells}`)
  })

  it('quotes the lines of preview as the words print them, and says what a page load and a script get for the two routes', () => {
    const quoted = blockUnder(page, '7. `orivon-sdk preview`, before you publish')
    expect(quoted).toEqual([
      words.previewServing('dist', 'http://127.0.0.1:4781', '<the Orivon>'),
      words.previewOpen,
      words.previewRequest('GET', '/', 200, 'index.html', words.previewWhyRoot),
      words.previewRequest('GET', '/inbox/42', 200, 'index.html', words.previewWhyRoute),
      words.previewRequest('GET', '/missing.js', 404)
    ])
    expect(words.previewNot).toContain('it does not pin a copy of the site, run an update, or send the policy header')
    expect(page).toContain('It sends no policy header, pins no copy and runs no update')
  })
})

describe('SKILL.md', () => {
  const page = skill('SKILL.md')
  const rule = (text: string): void => { expect(plain(page), text).toContain(plain(text)) }

  it('names the commands in the order a developer runs them, and the row of doctor that names the Orivon', () => {
    const at = ['`orivon-sdk init` once', '`dev` while you edit', '`build`, `check`, `preview`', '`pack` when the site is ready'].map((part) => page.indexOf(part))
    expect(at.every((position, index) => position > -1 && (index === 0 || position > (at[index - 1] as number)))).toBe(true)
    expect(page).toContain(`"${words.doctorSynced}" row of \`orivon-sdk doctor\``)
    expect(words.buildNone('site')).toContain('orivon-sdk hash declares it')
    rule('A project with no build runs `hash` where a framework\'s runs `build`')
  })

  it('says the manifest link is what makes Orivon read the manifest, and that a page runs scripts from the site\'s own files only, in the words of check', () => {
    expect(plain(words.pageNoManifestLink('<link rel="orivon-manifest">'))).toContain("orivon reads a site's manifest only after it sees that link")
    expect(plain(page)).toContain("orivon reads a site's manifest only after it sees that link")
    expect(words.pageInlineScript(1, 'a', false)).toContain("run scripts from the site's own files only")
    expect(page).toContain("run scripts from the site's own files only")
    expect(read('templates/site/README.md')).toContain('`orivon.app.requestGrant`')
    expect(page).toContain('`orivon.app.requestGrant`')
  })

  it('refuses check, hash, pack and preview over a site folder that is not the build of the project as it stands', async () => {
    const root = folder({ 'package.json': PACKAGE })
    await run(root, 'init', ...OWN_BUILD)
    write(root, { 'dist/index.html': BUILT_PAGE })
    expect((await run(root, 'build', '--no-run')).code).toBe(0)
    write(root, { 'orivon.json': JSON.stringify({ ...JSON.parse(readFileSync(join(root, 'orivon.json'), 'utf8')) as object, name: 'Renamed' }) })
    const stale = words.buildChanged([words.buildManifestSource])
    for (const command of ['check', 'hash', 'pack', 'preview']) {
      const ran = await run(root, command)
      expect(ran.code, command).toBe(1)
      expect([...ran.out, ...ran.err].join('\n'), command).toContain('changed since orivon-sdk build made the out folder: run orivon-sdk build again')
    }
    expect(stale).toContain('run orivon-sdk build again')
    rule('`check`, `hash`, `pack` and `preview` refuse a site folder that is not the build of the project as it stands')
  })
})

/** [the page, a fragment of it, where the words are, the words]: the fragment must be in both, said alike. */
const QUOTED: ReadonlyArray<readonly [string, string, string, string]> = (() => {
  const row = (id: string): (typeof FRAMEWORKS)[number] => FRAMEWORKS.find((one) => one.id === id) as (typeof FRAMEWORKS)[number]
  const repeated = words.pageRepeatedHandlers([{ element: 'button', attribute: 'onclick', line: 3 }])
  const late = words.pageLateHandlers([{ element: 'body', attribute: 'onload' }])
  const script = words.pageRepeatedScriptAttributes(3, ['async', 'integrity'])
  return [
    ['traps-addresses.md', "opens at the root of an address, as it does in Orivon, under a name and at a subdomain gateway, and not under a path such as a gateway's /ipfs/<cid>/", 'reachFromRoot', words.reachFromRoot('/assets/app.js', 3)],
    ['traps-addresses.md', 'an address of more than one part with no file of its own, such as /inbox/42', 'reachEntryRelative', words.reachEntryRelative('./assets/app.js', 6)],
    ['traps-addresses.md', 'the entry page loads its own scripts or style sheets by relative addresses', 'reachEntryRelative', words.reachEntryRelative('./assets/app.js', 6)],
    ['traps-addresses.md', 'NUXT_APP_BASE_URL=./', 'the Nuxt row, under a path', row('nuxt').underPath],
    ['traps-addresses.md', 'the router replaces the address', 'the Nuxt row, under a path', row('nuxt').underPath],
    ['traps-addresses.md', 'a later chunk and a reload answer 404', 'the Nuxt row, under a path', row('nuxt').underPath],
    ['traps-addresses.md', 'experimental: { entryImportMap: false }', 'the Nuxt row, static site', row('nuxt').staticSite as string],
    ['traps-addresses.md', 'inline import map', 'the Nuxt row, static site', row('nuxt').staticSite as string],
    ['traps-addresses.md', 'which no server is sent, so it needs no rule anywhere', 'the Vite row, routing', row('vite').routing],
    ['traps-addresses.md', 'base: \'./\'', 'the Vite row, under a path', row('vite').underPath],
    ['traps-addresses.md', 'set trailingSlash: false', 'the Next.js row, under a path', row('next').underPath],
    ['traps-addresses.md', './_next/', 'the Next.js row, under a path', row('next').underPath],
    ['traps-addresses.md', "build.format: 'file'", 'the Astro row, under a path', row('astro').underPath],
    ['traps-addresses.md', './_astro/', 'the Astro row, under a path', row('astro').underPath],
    ['traps.md', 'import.meta.url now names the file the script was moved to', 'pageImportMeta', words.pageImportMeta(1)],
    ['traps.md', 'this, event, the result and this.onload = null work', 'pageEarlyMoved', words.pageEarlyMoved(1, 'x.js')],
    ['traps.md', 'the form, the element as bare names', 'pageEarlyMoved', words.pageEarlyMoved(1, 'x.js')],
    ['traps.md', 'removeAttribute takes nothing off', 'pageEarlyMoved', words.pageEarlyMoved(1, 'x.js')],
    ['traps.md', 'this script is loaded from another host', 'pageRemoteScript', words.pageRemoteScript(1, 'https://cdn.acme.dev/lib.js')],
    ['traps.md', NOT_IN_ORIVON, 'pageRemoteScript', words.pageRemoteScript(1, 'https://cdn.acme.dev/lib.js')],
    ['traps.md', "scripts, style sheets and frames from its own files only, whatever capabilities.net declares", 'reachNeverFromServer', words.reachNeverFromServer('fonts.acme.dev:443', 5, 'style sheet')],
    ['traps.md', 'Orivon refuses a request to a server the manifest does not declare, so it does not load', 'reachUndeclaredServer', words.reachUndeclaredServer('img.acme.dev:443', 8)],
    ['traps.md', 'capabilities.net.https.connect', 'reachUndeclaredServer', words.reachUndeclaredServer('img.acme.dev:443', 8)],
    ['traps.md', 'it is an ordinary web page', 'pageNoManifestLink', words.pageNoManifestLink('<link rel="orivon-manifest" href=".well-known/orivon.json">')],
    ['traps.md', 'holds no "index.html", the entry page the manifest names', 'buildNoEntry', words.buildNoEntry('index.html')],
    ['traps.md', 'holds files and no orivon-sdk build made it', 'buildSiteNotBuilt', words.buildSiteNotBuilt('.orivon/build.json')],
    ['traps.md', 'has assets, which orivon-sdk hash writes', 'projectAssets', words.projectAssets],
    ['traps.md', 'was replaced by the manifest orivon-sdk build composes from orivon.json', 'buildManifestReplaced', words.buildManifestReplaced],
    ['traps.md', 'changed since orivon-sdk build made the out folder: run orivon-sdk build again', 'buildChanged', words.buildChanged([words.buildManifestSource])],
    ['traps.md', 'is not an http address', 'devProxyNotHttp', words.devProxyNotHttp('https://localhost:3000')],
    ['traps.md', 'run the dev server without https', 'devProxyNotHttp', words.devProxyNotHttp('https://localhost:3000')],
    ['traps.md', 'something already answers at', 'devAddressTaken', words.devAddressTaken('http://localhost:5173')],
    ['traps.md', 'so nothing was started: stop it, or run orivon-sdk dev --no-run when it is your own dev server', 'devAddressTaken', words.devAddressTaken('http://localhost:5173')],
    ['traps.md', 'Still waiting for a dev server at', 'devWaiting', words.devWaiting('http://localhost:5173')],
    ['traps.md', 'Still waiting for start.command', 'devWaitingForCommand', words.devWaitingForCommand('vite', 'http://localhost:5173')],
    ['traps.md', 'to listen at', 'devWaitingForCommand', words.devWaitingForCommand('vite', 'http://localhost:5173')],
    ['traps.md', 'port 4780 on 127.0.0.1 is in use, so nothing was started', 'devPortInUse', words.devPortInUse(4780)],
    ['traps.md', "Orivon keeps a site's grant for its address, so a changed port asks again", 'devPortInUse', words.devPortInUse(4780)],
    ['traps.md', 'gate has no address, so a visitor on an ordinary domain is offered the download and a copy of the address, never Open in Orivon', 'reachVisitorNoAddress', words.reachVisitorNoAddress],
    ['traps.md', 'rename this folder', 'buildVisitorTaken', words.buildVisitorTaken],
    ['traps.md', 'is written more than once for the same element', 'pageRepeatedHandlers', repeated],
    ['traps.md', 'a browser keeps the first and drops the rest', 'pageRepeatedHandlers', repeated],
    ['traps.md', 'refuses an on... attribute where it stands', 'pageRepeatedHandlers', repeated],
    ['traps.md', 'remove the others, and build then moves it', 'pageRepeatedHandlers', repeated],
    ['traps.md', 'was written on a later tag of this page', 'pageLateHandlers', late],
    ['traps.md', 'a second <body> or <html> tag, or a <body> tag behind content that had opened the body', 'pageLateHandlers', late],
    ['traps.md', 'gave it to the element it had made already', 'pageLateHandlers', late],
    ['traps.md', "write it on the page's first <body> tag, or <html> tag, ahead of any content", 'pageLateHandlers', late],
    ['traps.md', 'written more than once on its tag', 'pageRepeatedScriptAttributes', script],
    ['traps.md', 'a browser keeps the first copy and drops the rest', 'pageRepeatedScriptAttributes', script],
    ['traps.md', 'so the script was not moved', 'pageRepeatedScriptAttributes', script],
    ['traps.md', 'will not run in Orivon, since the policy of a registered site refuses an inline script', 'pageRepeatedScriptAttributes', script],
    ['traps.md', 'remove the other copies, and build then moves it', 'pageRepeatedScriptAttributes', script]
  ]
})()

describe('traps.md and traps-addresses.md, the sentences they quote', () => {
  const pages = new Map<string, string>()
  const page = (name: string): string => pages.get(name) ?? (pages.set(name, plain(skill(name))), pages.get(name) as string)

  it.each(QUOTED)('%s says "%s" as %s does', (name, fragment, _source, said) => {
    expect(page(name), `${name} lacks it`).toContain(plain(fragment))
    expect(plain(said), 'the words lack it').toContain(plain(fragment))
  })

  it('has no word of an event missed before the page is read: the one file sets the handlers of the window, <html> and <head> as it reads their elements', () => {
    for (const name of ['traps.md', 'traps-addresses.md']) expect(page(name)).not.toContain('is missed (window')
    expect(plain(words.pageEarlyMoved(1, 'x.js'))).not.toContain('missed')
  })

  it('says the trap of HTML the site did not write: a moved handler finds its element by the attribute onorivon, which a sanitizer removes with the on...= attributes, and the early file reads', () => {
    const row = skill('traps.md').split('\n').find((line) => line.startsWith('| HTML the site did not write, put in a page by a script |')) ?? ''
    for (const part of ['the page\'s handler of an `onorivon` value it keeps', 'a moved handler finds its element by that attribute', 'a sanitizer, which removes `onorivon` with the `on...=` attributes']) expect(row, part).toContain(part)
    expect(MARKER).toBe('onorivon')
  })

  it('holds the frameworks it names by exact row: next, nuxt and astro are rows, and the two it names a setting for are confirmed', () => {
    for (const id of ['next', 'nuxt', 'astro']) expect(FRAMEWORKS.find((row) => row.id === id)?.confirmed, id).toBe(true)
  })

  it('says the folder and the route rows as the code answers them: the folder\'s own index.html for /about/ and a move to it for /about, 404 for a script and for a route with a dot, the file for its own name', () => {
    const root = folder({ 'index.html': 'i', 'contact.html': 'c', 'about/index.html': 'a', '.well-known/orivon.json': '{}' })
    const walked = walkSite(root)
    expect(walked.problems).toEqual([])
    const site = holdSite(walked.files, 'index.html')
    const navigation = { accept: 'text/html,application/xhtml+xml', 'upgrade-insecure-requests': '1' }
    const ask = (path: string, headers: Record<string, string> = {}): string => {
      const answer = answerRequest(site, `http://127.0.0.1:4781${path}`, new Headers(headers))
      return answer.status === 200 ? `200 ${answer.file.relative}` : String(answer.status)
    }
    expect(ask('/about/', navigation), 'a folder').toBe('200 about/index.html')
    expect(ask('/about', navigation), 'a folder without its slash').toBe('302')
    expect(ask('/inbox/42', navigation), 'a route').toBe('200 index.html')
    expect(ask('/about/index.html', navigation), 'the file of a folder').toBe('200 about/index.html')
    expect(ask('/contact', navigation), 'a page without its extension').toBe('200 index.html')
    expect(ask('/contact.html', navigation), 'a page file').toBe('200 contact.html')
    expect(ask('/inbox/42'), 'a route asked by a script').toBe('404')
    expect(ask('/people/jane.doe', navigation), 'a route whose last part has a dot').toBe('404')
    const page = plain(skill('traps-addresses.md'))
    for (const part of ['a link to a folder (/about/)', 'the orivon this sdk is synced to answers it with about/index.html, and /about moves to /about/; no release of orivon does yet, and one answers it with the entry', 'link to the file, which every orivon answers: /about/index.html', '/contact is a route and never contact.html: link /contact.html', 'a history router (/about)', 'reload and a followed link work: orivon answers the entry for an address that names no file or built folder, and your own fetch of it answers 404', 'a route whose last part has a dot (/people/jane.doe)', 'docs/site-folder-pages.md']) expect(page, part).toContain(part)
  })

  it('says a file added after preview started is not answered, since the folder is walked once', () => {
    const root = folder({ 'index.html': 'i', '.well-known/orivon.json': '{}' })
    const site = holdSite(walkSite(root).files, 'index.html')
    write(root, { 'assets/index-new.js': 'n' })
    expect(answerRequest(site, 'http://127.0.0.1:4781/assets/index-new.js', new Headers()).status).toBe(404)
    expect(read('docs/cli-site.md')).toContain('the files are walked when it starts and a file added after is not answered, so start it again after a build')
    expect(plain(skill('traps.md'))).toContain('404 for the new file names')
  })

  it('names, for the dev proxy, the address it listens on and the name that reaches it, and for a page opened at the dev server itself, that it is not fitted', () => {
    expect(words.devProxyForeignHost('example.com')).toContain('127.0.0.1 or localhost')
    expect(read('docs/site-dev.md')).toContain('A page opened at the dev server\'s own address is not fitted, so it works in Orivon only when it carries no inline script')
    expect(plain(skill('first-run.md'))).toContain('the proxy listens on 127.0.0.1 only: open it there, or at localhost where that name means 127.0.0.1; a request addressed to any other name gets a 403.')
    expect(plain(skill('first-run.md'))).not.toContain('[::1]')
  })
})

describe('publishing.md, what pack writes', () => {
  const page = skill('publishing.md')

  it('has pack write the CAR file and pack.json named from the id and version, and print the car line, the CID and the package hash', () => {
    expect(packed.code, packed.err.join('\n')).toBe(0)
    expect(packed.out.some((line) => /^car \.orivon\/my-shop-1\.2\.3\.car · \d+ files · \d+ blocks · \d+ bytes$/.test(line))).toBe(true)
    expect(packed.out.some((line) => /^CID \S+$/.test(line))).toBe(true)
    expect(packed.out.some((line) => /^pkg-hash sha256:[0-9a-f]{64}$/.test(line))).toBe(true)
    expect(existsSync(join(project, '.orivon', 'my-shop-1.2.3.car'))).toBe(true)
    expect(existsSync(join(project, '.orivon', 'pack.json'))).toBe(true)
    for (const part of ['`.orivon/<id>-<version>.car` and `.orivon/pack.json`', 'the `car` line, `CID <CID>` and `pkg-hash sha256:<64 hex>`']) expect(page).toContain(part)
  })

  it('says what the page it follows says of a name, a pin and an update, in the same words', () => {
    const doc = plain(read('docs/site-publishing.md'))
    const here = plain(page)
    for (const part of [
      '**Name it with a name, not a CID**',
      'that takes CAR uploads',
      'imports the file',
      'contenthash',
      'IPNS key',
      'The CID of a build cannot be written into the build it names',
      'a `.eth` name, `ipfs://<name>` or `ipns://<name>`, with nothing after the name',
      'An `https://` address, or a path after the name, makes the project file refused',
      'was made by hand at SDK commit bfd7dc9, no test of this repository holds it, and nothing runs it again when `pack` changes',
      'a development build of Orivon (not the commit this SDK is synced to)',
      'What would settle it: pin the file, open `ipfs://<CID>` in Orivon on another computer, then point a name at it and open the name',
      'no test and no measurement has opened that file from a pinning service or a node of your own, or by a name, so those are described from what each part does',
      'no test and no measurement of this SDK shows it'
    ]) {
      expect(here, part).toContain(plain(part))
      expect(doc, part).toContain(plain(part))
    }
  })

  it('has a packed site refuse to be packed again as it stands once it changed, and a site with no listing: listing says there is nothing to draft', async () => {
    expect(read('docs/site-publishing.md')).toContain('`pack` refuses a folder `hash` has not declared as it stands')
    expect(page).toContain('`pack` refuses a folder `hash` has not declared as it stands')
    const root = folder({ 'package.json': PACKAGE })
    await run(root, 'init', ...OWN_BUILD)
    write(root, { 'dist/index.html': BUILT_PAGE })
    await run(root, 'build', '--no-run')
    const listing = await run(root, 'listing')
    expect(listing.code).toBe(0)
    expect(plain([...listing.out, ...listing.err].join(' '))).toContain('orivon-sdk pack writes')
    expect(page).toContain('`orivon-sdk listing` has nothing to draft for a site')
  })
})

/** [a page of the skill, a sentence of it, the page of docs/ that says it]: the skill says what the page says, in the same words. */
const SHARED: ReadonlyArray<readonly [string, string, string]> = [
  ['SKILL.md', 'Orivon, `preview`, `dev`, a name and a subdomain gateway serve a site at the root of an address, where the addresses Vite, Next.js, Nuxt and Astro write with no setting, from the root, find their files at every depth and a history router needs no setting', 'docs/site-frameworks.md'],
  ['SKILL.md', "Only a path such as a gateway's `/ipfs/<cid>/` needs relative ones, and they cost", 'docs/site-frameworks.md'],
  ['SKILL.md', 'A route of two parts does not load, and for Next.js and Astro neither does a page in a folder', 'docs/site-frameworks.md'],
  ['first-run.md', 'The line that starts `Addresses` says where Orivon serves a site and that addresses written from the root find their files at every depth there; `init` applies no setting for them', 'docs/site-getting-started.md'],
  ['first-run.md', 'For Next.js, Nuxt, SvelteKit and React Router a line that starts `For a static site` comes first, and says what makes the framework write one, which you do apply', 'docs/site-getting-started.md'],
  ['traps-addresses.md', 'a relative address is read beside the page, so `./assets/app.js` at `/inbox/42` is asked for as `/inbox/assets/app.js`, a file the site lacks', 'docs/site-frameworks.md'],
  ['traps-addresses.md', 'a React Router project built with it showed `/` and `/about` and a blank page at `/inbox/42`, typed or reloaded, in `preview` and installed; a click from `/` to `/inbox/42` showed it', 'docs/site-frameworks.md'],
  ['traps-addresses.md', 'Seen with a Vite project and React Router, routes `/`, `/about` and `/inbox/42`, typed, reloaded and by a click, in `preview` and installed', 'docs/site-routing.md'],
  ['traps-addresses.md', '`nuxt generate` stopped on `/./about (404)`', 'docs/site-frameworks.md'],
  ['traps.md', "Vue ran and React's page stayed blank, since the React plugin writes an inline script", 'docs/site-getting-started.md'],
  ['traps-addresses.md', 'with none, a project of two pages built four, the second as `about/index.html`, and a click to it, back and a click again worked in `preview` and installed', 'docs/site-frameworks.md'],
  ['traps.md', "an id that never changes also fixes Next's own cache paths for `_next/static/<id>/`", 'docs/site-repeatable-builds.md'],
  ['traps.md', 'never a literal that does not change', 'docs/site-repeatable-builds.md'],
  ['traps.md', 'No setting of Nuxt was found for `prerenderedAt`', 'docs/site-repeatable-builds.md']
]

describe('the addresses of a site, as the pages of docs/ say them today', () => {
  const row = (id: string): (typeof FRAMEWORKS)[number] => FRAMEWORKS.find((one) => one.id === id) as (typeof FRAMEWORKS)[number]

  it.each(SHARED)('%s says "%s" as %s does', (name, sentence, doc) => {
    expect(plain(skill(name)), `${name} lacks it`).toContain(plain(sentence))
    expect(plain(read(doc)), `${doc} lacks it`).toContain(plain(sentence))
  })

  it('no longer says a site needs the relative setting to work, that init prints one, or that an address that begins with / leaves a site under a name', () => {
    const text = plain(`${skill('SKILL.md')}\n${skill('first-run.md')}\n${skill('traps.md')}\n${skill('traps-addresses.md')}`)
    for (const old of ['for relative asset addresses', 'the setting `init` printed'.replaceAll('`', ''), 'warns that the address "answers nothing under a path','the framework\'s setting that init prints makes them relative', 'apply the "relative asset addresses" line yourself', 'it is the one setting of your framework that decides whether the site works under a path', 'apply the setting init printed for the framework, build again']) expect(text, old).not.toContain(old)
  })

  it('has the line init prints for Next.js, Nuxt, SvelteKit and React Router begin with what makes the framework write a static site, and every row with a build say the one sentence about addresses', () => {
    expect(row('next').staticSite?.startsWith("set output: 'export' in next.config.*, so next build writes a static site")).toBe(true)
    expect(row('sveltekit').staticSite?.startsWith('use @sveltejs/adapter-static, which builds a static site')).toBe(true)
    expect(FRAMEWORKS.filter((framework) => framework.staticSite !== undefined).map((framework) => framework.id)).toEqual(['next', 'nuxt', 'sveltekit', 'react-router'])
    for (const framework of FRAMEWORKS) expect(words.initAddressesLine(framework.build === undefined ? framework.underPath : words.ADDRESSES_FROM_ROOT).startsWith('Addresses: '), framework.id).toBe(true)
    expect(words.initStaticLine('x')).toBe('For a static site: x.')
    expect(plain(skill('SKILL.md'))).toContain(plain('Apply what makes the framework write a static site (Next.js, Nuxt, SvelteKit and React Router print it, in the line that starts `For a static site`)'))
    expect(plain(skill('SKILL.md'))).toContain(plain('Apply a setting for addresses only for a site that must open under a path'))
  })

  it('reads a relative address of a route of two parts beside the page: the file is not there, and preview answers 404 for it while it answers the route with the entry', () => {
    const root = folder({ 'index.html': '<!doctype html><script src="./assets/app.js"></script>', 'assets/app.js': 'a', '.well-known/orivon.json': '{}' })
    const site = holdSite(walkSite(root).files, 'index.html')
    const navigation = { accept: 'text/html,application/xhtml+xml', 'upgrade-insecure-requests': '1' }
    const ask = (path: string, headers: Record<string, string> = {}): string => {
      const answer = answerRequest(site, `http://127.0.0.1:4781${path}`, new Headers(headers))
      return answer.status === 200 ? `200 ${answer.file.relative}` : String(answer.status)
    }
    expect(new URL('./assets/app.js', 'http://127.0.0.1:4781/inbox/42').pathname).toBe('/inbox/assets/app.js')
    expect(new URL('./assets/app.js', 'http://127.0.0.1:4781/about').pathname).toBe('/assets/app.js')
    expect(ask('/inbox/42', navigation)).toBe('200 index.html')
    expect(ask('/about', navigation)).toBe('200 index.html')
    expect(ask('/assets/app.js')).toBe('200 assets/app.js')
    expect(ask('/inbox/assets/app.js')).toBe('404')
    const page = plain(skill('traps-addresses.md'))
    for (const part of ['a route of two parts (/inbox/42) in a site built with the relative setting', 'blank when the address is typed or the page is reloaded', 'a click from / to the route shows it', 'preview prints get /inbox/assets/']) expect(page, part).toContain(part)
  })

  it('has check hint once at a built entry page whose addresses are relative and once at a site whose addresses begin with /, never as a warning, and neither for a link of a page', async () => {
    const relative = folder({ 'package.json': PACKAGE })
    await run(relative, 'init', ...OWN_BUILD)
    write(relative, { 'dist/index.html': '<!doctype html>\n<html>\n<head>\n<title>Shop</title>\n<script type="module" src="./assets/app.js"></script>\n</head>\n<body><div id="root"></div></body>\n</html>\n', 'dist/assets/app.js': 'export {}' })
    expect((await run(relative, 'build', '--no-run')).code).toBe(0)
    const hinted = await run(relative, 'check')
    expect(hinted.code).toBe(0)
    expect(hinted.out.slice(-2)).toEqual([words.siteSummary([], 0, 0), words.SITE_CLOSING])
    expect(hinted.out.filter((line) => line.startsWith('hint ') && line.includes('the entry page loads its own scripts or style sheets by relative addresses'))).toHaveLength(1)
    expect(hinted.out.some((line) => line.startsWith('warning '))).toBe(false)
    const absolute = folder({ 'package.json': PACKAGE })
    await run(absolute, 'init', ...OWN_BUILD)
    write(absolute, { 'dist/index.html': '<!doctype html>\n<html>\n<head>\n<title>Shop</title>\n<script type="module" src="/assets/app.js"></script>\n</head>\n<body><div id="root"><a href="/about">about</a></div></body>\n</html>\n', 'dist/assets/app.js': 'export {}' })
    expect((await run(absolute, 'build', '--no-run')).code).toBe(0)
    const said = await run(absolute, 'check')
    expect(said.code).toBe(0)
    expect(said.out.filter((line) => line.startsWith('hint ') && line.includes('this site writes its addresses from the root, the first, "/assets/app.js", on line 7'))).toHaveLength(1)
    expect(said.out.some((line) => line.startsWith('warning ') || line.includes('the entry page loads'))).toBe(false)
    expect(said.out.join('\n')).not.toContain('"/about"')
  })
})

describe('traps.md, the rows of builds that print another Bundle line', () => {
  const row = (id: string): (typeof FRAMEWORKS)[number] => FRAMEWORKS.find((one) => one.id === id) as (typeof FRAMEWORKS)[number]

  it.each([
    ['sveltekit', 'A SvelteKit site whose bundle hash differs between two builds of the same source', ['version: { name: ... }', 'sveltekit() takes in vite.config.ts']],
    ['next', 'A Next.js site with another bundle hash at each build', ['generateBuildId']],
    ['nuxt', 'A Nuxt site with another bundle hash at each build', ['buildId', 'experimental: { appManifest: false }', 'prerenderedAt']]
  ] as const)('has a row for %s, with the settings its row of the table names, and the page that holds the code', (id, trap, settings) => {
    const rowText = skill('traps.md').split('\n').find((line) => line.startsWith(`| ${trap} |`)) as string
    expect(rowText, trap).toBeDefined()
    for (const setting of settings) {
      expect(row(id).repeatable, setting).toContain(setting)
      expect(plain(rowText), setting).toContain(plain(setting))
    }
    expect(rowText).toContain('`docs/site-repeatable-builds.md`')
    expect(read('docs/site-repeatable-builds.md')).toContain(settings[0])
  })

  it('no longer calls the SvelteKit row provisional, and no longer says to compare the files instead of the Bundle line', () => {
    const text = plain(skill('traps.md'))
    expect(text).not.toContain('should fix it, and no test here sets it')
    expect(text).not.toContain('compare the files and not the bundle line')
    expect(text).not.toContain('kit.version.name')
  })
})

/** The rows of the tables of a page, by the `## ` section that holds each: every row as its cells, the header and the rule left out. */
function rowsOf (name: string): Map<string, string[][]> {
  const sections = new Map<string, string[][]>()
  let title = ''
  for (const line of skill(name).split('\n')) {
    if (line.startsWith('## ')) sections.set(title = line.slice(3), [])
    else if (line.startsWith('| ') && !line.startsWith('| Trap |') && !line.startsWith('|---')) sections.get(title)?.push(line.slice(2, -2).split(' | '))
  }
  return sections
}

describe('the traps pages, split by subject', () => {
  const ADDRESS_TRAPS = [
    'An address that begins with `/` in a built page or style sheet (`/assets/app.js`)',
    'A route of two parts (`/inbox/42`) in a site built with the relative setting',
    'An address your own code writes: a `public/` file named in a component (`/next.svg` in Next.js, `/favicon.svg` in Astro)',
    'Nuxt built with `NUXT_APP_BASE_URL=./`, which `init` does not print',
    'A Nuxt page that loads a part later (a lazy component) fails once the site holds a grant',
    'A page in a folder (`about/index.html`) with a relative prefix',
    'A history router (`/about`)',
    'A link to a folder (`/about/`)'
  ]

  it('holds the rows of addresses and routes in traps-addresses.md, each once, and none of them in traps.md', () => {
    const addresses = rowsOf('traps-addresses.md')
    expect([...addresses.keys()]).toEqual(['Addresses and routes'])
    expect((addresses.get('Addresses and routes') as string[][]).map(([trap]) => trap)).toEqual(ADDRESS_TRAPS)
    const traps = rowsOf('traps.md')
    expect([...traps.keys()]).toEqual(['Scripts and pages', 'The build, the visitor page and the dev server'])
    expect((traps.get('Scripts and pages') as string[][]).length).toBe(10)
    expect((traps.get('The build, the visitor page and the dev server') as string[][]).length).toBe(17)
    for (const [name, sections] of [['traps-addresses.md', addresses], ['traps.md', traps]] as const) {
      for (const rows of sections.values()) for (const cells of rows) expect(cells, `${name}: ${cells[0] ?? ''}`).toHaveLength(3)
    }
    expect(traps.get('Scripts and pages')?.filter(([trap]) => ADDRESS_TRAPS.includes(trap as string))).toEqual([])
  })

  it('keeps every page of the skill under the size a page may have', () => {
    for (const name of ['SKILL.md', 'README.md', 'first-run.md', 'traps.md', 'traps-addresses.md', 'publishing.md']) expect(Buffer.byteLength(skill(name)), name).toBeLessThanOrEqual(PAGE_LIMIT_BYTES)
  })

  it('names the page of addresses in SKILL.md (the rule on addresses and the Read next table), in the README and in first-run.md, and each traps page names the other in its opening', () => {
    const page = skill('SKILL.md')
    expect(page).toContain('[traps-addresses.md](traps-addresses.md) has the rows')
    expect(page.split('\n').filter((line) => line.startsWith('| ') && line.includes('[traps-addresses.md](traps-addresses.md)'))).toHaveLength(1)
    expect(skill('README.md')).toContain('`traps.md`, `traps-addresses.md`')
    expect(skill('first-run.md')).toContain('[traps-addresses.md](traps-addresses.md) says why')
    const opening = (name: string): string => skill(name).split('\n## ')[0] as string
    expect(opening('traps.md')).toContain('[traps-addresses.md](traps-addresses.md)')
    expect(opening('traps-addresses.md')).toContain('[traps.md](traps.md)')
  })
})

describe('traps.md, the rows of an on...= attribute written again, of one on a later tag and of a morph', () => {
  const NEW_ROWS = [
    'An `on...=` attribute written more than once for one element: twice on one tag, or again on a second `<body>` or `<html>` tag',
    'An `on...=` attribute on a second `<body>` or `<html>` tag, or on a `<body>` tag behind content (a `<p>` or an `<img>` after `</head>`)',
    'A library that morphs a page (idiomorph, morphdom, Turbo\'s morph, htmx\'s)'
  ]
  const HEAD = '<!doctype html>\n<html>\n<head>\n<title>Shop</title>\n</head>\n'
  /** The row of the section Scripts and pages whose trap begins with `start`, as `plain` reads it, so a claim of the row is looked for in it. */
  const claims = (start: string): string => plain((rowsOf('traps.md').get('Scripts and pages') as string[][]).find(([trap]) => trap?.startsWith(start) === true)?.join(' | ') ?? '')

  /** What `build` prints, and the page it writes, for a page whose body is `body`. */
  async function built (body: string): Promise<{ out: string, page: string }> {
    const root = folder({ 'package.json': PACKAGE })
    await run(root, 'init', ...OWN_BUILD)
    write(root, { 'dist/index.html': `${HEAD}${body}` })
    const ran = await run(root, 'build', '--no-run')
    expect(ran.code, ran.err.join('\n')).toBe(0)
    return { out: ran.out.join('\n'), page: readFileSync(join(root, 'dist', 'index.html'), 'utf8') }
  }

  it('has the three rows, in the section Scripts and pages, after the six it held', () => {
    const rows = rowsOf('traps.md').get('Scripts and pages') as string[][]
    expect(rows.slice(-3).map(([trap]) => trap)).toEqual(NEW_ROWS)
  })

  it('says a handler written twice on one tag keeps the first in its tag with the warning, and one written again on a second body tag the same', async () => {
    const once = await built('<body>\n<button onclick="A()" onclick="B()">x</button>\n</body>\n</html>\n')
    expect(once.out).toContain(words.pageRepeatedHandlers([{ element: 'button', attribute: 'onclick', line: 7 }]))
    expect(once.page).toContain('<button onclick="A()"')
    for (const claim of ['<button onclick="A()" onclick="B()"> runs `A` and never `B`', '`build` leaves `A` in its tag as written', '`check` says it too']) expect(claims('An `on...=` attribute written more than once'), claim).toContain(plain(claim))
    const again = await built('<body onload="A()">\n<p>x</p>\n<body onload="B()">\n</body>\n</html>\n')
    expect(again.out).toContain(words.pageRepeatedHandlers([{ element: 'body', attribute: 'onload', line: 6 }]))
    expect(again.page).toContain('<body onload="A()"')
  })

  it('says a handler on a second body tag, or on a body tag behind content, is given to the element made first, never moved, and said with no line', async () => {
    const second = await built('<body>\n<p>x</p>\n<body onload="B()">\n</body>\n</html>\n')
    expect(second.out).toContain(words.pageLateHandlers([{ element: 'body', attribute: 'onload' }]))
    expect(second.out).not.toContain(words.pageRepeatedHandlers([{ element: 'body', attribute: 'onload', line: 8 }]))
    expect(second.page).toContain('<body onload="B()">')
    const behind = await built('<p>x</p>\n<body onload="B()">\n</body>\n</html>\n')
    expect(behind.out).toContain(words.pageLateHandlers([{ element: 'body', attribute: 'onload' }]))
    for (const claim of ['a `<p>` or an `<img>` after `</head>`', '`build`, `dev` and `check` say, with no line,', '`build` did not move it']) expect(claims('An `on...=` attribute on a second'), claim).toContain(plain(claim))
  })

  it('says a script whose tag writes defer or integrity twice stays in its page as written, with the warning of build, and puts the row beside the one for an attribute written twice', async () => {
    for (const [tag, attributes] of [['<script defer defer>', ['defer']], ['<script integrity="a" integrity="b">', ['integrity']]] as const) {
      const once = await built(`<body>\n${tag}go()</script>\n</body>\n</html>\n`)
      expect(once.out, tag).toContain(words.pageRepeatedScriptAttributes(7, attributes))
      expect(once.page, tag).toContain(`${tag}go()</script>`)
    }
    for (const claim of ['A browser keeps the first copy', '`build`, `dev` and `check` warn', 'the script stays in its page as written']) expect(claims('A `<script>` with its code in the page'), claim).toContain(plain(claim))
    const rows = rowsOf('traps.md').get('Scripts and pages') as string[][]
    const at = rows.findIndex(([trap]) => trap?.startsWith('A `<script>` with its code in the page'))
    expect(at, 'the row is there').toBeGreaterThan(-1)
    expect(rows[at + 1]?.[0]).toMatch(/^An `on...=` attribute written more than once/)
  })

  describe('a morph, in the early file\'s stand', () => {
    const other = written(`<body><button onclick="${say('B')}">next</button></body>`)

    /** The first page's button morphed to the next page's, with that page's early file handed over first or not; `after` runs in a later script. The click, then a full stop. */
    function morphed (loaded: boolean, inScript: (live: ReturnType<typeof held>, letters: string[]) => void = () => undefined, after: (live: ReturnType<typeof held>, letters: string[]) => void = () => undefined): string {
      const { page, letters, markers } = started(`<body><button onclick="${say('A')}">x</button></body>`)
      const live = page.element(markers[0])
      finish(page)
      if (loaded) page.runScript(other.early)
      const next = page.element(other.markers[0], { detached: true })
      page.script(() => {
        morph(live, next)
        inScript(held(live), letters)
      })
      page.script(() => { after(held(live), letters) })
      live.dispatch('click')
      letters.push('.')
      return letters.join('')
    }

    it('gives the element the next page\'s handler once that page\'s early file is loaded, and takes the old one off and sets none while it is not', () => {
      expect(morphed(true)).toBe('B.')
      expect(morphed(false)).toBe('.')
      for (const claim of ["takes the next page's handlers once that page's early file is loaded", "a library that merges the next page's head does", 'a morph takes the old handlers off and sets none']) expect(claims('A library that morphs a page'), claim).toContain(plain(claim))
    })

    it('replaces a function the morphing script sets after the morph, for an event the attribute names, and keeps one a later script sets', () => {
      expect(morphed(true, (live, letters) => { live.onclick = () => { letters.push('R') } })).toBe('B.')
      expect(morphed(true, undefined, (live, letters) => { live.onclick = () => { letters.push('R') } })).toBe('R.')
      for (const claim of ['A function the morphing script sets on the element after the morph, for an event the attribute names, is replaced', 'in a callback that runs after the morphing script ends']) expect(claims('A library that morphs a page'), claim).toContain(plain(claim))
    })
  })
})
