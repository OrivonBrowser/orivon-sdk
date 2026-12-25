// What docs/site-frameworks.md promises, held to the code it describes. The table is made here from the rows `init` reads, and the
// page must hold exactly that text between its two markers: a row that changes makes this fail and print the table to paste. The
// configurations the page shows are run here (the function of Next's phase, the import map `build` warns of), and each sentence
// that repeats what a row of the table prints is tied to the words of the row. What was seen with a framework is not decided by
// this repository: the page says so, with the version, and the sentences that rest on a measurement alone are marked as such.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { FRAMEWORKS } from '../src/frameworks.ts'
import { DEFAULT_SETTINGS, makingOf } from '../src/project.ts'
import type { Framework } from '../src/frameworks.ts'
import { walkSite } from '../src/bundle/walk.ts'
import { answerRequest, holdSite } from '../src/preview/answer.ts'
import * as words from '../src/words.ts'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { anchorsOf, fences, page, read, section } from '../../../scripts/docs-site-support.ts'
import { ENV, builtCopy, projectFile } from './build-support.ts'
import { run, temporary } from './bundle-support.ts'
import { withoutInvite } from './init-invite-support.ts'

const PAGE = 'docs/site-frameworks.md'
const BEGIN = '<!-- frameworks-table:begin -->'
const END = '<!-- frameworks-table:end -->'

/** What the page says of each row's builds: a project made by the framework's own tool, taken through init, build, check and preview and opened in Orivon. */
const SEEN: Readonly<Record<string, string>> = {
  next: 'yes', nuxt: 'yes', sveltekit: 'yes', astro: 'yes', 'react-router': 'no', gatsby: 'no',
  angular: 'yes', cra: 'no', parcel: 'no', vite: 'React and Vue', plain: 'no build'
}

const quoted = (names: readonly string[]): string => names.map((name) => `\`${name}\``).join(', ')
const joined = (names: readonly string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1) as string}`)
const filled = (text: string): string => text.replace('{project}', '<project>').replace('{entry}', '<entry>')

/** How a row is detected, in the words of the table: dependencies first, then files, and a script that rules the row out. */
function detected (row: Framework): string {
  const dependencies = row.detect.flatMap((one) => ('dependency' in one ? [one.dependency] : []))
  const files = row.detect.flatMap((one) => ('file' in one ? [one.file.endsWith('.') ? `${one.file}*` : one.file] : []))
  return [
    ...(dependencies.length === 0 ? [] : [`dependency ${quoted(dependencies)}`]),
    ...(files.length === 0 ? [] : [`file ${quoted(files)}`]),
    ...(row.unlessScript === undefined ? [] : [`no \`${row.unlessScript}\` script`])
  ].join('; ')
}

/** The table of the page: one row for each row of `init`'s table, in its order. */
function generated (): string {
  return [
    '| Framework | Detected by | `build` runs, and writes | `dev` runs, and answers at | Seen | Confirmed |',
    '|---|---|---|---|---|---|',
    ...FRAMEWORKS.map((row) => {
      const build = row.build === undefined ? 'none: the pages are files' : `\`${filled(row.build.command)}\`, \`${filled(row.build.output)}\``
      const dev = row.dev === undefined ? 'none' : `\`${row.dev.command}\`, \`${row.dev.url}\``
      return `| ${row.name} | ${detected(row)} | ${build} | ${dev} | ${SEEN[row.id] as string} | ${row.confirmed ? 'yes' : 'no'} |`
    })
  ].join('\n')
}

const row = (id: string): Framework => FRAMEWORKS.find((one) => one.id === id) as Framework
const heading = async (title: string): Promise<string> => section(await page('site-frameworks'), title)
const UNDER = 'Opening under a path'

/** The paragraph of the part about opening under a path that starts with `**name.**`, with the code blocks after it up to the next such paragraph. */
async function under (name: string): Promise<string> {
  const text = await heading(UNDER)
  const from = text.indexOf(`\n**${name}.**`)
  expect(from, `a paragraph for ${name} under "${UNDER}"`).toBeGreaterThan(-1)
  const next = text.indexOf('\n**', from + 1)
  return text.slice(from, next === -1 ? undefined : next)
}

