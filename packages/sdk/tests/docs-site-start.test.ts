// What docs/site-getting-started.md promises, held to the code it describes: what `init` prints and writes for a project made by
// a framework's tool (run here over a project of the shape `create-vite` writes), the lines `dev`, `build`, `preview`, `check`
// and `pack` print as their words write them (and, for `build`, `check` and `pack`, as a real run prints them), the questions of
// the two other ways in, and the three calls of `orivon-site` (run here against its own fake `window.orivon`).
import { cpSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createFakeOrivon } from 'orivon-site/testing'
import * as site from 'orivon-site'
import { describe, expect, it, vi } from 'vitest'
import { FRAMEWORKS } from '../src/frameworks.ts'
import { SITE_FLAGS } from '../src/commands/init-site.ts'
import { DEFAULT_SETTINGS } from '../src/project.ts'
import { readTemplate } from '../src/scaffold.ts'
import * as words from '../src/words.ts'
import { anchorsOf, fences, page, read, section } from '../../../scripts/docs-site-support.ts'
import { ENV } from './build-support.ts'
import { run, temporary } from './bundle-support.ts'
import { INVITE_FILES, INVITE_LINE, STATE_IGNORE, invited } from './init-invite-support.ts'
import { FIXTURES } from './support.ts'

vi.setConfig({ testTimeout: 60_000 })

const PAGE = 'docs/site-getting-started.md'
const FRAMEWORK_TREES = `${FIXTURES}frameworks/`

/** A project of the shape `create-vite` writes for React: a package name, the two scripts, and a `.gitignore` for `init` to add a line to. */
function viteProject (): string {
  const root = temporary()
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'my-site', private: true, scripts: { dev: 'vite', build: 'tsc -b && vite build' }, devDependencies: { vite: '^7.0.0' } }))
  writeFileSync(join(root, '.gitignore'), 'node_modules\ndist\n')
  writeFileSync(join(root, 'index.html'), '<!doctype html>\n')
  return root
}

/** The flag that makes `init` write the project's own build script as its build, so the project is built by that command and not through Vite, which these runs of `build` have no installed copy of. */
const OWN_BUILD = ['--build', 'npm run build']

/** Every file under `root` with its bytes. */
function snapshot (root: string, at = ''): Record<string, string> {
  const found: Record<string, string> = {}
  for (const entry of readdirSync(join(root, at))) {
    const path = at === '' ? entry : `${at}/${entry}`
    if (statSync(join(root, path)).isDirectory()) Object.assign(found, snapshot(root, path))
    else found[path] = readFileSync(join(root, path), 'utf8')
  }
  return found
}

/** The text of the fenced block of `text` that holds `part`, split into its lines. */
const blockWith = (text: string, part: string): string[] => (fences(text).find((one) => one.body.includes(part))?.body ?? '').split('\n')

describe('site-getting-started.md, before you start', () => {
  it('names the Node the packages ask for, and that both packages are on npm, with the command that installs each', async () => {
    const text = await read(PAGE)
    const sdk = JSON.parse(await read('packages/sdk/package.json')) as { name: string, engines: { node: string } }
    const siteFile = JSON.parse(await read('packages/site/package.json')) as { name: string }
    expect(sdk.engines.node).toBe('>=22.18.0')
    expect(text).toContain('**Node 22.18 or newer**')
    expect([sdk.name, siteFile.name]).toEqual(['orivon-cli', 'orivon-site'])
    expect(text).toContain('**Two packages**, both on npm.')
    expect(text).not.toContain('npm link')
  })

  it('gives the commands that install the packages as the page of the integration start and the template of a site give them', async () => {
    const text = await read(PAGE)
    expect(await read('docs/getting-started.md')).toContain('`npm install orivon-sdk`')
    expect(await read('templates/site/README.md')).toContain('`npm install --save-dev orivon-site`')
    expect(text).toContain('`npm install orivon-sdk`')
    expect(text).toContain('`npm install orivon-site` in your project')
  })

  it('says which Orivon it holds for and where `--version` names it, and names the pre-release page', async () => {
    const text = await read(PAGE)
    const ran = await run(temporary(), ENV, '--version')
    expect(ran.out.join('\n')).toMatch(/Orivon/)
    expect(text).toContain('the one this SDK version is synced to: `orivon-sdk --version` names it')
    expect(await read('PRE-RELEASE.md')).toContain('# Before the release')
    expect(text).toContain('[PRE-RELEASE.md](../PRE-RELEASE.md)')
  })
})

