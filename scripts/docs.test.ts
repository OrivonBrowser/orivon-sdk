// What the pages under docs/ promise, held to the code they describe: each page exists and opens with who it is for, cli.md has a
// section for every command `help` lists, the two tables of types-and-codes.md are the compatibility table's, and the numbers of
// debugging.md are the page runtime's.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { REPO_ROOT } from './lib.ts'
import { findTarget, labelOf, loadCompat } from '../packages/sdk/src/compat.ts'
import { VISITOR_FOLDER } from '../packages/sdk/src/bundle/visitor.ts'
import { ELECTRON_FOLDER } from '../packages/sdk/src/electron/app.ts'
import { FILES_PART_BYTES, FIRST_START_WRITES_PER_SECOND, SLOW_FIRST_START_SECONDS } from '../packages/sdk/src/electron/files-pack.ts'
import { IDENTITY_ATTRIBUTES } from '../packages/sdk/src/electron/identity-script.ts'
import { HELD_KIND, HELD_TYPE } from '../packages/sdk/src/electron/page-hold.ts'
import { ARRIVES } from '../packages/sdk/src/electron/scheme-policy.ts'
import { DEFAULT_SETTINGS, GATES, parseProjectText } from '../packages/sdk/src/project.ts'
import { DEFAULTS } from '../packages/sdk/src/project-settings.ts'
import { MAX_DISK_FILES } from '../packages/sdk/src/dev/proxy-store.ts'
import { GRACE_MS } from '../packages/sdk/src/dev/server-process.ts'
import { NOTICE_MS } from '../packages/sdk/src/dev/wait.ts'
import { PLACEHOLDER_DOMAINS, PLACEHOLDER_REPOSITORY, PLACEHOLDER_TOP_LEVEL } from '../packages/sdk/src/git-address.ts'
import { CACHE_NAME, CHECK_INTERVAL_MS, GLOBAL_UPDATE, LOOKUP_TIMEOUT_MS, OPT_OUT, PROJECT_UPDATE, REGISTRY } from '../packages/sdk/src/update-check.ts'
import * as words from '../packages/sdk/src/words.ts'
import { HELP_ROWS, RECIPE_SITE } from '../packages/sdk/src/words.ts'
import { validateModule } from '../packages/standards/src/validate-module.ts'
import { MANIFEST } from './sync/manifest.ts'

const PAGES = ['getting-started', 'manifest', 'types-and-codes', 'name-resolvers', 'own-codes', 'hosting', 'testing', 'debugging', 'publishing', 'getting-judged', 'versioning', 'cli', 'cli-site', 'cli-release', 'site-release', 'visitor-page', 'visitor-page-site', 'templates', 'site-manifest', 'site-electron-files', 'site-routing', 'site-checking', 'site-publishing', 'site-getting-started', 'site-frameworks', 'site-repeatable-builds', 'site-folder-pages', 'site-dev', 'site-policy', 'site-electron', 'site-electron-start', 'site-electron-policy', 'site-electron-source', 'site-desktop', 'pear-desktop', 'site-init', 'site-server', 'site-bare', 'site-start', 'visitor-page-promise', 'plugins', 'site-linux', 'site-linux-libraries', 'site-linux-differences']

const read = (path: string): Promise<string> => readFile(join(REPO_ROOT, path), 'utf8')
const page = (name: string): Promise<string> => read(`docs/${name}.md`)

interface CompatEntry {
  integrationTypes: string[]
  officialCodes: string[]
}