describe('site-frameworks.md, the table', () => {
  it('holds between its markers exactly the rows `init` reads, in their order, with how each is detected, built and served', async () => {
    const text = await read(PAGE)
    const from = text.indexOf(BEGIN)
    const to = text.indexOf(END)
    expect(from, 'the begin marker').toBeGreaterThan(-1)
    expect(to, 'the end marker').toBeGreaterThan(from)
    expect(text.slice(from + BEGIN.length, to).trim(), `replace what stands between the markers of ${PAGE} with:\n\n${generated()}\n`).toBe(generated())
  })

  it('names a build for each row it says was seen, and names the rows nobody built as the rows it says were not', async () => {
    expect(Object.keys(SEEN)).toEqual(FRAMEWORKS.map((one) => one.id))
    const text = await read(PAGE)
    const unbuilt = FRAMEWORKS.filter((one) => SEEN[one.id] === 'no').map((one) => one.name)
    expect(unbuilt).toEqual(['React Router', 'Gatsby', 'Create React App', 'Parcel'])
    expect(text).toContain(`${joined(unbuilt)} were not built: their rows are the framework's documentation as \`init\` prints it.`)
    expect(text).toContain('Each section says which settings the build had, those of [Opening under a path](#opening-under-a-path) or not.')
  })

  it('says init tries the rows in the order of the table, and that a script of the project is written in place of the row\'s command, with its name, for a framework built by its commands', async () => {
    const text = await read(PAGE)
    expect(text).toContain('`init` tries the rows in this order and takes the first that matches, so a framework built on another comes first.')
    const root = temporary()
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'app', dependencies: { astro: '5' }, scripts: { dev: 'astro dev', build: 'astro check && astro build' } }))
    const ran = await run(root, ENV, 'init')
    expect(ran.out).toContain(words.initBuildLine('npm run build', 'dist', { name: 'build', runs: 'astro build' }))
    expect(text).toContain('[site-init.md](site-init.md#init-in-a-project) says what it writes.')
    expect(await read('docs/site-init.md')).toContain("Where a script of your `package.json` runs the command a row gives, `build` and `start` are written as the script's run (`npm run build`), and the line `init` prints names the script.")
    expect(text).toContain('It edits no file of the framework: the settings a row needs are printed for you to apply.')
    expect(readFileSync(join(root, 'orivon.json'), 'utf8')).toContain('"command": "npm run build"')
  })
})

describe('site-frameworks.md, Vite', () => {
  it('names the setting the row prints in the part about opening under a path only, and the script the React template builds with', async () => {
    const text = await heading('Vite')
    expect(row('vite').underPath).toContain("set base: './' in vite.config.* (in the object defineConfig takes)")
    expect(await under('Vite')).toContain("`base: './'` in `vite.config.*`, in the object `defineConfig` takes")
    expect(text).not.toContain("base: './'")
    expect(await read('docs/site-start.md')).toContain('`tsc -b && vite build`')
  })

  it('says why a route of two parts is blank with relative addresses: the browser asks for them beside the route, and the site answers 404', async () => {
    const asked = (route: string, address: string): string => new URL(address, `http://127.0.0.1:4781${route}`).pathname
    expect(asked('/about', './assets/app.js')).toBe('/assets/app.js')
    expect(asked('/inbox/42', './assets/app.js')).toBe('/inbox/assets/app.js')
    expect(asked('/inbox/42', '/assets/app.js')).toBe('/assets/app.js')
    const root = temporary()
    mkdirSync(join(root, 'assets'))
    writeFileSync(join(root, 'index.html'), '<!doctype html>\n')
    writeFileSync(join(root, 'assets', 'app.js'), 'x\n')
    const walked = walkSite(root)
    expect(walked.problems).toEqual([])
    const held = holdSite(walked.files, 'index.html')
    const answer = (path: string): number => answerRequest(held, `http://127.0.0.1:4781${path}`, new Headers()).status
    expect([answer('/assets/app.js'), answer('/inbox/assets/app.js')]).toEqual([200, 404])
    const intro = await heading(UNDER)
    expect(intro).toContain('`./assets/app.js` at `/inbox/42` is asked for as `/inbox/assets/app.js`, a file the site lacks')
    expect(intro).toContain('A route of two parts does not load, and for Next.js and Astro neither does a page in a folder.')
    expect(row('next').underPath).toContain('a page in a folder (about/index.html, which trailingSlash: true writes) is blank')
    expect(row('astro').underPath).toContain('a page in a folder (about/index.html) is blank')
    expect(await under('Vite')).toContain('Cost seen: a React Router project built with it showed `/` and `/about` and a blank page at `/inbox/42`, typed or reloaded, in `preview` and installed')
    expect(await read('docs/site-routing.md')).toContain('Seen with a Vite project and React Router, routes `/`, `/about` and `/inbox/42`, typed, reloaded and by a click, in `preview` and installed.')
    expect(await heading('Vite')).not.toContain('A React Router project built with no `base`')
  })

  it('writes the framework alone for the React template\'s project, whose build script runs a type check before Vite, and says build runs Vite and not that script', async () => {
    const root = temporary()
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'app', devDependencies: { vite: '1' }, scripts: { build: 'tsc -b && vite build' } }))
    const ran = await run(root, ENV, 'init')
    expect(withoutInvite(JSON.parse(readFileSync(join(root, 'orivon.json'), 'utf8')) as Record<string, unknown>)).toEqual({ framework: 'vite' })
    expect(ran.out.filter((line) => line.startsWith('build: '))).toEqual([])
    expect(await read('docs/site-start.md')).toContain('`build` runs Vite, not your `build` script (`tsc -b && vite build` in the React template), so run the type check yourself.')
    expect(await heading('Vite')).not.toContain('`build` runs Vite')
  })
})