describe('site-getting-started.md, init', () => {
  it('prints the lines the page shows, for a project of the shape create-vite writes, in the words of the rows', async () => {
    const root = viteProject()
    const ran = await run(root, ENV, 'init')
    expect(ran.err).toEqual([])
    expect(ran.code).toBe(0)
    expect(blockWith(await read(PAGE), 'detected Vite')).toEqual(ran.out)
    const vite = FRAMEWORKS.find((one) => one.id === 'vite') as (typeof FRAMEWORKS)[number]
    expect(ran.out).toEqual([
      words.initDetected('Vite', words.initByDependency('vite')),
      words.initWroteSite(['orivon.json']),
      INVITE_LINE,
      words.initAddressesLine(words.ADDRESSES_FROM_ROOT),
      words.initRoutingLine(vite.routing),
      words.initIgnored(['.orivon/*', '!.orivon/visitor-page/']),
      ...words.initNextSite(true)
    ])
  })

  it('writes the orivon.json the page shows and the visitor page\'s pictures, adds the two lines to .gitignore, and changes nothing else; it stops when orivon.json is there', async () => {
    const root = viteProject()
    const before = snapshot(root)
    await run(root, ENV, 'init')
    const after = snapshot(root)
    expect(Object.keys(after).sort()).toEqual([...Object.keys(before), 'orivon.json', ...INVITE_FILES].sort())
    expect(Object.keys(before).filter((name) => after[name] !== before[name])).toEqual(['.gitignore'])
    expect(after['.gitignore']).toBe(`${before['.gitignore']}${STATE_IGNORE}`)
    const [project, ...more] = fences(await read(PAGE)).filter((one) => one.lang === 'json').map((one) => JSON.parse(one.body) as object)
    expect(more).toEqual([])
    expect(project).toEqual(JSON.parse(after['orivon.json'] as string))
    expect(project).toEqual({ framework: 'vite', gate: invited('my-site') })
    const again = await run(root, ENV, 'init')
    expect(again.code).toBe(1)
    expect(again.out).toEqual([words.findingLine({ level: 'problem', file: 'orivon.json', what: words.initFileExists })])
    const text = await read(PAGE)
    expect(text).toContain('It writes `orivon.json` and two pictures in `.orivon/visitor-page/`, and adds two lines to your `.gitignore`: git ignores `.orivon/`, where the SDK keeps its own files, but for those pictures. It edits nothing else, and it stops when `orivon.json` exists.')
    expect(text).toContain('`id`, `name` and `version` come from your `package.json` until you write them in `orivon.json`')
    expect(text).toContain('The SDK builds and starts a Vite project, and React, Vue and Svelte on it, through its own Vite, and a Next.js project through its own Next.js, so the file names the framework and no command, and none of your `package.json` scripts is run.')
    expect(text).toContain('A project built by its commands (Nuxt, SvelteKit, Astro, Angular and the other rows of the table) gets its `build` and `start` beside `framework`')
    expect(text).toContain('and so does any project given `--build`, `--output`, `--dev` or `--dev-url`')
  })

  it('says what `dev` and `build` do for a file that holds the framework alone, and the page it points at has that part', async () => {
    const text = await read(PAGE)
    expect(text.match(/For a project whose file holds `framework` alone/g)).toHaveLength(2)
    expect(text).toContain('the SDK starts the project\'s own Vite or Next.js and prints what [site-start.md](site-start.md#a-project-started-through-its-framework) shows')
    expect(text).toContain('`build` runs the project\'s own Vite or Next.js, with no command of yours ([site-start.md](site-start.md#a-project-started-through-its-framework))')
    expect(anchorsOf(await read('docs/site-start.md'))).toContain('a-project-started-through-its-framework')
  })

  it('says what the line of addresses and the line of a static site are for, links the part that says how to open under a path, and names the line of routing and the table that names the framework', async () => {
    const text = await read(PAGE)
    expect(words.initAddressesLine('x')).toMatch(/^Addresses: /)
    expect(words.initStaticLine('x')).toMatch(/^For a static site: /)
    expect(words.initRoutingLine('x')).toMatch(/^Routing: /)
    expect(text).toContain('The line that starts `Addresses` says where Orivon serves a site and that addresses written from the root find their files at every depth there; `init` applies no setting for them, and [site-frameworks.md](site-frameworks.md#opening-under-a-path) says what opening the site under a path as well takes, and what it costs.')
    expect(anchorsOf(await read('docs/site-frameworks.md'))).toContain('opening-under-a-path')
    expect(words.ADDRESSES_FROM_ROOT).toContain('see section Opening under a path of docs/site-frameworks.md of the SDK')
    expect(text).not.toContain('For relative asset addresses')
    expect(text).not.toContain('is the one thing you do by hand')
    expect(FRAMEWORKS.filter((one) => one.staticSite !== undefined).map((one) => one.name)).toEqual(['Next.js', 'Nuxt', 'SvelteKit', 'React Router'])
    expect(text).toContain('For Next.js, Nuxt, SvelteKit and React Router a line that starts `For a static site` comes first, and says what makes the framework write one, which you do apply.')
    expect(text).toContain('Read the line that starts `Routing` too.')
    expect(text).toContain('| 1 | `orivon-sdk init` | `orivon.json`, and what makes your framework write a static site |')
    expect(text).toContain('[site-frameworks.md](site-frameworks.md) has the table')
    expect(text).toContain('A dependency such as `vite` or a file such as `next.config.mjs` names the framework')
    const found = (id: string): (typeof FRAMEWORKS)[number] => FRAMEWORKS.find((one) => one.id === id) as (typeof FRAMEWORKS)[number]
    expect(found('vite').detect).toContainEqual({ dependency: 'vite' })
    expect(found('next').detect).toContainEqual({ file: 'next.config.' })
  })
})

