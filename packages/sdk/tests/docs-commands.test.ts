// What the three pages that list the commands (docs/cli.md, packages/sdk/commands.md, packages/sdk/README.md) say of what each lacked, held to the
// command: `dev --no-run` and the fields of the recipe, the Visitor page row of `doctor`, and the files of src/dev/ and src/preview/. The text
// each page gave up to make room is held where it went, to the words and the behaviour it states. Each page stays under the size a page may be.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { VISITOR_FILES, VISITOR_FOLDER, visitorBytes } from '../src/bundle/visitor.ts'
import { doctorChecks } from '../src/commands/doctor.ts'
import { spec as initSpec } from '../src/commands/init.ts'
import { INIT_FOLDER_KEEPS } from '../src/words/init.ts'
import { HELP_ROWS } from '../src/words.ts'
import * as words from '../src/words.ts'
import { project, run, temporary } from './bundle-support.ts'
import { TABLE } from './support.ts'

const ROOT = join(import.meta.dirname, '..', '..', '..')
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8')
const CLI = 'docs/cli.md'
const COMMANDS = 'packages/sdk/commands.md'
const README = 'packages/sdk/README.md'
const LIMIT = 12288

/** The section of a page that starts at `## <title>`, up to the next `## `, or an empty text when there is none. */
function section (text: string, title: string): string {
  const start = text.indexOf(`\n## ${title}\n`)
  if (start === -1) return ''
  const end = text.indexOf('\n## ', start + 1)
  return text.slice(start, end === -1 ? undefined : end)
}

/** The anchor the hosting site gives a heading. */
const anchor = (heading: string): string => heading.toLowerCase().replace(/[^a-z0-9 _-]/g, '').replace(/ /g, '-')

