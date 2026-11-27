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
import type { Framework } from '../src/frameworks.ts'
import * as words from '../src/words.ts'
import { anchorsOf, fences, page, read, section } from '../../../scripts/docs-site-support.ts'
import { ENV, builtCopy } from './build-support.ts'
import { run, temporary } from './bundle-support.ts'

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
  })

  it('says init tries the rows in the order of the table, and that a script of the project is written in place of the row\'s command, with its name', async () => {
    const text = await read(PAGE)
    expect(text).toContain('`init` tries the rows in this order and takes the first that matches, so a framework built on another comes first.')
    const root = temporary()
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'app', devDependencies: { vite: '1' }, scripts: { dev: 'vite', build: 'tsc -b && vite build' } }))
    const ran = await run(root, ENV, 'init')
    expect(ran.out).toContain(words.initBuildLine('npm run build', 'dist', { name: 'build', runs: 'vite build' }))
    expect(text).toContain("the script's run (`npm run build`) and its name in the line it prints")
    expect(text).toContain('It edits no file of the framework: the one setting a row needs is printed for you to apply.')
    expect(readFileSync(join(root, 'orivon-sdk.json'), 'utf8')).toContain('"command": "npm run build"')
  })
})

describe('site-frameworks.md, Vite', () => {
  it('names the setting the row prints, and the script the React template builds with, which init writes in place of the bare command', async () => {
    const text = await heading('Vite')
    expect(row('vite').relative).toContain("set base: './' in vite.config.* (in the object defineConfig takes)")
    expect(text).toContain("`base: './'` in `vite.config.*`, in the object `defineConfig` takes")
    expect(text).toContain('`tsc -b && vite build`')
  })

  it('says why a route of two parts is blank with relative addresses: the browser asks for them beside the route, which the site lacks', async () => {
    const asked = (route: string, address: string): string => new URL(address, `http://127.0.0.1:4781${route}`).pathname
    expect(asked('/about', './assets/app.js')).toBe('/assets/app.js')
    expect(asked('/inbox/42', './assets/app.js')).toBe('/inbox/assets/app.js')
    expect(asked('/inbox/42', '/assets/app.js')).toBe('/assets/app.js')
    const text = await heading('Vite')
    expect(text).toContain("`./assets/app.js` is asked for as `/inbox/assets/app.js`, and answered 404")
    expect(text).toContain('A route of two parts is the case of a page in a folder ([site-routing.md](site-routing.md#addresses-of-scripts-and-style-sheets))')
    expect(await read('docs/site-routing.md')).toContain('**A page in a folder is blank with a relative prefix.**')
    expect(text).toContain('With no `base` all three showed')
  })

  it('writes the React template\'s script and no other, as the page says: a project whose scripts name no row command gets the row\'s own', async () => {
    const root = temporary()
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'app', devDependencies: { vite: '1' }, scripts: { build: 'tsc -b && vite build' } }))
    const ran = await run(root, ENV, 'init')
    expect(JSON.parse(readFileSync(join(root, 'orivon-sdk.json'), 'utf8')).build).toEqual({ command: 'npm run build', output: 'dist' })
    expect(ran.out.filter((line) => line.startsWith('build: '))).toEqual(['build: npm run build writes dist (your package.json script "build", which runs vite build)'])
  })
})

describe('site-frameworks.md, Next.js', () => {
  const BLOCKS = async (): Promise<{ ts: string, mjs: string }> => {
    const found = fences(await heading('Next.js'))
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
    const said = row('next').relative
    expect(said).toContain("set output: 'export' in next.config.*")
    expect(said).toContain("assetPrefix: '.' for the production build only, as a function of the phase")
  })

  it('has TypeScript refuse the phase with no type, which is the first trap the page names, and accept the one with it', async () => {
    const { ts: typed } = await BLOCKS()
    expect(problemCodes(typed.replace('(phase: string)', '(phase)'))).toContain(7006)
    expect(problemCodes(typed)).not.toContain(7006)
    const text = await heading('Next.js')
    expect(text).toContain('`(phase)` with no type fails the type check of `next build` in a `.ts` file')
    expect(text).toContain('`next/constants` with no `.js` is not found in an `.mjs`')
  })

  it('is the section the row names, and the row still says what the page leans on: the public files, the icon and the root of an origin', async () => {
    expect(row('next').relative).toContain('is in section Next.js of docs/site-frameworks.md of the SDK')
    expect(anchorsOf(await read(PAGE))).toContain('nextjs')
    const said = row('next').relative
    for (const part of ["the scaffold's cacheComponents and partialPrefetching must be removed: the build fails with them", 'addresses of public/ files written in components (/next.svg) and the icon stay root-absolute']) expect(said, part).toContain(part)
    const text = await heading('Next.js')
    expect(text).toContain('`cacheComponents` and `partialPrefetching`: remove both, or the build fails')
    expect(text).toContain('leave `trailingSlash` at `false`')
    expect(row('next').routing).toContain('leave trailingSlash at its default, false, and Next writes about.html beside _next/')
  })

  it('moves the inline scripts of a page into files, as the page says three a page do for Next, and writes the SDK\'s own output beside Next\'s `out`', async () => {
    const inline = '<script>self.__next_r="a"</script><script>self.__next_f=[]</script><script>self.__next_f.push([1,"b"])</script>'
    const root = temporary()
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'next-app', dependencies: { next: '16' } }))
    writeFileSync(join(root, '.gitignore'), 'node_modules\n')
    expect((await run(root, ENV, 'init')).out).toContain(words.initIgnored('orivon-out'))
    mkdirSync(join(root, 'out'))
    writeFileSync(join(root, 'out', 'index.html'), `<!doctype html><html><head>${inline}</head><body></body></html>`)
    const built = await run(root, ENV, 'build', '--no-run')
    expect(built.out).toContain(words.buildPrepared(1, 3, 0))
    expect(built.out).toContain(words.buildCopied('out', 'orivon-out/site', 1))
    const text = await heading('Next.js')
    expect(text).toContain('Next writes its own output to `out`, so the SDK writes `orivon-out`')
    expect(text).toContain('moved 12 inline scripts into files, three a page')
  })
})