describe('site-getting-started.md, the lines of each command', () => {
  it('shows what `dev` prints in a project with a build, as its words write it', async () => {
    const text = await read(PAGE)
    const lines = [words.devStarting('npm run dev'), "  (the dev server's own lines)", words.devAnswersAt('http://localhost:5173'), words.startReady(`http://127.0.0.1:${String(DEFAULT_SETTINGS.port)}`), words.devStops(true)]
    expect(blockWith(text, 'Starting your dev server')).toEqual(lines)
    expect(DEFAULT_SETTINGS.port).toBe(4780)
    expect(await read('docs/site-dev.md')).toContain('Orivon asks its question once for that address in each launch')
    expect(text).toContain('Orivon asks its question once for that address in each launch, and a new port asks again, so leave `port` as it is.')
    expect(words.devPortInUse(4780)).toContain('so a changed port asks again')
    expect(await read('docs/site-dev.md')).toContain('answers `/.well-known/orivon.json` with the manifest composed from `orivon.json`')
    expect(await read('docs/site-dev.md')).toContain('passes the rest through, the hot-reload socket included')
    expect(anchorsOf(text)).toContain('what-dev-showed')
    expect(text).toContain('([below](#what-dev-showed) says what each did)')
  })

  it('says what a dev server opened at its own address needs, and what each framework showed behind the proxy, as the page of the dev server and the words say', async () => {
    const whole = await read(PAGE)
    const text = whole.slice(whole.indexOf('### What `dev` showed'), whole.indexOf('## 3. build'))
    expect(text.length, 'the part sits between step 2 and step 3').toBeGreaterThan(500)
    expect(await read('docs/site-dev.md')).toContain('A page opened at the dev server\'s own address is not fitted, so it works in Orivon only when it carries no inline script.')
    expect(text).toContain('A dev server opened at its own address, with no proxy, is not fitted')
    expect(text).toContain('Through `orivon-sdk dev`, a Vite React and a SvelteKit project were opened in Orivon')
    expect(text).toContain('Behind a proxy of the same kind that passes the hot-reload socket through, five more dev servers rendered their page')
    expect(await read('docs/site-dev.md')).toContain('passes the rest through, the hot-reload socket included')
    expect(words.startReady('http://127.0.0.1:4780')).toContain('open http://127.0.0.1:4780 in Orivon')
    expect(await read('docs/site-frameworks.md')).not.toContain('What `dev` showed')
  })

  it('shows what `build` prints, and a real build of a project prints those lines in that order, with its own counts', async () => {
    const text = await read(PAGE)
    const shown = blockWith(text, 'Copied dist to dist')
    expect(shown).toEqual([words.buildRunning('npm run build'), words.buildCopied('dist', 'dist', 14), words.buildPrepared(1, 2, 0), words.buildVisitor(1, 'page'), words.hashLine('sha256:<64 hex>', 22, 243113)])
    const root = viteProject()
    await run(root, ENV, 'init', ...OWN_BUILD)
    mkdirSync(join(root, 'dist'))
    writeFileSync(join(root, 'dist', 'index.html'), '<!doctype html>\n<html>\n<head>\n<title>x</title>\n<script>window.a = 1</script>\n<script type="module">window.b = 2</script>\n</head>\n<body></body>\n</html>\n')
    const built = await run(root, ENV, 'build', '--no-run')
    expect(built.code).toBe(0)
    expect(built.out).toEqual([words.buildCopied('dist', 'dist', 1), words.buildPrepared(1, 2, 0), words.buildVisitor(1, 'page'), expect.stringMatching(/^Bundle sha256:[0-9a-f]{64} · \d+ files · \d+ bytes$/)])
    expect(text).toContain('It runs your build command, moves its output to `.orivon/raw` and writes the site to `dist`, moves each inline script into a file')
    expect(await read('docs/cli-site.md')).toContain('an inline script moves into a file beside the page')
    expect(await read('docs/site-checking.md')).toContain("a registered site's pages under a policy whose scripts come from the site's own files")
  })

  it('shows what `preview` prints, and the one thing it says of the Orivon, which the page leaves for the reader to fill from `--version`', async () => {
    const lines = [
      words.previewServing('dist', 'http://127.0.0.1:4781', '<the Orivon this SDK is synced to>'), words.previewOpen, words.previewNot,
      words.previewRequest('GET', '/', 200, 'index.html', words.previewWhyRoot)
    ]
    expect(blockWith(await read(PAGE), 'Serving dist')).toEqual(lines)
    const text = await read(PAGE)
    expect(text).toContain('It reads the folder once, so start it again after a build.')
    expect(await read('docs/cli-site.md')).toContain('so start it again after a build')
  })

  it('shows what `check` and `pack` print, and a real run of both over a built project ends with those lines', async () => {
    const text = await read(PAGE)
    expect(blockWith(text, 'checked · 0 problems')).toEqual([words.siteSummary([], 0, 0), words.SITE_CLOSING])
    expect(blockWith(text, 'car out/')).toEqual([words.packCarLine('out/com.acme.shop-1.2.0.car', 14, 17, 243113), words.packCid('<CID>'), words.packPkgHash('sha256:<64 hex>'), words.KEEP_REMINDER])
    const root = viteProject()
    await run(root, ENV, 'init', ...OWN_BUILD)
    mkdirSync(join(root, 'dist'))
    writeFileSync(join(root, 'dist', 'index.html'), '<!doctype html>\n<html>\n<head>\n<title>x</title>\n</head>\n<body>x</body>\n</html>\n')
    expect((await run(root, ENV, 'build', '--no-run')).code).toBe(0)
    const checked = await run(root, ENV, 'check')
    expect(checked.code).toBe(0)
    expect(checked.out.slice(-2)).toEqual([words.siteSummary([], 0, 0), words.SITE_CLOSING])
    const packed = await run(root, ENV, 'pack')
    expect(packed.code, packed.out.join('\n')).toBe(0)
    expect(packed.out.map((line) => line.split(' ')[0])).toEqual(['car', 'CID', 'pkg-hash', 'Keep'])
    expect(packed.out.at(-1)).toBe(words.KEEP_REMINDER)
    expect(text).toContain('A problem is exit 1.')
    expect(text).toContain('It prints a line for each `problem`, `warning` and `hint`, then:')
  })

  it('links the page that says the rest of each command, and the link of each lands on a heading that is there', async () => {
    const text = await read(PAGE)
    const targets: Record<string, string[]> = { 'cli-site': ['build'], 'site-manifest': ['in-the-page'], 'site-frameworks': ['opening-under-a-path'], versioning: ['the-orivon-it-is-synced-to'] }
    for (const [name, fragments] of Object.entries(targets)) for (const fragment of fragments) {
      expect(text, `${name}#${fragment}`).toContain(`(${name}.md#${fragment})`)
      expect(anchorsOf(await page(name)), `${name}#${fragment}`).toContain(fragment)
    }
    for (const name of ['site-routing', 'site-checking', 'site-publishing', 'visitor-page', 'site-manifest', 'site-dev']) expect(text).toContain(`(${name}.md)`)
  })
})