describe('site-frameworks.md and site-start.md, Next.js built by its own commands and through the adapter', () => {
  const nextProject = (settings: Partial<typeof DEFAULT_SETTINGS>): Parameters<typeof makingOf>[0] => ({ dir: '/p', file: null, settings: { ...DEFAULT_SETTINGS, framework: 'next', ...settings }, manifestSource: {}, packageJson: { dependencies: { next: '16' } }, stateDir: '/p/.orivon', outDir: '/p/dist' })

  it('tells the two apart by `build` in orivon.json: the template and a project `init` ran in write none and are made by the adapter, one that writes `next build` is made by that command', async () => {
    expect(makingOf(nextProject({}))?.maker).toBe('next')
    expect(makingOf(nextProject({ build: { command: 'next build', output: 'out' } }))?.maker).toBe('command')
    expect(JSON.parse(readFileSync(join(REPO_ROOT, 'templates/web3site-next/orivon.json'), 'utf8'))).toEqual({ framework: 'next' })
    const root = temporary()
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'app', dependencies: { next: '16.5.1' }, scripts: { build: 'next build', dev: 'next dev' } }))
    await run(root, ENV, 'init')
    expect(withoutInvite(JSON.parse(readFileSync(join(root, 'orivon.json'), 'utf8')) as Record<string, unknown>)).toEqual({ framework: 'next' })
    const text = await heading('Next.js')
    expect(text).toContain('**A project `init` ran in**, new or one that exists, writes no `build`: the SDK builds it through its own Next.js and moves the export to `.orivon/raw`, so no `out` is left.')
    expect(text).toContain('First it stops on each setting still missing, with the line to add ([site-start.md](site-start.md#nextjs)); the scaffold of `create-next-app` 16.4.6 sets two, `cacheComponents` and `partialPrefetching`, to remove.')
    expect(text).toContain('**A project that writes `build`** is built by that command')
    expect(anchorsOf(await read('docs/site-start.md'))).toContain('nextjs')
  })

  it('says on the page of `start` what the adapter runs, asks of the configuration, and does with the export, as the adapter and its words do', async () => {
    const text = await read('docs/site-start.md')
    for (const part of [
      'Next.js is started and built through the project\'s own Next.js, which must be installed',
      '`start` runs `next dev` on this computer alone at a free port behind the proxy, and `build` runs `next build`; neither runs a script of your `package.json`',
      'passes through `withOrivon` from `orivon-sdk/next` and sets `output: "export"`',
      'Before Next.js runs, both read `next.config.*` and `package.json` and stop with one problem for each setting still missing, which names the file, the line where it goes when the file shows one, and the line to add: `withOrivon(...)` around the export, `output: "export"`, no `cacheComponents: true` or `partialPrefetching: true`, which a static export stops with, and `orivon-sdk` in `devDependencies`',
      'A project with no Next.js installed stops with one finding that names `package.json`; a configuration the check cannot read whole (one made in another file) stops after Next.js ran, in the same words',
      '`withOrivon` sets `images: { unoptimized: true }` where the configuration writes a static export and names no image loader',
      'and `trailingSlash: true` where it sets none, so a route is written as `about/index.html`, which Orivon opens at `/about` and `/about/` and a static host at `/about/`; a configuration that sets `trailingSlash: false` keeps it, and `build` says so after it ran',
      '`build` takes the export from `out`, or from the `distDir` the configuration names, and moves it to `.orivon/raw`',
      '`init` in a Next.js project that exists writes `framework` alone, so the project is made this way, and says in one line how many settings are still missing'
    ]) expect(text, part).toContain(part)
    expect(words.adaptersNoNext).toContain('next is not installed in it')
    expect(words.adaptersNextNotWrapped).toContain("import { withOrivon } from 'orivon-sdk/next'")
    expect(words.adaptersNextNoExport).toContain("add output: 'export' to the configuration")
    expect(words.adaptersNextWrap('nextConfig', false)).toContain('add withOrivon(...) around the export')
    expect(words.adaptersNextRemove('cacheComponents')).toContain('remove cacheComponents: true')
    const held = await read('packages/sdk/tests/next-adapter.test.ts')
    for (const part of ["expect(existsSync(join(project.dir, 'out'))).toBe(false)", "distDir: 'site'", 'checks the project before Next.js runs, in a build and a start', 'ends with one finding for a configuration that does not call withOrivon', 'own dev server on this computer alone, at a free port']) expect(held, part).toContain(part)
    const checked = await read('packages/sdk/tests/next-check.test.ts')
    for (const part of ['asks to remove cacheComponents and partialPrefetching', 'takes orivon-sdk as there when a dependency list names it']) expect(checked, part).toContain(part)
    expect(await read('packages/sdk/tests/next-config.test.ts')).toContain('files as they are in a static export whose images name no loader')
    expect(await read('packages/sdk/tests/next-config.test.ts')).toContain('writes each route as a folder with its index.html in a static export whose configuration sets no trailingSlash')
    expect(words.adaptersNextFlat).toContain('kept trailingSlash: false as your Next.js configuration sets it')
  })
})