describe('the pages of docs/', () => {
  it.each(PAGES)('%s.md has a title and then one sentence that says who the page is for', async (name) => {
    const [title, blank, sentence, next] = (await page(name)).split('\n')
    expect(title, name).toMatch(/^# \S/)
    expect(blank).toBe('')
    expect(sentence, name).toMatch(/^For (?:(?!\. ).)+\.$/)
    expect(next, name).toBe('')
  })

  it('are the pages listed above and no other', async () => {
    const { readdir } = await import('node:fs/promises')
    expect((await readdir(join(REPO_ROOT, 'docs'))).sort()).toEqual(PAGES.map((name) => `${name}.md`).sort())
  })

  it('are ASCII prose: no section sign, no typographic dash or quote', async () => {
    for (const name of PAGES) {
      const text = await page(name)
      const found = [...text].filter((char) => char.charCodeAt(0) > 127 && char !== '·')
      expect(found, name).toEqual([])
    }
  })
})

/** The pages that document the commands: a command has its section in one of them. */
const COMMAND_PAGES = ['cli', 'cli-site', 'cli-release']

/** The section of `text` that starts at `## \`name\``, up to the next `## `, or undefined when there is none. */
function sectionOf (text: string, name: string): string | undefined {
  const at = text.indexOf(`\n## \`${name}\`\n`)
  return at === -1 ? undefined : text.slice(at, text.indexOf('\n## ', at + 1) === -1 ? undefined : text.indexOf('\n## ', at + 1))
}

describe('cli.md and cli-site.md', () => {
  it.each(HELP_ROWS)('have one section for %s, with the usage and the description `help` prints', async (usage, what) => {
    const name = usage.split(' ')[0] as string
    const found = (await Promise.all(COMMAND_PAGES.map(async (file) => sectionOf(await page(file), name)))).filter((one): one is string => one !== undefined)
    expect(found, name).toHaveLength(1)
    expect(found[0]).toContain(`\n\`\`\`\norivon-sdk ${usage}\n\`\`\`\n`)
    expect(found[0]).toContain(`\n> ${what}\n`)
  })

  it('have a section for no command `help` does not list, a command with two forms has one section, and each page lists them in the order `help` does', async () => {
    const order = [...new Set(HELP_ROWS.map(([usage]) => usage.split(' ')[0]))]
    const sections = await Promise.all(COMMAND_PAGES.map(async (file) => [...(await page(file)).matchAll(/^## `([a-z]+)`$/gm)].map((match) => match[1])))
    expect(sections.flat().sort()).toEqual([...order].sort())
    for (const names of sections) expect(names).toEqual(order.filter((name) => names.includes(name)))
  })

  it('has the table of cli.md name each command that cli.md or a page beside it documents, once', async () => {
    const rows = [...(await page('cli')).matchAll(/^\| \[`([a-z]+)`\]\((?:cli-(?:site|release)\.md)?#[a-z]+\) \|/gm)].map((match) => match[1])
    expect([...rows].sort()).toEqual([...new Set(HELP_ROWS.map(([usage]) => usage.split(' ')[0]))].sort())
  })
})

describe('cli-site.md', () => {
  it('shows the lines `build` prints, as its words write them, and what `build.json` holds', async () => {
    const text = await page('cli-site')
    for (const line of [words.buildRunning('vite build'), words.buildCopied('dist', 'dist', 14), words.buildPrepared(1, 2, 0), words.buildVisitor(1, 'page'), words.hashLine('sha256:<64 hex>', 22, 243113)]) expect(text, line).toContain(line)
    const record = /```json\n(\{\n {2}"sdk"[\s\S]*?\n\})\n```/.exec(text)?.[1]
    const parsed = JSON.parse(record as string) as { gate: object }
    expect(Object.keys(parsed)).toEqual(['sdk', 'out', 'manifest', 'output', 'gate', 'site', 'written'])
    expect(Object.keys(parsed.gate)).toEqual(['mode', 'address', 'files'])
    expect(text).toContain('they say to run `orivon-sdk build` first')
    expect(text).toContain('and say to run `orivon-sdk build` again')
  })

  it('shows the lines `preview` prints, as its words write them, and says what its decision answers a folder with', async () => {
    const text = await page('cli-site')
    const orivon = labelOf(loadCompat().at(-1) as Parameters<typeof labelOf>[0])
    const lines = [
      words.previewServing('dist', 'http://127.0.0.1:4781', orivon), words.previewOpen, words.previewNot,
      words.previewRequest('GET', '/', 200, 'index.html', words.previewWhyRoot),
      words.previewRequest('GET', '/inbox/42', 200, 'index.html', words.previewWhyRoute),
      words.previewRequest('GET', '/about/', 200, 'about/index.html', words.previewWhyFolder),
      words.previewRequest('GET', '/about', 302, 'about/index.html', words.previewWhyFolderMoved),
      words.previewRequest('GET', '/missing.js', 404)
    ]
    for (const line of lines) expect(text, line).toContain(line)
    expect(text).toContain('| A folder that holds an `index.html`, such as `/about/` | 200 with that file, for a page load and for anything else; `/about` is sent to `/about/` (302, query kept) |')
    expect(text).toContain('| A folder that holds none | The same as a route: the entry for a page load, 404 for anything else |')
    expect(text).toContain('is answered by the Orivon this SDK is synced to and by no release of Orivon yet')
  })

  it('names the keys of orivon.json that make a site, and the project example parses with no finding', async () => {
    const example = /```json\n(\{ "build"[^\n]*\})\n```/.exec(await page('cli-site'))?.[1]
    const { settings, manifestSource, findings } = parseProjectText(example as string)
    expect(findings.map((finding) => finding.what)).toEqual([])
    expect(settings?.build).toEqual({ command: 'vite build', output: 'dist' })
    expect(settings?.start).toEqual({ command: 'vite', url: 'http://localhost:5173' })
    expect(manifestSource).toEqual({ name: 'My site' })
  })
})

describe('site-dev.md', () => {
  it('shows the lines `dev` prints in a project with a build, as its words write them, and the times and the port its constants hold', async () => {
    const section = await page('site-dev')
    for (const line of [words.devStarting('vite'), words.devAnswersAt('http://localhost:5173'), words.startReady(`http://127.0.0.1:${String(DEFAULT_SETTINGS.port)}`), words.devStops(true)]) expect(section, line).toContain(line)
    expect(section).toContain(`(${String(DEFAULT_SETTINGS.port)} when left out)`)
    expect([NOTICE_MS, GRACE_MS]).toEqual([10000, 5000])
    expect(section).toContain('After ten seconds it says it is still waiting, for your command to listen at `start.url`')
    expect(section).toContain('with `--no-run`, for a server there')
    expect(section).toContain('after five seconds, ended')
    expect(section).toContain('Orivon asks its question once for that address in each launch')
    expect(section).toContain('only when it carries no inline script')
  })
})

describe('visitor-page.md', () => {
  it('shows a project file that parses with no finding, and names the three modes, the folder the files go to and the contract', async () => {
    const section = await page('visitor-page')
    const example = /```json\n(\{ "build"[^\n]*\})\n```/.exec(section)?.[1]
    const { settings, findings } = parseProjectText(example as string)
    expect(findings.map((finding) => finding.what)).toEqual([])
    expect(settings?.gate).toEqual({ mode: 'page', address: 'mysite.eth' })
    for (const mode of GATES) expect(section, mode).toContain(`**\`${mode}\`**`)
    expect(section).toContain(`<out>/${VISITOR_FOLDER}/`)
    expect(section).toContain('(../packages/site/gate/README.md)')
  })
})

describe('types-and-codes.md', () => {
  async function newest (): Promise<CompatEntry> {
    const table = JSON.parse(await read('packages/standards/generated/compat.json')) as { entries: CompatEntry[] }
    return table.entries.at(-1) as CompatEntry
  }
  const firstCells = (text: string, pattern: RegExp): string[] => [...text.matchAll(pattern)].map((match) => match[1] as string)

  it('lists the integration types of the newest compatibility entry, and no other', async () => {
    const found = firstCells(await page('types-and-codes'), /^\| `([a-z0-9-]+)` \|/gm)
    expect([...found].sort()).toEqual([...(await newest()).integrationTypes].sort())
  })

  it('lists the official codes of the newest compatibility entry, and no other', async () => {
    const found = firstCells(await page('types-and-codes'), /^\| `([A-Z][A-Z0-9_]+_[0-9]+_[0-9]+)` \|/gm)
    expect([...found].sort()).toEqual([...(await newest()).officialCodes].sort())
  })
})

describe('name-resolvers.md', () => {
  it('names every record type the names standard lets a resolver answer, and the three forms of the same address', async () => {
    const standard = JSON.parse(await read('packages/standards/src/official/names-0-3.json')) as { functions: { resolve: { result: { fields: { records: { items: { fields: { type: { values: string[] } } } } } } } } }
    const text = await page('name-resolvers')
    for (const type of standard.functions.resolve.result.fields.records.items.fields.type.values) expect(text, type).toContain(`\`${type}\``)
    for (const form of ['ipfs://<CID>', 'bzz://<64 hex digits>', 'ar://<43 characters of base64url>', 'web3://0x<40 hex digits>']) expect(text, form).toContain(form)
  })
})

describe('own-codes.md', () => {
  it('holds an example module the validator accepts, whose kind is one a provider lists in codes, and whose code the page uses throughout', async () => {
    const text = await page('own-codes')
    const module = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(text)?.[1] as string) as { code: string, kind: string }
    expect(validateModule(module)).toMatchObject({ ok: true })
    expect(['network-node', 'name-resolution', 'crypto']).toContain(module.kind)
    expect(text.split(module.code).length - 1).toBeGreaterThanOrEqual(3)
  })
})

describe('debugging.md', () => {
  it('states the relay budget and the progress cut the page runtime keeps to', async () => {
    const runtime = await read('packages/integration/src/index.js')
    const number = (name: string): string => new RegExp(`const ${name} = ([0-9_]+)`).exec(runtime)?.[1]?.replace(/_/g, '') ?? 'missing'
    const text = await page('debugging')
    expect(text).toContain(`${number('RELAY_LINES_PER_MINUTE')} lines in a minute`)
    expect(text).toContain(`${number('RELAY_LINE_CHARS')} characters`)
    expect(text).toContain(`${number('PROGRESS_CHARS')} characters`)
    expect(number('RELAY_LINES_PER_MINUTE')).toBe('20')
  })
})

describe('the project file example', () => {
  it.each(['docs/cli.md', 'packages/sdk/README.md'])('in %s is a file the command line accepts, and its orivon names a target the table holds, if it has one', async (file) => {
    const example = /```json\n([\s\S]*?)\n```/.exec(await read(file))?.[1]
    expect(example, file).toBeDefined()
    const { settings, findings } = parseProjectText(example as string)
    expect(findings.map((finding) => finding.what), file).toEqual([])
    if (settings?.orivon !== undefined) expect(findTarget(loadCompat(), settings.orivon), `${file}: orivon ${settings.orivon}`).toBeDefined()
  })

  it.each([['docs/cli.md', '`orivon` is optional and sets the default `--target`'], ['packages/sdk/README.md', '| `orivon` | Optional. What `check` targets by default']])('is described in %s with orivon as optional', async (file, words) => {
    expect(await read(file)).toContain(words)
  })

  it('has a README of the command line whose exit code 2 includes an unknown target and a `test` flag that names nothing, as the command line page says', async () => {
    const cli = await page('cli')
    expect(cli).toContain('an unknown template, an unknown `--target`, a `test --code` or `--entry` that names nothing the manifest has.')
    expect(cli).toContain('a project file whose `orivon` names no synced Orivon')
    expect(cli).toContain('\n## Exit codes\n')
    expect(await read('packages/sdk/README.md')).toContain('2 the command line was wrong. [cli.md](../../docs/cli.md#exit-codes) says what each includes.')
    expect(await page('versioning')).toContain('| A name the table does not hold in `orivon` | A problem of the project file (exit 1)')
  })
})

const SMALL = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']

/** A count under a hundred as the README writes it: `thirteen`, `twenty-one`. */
function numberWord (count: number): string {
  if (!Number.isInteger(count) || count < 0 || count > 99) throw new Error(`no word for ${String(count)}`)
  if (count < 20) return SMALL[count] as string
  const tens = TENS[Math.floor(count / 10)] as string
  return count % 10 === 0 ? tens : `${tens}-${SMALL[count % 10] as string}`
}

describe('the pages that name what the repository holds', () => {
  it('writes a count as the README of the repository does, for every count of pages it can come to', () => {
    expect([0, 13, 19, 20, 21, 25, 30, 99].map(numberWord)).toEqual(['zero', 'thirteen', 'nineteen', 'twenty', 'twenty-one', 'twenty-five', 'thirty', 'ninety-nine'])
    expect(() => numberWord(100)).toThrow('no word for 100')
  })

  it('count the pages of docs/ as the README of the repository does', async () => {
    expect(await read('README.md')).toContain(`the ${numberWord(PAGES.length)} developer pages`)
  })

  it('are each linked from a table of pages in the README or in INTEGRATIONS.md, so that none is counted and left out', async () => {
    const rows = (await Promise.all(['README.md', 'INTEGRATIONS.md'].map(read))).join('\n').split('\n').filter((line) => line.startsWith('|')).join('\n')
    for (const name of PAGES) expect(rows, name).toContain(`](docs/${name}.md)`)
  })

  it('count the templates as templates.md, the README and INTEGRATIONS.md do, and list each in templates.md and in the table of the page for its kind', async () => {
    const { readdir } = await import('node:fs/promises')
    const names = (await readdir(join(REPO_ROOT, 'templates'), { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name)
    const kinds = await Promise.all(names.map(async (name) => (JSON.parse(await read(`templates/${name}/template.json`)) as { kind?: unknown }).kind))
    const integrations = names.filter((_name, index) => kinds[index] === 'integration')
    const card = (count: number): string => `### \u{1F4E6} ${numberWord(count).charAt(0).toUpperCase()}${numberWord(count).slice(1)} templates\n`
    expect(await page('templates')).toContain(`\n## The ${numberWord(names.length)} templates\n`)
    expect(await read('README.md')).toContain(card(names.length))
    expect(await read('INTEGRATIONS.md')).toContain(card(integrations.length))
    for (const name of names) {
      expect(await page('templates'), name).toContain(`| \`${name}\` |`)
      expect(await read(integrations.includes(name) ? 'INTEGRATIONS.md' : 'README.md'), name).toContain(`| \`${name}\` |`)
    }
  })

  it('point the hosting page at the component template', async () => {
    const text = await page('hosting')
    expect(text).toContain('`component-rust` template ([templates.md](templates.md))')
    expect(await page('templates')).toContain('| `component-rust` |')
  })

  it.each(['packages/sdk/README.md', 'packages/standards/README.md'])('open %s with one sentence that says who it is for', async (file) => {
    const [title, blank, sentence, next] = (await read(file)).split('\n')
    expect(title).toMatch(/^# orivon-/)
    expect(blank).toBe('')
    expect(sentence).toMatch(/^For (?:(?!\. ).)+\.$/)
    expect(next).toBe('')
  })

  it('name in the README of the standards the Orivon sources of a compat entry, as many as the sync records, and the two-letter labels it records', async () => {
    const text = (await read('packages/standards/README.md')).replace(/\s+/g, ' ')
    const recorded = MANIFEST.filter((entry) => entry.recordedInput === true).length
    expect(text).toContain('`reservedTwoLetterLabels` (the two-letter labels ISO 3166-1 holds, read from Orivon\'s `src/protocols/iso-3166-codes.ts`)')
    expect(text).toContain(`The ${numberWord(recorded)} Orivon sources`)
  })

})

describe('site-electron.md', () => {
  it('shows the line `build` prints for an app as its words write it, and names the folder, the held scripts and the identity tag as the build writes them', async () => {
    const text = await page('site-electron')
    expect(text).toContain(`\n${words.electronAssembled(1, true, 0)}\n`)
    expect(text).toContain(`\`${ELECTRON_FOLDER}/\``)
    expect(text).toContain(`\`${DEFAULTS.electronOut}/\``)
    for (const kind of ['classic', 'module']) expect(text).toContain(`<script type="${HELD_TYPE}" ${HELD_KIND}="${kind}" src="${kind}.js"></script>`)
    expect(text).toContain(`${IDENTITY_ATTRIBUTES.electron}="44.9.3" ${IDENTITY_ATTRIBUTES.chrome}=""`)
    expect(text).toContain(`\nhint build/webpack.main.config.js: ${words.electronHarvestDefine('main', 'APP_LABEL', '"Toy"')}\n`)
    expect(text).toContain('(site-electron-start.md)')
  })

  it('lists on the page of its policy each list the build widens and what it is given, and quotes the hint', async () => {
    const text = await page('site-electron-policy')
    const rows = [...text.matchAll(/^\| (`[a-z-]+`) \| (`.*`) \|$/gm)].map(([, list, given]) => `${list ?? ''} ${given ?? ''}`)
    expect(rows).toEqual(ARRIVES.map(({ names, sources }) => `\`${names[0] ?? ''}\` ${sources.map((source) => `\`${source}\``).join(', ')}`))
    expect(text).toContain(`\nhint index.html: ${words.schemePagePolicy(5, ['img-src blob:', 'img-src orivon-file:'])}\n`)
    expect(text).toContain(`\nhint src/synth.ts:12: ${words.workletPlaced(1)}\n`)
    expect(await page('site-electron')).toContain('(site-electron-policy.md)')
  })

  it('says on the page of `start` the lines it prints when an edit makes the app again, as its words write them', async () => {
    const text = await page('site-electron-start')
    expect(text).toContain('(site-electron.md)')
    expect(text).toContain(words.electronChanged)
    expect(text).toContain(words.electronStartChanged)
    expect(text).toContain(`\`${words.electronStartFilesChanged}\``)
    expect(text).toContain(`the proxy keeps ${String(MAX_DISK_FILES)} such names`)
    expect(Buffer.byteLength(text)).toBeLessThanOrEqual(12288)
  })

  it('says a top-level start is a problem, and that detection reads main, the preload, each process and the scripts of each page, as their tests hold', async () => {
    const text = await page('site-electron')
    expect(text).toContain('It goes in this block: a top-level `start` is a problem |')
    expect(words.electronTopStart).toContain('the command that serves an Electron app\'s page alone goes in electron.start')
    expect(await read('packages/sdk/tests/electron-start-dev.test.ts')).toContain('toEqual([words.electronTopStart])')
    expect(text).toContain("- **What the app asks of Orivon** is read from the main process, the preload, each process and the scripts of each page: a row of the Permissions block for each permission ([site-start.md](site-start.md)) and a key of the manifest's `capabilities`.")
    const held = await read('packages/sdk/tests/detect-electron.test.ts')
    for (const part of ['are main, the preload, each process and the scripts of each page, each with its role', 'is a row of the Permissions block and a capability of the Web3site, at its own file and line']) expect(held, part).toContain(part)
  })

  it('says the line `build` prints for packed files as its words write it, and the count past which it warns, at the pace the boot writes', async () => {
    const text = await page('site-electron')
    expect(text).toContain(`\`${words.electronFilesPacked(62, 1258291, 1)}\``)
    expect(text).toContain(`warns past ${String(FIRST_START_WRITES_PER_SECOND * SLOW_FIRST_START_SECONDS)} files, which the first start writes at about ${String(FIRST_START_WRITES_PER_SECOND)} a second`)
    expect(text).toContain(`More than ${String(FIRST_START_WRITES_PER_SECOND * SLOW_FIRST_START_SECONDS)} files in \`files\``)
    expect(text).toContain(`parts of at most ${String(FILES_PART_BYTES / 1024 / 1024)} MiB`)
  })

  it('is where the page of a project started through its framework sends an Electron app, and that page is not the page of the dev server', async () => {
    expect(await page('site-start')).toContain('(site-electron.md)')
    expect(Buffer.byteLength(await page('site-electron'))).toBeLessThanOrEqual(12288)
    expect(Buffer.byteLength(await page('site-start'))).toBeLessThanOrEqual(12288)
    expect(Buffer.byteLength(await page('site-dev'))).toBeLessThanOrEqual(12288)
  })
})

describe('site-desktop.md', () => {
  it('names each file, script and package of the desktop shell as the React template holds them, and shows an electron block the project file takes', async () => {
    const { readdir } = await import('node:fs/promises')
    const text = await page('site-desktop')
    const shell = JSON.parse(await read('templates/web3site-react/desktop/package.json')) as { main: string, scripts: Record<string, string>, dependencies: Record<string, string>, devDependencies: Record<string, string> }
    for (const file of (await readdir(join(REPO_ROOT, 'templates/web3site-react/desktop'))).filter((name) => name !== 'package.json')) expect(text, file).toContain(`| \`${file}\` |`)
    expect(text).toContain(`\`"main": "${shell.main}"\``)
    for (const [name, command] of Object.entries(shell.scripts)) expect(text, name).toContain(`\`${name}\` (\`${command}\`)`)
    for (const name of [...Object.keys(shell.dependencies), ...Object.keys(shell.devDependencies)]) expect(text, name).toContain(`\`${name}\` in`)
    const block = /\n```json\n([\s\S]*?)\n```\n/.exec(text)?.[1] ?? ''
    expect(parseProjectText(block).findings).toEqual([])
    expect((JSON.parse(block) as { electron: { main: string } }).electron.main).toBe(shell.main)
    expect(text).toContain(`\`${DEFAULTS.electronOut}/\``)
    expect(text).toContain('(site-electron.md)')
    expect(Buffer.byteLength(text)).toBeLessThanOrEqual(12288)
  })

  it('says the window loads app://dist/index.html and relative paths land in app.getPath(\'userData\'), as the main file of the React template does', async () => {
    const text = await page('site-desktop')
    const main = await read('templates/web3site-react/desktop/main.cjs')
    expect(text).toContain('at the address `app://dist/index.html`, which the file answers from `dist/` alone')
    expect(main).toContain("protocol.registerSchemesAsPrivileged([\n  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }")
    expect(main).toContain('win.loadURL(served ?? `${SCHEME}://dist/index.html`)')
    expect(main).toContain("const SCHEME = 'app'")
    expect(text).toContain('answers a path outside that folder with 404, and leaves web security on')
    expect(main).not.toMatch(/webSecurity:\s*false/)
    expect(text).toContain("and into `app.getPath('userData')` on the desktop: `main.cjs` makes it the working folder once the app is ready, before the window opens")
    expect(main).toContain("process.chdir(app.getPath('userData'))")
    expect(main).toMatch(/app\.whenReady\(\)\.then\(\(\) => \{\n  workInOwnFolder\(\)/)
    expect(text).toContain('`main.cjs` asks for no file')
    expect(main).not.toContain("require('node:fs')")
  })
})

describe('visitor-page-promise.md', () => {
  it('is what the visitor page promises and does not, which the page of the visitor page leaves out and links', async () => {
    const text = await page('visitor-page-promise')
    expect(text.split('\n')[0]).toBe('# What the visitor page promises')
    expect(text).toContain('**No script of the site runs before the visitor continues.**')
    expect(text).toContain('Not promised:')
    expect(text).toContain('(visitor-page.md)')
    const visitor = await page('visitor-page')
    expect(visitor).not.toContain('## What is promised, and what is not')
    expect(visitor).toContain('[what the visitor page promises](visitor-page-promise.md)')
  })
})

describe('site-start.md', () => {
  it('is the page of a project started through its framework, which the page of the dev server leaves out and links', async () => {
    const text = await page('site-start')
    expect(text.split('\n')[0]).toBe('# A project started through its framework')
    expect(text).toContain('(site-dev.md)')
    const dev = await page('site-dev')
    expect(dev).not.toContain('## A project started through its framework')
    expect(dev).toContain('[site-start.md](site-start.md)')
  })
})

describe('versioning.md, how the sync works', () => {
  it('holds what the README of the repository said of the sync, which the README leaves out and links, and the pages that pointed at it point here', async () => {
    const text = await page('versioning')
    expect(text).toContain('\n### How the sync works\n')
    expect(text).toContain('[How the sync works](#how-the-sync-works)')
    const readme = await read('README.md')
    expect(readme).not.toContain('Where the rules come from')
    expect(readme).toContain('(docs/versioning.md#how-the-sync-works)')
    for (const file of ['CONTRIBUTING.md', 'PRE-RELEASE.md']) {
      expect(await read(file), file).toContain('docs/versioning.md#how-the-sync-works')
      expect(await read(file), file).not.toContain('README.md#where-the-rules-come-from-the-sync')
    }
  })

  it('names, for each package the sync copies into, an entry of the sync manifest that lands there, and the check that fails on a hand edit', async () => {
    const text = await page('versioning')
    for (const [row, folder] of [['`orivon-contracts`', 'contracts'], ['`orivon-standards`', 'standards'], ['`orivon-cli`', 'sdk']] as const) {
      expect(text, row).toContain(`| ${row} |`)
      expect(MANIFEST.some((entry) => entry.to.startsWith(`packages/${folder}/`)), folder).toBe(true)
    }
    const { scripts } = JSON.parse(await read('package.json')) as { scripts: Record<string, string> }
    expect(scripts['check:synced']).toBeDefined()
    expect(text).toContain('`npm run check:synced` fails on a change to one')
    expect(text).toContain('Maintainers sync when Orivon changes ([CONTRIBUTING.md](../CONTRIBUTING.md#the-sync))')
  })
})

describe('templates.md, the flag of each question', () => {
  it('says which template asks which flag, as each template.json holds its questions, and the package name a folder gives', async () => {
    const { readdir } = await import('node:fs/promises')
    const text = (await page('templates')).replace(/\s+/g, ' ')
    const names = (await readdir(join(REPO_ROOT, 'templates'), { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name)
    const asked = new Map<string, string[]>()
    for (const name of names) {
      const questions = (JSON.parse(await read(`templates/${name}/template.json`)) as { prompts?: Array<{ key: string }> }).prompts ?? []
      for (const { key } of questions) asked.set(key, [...(asked.get(key) ?? []), name])
    }
    expect(asked.get('name')).toHaveLength(18)
    expect(asked.get('package')).toEqual(asked.get('name')?.filter((name) => name !== 'site' && name !== 'pear-desktop' && name !== 'node' && !name.startsWith('java-') && !name.startsWith('linux-')))
    expect(asked.get('id')).toEqual(['node', 'pear-desktop', 'site'])
    expect(asked.get('connect')).toEqual(['node'])
    expect(asked.get('namespace')).toEqual(['component-rust', 'name-resolution'])
    expect(asked.get('codes')).toEqual(['name-resolution'])
    expect(asked.get('scheme')).toEqual(['protocol'])
    expect(asked.get('url')).toEqual(['search'])
    expect(asked.get('suggest')).toEqual(['search'])
    expect(asked.get('address')).toEqual(['web3-score'])
    expect(text).toContain('`--name` answers a question every template asks, `--package` one every integration template asks. The others belong to the template that asks them: `--id` (`node`, `pear-desktop` and `site`), `--connect` (`node`), `--namespace` and `--codes` (`name-resolution`; `component-rust` asks `--namespace` only), `--scheme` (`protocol`), `--url` and `--suggest` (`search`), `--address` (`web3-score`).')
    expect(text).toContain("The package's default is the template's prefix and the folder's name (`com.acme.my-names` for `my-names`) when that name is a valid label of a package name, so two projects never share one; any other folder name leaves the template's own (`com.acme.names`).")
    expect(await page('cli')).toContain('(templates.md#what-init-writes)')
  })
})

describe('site-init.md', () => {
  it('holds the two sections of `init` in a folder, which templates.md leaves out and links', async () => {
    const text = await page('site-init')
    const templates = await page('templates')
    for (const heading of ['init` in a project', 'init` in a new folder']) {
      expect(text, heading).toContain(`\n## \`${heading}\n`)
      expect(templates, heading).not.toContain(`\n## \`${heading}\n`)
    }
    expect(templates).toContain('[site-init.md](site-init.md#init-in-a-new-folder)')
    expect(templates).toContain('| [`init` in a folder](site-init.md) |')
    expect(text).toContain('(templates.md#what-init-writes)')
  })

  it('says init --desktop is for a Web3site Vite builds, as the command and its words do', async () => {
    expect(words.initDesktopNotVite('x')).toContain('adds a desktop app to a React, Vue or Svelte project that Vite builds')
    expect(words.initDesktopHere).toContain('works in the folder it runs in')
    expect(await page('site-init')).toContain('`init --desktop` adds a desktop app beside a Web3site, in a new folder or in a project that Vite builds ([site-desktop.md](site-desktop.md)).')
  })
})

describe('site-desktop.md, the dev server of the shell', () => {
  it('names desktop:dev, the start key of the electron block it makes, and what start runs and does not, as the command says', async () => {
    const text = await page('site-desktop')
    expect(text).toContain('and `desktop:dev` (`vite --config vite.desktop.config.ts`), `electron` in `devDependencies`')
    expect(text).toContain('`build`, the command that runs `desktop:build`, and `start`, the command that runs `desktop:dev` |')
    const block = JSON.parse(/\n```json\n([\s\S]*?)\n```\n/.exec(text)?.[1] ?? '') as { electron: { build: string, start: string } }
    expect(block.electron).toMatchObject({ build: 'npm run desktop:build', start: 'npm run desktop:dev' })
    expect(parseProjectText(JSON.stringify({ framework: 'react', electron: { main: 'main.cjs', page: 'dist/index.html', ...block.electron } })).findings).toEqual([])
    expect(text).toContain('npm run desktop:dev       the page, served by Vite while you edit')
    expect(text).toContain("`start` runs `desktop:dev`, Vite's dev server with the same settings, and serves its page behind the boot: an edit of a component reaches the open page by Vite's hot reload, and `desktop:build` is not run.")
    expect(text).toContain('`npm run desktop:dev` in one terminal')
    const dev = await read('packages/sdk/src/electron/dev.ts')
    expect(dev).toContain("The pages are the dev server's, so `electron.build` runs only where a part")
    expect(dev).toContain('whose own hot reload goes on')
  })
})

describe('the types of a project init writes, said on the pages', () => {
  it('says on the page of init in a new folder and in the rows of orivon-sdk/globals and orivon-sdk/types/electron where each TypeScript project names them', async () => {
    expect(await page('site-init')).toContain("In TypeScript the project types `window.orivon` with nothing imported, and `electron` with no Electron installed: React, Vue and Svelte name `orivon-sdk/globals` and `orivon-sdk/types/electron` in the `types` of `tsconfig.json`, beside `vite/client`, and Next.js in `orivon-env.d.ts`, since Next.js writes `next-env.d.ts` again on each run. A project in JavaScript names nothing: an editor types `orivon` once a file imports from `orivon-sdk`, or, in Next.js, once a `jsconfig.json` covers `orivon-env.d.ts` (*provisional*: measured with `tsc`, no test holds it).")
    expect(await read('packages/orivon-sdk/README.md')).toContain('A project `init` writes in TypeScript names it already: in `types` of `tsconfig.json` for React, Vue and Svelte, in `orivon-env.d.ts` for Next.js |')
    expect((await read('packages/orivon-sdk/README.md')).replace(/\s+/g, ' ')).toContain('A project `init` writes in TypeScript names it already: in `types` of `tsconfig.json` for React, Vue and Svelte, in `orivon-env.d.ts` for Next.js. It covers')
  })
})

describe('listing.git and the recipe of dev', () => {
  it('has cli.md name every address listing.git warns about as a placeholder, and the ssh form', async () => {
    const text = await page('cli')
    for (const name of [...PLACEHOLDER_DOMAINS, ...PLACEHOLDER_TOP_LEVEL.map((top) => `.${top}`), PLACEHOLDER_REPOSITORY]) expect(text, name).toContain(name)
    expect(text).toContain('git@github.com:acme/names.git')
  })

  it('has getting-started.md say where the site is copied to, and that it is a copy', async () => {
    const text = (await page('getting-started')).replace(/\s+/g, ' ')
    expect(text).toContain(`copy your site folder to \`apps/<id>/${RECIPE_SITE}/\` (a copy, never a link: the ports tool writes into that folder)`)
  })
})

describe('versioning.md, updating the SDK', () => {
  const section = async (): Promise<string> => {
    const text = await page('versioning')
    const start = text.indexOf('\n## Updating the SDK\n')
    expect(start).toBeGreaterThan(-1)
    return text.slice(start, text.indexOf('\n## ', start + 1)).replace(/\s+/g, ' ')
  }

  it('says how often it asks, how long a command waits, where the answer is kept and what is sent, as update-check.ts does', async () => {
    const text = await section()
    expect(CHECK_INTERVAL_MS).toBe(24 * 60 * 60 * 1000)
    expect(text).toContain('At most once a day.')
    expect(text).toContain(`waits for npm for ${String(LOOKUP_TIMEOUT_MS / 1000)} seconds at most`)
    expect(text).toContain(`\`${CACHE_NAME.replaceAll('\\', '/')}\``)
    expect(text).toContain(`\`GET ${REGISTRY}/-/package/orivon-sdk/dist-tags\``)
    for (const name of OPT_OUT) expect(text, name).toContain(`\`${name}\``)
  })

  it('shows the line a command opens with, and every command it says to run', async () => {
    const text = await section()
    expect(text).toContain(`\`\`\` ${words.updateAvailable('0.2.0', '0.1.0', words.updateByRunning(`${PROJECT_UPDATE.npm[0]} orivon-sdk@latest`))} \`\`\``)
    for (const [add, dev] of Object.values(PROJECT_UPDATE)) {
      expect(text, add).toContain(`\`${add}\``)
      expect(text, dev).toContain(`\`${dev}\``)
    }
    expect(Object.entries(PROJECT_UPDATE).filter(([, [, dev]]) => dev === '--dev').map(([manager]) => manager)).toEqual(['yarn', 'bun'])
    expect(Object.keys(GLOBAL_UPDATE)).toEqual(['npm', 'pnpm', 'yarn', 'bun'])
    expect(text).toContain('The global install of npm, or of pnpm, Bun or Yarn when their global folder holds it')
    expect(text).toContain('`npx orivon-sdk@latest`')
  })

  it('is the heading the pages that point at it name', async () => {
    expect(await read('SECURITY.md')).toContain('docs/versioning.md#updating-the-sdk')
    expect(await page('versioning')).toContain('[Updating the SDK](#updating-the-sdk)')
  })
})