describe('site-getting-started.md, the two other ways in', () => {
  it('names the two questions of the site template and its flags, and the command and address `dev` prints for it', async () => {
    const read1 = readTemplate('site')
    if ('reason' in read1) throw new Error(read1.reason)
    expect(read1.template.prompts.map((prompt) => prompt.key)).toEqual(['id', 'name'])
    const text = await read(PAGE)
    expect(text).toContain('`orivon-sdk init my-site --template site`')
    expect(text).toContain('It asks two questions, `id` and `name`, each also a flag, and `--yes` takes the defaults.')
    expect(await read('templates/site/README.md')).toContain('`--yes` takes the default of every one you leave out and asks nothing.')
    expect(words.devSiteFolder('site', 4780)).toContain(words.devServeCommand('site', 4780))
    expect(text).toContain(`\`${words.devServeCommand('site', 4780)}\` and \`${words.devServeAddress(4780)}\``)
  })

  it('takes a project of plain pages in a folder, copying the visitor page and printing the tags, and tells a site at the root to move into a folder', async () => {
    const plain = temporary()
    cpSync(join(FRAMEWORK_TREES, 'plain'), plain, { recursive: true })
    const ran = await run(plain, ENV, 'init')
    expect(ran.out).toContain(words.initVisitorCopied('public/orivon-gate'))
    expect(ran.out.some((line) => line.startsWith('add these two tags to the <head> of each page of public/'))).toBe(true)
    const folders = FRAMEWORKS.find((one) => one.id === 'plain')?.site ?? []
    expect(folders).toEqual(['site', 'public', 'www', 'docs'])
    const atRoot = temporary()
    cpSync(join(FRAMEWORK_TREES, 'plain-at-root'), atRoot, { recursive: true })
    expect((await run(atRoot, ENV, 'init')).code).toBe(0)
    expect(JSON.parse(readFileSync(join(atRoot, 'orivon.json'), 'utf8'))).toEqual({ framework: 'html', gate: invited('root-site') })
    const text = await read(PAGE)
    expect(text).toContain('A project of plain pages with no `build` script, in `site/`, `public/`, `www/` or `docs/`, is taken the same way by `init`')
    expect(text).toContain('which copies the visitor page into the folder and prints the two tags to add to each page')
    expect(text).toContain('With its `index.html` at the root of the project, `init` writes `orivon.json` with `"framework": "html"` and the visitor page\'s `gate`')
  })

  it('names the questions and the flags for a framework the table lacks, the line it prints, and what `dev` says without a dev section', async () => {
    const text = await read(PAGE)
    for (const question of [words.initAskBuild, words.initAskOutput, words.initAskDev, words.initAskDevUrl]) expect(text, question).toContain(`\`${question}\``)
    expect(SITE_FLAGS).toEqual(['build', 'output', 'dev', 'dev-url'])
    expect(text).toContain('Each is also a flag, `--build`, `--output`, `--dev` and `--dev-url`')
    expect(text).toContain(`\`${words.initNoFramework}\``)
    const own = temporary()
    cpSync(join(FRAMEWORK_TREES, 'lookalike-build-script'), own, { recursive: true })
    const without = await run(own, ENV, 'init')
    expect(without.code).toBe(2)
    expect(without.err).toEqual([words.usageError(words.initNeedsAnswers(['--output']))])
    expect(text).toContain('For a project whose `package.json` has a `build` script and no framework of the table')
    const root = temporary()
    cpSync(join(FRAMEWORK_TREES, 'nothing'), root, { recursive: true })
    expect((await run(root, ENV, 'init')).err).toEqual([words.usageError(words.initScaffoldNeedsChoice)])
    const flagged = await run(root, ENV, 'init', '--build', 'make site', '--output', 'dist')
    expect(flagged.out[0]).toBe(words.initNoFramework)
    const dev = await run(root, ENV, 'dev')
    expect(dev.code).toBe(1)
    expect(dev.out.join('\n')).toContain(words.devNoDevSection)
    expect(text).toContain('with no terminal to ask, `init` names the missing ones and exits 2')
    expect(text).toContain('A project with a build and no `start` section is refused by `dev`, which says which two keys to add; `build` and `preview` need none.')
    expect(words.devNoDevSection).toContain('add start.command')
    expect(words.devNoDevSection).toContain('and start.url')
  })
})