describe('site-frameworks.md, Next.js', () => {
  const BLOCKS = async (): Promise<{ ts: string, mjs: string }> => {
    const found = fences(await under('Next.js'))
    return { ts: found.find((one) => one.lang === 'ts')?.body ?? '', mjs: found.find((one) => one.lang === 'js')?.body ?? '' }
  }

  /** The default export of a configuration block: its type stripped, and the constant it imports from next/constants made one the test can name. */
  async function configOf (block: string, typed: boolean): Promise<(phase: string) => Record<string, unknown>> {
    const source = typed ? ts.transpileModule(block, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText : block
    const file = join(temporary(), 'next.config.mjs')
    writeFileSync(file, source.replace(/^import \{ PHASE_PRODUCTION_BUILD \} from "next\/constants(?:\.js)?";$/m, 'const PHASE_PRODUCTION_BUILD = "phase-production-build";'))
    return ((await import(pathToFileURL(file).href)) as { default: (phase: string) => Record<string, unknown> }).default
  }

  /** The codes of the problems TypeScript finds in a `next.config.ts` with its strict setting, with the `next` module left unresolved. */
  function problemCodes (source: string): number[] {
    const options: ts.CompilerOptions = { noEmit: true, noImplicitAny: true, noLib: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, types: [] }
    const host = ts.createCompilerHost(options)
    const original = host.getSourceFile.bind(host)
    host.getSourceFile = (name, ...rest) => (name === 'next.config.ts' ? ts.createSourceFile(name, source, ts.ScriptTarget.ES2022) : original(name, ...rest))
    host.fileExists = (name) => name === 'next.config.ts'
    return ts.getPreEmitDiagnostics(ts.createProgram(['next.config.ts'], options, host)).map((one) => one.code)
  }

  it('shows the configuration for next.config.ts and for next.config.mjs, each importing the phase from the name that file type finds', async () => {
    const { ts: typed, mjs } = await BLOCKS()
    expect(typed).toContain('import { PHASE_PRODUCTION_BUILD } from "next/constants";')
    expect(mjs).toContain('import { PHASE_PRODUCTION_BUILD } from "next/constants.js";')
    expect(typed).toContain('(phase: string): NextConfig')
    expect(mjs).toContain('export default (phase) =>')
  })

  it('runs as the row says: output export, and assetPrefix "." for the production build only, so no other phase has one', async () => {
    const { ts: typed, mjs } = await BLOCKS()
    for (const [block, isTyped] of [[typed, true], [mjs, false]] as const) {
      const config = await configOf(block, isTyped)
      expect(config('phase-production-build')).toEqual({ output: 'export', assetPrefix: '.' })
      expect(config('phase-development-server')).toEqual({ output: 'export', assetPrefix: undefined })
      expect(config('phase-production-server').assetPrefix).toBeUndefined()
    }
    expect(row('next').staticSite).toContain("set output: 'export' in next.config.*")
    expect(row('next').underPath).toContain("add assetPrefix: '.' for the production build only, as a function of the phase")
  })

  it('has TypeScript refuse the phase with no type, which is the first trap the page names, and accept the one with it', async () => {
    const { ts: typed } = await BLOCKS()
    expect(problemCodes(typed.replace('(phase: string)', '(phase)'))).toContain(7006)
    expect(problemCodes(typed)).not.toContain(7006)
    const text = await under('Next.js')
    expect(text).toContain('`(phase)` with no type fails the type check of `next build` in a `.ts` file')
    expect(text).toContain('`next/constants` with no `.js` is not found in an `.mjs`')
  })

  it('is the section the row names, and the row still says what the page leans on: the public files, the icon and the root of an origin', async () => {
    expect(row('next').underPath).toContain('are in section Opening under a path of docs/site-frameworks.md of the SDK')
    expect(anchorsOf(await read(PAGE))).toContain('opening-under-a-path')
    expect(row('next').staticSite).toContain("the scaffold's cacheComponents and partialPrefetching must be removed: the build fails with them")
    expect(row('next').underPath).toContain('addresses of public/ files written in components (/next.svg) and the icon stay root-absolute')
    const text = await heading('Next.js')
    expect(text).toContain('the scaffold of `create-next-app` 16.4.6 sets two, `cacheComponents` and `partialPrefetching`, to remove')
    expect(words.adaptersNextRemove('cacheComponents')).toContain('the build stops at the export')
    expect(await under('Next.js')).toContain('so set `trailingSlash: false` (`withOrivon` sets `true`)')
    expect(row('next').underPath).toContain('set trailingSlash: false, which withOrivon otherwise sets to true, and Next writes about.html beside _next/')
  })

  it('moves the three inline scripts of a page that run one after another into one file, as the page says for Next, and writes the SDK\'s own output beside Next\'s `out` for a project that writes `build`', async () => {
    const inline = '<script>self.__next_r="a"</script><script>self.__next_f=[]</script><script>self.__next_f.push([1,"b"])</script>'
    const root = temporary()
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'next-app', dependencies: { next: '16' } }))
    writeFileSync(join(root, '.gitignore'), 'node_modules\n')
    expect((await run(root, ENV, 'init')).out).toContain(words.initIgnored(['dist/', '.orivon/*', '!.orivon/visitor-page/']))
    writeFileSync(join(root, 'orivon.json'), JSON.stringify({ framework: 'next', build: { command: 'next build', output: 'out' } }))
    mkdirSync(join(root, 'out'))
    writeFileSync(join(root, 'out', 'index.html'), `<!doctype html><html><head>${inline}</head><body></body></html>`)
    const built = await run(root, ENV, 'build', '--no-run')
    expect(built.out).toContain(words.buildPrepared(1, 1, 0))
    expect(built.out).toContain(words.buildCopied('out', 'dist', 1))
    const text = await heading('Next.js')
    expect(text).toContain('**A project that writes `build`** is built by that command: set `output: "export"`, and `next build` writes `out`, with `dist` beside it.')
    expect(text).toContain('moved 12 inline scripts, three a page')
  })
})

