// What docs/site-repeatable-builds.md promises, held to the code it describes. The line it is about is the one `build` prints and
// `build.json` records; the three ways of comparing two builds are run here over a project whose build writes no clock and one whose
// build does; the settings it shows are run (the id of Next, the version of SvelteKit, the hook of Nuxt); each row of the table that has
// a clause, and each that has none, is tied to the page's sections; and the pages that point at it say what is true of what they
// point at. What was measured with a framework is not decided by this repository: the page says so, with the version.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { FRAMEWORKS } from '../src/frameworks.ts'
import type { Framework } from '../src/frameworks.ts'
import * as words from '../src/words.ts'
import { anchorsOf, fences, page, read, section } from '../../../scripts/docs-site-support.ts'
import { ENV, builtCopy, treeOf } from './build-support.ts'
import { run, temporary } from './bundle-support.ts'

const PAGE = 'docs/site-repeatable-builds.md'
const PAGE_LINK = '[site-repeatable-builds.md](site-repeatable-builds.md)'
const HASH = /sha256:[0-9a-f]{64}/

const heading = async (title: string): Promise<string> => section(await page('site-repeatable-builds'), title)
const row = (id: string): Framework => FRAMEWORKS.find((one) => one.id === id) as Framework
/** Text as two pages that say the same thing compare it: no code marks, one space between words, no case. */
const plain = (text: string): string => text.replaceAll('`', '').replace(/\s+/g, ' ').toLowerCase()

/** The bundle hash of the last build in `root`: from the line `build` printed, and from `build.json`, which must agree. */
async function bundleOf (root: string): Promise<string> {
  const ran = await run(root, ENV, 'build')
  expect(ran.code, ran.out.join('\n')).toBe(0)
  const line = ran.out.at(-1) as string
  expect(line.startsWith(`${words.ORIVON_CARD_HASH_LABEL} sha256:`)).toBe(true)
  const hash = HASH.exec(line)?.[0] as string
  expect((JSON.parse(readFileSync(join(root, '.orivon/build.json'), 'utf8')) as { site: string }).site).toBe(hash)
  return hash
}

/** A project whose build writes its page with `mark` in its inline script: JavaScript source that stands inside the quotes of the page's text, so a mark that reads a clock makes each build write another script, and `build` names the file it moves it to by its content. */
function project (mark: string): string {
  const root = builtCopy()
  const make = readFileSync(join(root, 'make-site.mjs'), 'utf8')
  writeFileSync(join(root, 'make-site.mjs'), make.replace('textContent = "built"', `textContent = "built ${mark}"`))
  return root
}

describe('site-repeatable-builds.md, the line and the three ways of comparing', () => {
  it('says which Orivon it holds for, and links the pages it leans on by an anchor each of them has', async () => {
    const text = await read(PAGE)
    expect(text).toContain('Everything here holds for the Orivon this SDK version is synced to ([versioning.md](versioning.md#the-orivon-it-is-synced-to))')
    for (const [target, fragment] of [['versioning', 'the-orivon-it-is-synced-to'], ['site-publishing', 'an-update'], ['site-frameworks', 'opening-under-a-path']] as const) {
      expect(text).toContain(`(${target}.md#${fragment})`)
      expect(anchorsOf(await page(target)), `${target}#${fragment}`).toContain(fragment)
    }
    expect(text).toContain('([getting-judged.md](getting-judged.md))')
    expect(await read('docs/getting-judged.md')).toContain('An identifier made from the bundle hash')
    expect(text).toContain('What a person who installed the old build is shown is not described')
    expect(await read('docs/site-publishing.md')).toContain('What a person who installed the old build is shown when the name moves is not described here')
  })

  it('names the line `build` ends with, which is the `site` of build.json, and the folder it compares', async () => {
    const text = await read(PAGE)
    expect(text).toContain('`orivon-sdk build` ends with the line `Bundle sha256:<64 hex> · N files · N bytes`: the bundle hash, which is also the `site` field of `.orivon/build.json`.')
    expect(words.hashLine('sha256:x', 5, 661)).toBe('Bundle sha256:x · 5 files · 661 bytes')
    const root = builtCopy()
    expect(await bundleOf(root)).toMatch(HASH)
    expect(treeOf(root, 'dist').filter((path) => /^dist\/index\.inline\.[0-9a-f]{12}\.js$/.test(path))).toHaveLength(1)
    expect(text).toContain('compare each pair, the framework\'s folder first: `build` makes the script files named by their content, the asset list, `.well-known/orivon-ddoc.json` and `build.json` from it, and they move only after it.')
  })

  it('has a project whose build writes no clock print one line at the three comparisons, and another once a page changes', async () => {
    const root = project('fixed')
    const first = await bundleOf(root)
    expect(await bundleOf(root), 'again').toBe(first)
    for (const folder of ['dist', '.orivon', 'build']) rmSync(join(root, folder), { recursive: true })
    expect(await bundleOf(root), 'clean').toBe(first)
    const deeper = join(temporary(), 'a-checkout', 'deeper', 'project-copy-2')
    mkdirSync(join(deeper, '..'), { recursive: true })
    cpSync(root, deeper, { recursive: true })
    for (const folder of ['dist', '.orivon', 'build']) rmSync(join(deeper, folder), { recursive: true })
    expect(await bundleOf(deeper), 'moved').toBe(first)
    writeFileSync(join(root, 'make-site.mjs'), readFileSync(join(root, 'make-site.mjs'), 'utf8').replace('built fixed', 'built changed'))
    expect(await bundleOf(root), 'a changed page').not.toBe(first)
    const text = await read(PAGE)
    for (const part of ['1. **Again:** `orivon-sdk build` once more in the same folder', '2. **Clean:** remove `dist/` and `.orivon/`', '3. **Moved:** copy the clean project to a folder with another name, two folders deeper', 'Three equal lines mean the build repeats.', 'the line must change, and it did in every run measured']) expect(text, part).toContain(part)
  })

  it('has a build that writes a clock print another line each time, and the file `build` names by its content move with it: a consequence, not a cause', async () => {
    const root = project("' + process.hrtime.bigint() + '")
    const first = await bundleOf(root)
    const named = treeOf(root, 'dist').filter((path) => path.includes('index.inline.'))
    expect(await bundleOf(root)).not.toBe(first)
    expect(treeOf(root, 'dist').filter((path) => path.includes('index.inline.')), 'the file named by its content').not.toEqual(named)
    const text = await read(PAGE)
    expect(text).toContain('A project with no framework printed one line at every build, so `build` writes no time and no machine path of its own.')
    expect(await read('docs/cli-site.md')).toContain('no time and no machine path')
  })
})