describe('site-frameworks.md, Nuxt', () => {
  it('names the variable and the import map as the row does, and says init writes the command with no variable, as a script when the project has one', async () => {
    const text = await heading('Nuxt')
    expect(row('nuxt').relative).toContain('build with NUXT_APP_BASE_URL=./ set in the environment')
    expect(row('nuxt').relative).toContain("app.baseURL: './' in nuxt.config is turned into / and writes the same pages as no setting")
    expect(row('nuxt').routing).toContain('experimental: { entryImportMap: false } in nuxt.config removes it')
    expect(row('nuxt').build?.command).toBe('nuxt generate')
    expect(text).toContain('`init` writes `nuxt generate` (or `npm run generate`) with no variable')
    expect(fences(text).some((one) => one.body.includes('experimental: { entryImportMap: false }'))).toBe(true)
    const root = temporary()
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'nuxt-app', dependencies: { nuxt: '4' }, scripts: { build: 'nuxt build', generate: 'nuxt generate', dev: 'nuxt dev' } }))
    await run(root, ENV, 'init')
    expect(JSON.parse(readFileSync(join(root, 'orivon-sdk.json'), 'utf8')).build.command).toBe('npm run generate')
  })

  it.skipIf(process.platform === 'win32')('has `build` run the command as written, so a variable in front of it is in the environment of the framework\'s own build', async () => {
    const root = builtCopy()
    writeFileSync(join(root, 'make-site.mjs'), `${readFileSync(join(root, 'make-site.mjs'), 'utf8')}writeFileSync('dist/env.txt', process.env.NUXT_APP_BASE_URL ?? 'unset')\n`)
    writeFileSync(join(root, 'orivon-sdk.json'), JSON.stringify({ sdk: 1, build: { command: 'NUXT_APP_BASE_URL=./ node make-site.mjs', output: 'dist' } }))
    expect((await run(root, ENV, 'build')).code).toBe(0)
    expect(readFileSync(join(root, 'dist/env.txt'), 'utf8')).toBe('./')
    expect(await read('docs/cli-site.md')).toContain('your `build.command` through the system shell')
    expect(await heading('Nuxt')).toContain('`orivon-sdk build` runs `build.command` as written, so put the variable in front of it')
  })

  it('has `build` warn of an inline import map on the page and `check` stop with a problem, as the page says', async () => {
    const root = temporary()
    const manifest = { orivonApiVersion: 0, id: 'com.acme.nuxt', name: 'Nuxt', version: '0.1.0', entry: 'index.html', capabilities: {} }
    mkdirSync(join(root, 'dist'))
    writeFileSync(join(root, 'dist', 'index.html'), '<!doctype html>\n<html>\n<head>\n<script type="importmap">{"imports":{"#entry":"./_nuxt/entry.js"}}</script>\n</head>\n<body></body>\n</html>\n')
    writeFileSync(join(root, 'orivon.json'), JSON.stringify(manifest))
    writeFileSync(join(root, 'orivon-sdk.json'), JSON.stringify({ sdk: 1, build: { command: 'true', output: 'dist' }, gate: 'off' }))
    const built = await run(root, ENV, 'build', '--no-run')
    const checked = await run(root, ENV, 'check')
    expect(built.out.some((line) => line.startsWith('warning ') && line.includes('an inline import map will not run in Orivon'))).toBe(true)
    expect(checked.out.some((line) => line.startsWith('problem ') && line.includes('an inline import map will not run in Orivon'))).toBe(true)
    expect(checked.code).toBe(1)
    expect(words.pageImportMap(4)).toContain('an inline import map will not run in Orivon')
    expect(await heading('Nuxt')).toContain('`build` warns of it on each page and `check` stops with a problem')
  })

  it('says what a second page showed with and without the base setting, and what was not tried', async () => {
    const text = await heading('Nuxt')
    for (const part of ['`nuxt generate` stopped on `/./about (404)`', "Nuxt's router replaced the address, with no new document", 'so reach the second page by a link inside the page', 'Without the base setting both pages built, the second as `about/index.html`', 'Not tried: a Nuxt page of two parts.']) expect(text, part).toContain(part)
    expect(text).not.toContain('being measured')
  })
})