describe('site-frameworks.md, Next.js, what repeats', () => {
  it('says Next writes a random build id, that `generateBuildId` stops it, and points at the page that holds the code', async () => {
    expect(await heading('Next.js')).toContain('Two builds of the same source gave two bundle hashes, because Next writes a random build id into every page; `generateBuildId` stops it ([site-repeatable-builds.md](site-repeatable-builds.md)).')
    expect(row('next').repeatable).toContain('set generateBuildId in next.config.*')
  })
})

describe('site-frameworks.md, Nuxt', () => {
  it('names the variable and the import map as the rows do, and says init writes the command with no variable, as a script when the project has one', async () => {
    const text = await heading('Nuxt')
    expect(row('nuxt').underPath).toContain('NUXT_APP_BASE_URL=./ in the environment of the build writes the entry and the chunks as ./_nuxt/...')
    expect(text).not.toContain('NUXT_APP_BASE_URL')
    expect(await under('Nuxt')).toContain('`NUXT_APP_BASE_URL=./` in the environment of the build writes the entry and the chunks as `./_nuxt/...`')
    expect(row('nuxt').staticSite).toContain('set experimental: { entryImportMap: false } in nuxt.config')
    expect(row('nuxt').build?.command).toBe('nuxt generate')
    expect(text).toContain('Build with `nuxt generate` (`init` writes it, or `npm run generate`)')
    expect(fences(text).some((one) => one.body.includes('experimental: { entryImportMap: false }'))).toBe(true)
    const root = temporary()
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'nuxt-app', dependencies: { nuxt: '4' }, scripts: { build: 'nuxt build', generate: 'nuxt generate', dev: 'nuxt dev' } }))
    await run(root, ENV, 'init')
    expect(JSON.parse(readFileSync(join(root, 'orivon.json'), 'utf8')).build.command).toBe('npm run generate')
  })

  it.skipIf(process.platform === 'win32')('has `build` run the command as written, so a variable in front of it is in the environment of the framework\'s own build', async () => {
    const root = builtCopy()
    writeFileSync(join(root, 'make-site.mjs'), `${readFileSync(join(root, 'make-site.mjs'), 'utf8')}writeFileSync('build/env.txt', process.env.NUXT_APP_BASE_URL ?? 'unset')\n`)
    projectFile(root, { build: { command: 'NUXT_APP_BASE_URL=./ node make-site.mjs', output: 'build' } })
    expect((await run(root, ENV, 'build')).code).toBe(0)
    expect(readFileSync(join(root, 'build/env.txt'), 'utf8')).toBe('./')
    expect(await read('docs/cli-site.md')).toContain('your `build.command` through the system shell')
    expect(await under('Nuxt')).toContain('`orivon-sdk build` runs `build.command` as written, so a variable goes in front of it in `orivon.json`')
    expect(await under('Nuxt')).toContain('`init` writes none.')
    expect(row('nuxt').build?.command).toBe('nuxt generate')
  })

  it('has `build` warn of an inline import map on the page and `check` stop with a problem, as the page says', async () => {
    const root = temporary()
    const manifest = { id: 'com.acme.nuxt', name: 'Nuxt', version: '0.1.0', capabilities: {} }
    mkdirSync(join(root, 'dist'))
    writeFileSync(join(root, 'dist', 'index.html'), '<!doctype html>\n<html>\n<head>\n<script type="importmap">{"imports":{"#entry":"./_nuxt/entry.js"}}</script>\n</head>\n<body></body>\n</html>\n')
    writeFileSync(join(root, 'orivon.json'), JSON.stringify({ build: { command: 'true', output: 'dist' }, gate: 'off', ...manifest }))
    const built = await run(root, ENV, 'build', '--no-run')
    const checked = await run(root, ENV, 'check')
    expect(built.out.some((line) => line.startsWith('warning ') && line.includes('an inline import map will not run in Orivon'))).toBe(true)
    expect(checked.out.some((line) => line.startsWith('problem ') && line.includes('an inline import map will not run in Orivon'))).toBe(true)
    expect(checked.code).toBe(1)
    expect(words.pageImportMap(4)).toContain('an inline import map will not run in Orivon')
    expect(await heading('Nuxt')).toContain('`build` warns of it on each page and `check` stops with a problem')
  })

  it('says what a second page showed with and without the base setting', async () => {
    const text = await heading('Nuxt')
    const path = await under('Nuxt')
    expect(text).toContain('with none, a project of two pages built four, the second as `about/index.html`, and a click to it, back and a click again worked in `preview` and installed')
    expect(row('nuxt').routing).toContain("Nuxt's router sets the address to the route of the page it was given, so where the entry page answers for another address (a reload of /about in orivon-sdk preview, for a second page built as the file about.html) the visitor ends on the first page at /; the default build, which writes about/index.html, ends a reload at /about on the about page at /about/")
    expect(text).toContain('and a click to it, back and a click again worked in `preview` and installed, and a reload at `/about` ended on that page at `/about/` ([site-folder-pages.md](site-folder-pages.md)).')
    expect(text).toContain("Nuxt's router sets the address to the route of the page it was given, so where the entry answers for another address (a reload at `/about` of a second page built as the file `about.html`, in `preview` and installed) the visitor ends on the first page at `/`; the cause is Nuxt's, since Orivon answered the entry.")
    for (const part of ['It does not open Nuxt under a path (section Nuxt), and it costs the second page', '`nuxt generate` stopped on `/./about (404)`', "Nuxt's router replaced the address, with no new document"]) expect(path, part).toContain(part)
    expect(`${text}${path}`).not.toContain('being measured')
  })

  it('says two builds gave two bundle hashes for three reasons, none of them a setting for the third, and points at the page that holds them', async () => {
    const text = await heading('Nuxt')
    expect(text).toContain('Two builds of the same source gave two bundle hashes, for three reasons, and no setting of Nuxt was found for the third ([site-repeatable-builds.md](site-repeatable-builds.md)).')
    expect(text).not.toContain('_payload.json?_b=')
    expect(row('nuxt').repeatable).toContain('no setting of Nuxt was found for prerenderedAt')
  })
})