/** Whether `page` has a heading that gives `fragment`. */
const hasHeading = (page: string, fragment: string): boolean => [...read(page).matchAll(/^#{1,6} (.+)$/gm)].some((match) => anchor(match[1] as string) === fragment)

describe('the three pages stay under the size of a page', () => {
  it.each([CLI, COMMANDS, README])('%s', (path) => {
    expect(Buffer.byteLength(read(path))).toBeLessThanOrEqual(LIMIT)
  })
})

describe('docs/cli.md, dev', () => {
  const dev = section(read(CLI), '`dev`')

  it('lists --no-run in the words cli-site.md uses, for a project with a build and a start section, and says any other project is exit 2', async () => {
    const said = 'starts nothing: a dev server you started is expected at `start.url`, and Ctrl+C closes the proxy only'
    expect(dev).toContain(`**\`--no-run\`:** ${said}`)
    expect(read('docs/site-dev.md')).toContain(said)
    expect(dev).toContain('[site-dev.md](site-dev.md)')
    expect(hasHeading('docs/site-dev.md', 'your-dev-server')).toBe(true)
    const plain = project({ 'index.html': 'x' })
    const ran = await run(plain, { PATH: '' }, 'dev', '--no-run')
    expect(ran.code).toBe(2)
    expect(ran.err.join('\n')).toContain(words.devFlagNeedsBuild('--no-run'))
    expect(dev).toContain('any other project is exit 2')
  })

  it('sends the fields of the recipe to getting-started.md, where the list now stands, and the list is what the command writes', async () => {
    expect(dev).not.toContain('a free `port`')
    expect(dev).toContain('(getting-started.md#if-your-orivon-cannot-load-a-folder)')
    expect(hasHeading('docs/getting-started.md', 'if-your-orivon-cannot-load-a-folder')).toBe(true)
    const moved = section(read('docs/getting-started.md'), 'If your Orivon cannot load a folder').replace(/\s+/g, ' ')
    const list = 'It holds `id` (the package name\'s last label), `name` (the manifest\'s), a free `port` from 8900 to 8999, `eth` (`<id>.eth`), `"site": "site"`, `"manifest": "site/.well-known/orivon.json"`, and `entry` when the manifest\'s is not `index.html`.'
    expect(moved).toContain(list)
    expect(words.devNoPort).toContain('between 8900 and 8999')
    const plain = project({ 'index.html': 'x', 'main.html': 'x' }, { orivonApiVersion: 0, id: 'com.acme.shop', name: 'Acme shop', version: '1.0.0', entry: 'main.html', capabilities: {} })
    const ran = await run(plain, { PATH: '' }, 'dev', '--recipe')
    expect(ran.code).toBe(0)
    const recipe = JSON.parse(ran.out.join('\n')) as Record<string, unknown>
    expect(Object.keys(recipe)).toEqual(['id', 'name', 'port', 'eth', 'site', 'manifest', 'entry'])
    expect(recipe).toMatchObject({ id: 'shop', name: 'Acme shop', eth: 'shop.eth', site: 'site', manifest: 'site/.well-known/orivon.json', entry: 'main.html' })
    expect(recipe['port']).toBeGreaterThanOrEqual(8900)
    expect(recipe['port']).toBeLessThanOrEqual(8999)
  })
})

describe('docs/cli.md, init --desktop', () => {
  const init = section(read(CLI), '`init`')
  const USAGE = 'orivon-sdk init --desktop [--framework <name>] [--lang <ts|js>] [--dry-run] [--yes]'

  it('lists its usage, as init takes it, with a link to the page that says what it writes, and `--dry-run` writes nothing', async () => {
    expect(init).toContain(`\n\`\`\`\n${USAGE}\n\`\`\`\n`)
    expect(init).toContain('> add a desktop app to the Web3site in this folder, or write a new Web3site with one; --dry-run names what it would write and writes nothing')
    expect(init).toContain('[site-desktop.md](site-desktop.md) says what it writes.')
    expect(initSpec.switches).toEqual(expect.arrayContaining(['desktop', 'dry-run']))
    expect(words.initDesktopFlag('x')).toContain('takes --framework and --lang for a new project, --yes and --dry-run')
    expect(hasHeading('docs/site-desktop.md', 'one-project-a-web3site-and-a-desktop-app')).toBe(true)
    const empty = temporary()
    const dry = await run(empty, { PATH: '' }, 'init', '--desktop', '--dry-run', '--framework', 'react', '--lang', 'ts')
    expect(dry.code).toBe(0)
    expect(dry.out[0]).toContain('--dry-run: nothing is written')
    expect(readdirSync(empty)).toEqual([])
  })

  it('says what exits 1 and what exits 2, as the tests of the command hold them', () => {
    expect(init).toContain('Exit 1: an Electron app, a Next.js project, or one with a `build` of its own. Exit 2: a `<dir>`, a `--template`, `--framework next`, `--dry-run` without `--desktop`, or a flag it does not take.')
    const held = read('packages/sdk/tests/init-desktop.test.ts')
    for (const part of [
      'code: 2, out: [], err: [words.usageError(words.initDesktopNoNext)]',
      "expect(await init(next, ['--desktop'])).toMatchObject({ code: 1, out: [words.findingLine({ level: 'problem', file: 'orivon.json', what: words.initDesktopNoNext })] })",
      "what: words.initDesktopOwnCommands",
      'what: words.initDesktopIsElectron',
      "code: 2, err: [words.usageError(words.initDesktopHere)]",
      "code: 2, err: [words.usageError(words.initDesktopFlag('build'))]",
      "code: 2, err: [words.usageError(words.initDryRunAlone)]"
    ]) expect(held, part).toContain(part)
  })
})

describe('packages/sdk/commands.md', () => {
  const page = read(COMMANDS)

  it('has the Visitor page row of doctor, in the words doctor says, for the folder it reads and the two ways to make it right', () => {
    const row = page.split('\n').find((line) => line.startsWith('| Visitor page |')) as string
    expect(row, 'the row').toBeDefined()
    expect(words.doctorVisitor).toBe('Visitor page')
    for (const part of ['`orivon-gate/`', 'seven files', '(warn:', '`build` again for a built folder', 'copy the seven again from `orivon-site`', 'no row']) expect(row, part).toContain(part)
    expect(words.doctorVisitorDiffers('site/orivon-gate', ['gate.js'], [], true)).toContain('run orivon-sdk build again')
    expect(words.doctorVisitorDiffers('site/orivon-gate', ['gate.js'], [], false)).toContain('copy the seven files again from the gate/ folder of orivon-site')
    expect(page.indexOf(row)).toBeGreaterThan(page.indexOf('| Vendored runtime |'))
    expect(page.indexOf(row)).toBeLessThan(page.indexOf('| `out folder` |'))
  })

  it('holds the row to what doctor does: ok for the seven files as the package has them, a warning for a file that differs, no row without the folder', () => {
    const root = project({ 'index.html': 'x' })
    const folder = join(root, 'site', VISITOR_FOLDER)
    const levels = (): string[] => doctorChecks({ cwd: root, env: { PATH: '' }, entries: TABLE }).filter((check) => check.what === words.doctorVisitor).map((check) => check.level)
    expect(levels()).toEqual([])
    mkdirSync(folder, { recursive: true })
    for (const name of VISITOR_FILES) writeFileSync(join(folder, name), visitorBytes(name))
    expect(levels()).toEqual(['ok'])
    writeFileSync(join(folder, 'gate.js'), 'changed')
    expect(levels()).toEqual(['warn'])
  })

  it('says of dev that a project with a build runs the dev server behind a proxy, which the sentence it replaces denied', () => {
    expect(page).not.toContain('that it serves none yet')
    expect(page).toContain('(../../docs/site-dev.md)')
  })

  it('leaves init to templates.md, which holds the whole of what it said', () => {
    expect(page).not.toContain('\n## `init`\n')
    expect(page).toContain('(../../docs/templates.md#what-init-writes)')
    expect(hasHeading('docs/templates.md', 'what-init-writes')).toBe(true)
    const moved = section(read('docs/templates.md'), 'What `init` writes').replace(/\s+/g, ' ')
    expect(moved).toContain(`prints \`${words.initWrote('<dir>', '<template>', 0).replace('0 files', '<n> files')}\``)
    for (const name of INIT_FOLDER_KEEPS) expect(moved, name).toContain(`\`${name}\``)
    expect(words.initDirNotEmpty).toContain(INIT_FOLDER_KEEPS.join(', '))
    expect(words.initPackageRefused('x')).toContain('not a package name an integration may take')
    expect(words.initAnswer('namespace', 'x', 'a pattern')).toContain('is refused: it must be')
    for (const part of ['a package name the Store refuses', 'a namespace `check` refuses', 'an answer that misses its pattern', 'No template, two `--template`, an unknown template or flag: exit 2', 'one no flag answers is asked at a terminal (a refused answer again, three times at most)']) expect(moved, part).toContain(part)
  })
})

describe('packages/sdk/README.md', () => {
  const page = read(README)

  it('names, in its Layout, every file of src/dev/ and of src/preview/', () => {
    const layout = section(page, 'Layout')
    for (const folder of ['dev', 'preview']) {
      const row = layout.split('\n').find((line) => line.startsWith(`| \`src/${folder}/\` |`)) as string
      expect(row, folder).toBeDefined()
      const named = [...row.matchAll(/`([a-z-]+\.ts)`/g)].map((match) => match[1]).sort()
      expect(named, folder).toEqual(readdirSync(join(ROOT, 'packages/sdk/src', folder)).filter((name) => name.endsWith('.ts')).sort())
    }
  })

  it('names, in its Layout, every folder of src/, and sends the exit codes and init --desktop to the pages that hold them', () => {
    const layout = section(page, 'Layout')
    for (const folder of readdirSync(join(ROOT, 'packages/sdk/src'), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name)) expect(layout, folder).toContain(`\`src/${folder}/`)
    expect(page).toContain('[cli.md](../../docs/cli.md#exit-codes)')
    expect(page).toContain('| `init --desktop [--framework <name>] [--lang <ts\\|js>] [--dry-run] [--yes]` | A desktop app beside the Web3site ([site-desktop.md](../../docs/site-desktop.md)). |')
    expect(hasHeading('docs/cli.md', 'exit-codes')).toBe(true)
  })

  it('lists every command help lists, in the usage help prints, and no other', () => {
    const rows = section(page, 'Commands').split('\n').filter((line) => line.startsWith('| `')).map((line) => /^\| `([^`]*)` \|/.exec(line)?.[1]?.replaceAll('\\|', '|'))
    expect(rows.sort()).toEqual(HELP_ROWS.map(([usage]) => usage).sort())
  })

  it('names the commands of this repository as help does', () => {
    const names = [...new Set(HELP_ROWS.map(([usage]) => usage.split(' ')[0] as string))]
    const list = (items: readonly string[]): string => `${items.slice(0, -1).join(', ')} and ${items.at(-1) as string}`
    expect(page).toContain(`The \`orivon-sdk\` command line: ${list(names)}.`)
    expect(page).toContain(`**In this repository today: ${list(names.map((name) => `\`${name}\``))}.**`)
  })

  it('has init in a project at site-init.md, whole, and the links to it lead to its heading', () => {
    expect(page).not.toContain('\n## `init` in a project\n')
    expect(page).toContain('(../../docs/site-init.md#init-in-a-project)')
    expect(read(CLI)).toContain('(site-init.md#init-in-a-project)')
    expect(hasHeading('docs/site-init.md', 'init-in-a-project')).toBe(true)
    const moved = section(read('docs/site-init.md'), '`init` in a project').replace(/\s+/g, ' ')
    for (const part of ['the first row that matches by a dependency or a config file at the root', 'It writes `orivon.json` (`framework`, the row\'s id, or for Vite `react`, `vue` or `svelte` when the project depends on one; for a framework built by its commands, `build`; `start` with the dev server\'s `url`; `port`, the one `orivon-sdk start` serves on, only when the dev server holds 4780, as the next of 4782 and 4783', 'the lines it adds to an existing file are `.orivon/` and an `out` it wrote, in `.gitignore`', 'A framework the SDK builds itself (Vite, and React, Vue and Svelte on it, and Next.js) is written as `framework` alone', 'In a Next.js project it also says, in one line, how many settings the SDK\'s build still needs; `build` names each', 'A flag (`--build`, `--output`, `--dev` or `--dev-url`) says how the project builds or serves, and then `build` and `start` are written as for any other framework', '**Plain HTML** is an `index.html` in `site/`, `public/`, `www/` or `docs/`', 'Pages at the project root are taken as they are', '**A project with a `build` script no row matches**, or one given any of the four flags below, is asked three things', '**Exit 1:** `orivon.json` or the site\'s manifest already there']) expect(moved, part).toContain(part)
  })
})