describe('site-repeatable-builds.md, the rows', () => {
  it('has a section for each row that has a clause, and names each row that has none in its table of frameworks that repeat as they come', async () => {
    const text = await read(PAGE)
    expect([...text.matchAll(/^## (.+)$/gm)].map((match) => match[1])).toEqual(['What the line is for', 'See it in your project', 'Frameworks that repeat as they come', 'SvelteKit', 'Next.js', 'Nuxt', 'What was not measured'])
    expect(FRAMEWORKS.filter((one) => one.repeatable !== undefined).map((one) => one.name).sort()).toEqual(['Next.js', 'Nuxt', 'SvelteKit'])
    const repeats = await heading('Frameworks that repeat as they come')
    for (const [id, named] of [['vite', 'Vite 8.4.0'], ['angular', 'Angular'], ['astro', 'Astro 7.4.13']] as const) {
      expect(row(id).repeatable, id).toBeUndefined()
      expect(repeats, id).toContain(named)
    }
    expect(repeats).toContain('| No framework | the same |')
    expect(repeats).toContain('React Router, Gatsby, Create React App and Parcel were not built.')
    expect(repeats).toContain('`init` prints a line that starts `Repeatable builds`, and names this page.')
    expect(words.initRepeatableLine('x')).toMatch(/^Repeatable builds: /)
  })

  it.each([
    ['next', 'Next.js', ['generateBuildId']],
    ['nuxt', 'Nuxt', ['buildId', 'experimental: { appManifest: false }', 'prerenderedAt']],
    ['sveltekit', 'SvelteKit', ['version: { name: ... }', 'sveltekit() takes in vite.config.ts']]
  ] as const)('has the clause of %s name what its section sets, and its section name the page the clause names', async (id, title, settings) => {
    const clause = row(id).repeatable as string
    const text = plain(await heading(title))
    expect(clause).toContain('docs/site-repeatable-builds.md of the SDK')
    for (const setting of settings) {
      expect(clause, setting).toContain(setting)
      expect(text, setting).toContain(plain(setting))
    }
    expect(anchorsOf(await read(PAGE))).toContain(title.toLowerCase().replace(/[^a-z0-9 _-]/g, ''))
  })

  it('names the value to use in the clause and in the section of Next.js and SvelteKit: the commit or a version raised at each release, and why a literal that never changes is not it', async () => {
    for (const [id, title, said] of [['next', 'Next.js', 'the commit or a version you raise at each release'], ['sveltekit', 'SvelteKit', 'the commit or to a version you raise at each release']] as const) {
      expect(row(id).repeatable, id).toContain(said)
      expect(await heading(title), id).toContain('the commit, or a version you raise at each release')
    }
    expect(row('next').repeatable).toContain("an id that never changes also fixes Next's own cache paths for _next/static/<id>/")
    expect(await heading('Next.js')).toContain("An id that never changes also fixes Next's own cache paths for `_next/static/<id>/`")
    expect(row('sveltekit').repeatable).toContain('never to a literal that does not change, since that also fixes the version the browser app compares to detect a new deployment')
    expect(await heading('SvelteKit')).toContain("never a literal that does not change: SvelteKit's browser app compares this version to detect a new deployment")
  })

  it('says the versions the frameworks page says it built with: each one is in both', async () => {
    const text = await read(PAGE)
    const frameworks = await page('site-frameworks')
    for (const version of ['8.4.0', '16.4.6', '4.7.0', '3.4.1', '5.59.2', '7.4.13', '22.3.0']) {
      expect(text, version).toContain(version)
      expect(frameworks, version).toContain(version)
    }
  })
})

/** The default export of a block, its types stripped, its import of `execSync` replaced by one that answers `commit` and records the command it was asked. */
async function configOf (block: string, commit: string): Promise<{ config: Record<string, unknown>, asked: string[] }> {
  const asked: string[] = []
  const source = ts.transpileModule(block, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
  const file = join(temporary(), 'config.mjs')
  writeFileSync(file, source.replace(/^import \{ execSync \} from "node:child_process";$/m, 'const execSync = (command) => { globalThis.__asked.push(command); return Buffer.from(globalThis.__commit + "\\n") };'))
  Object.assign(globalThis, { __asked: asked, __commit: commit, defineNuxtConfig: (given: unknown) => given })
  return { config: ((await import(pathToFileURL(file).href)) as { default: Record<string, unknown> }).default, asked }
}

describe('site-repeatable-builds.md, the settings it shows', () => {
  it('shows the config of Next.js that returns the commit as the build id, and the plain string gave the same result', async () => {
    const text = await heading('Next.js')
    const [block] = fences(text).filter((one) => one.lang === 'ts').map((one) => one.body)
    const { config, asked } = await configOf(block as string, 'c0ffee')
    expect(config['output']).toBe('export')
    expect(await (config['generateBuildId'] as () => Promise<string>)()).toBe('c0ffee')
    expect(asked).toEqual(['git rev-parse HEAD'])
    expect(text).toContain('`generateBuildId: async () => "my-build-id"` gave the same result: one line at all four builds, another for a changed page.')
    expect(text).toContain("Next uses the string it returns and draws a random id otherwise")
    expect(text).toContain('Built with the `assetPrefix` of [Opening under a path](site-frameworks.md#opening-under-a-path) Next moved the same and the same setting stopped it; in that function form the line goes beside `output: "export"`.')
  })

  it('shows the version of SvelteKit as the commit, in the object `sveltekit()` takes beside the adapter, and the import it needs', async () => {
    const text = await heading('SvelteKit')
    const [block] = fences(text).filter((one) => one.lang === 'ts').map((one) => one.body)
    expect(block).toContain("import { execSync } from 'node:child_process';")
    const line = (block as string).split('\n').find((one) => one.startsWith('version:')) as string
    const asked: string[] = []
    const given = new Function('execSync', `return ({ ${line} })`)((command: string) => { asked.push(command); return Buffer.from('c0ffee\n') }) as { version: { name: string } }
    expect(given).toEqual({ version: { name: 'c0ffee' } })
    expect(asked).toEqual(['git rev-parse HEAD'])
    expect(block).toContain('// in the object sveltekit({ ... }) takes, beside adapter: adapter()')
    expect(text).toContain("With that, and with `version: { name: '1.0.0' }`, the line was the same at all four builds, and a changed page text still gave another.")
    expect(text).toContain('SvelteKit 2 takes it as `kit: { version: { name } }` in `svelte.config.js`, which was not run.')
    expect(await read('docs/site-frameworks.md')).toContain('`svelte.config.js` before SvelteKit 3')
  })

  it('shows the config of Nuxt with both settings and the hook, and the hook rewrites every 13-digit number that starts with 1, as the page warns', async () => {
    const text = await heading('Nuxt')
    const [block] = fences(text).filter((one) => one.lang === 'ts').map((one) => one.body)
    const { config } = await configOf(block as string, 'unused')
    expect(config['buildId']).toBe('my-build-id')
    expect(config['experimental']).toEqual({ entryImportMap: false, appManifest: false })
    const hook = (config['nitro'] as { hooks: Record<string, (route: { contents: unknown }) => void> }).hooks['prerender:generate'] as (route: { contents: unknown }) => void
    const route = { contents: '{"prerenderedAt":1795867049499,"yours":1234567890123,"other":2234567890123,"short":123456789012,"long":12345678901234}' }
    hook(route)
    expect(route.contents).toBe('{"prerenderedAt":1700000000000,"yours":1700000000000,"other":2234567890123,"short":123456789012,"long":12345678901234}')
    const bytes = { contents: new Uint8Array([49, 50]) }
    hook(bytes)
    expect(bytes.contents).toEqual(new Uint8Array([49, 50]))
    expect(text).toContain('Built with `NUXT_APP_BASE_URL=./` ([Opening under a path](site-frameworks.md#opening-under-a-path)), Nuxt moved the same, and the hook below with its two settings stopped it.')
    expect(text).toContain('with and without that variable')
    expect(await read('docs/site-frameworks.md')).toContain('`NUXT_APP_BASE_URL=./` in the environment of the build')
    for (const part of ['The hook rewrites every 13-digit number that starts with 1 in every prerendered file, your own content included: narrow the pattern to your site before you use it.', "`buildId: 'my-build-id'` at the top level of `nuxt.config.ts` fixes it: `buildId`, not `app.buildId`. Alone it is not enough."]) expect(text, part).toContain(part)
    expect(text).toContain('`experimental: { appManifest: false }` stops it by not writing the app manifest, which Nuxt\'s client reads (its check for an outdated build and its route rules). Not run in a browser.')
  })

  it('gives the hook as a workaround and as provisional, says what no setting was found for, and what would settle it', async () => {
    const text = await heading('Nuxt')
    for (const part of [
      '### A workaround, provisional',
      'What stopped the third cause is a Nitro hook of your own, a workaround and not a setting of Nuxt for it',
      'No setting of Nuxt was found for `prerenderedAt`.',
      'Provisional: no browser opened a site built with the hook or with `appManifest: false`.',
      'would settle it',
      "Nuxt's router and payload code read `prerenderedAt` as a true value, and the fixed value stays true."
    ]) expect(text, part).toContain(part)
  })
})

describe('site-repeatable-builds.md, what was not measured', () => {
  it('lists what the measurement did not reach, and the page says nothing it did not show', async () => {
    const text = await heading('What was not measured')
    for (const part of ['Windows and macOS', 'A fresh `npm ci`, another machine, CPU or Node', 'Builds a day apart or in the same second', 'The environment (`CI`, `NODE_ENV`, the locale)', "SvelteKit 2's form, `next.config.mjs`, and React Router, Gatsby, Create React App and Parcel", 'A larger site']) expect(text, part).toContain(part)
  })
})

describe('the pages that point at site-repeatable-builds.md', () => {
  it('has site-frameworks.md say in a clause for each of SvelteKit, Next.js and Nuxt what was measured, and link the page', async () => {
    const text = await read('docs/site-frameworks.md')
    for (const title of ['Next.js', 'Nuxt', 'SvelteKit']) expect(section(text, title), title).toContain(PAGE_LINK)
    expect(text).not.toContain('Provisional: `kit.version.name`')
    expect(text).not.toContain('carries a build id, so the bundle hash changes on every build')
    for (const title of ['Vite', 'Astro', 'Angular']) expect(section(text, title), title).not.toContain(PAGE_LINK)
  })

  it('has cli-site.md say what "the same file" holds for: what `build` writes, and not the framework\'s own output', async () => {
    const text = await read('docs/cli-site.md')
    expect(text).not.toContain('so two builds of the same source write the same file')
    expect(text).toContain(`the same output of your build command gives the same \`build.json\`. Two builds of one source give the same output only when the framework's own build does: Vite, Angular, Astro and a project with no framework were seen to; SvelteKit, Next.js and Nuxt were not (${PAGE_LINK}).`)
  })

  it('has site-publishing.md say a rebuild is the same folder only where the framework\'s build repeats, in the line about packing', async () => {
    const text = await read('docs/site-publishing.md')
    expect(text).toContain(`- **Packing is repeatable:** the same folder gives the same file and the same CID, and a changed byte gives another bundle hash and another CID. A rebuild of the same source is the same folder only where the framework's build repeats (${PAGE_LINK}).`)
  })

  it('has the two pages that describe what `init` prints name the line, and the skill name the page', async () => {
    const start = await read('docs/site-getting-started.md')
    const first = await read('skills/orivon-web3site/first-run.md')
    expect(start).toContain(`For Next.js, Nuxt and SvelteKit a line that starts \`Repeatable builds\` says what makes two builds of the same source print the same \`Bundle\` line ([site-repeatable-builds.md](site-repeatable-builds.md)).`)
    expect(first).toContain('For Next.js, Nuxt and SvelteKit a line that starts `Repeatable builds` says what makes two builds of the same source print the same `Bundle` line (`docs/site-repeatable-builds.md`).')
    expect(await read('skills/orivon-web3site/SKILL.md')).toContain('`docs/site-repeatable-builds.md`')
  })

  it('lists the page in the README, which counts the pages as scripts/docs.test.ts does', async () => {
    expect(await read('README.md')).toContain('| | [Builds that repeat](docs/site-repeatable-builds.md) |')
  })
})