describe('site-frameworks.md, SvelteKit', () => {
  it('shows the two steps, the hash router in the file the row names, and says the line of the layout is for the default router only', async () => {
    const text = await heading('SvelteKit')
    const [options] = fences(text).filter((one) => one.lang === 'ts').map((one) => one.body)
    expect(options).toBe("sveltekit({ adapter: adapter(), router: { type: 'hash' } })")
    const said = row('sveltekit').staticSite as string
    expect(said).toContain("router: { type: 'hash' } in the options sveltekit() takes in vite.config.ts (svelte.config.js before SvelteKit 3), and no export const prerender = true: the hash router turns prerendering off and SvelteKit stops the build for that line under it")
    expect(said).toContain('only with the default router does the adapter ask for it, in src/routes/+layout.ts (+layout.js in a JavaScript project; create the file when the project has none)')
    expect(said).toContain('"all routes must be fully prerenderable"')
    expect(row('sveltekit').underPath).toContain('leave paths.relative at its default, true')
    expect(said).toContain('are in section SvelteKit of docs/site-frameworks.md of the SDK')
    expect(anchorsOf(await read(PAGE))).toContain('sveltekit')
    for (const part of ['`npm install -D @sveltejs/adapter-static`', '`@sveltejs/adapter-auto`', 'The hash router turns server rendering and prerendering off, so leave `export const prerender = true` out: SvelteKit stops the build for it (kit 3.5.3)', 'Only the default router needs the line, in `src/routes/+layout.ts` (`+layout.js` in a JavaScript project), or the adapter stops it with "all routes must be fully prerenderable"']) expect(text, part).toContain(part)
  })

  it('says in the row of routing, as the section does, that the hash router turns server rendering and prerendering off, so the line is an error with it', async () => {
    const text = await heading('SvelteKit')
    expect(row('sveltekit').routing).toContain("router: { type: 'hash' } keeps the route after # (it turns server rendering and prerendering off, so export const prerender = true is an error with it); with the default router its prerendered pages refer to their files by relative addresses")
    expect(text).toContain('The hash router turns server rendering and prerendering off')
  })

  it('says what a route of two parts showed, as the file `inbox/42.html` and as the route, with the address the browser asked for', async () => {
    const text = await under('SvelteKit')
    expect(new URL('./_app/version.json', 'http://127.0.0.1:4781/inbox/42').pathname).toBe('/inbox/_app/version.json')
    for (const part of ['`paths.relative` is `true` by default and writes `./_app/...`', 'a route of two parts built as `inbox/42.html` showed its page when typed as `/inbox/42.html`', "typed as `/inbox/42` it showed the home page's markup with no script run", '`./_app/...` files asked for as `/inbox/_app/...` and answered 404']) expect(text, part).toContain(part)
  })

  it('says what the version name does in a clause, with the setting the row of repeatable builds names, and no longer calls it provisional', async () => {
    const text = await heading('SvelteKit')
    expect(text).toContain('`_app/version.json` holds the build time, so every build has another bundle hash; `version: { name: ... }` stops it ([site-repeatable-builds.md](site-repeatable-builds.md)).')
    expect(row('sveltekit').repeatable).toContain('set version: { name: ... } in the options sveltekit() takes in vite.config.ts')
    expect(text).not.toContain('Provisional')
    expect(text).not.toContain('kit.version.name')
  })
})