describe('site-frameworks.md, SvelteKit', () => {
  it('shows the three steps, and the one line of the layout the row names, in the file the row names', async () => {
    const text = await heading('SvelteKit')
    const [layout] = fences(text).filter((one) => one.lang === 'ts').map((one) => one.body)
    expect(layout).toBe('export const prerender = true;')
    const said = row('sveltekit').relative
    expect(said).toContain('export const prerender = true in src/routes/+layout.ts (+layout.js in a JavaScript project; create the file when the project has none)')
    expect(said).toContain('"all routes must be fully prerenderable"')
    expect(said).toContain('leave paths.relative at its default, true')
    expect(said).toContain('are in section SvelteKit of docs/site-frameworks.md of the SDK')
    expect(anchorsOf(await read(PAGE))).toContain('sveltekit')
    for (const part of ['`npm install -D @sveltejs/adapter-static`', '`@sveltejs/adapter-auto`', '`src/routes/+layout.ts`', 'Without it the adapter stops the build with "all routes must be fully prerenderable"']) expect(text, part).toContain(part)
  })

  it('says what a route of two parts showed, as the file `inbox/42.html` and as the route, with the address the browser asked for', async () => {
    const text = await heading('SvelteKit')
    expect(new URL('./_app/version.json', 'http://127.0.0.1:4781/inbox/42').pathname).toBe('/inbox/_app/version.json')
    for (const part of ['built as `inbox/42.html` showed its page when typed as `/inbox/42.html`', "typed as `/inbox/42` it showed the home page's markup with no script run", '`./_app/...` files asked for as `/inbox/_app/...` and answered 404']) expect(text, part).toContain(part)
  })

  it('marks what the version name would do as provisional, and says what would settle it', async () => {
    const text = await heading('SvelteKit')
    expect(text).toContain('Provisional: `kit.version.name`')
    expect(text).toContain('two builds with it set and one hash would settle it')
  })
})

describe('site-frameworks.md, Astro and Angular', () => {
  it('shows the one block with both settings, each named as the rows name it', async () => {
    const text = await heading('Astro')
    const [block] = fences(text).map((one) => one.body)
    expect(block).toContain("build: { assetsPrefix: '.', format: 'file' }")
    expect(row('astro').relative).toContain("build: { assetsPrefix: '.' } in astro.config.*")
    expect(row('astro').routing).toContain("build.format: 'file' writes about.html, which works with assetsPrefix: '.', and 'directory', the default, writes about/index.html, which does not")
    expect(row('astro').relative).toContain("base: './' writes /./_astro/, which the browser reads as /_astro/")
    expect(row('astro').relative).toContain('addresses a page writes itself (/favicon.svg) stay root-absolute')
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
    expect(row('angular').relative).toContain('set <base href="./"> in src/index.html')
    expect(row('angular').relative).toContain('ng build --base-href ./ is the flag form')
    expect(row('angular').routing).toContain('withHashLocation()')
    expect(row('angular').build?.output).toBe('dist/{project}/browser')
    expect(text).toContain('`<base href="./">` in `src/index.html`')
    expect(text.includes('the row stays unconfirmed'), 'the sentence stays only while the flag is false').toBe(!row('angular').confirmed)
    expect(words.initUnconfirmed('Angular')).toContain('are not confirmed against the current documentation of Angular')
  })
})

describe('site-frameworks.md, what dev showed', () => {
  it('says what a dev server opened at its own address needs, and that a new port asks again, as the page of the commands and the words say', async () => {
    const text = await heading('What `dev` showed')
    expect(await read('docs/cli-site.md')).toContain('A page opened at the dev server\'s own address is not fitted, so it works in Orivon only when it carries no inline script.')
    expect(text).toContain('A dev server opened at its own address, with no proxy, is not fitted')
    expect(text).toContain('Through `orivon-sdk dev`, a Vite React and a SvelteKit project were opened in Orivon')
    expect(text).toContain('Behind a proxy of the same kind that passes the hot-reload socket through, five more dev servers rendered their page')
    expect(await read('docs/cli-site.md')).toContain('passes the rest through, the hot-reload socket included')
    expect(words.devPortInUse(4780)).toContain('so a changed port asks again')
    expect(text).toContain('A new port asks the question again, so leave `dev.port` as it is.')
    expect(words.devOpen('http://127.0.0.1:4780', true)).toContain('Open http://127.0.0.1:4780 in Orivon')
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
    expect(await read('docs/site-routing.md')).toContain('(site-frameworks.md)')
    expect(await read('docs/cli-site.md')).toContain('(site-frameworks.md)')
    const names = [...(await read(PAGE)).matchAll(/^## (.+)$/gm)].map((match) => match[1])
    expect(names).toEqual(['The rows', 'Vite', 'Next.js', 'Nuxt', 'SvelteKit', 'Astro', 'Angular', 'What `dev` showed'])
  })
})