describe('site-getting-started.md, the three calls of orivon-site', () => {
  const SNIPPET = async (): Promise<string> => {
    const body = fences(section(await read(PAGE), 'What your page imports')).find((one) => one.lang === 'js')?.body ?? ''
    expect(body.split('\n')[0]).toBe("import { siteState, grants, explain } from 'orivon-site'")
    return body.split('\n').slice(1).join('\n')
  }
  type Result = { state: string, granted: unknown, said: string[] }
  const AsyncFunction = Object.getPrototypeOf(async function () { /* only for its constructor */ }).constructor as new (...names: string[]) => (...given: unknown[]) => Promise<unknown>

  /** The page's own three calls, run against a fake Orivon in `options`: what they answered and what the page would have shown. */
  async function ran (options: Parameters<typeof createFakeOrivon>[0]): Promise<Result> {
    const said: string[] = []
    const fake = createFakeOrivon(options)
    const restore = fake.install()
    try {
      const body = `${await SNIPPET()}\nreturn { state, granted }`
      const result = await new AsyncFunction('siteState', 'grants', 'explain', 'showMessage', body)(site.siteState, site.grants, site.explain, (words: string) => said.push(words)) as { state: string, granted: unknown }
      return { ...result, said }
    } finally {
      restore()
    }
  }

  it('exports the three functions the page imports, and answers with no window, as in a server-rendering pass', async () => {
    for (const name of ['siteState', 'explain']) expect(typeof (site as Record<string, unknown>)[name], name).toBe('function')
    expect(typeof site.grants.request).toBe('function')
    expect(typeof (globalThis as Record<string, unknown>)['window']).toBe('undefined')
    expect(await site.siteState()).toBe('absent')
    expect(await read('packages/site/README.md')).toContain('every other global waits until a function is called')
    expect(await read(PAGE)).toContain('`orivon-site` is one file of plain JavaScript that needs no window, so it works in a server-rendering pass too.')
  })

  it('answers each of the four states the comment lists, and the first three of them are the ones the page describes', async () => {
    const states = ['absent', 'unregistered', 'registered', 'refused'] as const
    expect((await SNIPPET())).toContain("// 'absent' | 'unregistered' | 'registered' | 'refused'")
    for (const state of states) {
      const fake = createFakeOrivon({ state })
      const restore = fake.install()
      try {
        expect(await site.siteState(), state).toBe(state)
      } finally {
        restore()
      }
    }
    const text = await read(PAGE)
    expect(text).toContain('`siteState()` says what the page is to Orivon: `absent` outside it, `registered` once the site is accepted.')
  })

  it('asks for a capability and answers true when the person allows it and false when not, and says a failure in the browser\'s words', async () => {
    expect(await ran({ state: 'registered', answerRequests: 'accept' })).toEqual({ state: 'registered', granted: true, said: [] })
    expect(await ran({ state: 'registered', answerRequests: 'decline' })).toEqual({ state: 'registered', granted: false, said: [] })
    const failing = await ran({ state: 'registered', answerRequests: () => { throw Object.assign(new Error('refused'), { name: 'OrivonError', code: 'denied' }) } })
    expect(failing.granted).toBe(false)
    expect(failing.said).toEqual([site.explain(Object.assign(new Error('refused'), { code: 'denied' })).words])
    const text = await read(PAGE)
    expect(text).toContain('`grants.request({ capability })` asks for a capability the manifest declares and answers true or false.')
    expect(await read('docs/site-manifest.md')).toContain('`grants.request` answers false for anything else')
  })

  it('gives `explain` the code and one sentence of words, and the code `internal` to a failure that carries none', () => {
    const said = site.explain(Object.assign(new Error('x'), { code: 'denied' }))
    expect(Object.keys(said)).toEqual(['code', 'words'])
    expect(said.words.split('. ')).toHaveLength(1)
    expect(site.explain(new Error('no code')).code).toBe('internal')
  })
})