describe('site-frameworks.md, Astro and Angular', () => {
  it('shows the one block with both settings, each named as the rows name it', async () => {
    const text = await under('Astro')
    const [block] = fences(text).map((one) => one.body)
    expect(block).toContain("build: { assetsPrefix: '.', format: 'file' }")
    expect(row('astro').underPath).toContain("build: { assetsPrefix: '.' } in astro.config.*")
    expect(row('astro').routing).toContain("build.format: 'file' writes about.html, and 'directory', the default, writes about/index.html")
    expect(row('astro').underPath).toContain("base: './' writes /./_astro/, which the browser reads as /_astro/")
    expect(row('astro').underPath).toContain('addresses a page writes itself (/favicon.svg) stay root-absolute')
    expect(text).toContain("`base: './'` writes `/./_astro/`, which the browser reads as `/_astro/`")
  })

  it('moves the small inline module script of an Astro page into a file', async () => {
    const root = temporary()
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'astro-app', dependencies: { astro: '7' } }))
    await run(root, ENV, 'init')
    mkdirSync(join(root, 'dist'))
    writeFileSync(join(root, 'dist', 'index.html'), '<!doctype html><html><head><script type="module">document.documentElement.dataset.marker = "x"</script></head><body></body></html>')
    expect((await run(root, ENV, 'build', '--no-run')).out).toContain(words.buildPrepared(1, 1, 0))
  })

  it('names the Angular setting as the row does and says the row stays unconfirmed exactly while its flag is false', async () => {
    const text = await heading('Angular')
    expect(row('angular').underPath).toContain('set <base href="./"> in src/index.html')
    expect(row('angular').underPath).toContain('ng build --base-href ./ is the flag form')
    expect(row('angular').routing).toContain('withHashLocation()')
    expect(row('angular').build?.output).toBe('dist/{project}/browser')
    expect(await under('Angular')).toContain('`<base href="./">` in `src/index.html`')
    expect(text.includes('the row stays unconfirmed'), 'the sentence stays only while the flag is false').toBe(!row('angular').confirmed)
    expect(words.initUnconfirmed('Angular')).toContain('is not confirmed against the current documentation of Angular')
  })
})

describe('site-frameworks.md, opening under a path', () => {
  it('holds the settings for relative addresses in that part alone, one paragraph for each row that has one, each with what it costs', async () => {
    const text = await read(PAGE)
    const part = await heading(UNDER)
    const elsewhere = text.replace(part, '')
    for (const setting of ["base: './'", 'NUXT_APP_BASE_URL', 'assetsPrefix', '<base href', 'assetPrefix: "."', 'paths.relative: false']) {
      expect(part, setting).toContain(setting)
      expect(elsewhere, setting).not.toContain(setting)
    }
    for (const [name, cost] of [['Vite', 'Cost seen'], ['Next.js', 'Cost:'], ['Nuxt', 'it costs'], ['SvelteKit', 'Cost seen'], ['Astro', 'blank for a page in a folder']] as const) expect(await under(name), name).toContain(cost)
    expect(part).toContain('Apply a setting below only for a site that must open under a path and has neither a route of two parts nor a page in a folder.')
  })

  it('says the two tiers in the paragraph ahead of the settings: the defaults from the root, and relative addresses with a hash router, what was seen under a path and what was not run', async () => {
    const part = await heading(UNDER)
    const first = part.slice(0, part.indexOf('\n**Vite.**'))
    for (const text of [
      'serve a site at the root of an address, where the addresses Vite, Next.js, Nuxt and Astro write with no setting, from the root, find their files at every depth and a history router needs no setting',
      'SvelteKit writes relative addresses by default (its paragraph below).',
      'Only a path such as a gateway\'s `/ipfs/<cid>/` needs relative ones, and they cost',
      'A hash router (`/#/inbox/42`) has no route of two parts, and its deep link needs no rule on any server, since a server is never sent what follows the `#`; it was not run under a path, where a history router showed no route with either kind of address.'
    ]) expect(first, text).toContain(text)
    expect(words.fwViteRouting).toContain('hash routing (/#/inbox/42) keeps its route after the #, which no server is sent, so it needs no rule anywhere')
    expect(words.fwViteRouting).toContain("under a gateway's /ipfs/<cid>/ no history router showed a route with either kind of address")
    expect(row('sveltekit').underPath).toContain('leave paths.relative at its default, true')
    expect(first).not.toContain('For relative asset addresses')
  })

  it('names the line `init` prints in place of the settings, and the pages that link to the part by its anchor', async () => {
    expect(words.initAddressesLine('x')).toMatch(/^Addresses: /)
    expect(words.ADDRESSES_FROM_ROOT).toContain('see section Opening under a path of docs/site-frameworks.md of the SDK')
    expect(await heading(UNDER)).toContain('`init` applies none of them: its line `Addresses` points here.')
    expect(anchorsOf(await read(PAGE))).toContain('opening-under-a-path')
    expect(await read(PAGE)).toContain('[Opening under a path](#opening-under-a-path)')
    expect(await read('docs/site-getting-started.md')).toContain('(site-frameworks.md#opening-under-a-path)')
    expect(await read('docs/site-routing.md')).toContain('[site-frameworks.md](site-frameworks.md#opening-under-a-path)')
  })
})

describe('site-frameworks.md, the page as a whole', () => {
  it('says which Orivon it holds for, and links the start page and the routing page by an anchor that exists', async () => {
    const text = await read(PAGE)
    expect(text).toContain('Everything here holds for the Orivon this SDK version is synced to')
    for (const [target, fragment] of [['versioning', 'the-orivon-it-is-synced-to'], ['site-routing', 'addresses-of-scripts-and-style-sheets']] as const) {
      expect(text).toContain(`(${target}.md#${fragment})`)
      expect(anchorsOf(await page(target))).toContain(fragment)
    }
    expect(text).toContain('[site-getting-started.md](site-getting-started.md)')
    expect(await read('docs/site-getting-started.md')).toContain('(site-frameworks.md')
  })

  it('has the two pages that send a reader to it name it, and names no row the table lacks', async () => {
    expect(await read('docs/site-routing.md')).toContain('(site-frameworks.md#opening-under-a-path)')
    expect(await read('docs/cli-site.md')).toContain('(site-frameworks.md)')
    const names = [...(await read(PAGE)).matchAll(/^## (.+)$/gm)].map((match) => match[1])
    expect(names).toEqual(['The rows', 'Vite', 'Next.js', 'Nuxt', 'SvelteKit', 'Astro', 'Angular', UNDER])
  })
})
