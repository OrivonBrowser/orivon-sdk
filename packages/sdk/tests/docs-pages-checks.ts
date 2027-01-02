// The checks more than one page's tests make: a capability against the manifest schema, the sections a page links to, an
// example against the compiler, the table of Node and Electron support the pages show, and a framework's template built and
// type-checked with what it installs, where the environment names a `node_modules` that holds it.
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, linkSync, mkdirSync, readdirSync, readFileSync, readlinkSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { builtinModules, createRequire } from 'node:module'
import { dirname, join, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Fence, Page } from '../../../scripts/docs-page-extract.ts'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { TYPES_EXPORTS, standInTypes, typeCheck } from '../../../scripts/smoke-types.ts'
import { MANIFEST_SCHEMA_FILE } from '../../../scripts/sync/gen-manifest-schema.ts'
import { schemaProblems } from '../../../scripts/sync/schema-validate.ts'
import type { Schema } from '../../../scripts/sync/ts-schema.ts'
import { shimRoot } from '../src/shim-location.ts'
import type { SupportLevel, SupportTable } from '../src/report/support-table.ts'
import ts from 'typescript'
import { expect } from 'vitest'
import { FIXTURE_MODULES_VARIABLE } from './adapter-support.ts'
import { ROUTER_STAND_INS, TEMPLATE_PACKAGES } from './docs-pages-fixtures.ts'
import { SYNCED_DOCS, fails, holds, pageOf, runCli, templateWith, treeOf } from './docs-pages-support.ts'
import type { Body } from './docs-pages-support.ts'

/** What the manifest schema says is wrong with `manifest`; empty when it is a manifest. */
export function schemaIssues (manifest: Record<string, unknown>): string[] {
  const schema = JSON.parse(readFileSync(join(REPO_ROOT, MANIFEST_SCHEMA_FILE), 'utf8')) as Schema
  return schemaProblems(schema, { orivonApiVersion: 0, id: 'com.example.shop', name: 'Shop', version: '1.0.0', entry: 'index.html', ...manifest })
}

/** The manifest keys the schema names at its root. */
export function manifestKeys (): string[] {
  const schema = JSON.parse(readFileSync(join(REPO_ROOT, MANIFEST_SCHEMA_FILE), 'utf8')) as { properties?: Record<string, unknown>, $defs?: Record<string, { properties?: Record<string, unknown> }> }
  const root = schema.properties ?? schema.$defs?.['Manifest']?.properties ?? {}
  return Object.keys(root)
}

/** `value` set at the dotted `path` of a capabilities object. */
export function atPath (path: string, value: unknown): Record<string, unknown> {
  return path.split('.').reduceRight<unknown>((inner, key) => ({ [key]: inner }), value) as Record<string, unknown>
}

/** The headings every page has, as `<page>#<id>` and the page's name alone: where a link of a page can land. */
export async function anchorsOfPages (names: readonly string[]): Promise<Set<string>> {
  const anchors = new Set<string>()
  for (const name of names) {
    anchors.add(name)
    const page = await pageOf(name)
    for (const heading of page.headings) {
      anchors.add(`${name}#${heading.id ?? slug(heading.text)}`)
    }
  }
  return anchors
}

/** The anchor the hosting site gives a heading that writes none. */
export const slug = (text: string): string => text.toLowerCase().replace(/[^a-z0-9 _-]/g, '').replace(/ /g, '-')

/** Pages of the build section that the sync does not copy: a link to one is held to the page's name alone. */
const UNCOPIED = ['linux-programs', 'limitations']

/** The links of a page that name a heading nowhere in the section: `target` is `#id` of the page itself or `./page#id`. */
export async function brokenLinks (page: Page): Promise<string[]> {
  const anchors = await anchorsOfPages(['web3sites', 'frameworks', 'orivon-functions', 'port-an-app', 'supported-functions', 'supported-wasix-functions'])
  for (const name of UNCOPIED) anchors.add(name)
  return page.links.filter(({ target }) => !anchors.has(target.startsWith('#') ? `${page.name}${target}` : target.replace(/^\.\//, ''))).map(({ target, file, line }) => `${file}:${String(line)} ${target}`)
}

/** A synced contract's doc comments with the comment marks taken out and the lines run together, so a sentence of a comment is found whole. */
export const contractProse = (file: string): string => readFileSync(join(REPO_ROOT, 'packages/contracts/src', file), 'utf8').replace(/^\s*(?:\/\*\*|\*\/|\*)\s?/gm, '').replace(/\s+/g, ' ')

/** The text of a page of the synced documentation. */
export const sourceOf = (name: string): string => readFileSync(join(SYNCED_DOCS, 'docs/build', `${name}.mdx`), 'utf8')

/** `<page>.mdx:<line>` of the first line of the page `name` that matches `needle`: a row names a sentence by its text, so it follows the sentence when lines move. */
export function lineOf (name: string, needle: RegExp): string {
  const index = sourceOf(name).split('\n').findIndex((line) => needle.test(line))
  if (index === -1) throw new Error(`${name}.mdx has no line that matches ${String(needle)}`)
  return `${name}.mdx:${String(index + 1)}`
}

/** The `<script>` block of a single-file component, or the text itself for a file that is a script. */
export function scriptOf (file: string, text: string): string {
  if (!/\.(vue|svelte)$/.test(file)) return text
  return /<script[^>]*>([\s\S]*?)<\/script[^>]*>/i.exec(text)?.[1] ?? ''
}

type Typescript = typeof import('typescript')

/** What the compiler says about `text` as the file `file`, which need not exist on disk, under `options`. */
async function checkedAs (file: string, text: string, options: import('typescript').CompilerOptions): Promise<string[]> {
  // The compiler names every file with `/` between folders, on Windows too.
  const fileName = file.split(sep).join('/')
  const ts: Typescript = (await import('typescript')).default
  const host = ts.createCompilerHost(options)
  const getSourceFile = host.getSourceFile.bind(host)
  const program = ts.createProgram({
    rootNames: [fileName],
    options,
    host: {
      ...host,
      getSourceFile: (name, language, ...rest) => (name === fileName ? ts.createSourceFile(name, text, language) : getSourceFile(name, language, ...rest)),
      fileExists: (path) => path === fileName || host.fileExists(path),
      readFile: (path) => (path === fileName ? text : host.readFile(path))
    }
  })
  return ts.getPreEmitDiagnostics(program, program.getSourceFile(fileName)).map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'))
}

/**
 * What the compiler says is wrong with an example written to `file`: syntax always, and the types too when the template carries
 * its own dependencies (`node_modules` beside `package.json`), which a unit test cannot install.
 */
export async function compilerIssues (dir: string, file: string, text: string): Promise<string[]> {
  const ts: Typescript = (await import('typescript')).default
  const script = scriptOf(file, text)
  const head = text.slice(0, 200)
  const language = (/\.jsx?$/.test(file) || /lang="js"/.test(head)) && !/lang="ts"/.test(head) ? 'js' : 'ts'
  const name = /\.[jt]sx$/.test(file) ? `example.${language}x` : `example.${language}`
  const emitted = ts.transpileModule(script, { fileName: name, reportDiagnostics: true, compilerOptions: { jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.ES2022 } })
  const issues = (emitted.diagnostics ?? []).map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'))
  if (issues.length > 0 || !existsSync(join(dir, 'node_modules'))) return issues
  return checkedAs(join(dir, name), script, { noEmit: true, strict: true, skipLibCheck: true, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, target: ts.ScriptTarget.ES2022, lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'], allowJs: true, checkJs: language === 'js' })
}

/**
 * What the compiler says about `code` as a module in which the names a page's examples leave to the reader are declared and `orivon` is
 * the contracts' `Orivon`, or, with `imported`, as the examples write it: `orivon` is what `code` imports from `orivon-sdk`, whose own
 * types answer, and the global is whatever that package declares. Each declaration ends with `;`, so code that starts with `{` is a block
 * of its own and never the body of the declaration before it.
 */
export async function snippetIssues (code: string, options: { imported?: boolean } = {}): Promise<string[]> {
  const ts: Typescript = (await import('typescript')).default
  // With `/` between folders: a `\` in the string the import names would be an escape.
  const contracts = join(REPO_ROOT, 'packages/contracts/src/index.ts').split(sep).join('/')
  const head = options.imported === true ? ['export {};'] : [`import type { Orivon } from '${contracts}';`, 'declare const orivon: Orivon;']
  const prelude = [
    ...head,
    'declare const cid: string;',
    'declare const onionAddress: string;',
    'declare const torIntegration: object;',
    'declare function showWarning (text: string): void;',
    'declare function showMessage (text: string): void;',
    ''
  ].join('\n')
  return checkedAs(join(REPO_ROOT, 'packages/sdk/tests/snippet.ts'), `${prelude}${code}\n`, { noEmit: true, strict: true, skipLibCheck: true, allowImportingTsExtensions: true, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, target: ts.ScriptTarget.ES2022, lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'], types: [] })
}

export interface SupportRow { status: string, names: string[], note: string }
export interface SupportModule { name: string, about: string, rows: SupportRow[] }

/** The table the pages show: `NodeSupport/data.js` of the synced documentation, its rows as `[status, names, note]` read into objects. */
export async function supportData (): Promise<{ node: string, electron: string, nodeModules: SupportModule[], electronModules: SupportModule[], statuses: { key: string, label: string, means: string }[] }> {
  const data = await import(pathToFileURL(join(SYNCED_DOCS, 'src/components/NodeSupport/data.js')).href) as Record<string, unknown>
  const modules = (key: string): SupportModule[] => (data[key] as { name: string, about: string, rows: [string, string, string][] }[]).map((module) => ({
    name: module.name,
    about: module.about,
    rows: module.rows.map(([status, names, note]) => ({ status, names: names.split(',').map((name) => name.trim()), note }))
  }))
  return { node: data['NODE_VERSION'] as string, electron: data['ELECTRON_VERSION'] as string, nodeModules: modules('MODULES'), electronModules: modules('ELECTRON_MODULES'), statuses: data['STATUSES'] as { key: string, label: string, means: string }[] }
}

const BUILT_IN = new Set([...builtinModules.flatMap((name) => (name.startsWith('node:') ? [name] : [name, `node:${name}`])), 'electron'])

/**
 * The Node built-ins and `electron` a script still loads itself, by a static import or a `require` of its own: what a page has
 * none of. Read from the script's syntax: the shim's own tables and notes write such a call inside a string.
 */
export function builtInsLoaded (script: string): string[] {
  const loaded: string[] = []
  const take = (node: ts.Node | undefined): void => { if (node !== undefined && ts.isStringLiteralLike(node) && BUILT_IN.has(node.text)) loaded.push(node.text) }
  const walk = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) take(node.moduleSpecifier)
    else if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'require') take(node.arguments[0])
    ts.forEachChild(node, walk)
  }
  walk(ts.createSourceFile('built.js', script, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS))
  return loaded
}

/** The `ts`, `tsx` and `js` blocks of `page` that hold code. */
export const codeBlocks = (page: Page): Fence[] => page.fences.filter((fence) => ['ts', 'tsx', 'js', 'jsx'].includes(fence.lang))

/** `value` fits `written` when every key it has is one `written` has and the types of what both hold are the same: a detected value is the page's example with less in it. */
export function fits (value: unknown, written: unknown): boolean {
  if (Array.isArray(written)) return Array.isArray(value) && value.every((item) => written.length === 0 || fits(item, written[0]))
  if (typeof written === 'object' && written !== null) {
    return typeof value === 'object' && value !== null && !Array.isArray(value) && Object.entries(value).every(([key, inner]) => key in written && fits(inner, (written as Record<string, unknown>)[key]))
  }
  return typeof value === typeof written
}

/** What a row may need of the shim: its support table, its alias table, or the boot script of an Electron app. */
export type ShimFile = 'support.json' | 'aliases' | 'electron/boot'

/** Whether the shim the SDK builds against, at `shimRoot()`, has `file`: the published 0.1.4 has none of the three. */
export function shimHas (file: ShimFile): boolean {
  try {
    createRequire(join(shimRoot(), 'package.json')).resolve(`orivon-shim/${file}`)
    return true
  } catch (error) {
    const code = (error as { code?: string }).code
    if (code === 'MODULE_NOT_FOUND' || code === 'ERR_PACKAGE_PATH_NOT_EXPORTED') return false
    throw error
  }
}

/** The body of a row that reads `file` of the shim: with none at `shimRoot()` the row is skipped, with the variable that points at a shim that has it. */
export function withShim (file: ShimFile, body: Body): Body {
  return (context) => {
    if (!shimHas(file)) context.skip(`the shim at ${shimRoot()} has no ${file}: set ORIVON_SHIM_ROOT to a shim that has it`)
    return body(context)
  }
}

/** The support table of the shim the SDK builds against, `orivon-shim/support.json`; it throws while the shim has none. */
export function shimSupport (): SupportTable {
  const from = createRequire(join(shimRoot(), 'package.json'))
  return JSON.parse(readFileSync(from.resolve('orivon-shim/support.json'), 'utf8')) as SupportTable
}

/** The aliases of the shim the SDK builds against, `orivon-shim/aliases`; it throws while the shim has none. */
export function shimAliases (): { modules: Record<string, string>, unmapped: string[] } {
  const from = createRequire(join(shimRoot(), 'package.json'))
  return JSON.parse(readFileSync(from.resolve('orivon-shim/aliases'), 'utf8')) as { modules: Record<string, string>, unmapped: string[] }
}

const LEVELS: Readonly<Record<string, string>> = { '✕': 'unsupported', '◐': 'partial', '≠': 'different', '!': 'security' }

/** The level a printed support line gives (`✕ unsupported` is `unsupported`). */
export const levelOfMark = (cell: string): string => LEVELS[cell.split(' ')[0] as string] ?? cell

/** The levels a report name has in `modules`: `electron.session.setProxy` is the member `setProxy` of `electron.session`, `electron.Tray` the module of that name or the member of `electron`. */
export function levelsOf (name: string, modules: readonly { name: string, rows: { level: string, members: string[] }[] }[]): string[] {
  const dot = name.lastIndexOf('.')
  const [owner, member] = [name.slice(0, dot), name.slice(dot + 1)]
  const own = modules.filter((module) => module.name === owner).flatMap((module) => module.rows.filter((row) => row.members.includes(member)).map((row) => row.level))
  const whole = modules.filter((module) => module.name === name).flatMap((module) => module.rows.map((row) => row.level))
  return [...new Set([...own, ...whole])]
}

/** The same for the table the pages show, with its `none` read as `unsupported`. */
export async function pageLevelsOf (name: string): Promise<string[]> {
  const data = await supportData()
  const modules = [...data.nodeModules, ...data.electronModules].map((module) => ({ name: module.name, rows: module.rows.map((row) => ({ level: row.status === 'none' ? 'unsupported' : row.status, members: row.names })) }))
  return levelsOf(name, modules)
}

/** The members of `interface <name>` among the contracts as the text of each one's type; throws when there is no such interface. */
export function interfaceMembers (name: string): Map<string, string> {
  const dir = join(REPO_ROOT, 'packages/contracts/src')
  for (const file of readdirSync(dir).filter((entry) => entry.endsWith('.ts'))) {
    const text = readFileSync(join(dir, file), 'utf8')
    const start = text.search(new RegExp(`^export interface ${name}\\b[^{]*\\{`, 'm'))
    if (start === -1) continue
    const open = text.indexOf('{', start)
    const members = new Map<string, string>()
    let current: string | undefined
    for (const line of text.slice(open + 1, text.indexOf('\n}', open)).split('\n')) {
      if (/^\s*(\/\*\*|\*|\/\/)/.test(line)) continue
      const head = /^ {2}(?:readonly )?(\w+)\??:\s*(.*)$/.exec(line)
      if (head !== null) {
        current = head[1] as string
        members.set(current, head[2] as string)
      } else if (current !== undefined && line.trim() !== '') members.set(current, `${members.get(current) ?? ''} ${line.trim()}`)
    }
    return members
  }
  throw new Error(`the contracts have no interface ${name}`)
}

/** The codes of the standards that come with Orivon. */
export function officialCodes (): Set<string> {
  const text = readFileSync(join(REPO_ROOT, 'packages/standards/src/official/index.ts'), 'utf8')
  return new Set([...text.matchAll(/^ {2}([A-Z][A-Z0-9_]+): '[0-9a-f]{64}'/gm)].map((match) => match[1] as string))
}

/** The page's table as the shim's `SupportTable`, so the report can be asked of it. */
export async function tableFromData (): Promise<SupportTable> {
  const data = await supportData()
  const modules = (runtime: 'node' | 'electron', list: SupportModule[]): SupportTable['modules'] => list.map((module) => ({
    runtime,
    name: module.name,
    about: module.about,
    rows: module.rows.map((row) => ({ level: (row.status === 'none' ? 'unsupported' : row.status) as SupportLevel, members: row.names, note: row.note, report: row.note }))
  }))
  return { schema: 1, node: data.node, electron: data.electron, modules: [...modules('node', data.nodeModules), ...modules('electron', data.electronModules)], missing: { node: [], electron: [] } }
}

/** Each member of a table as `<module>.<member>` to its level. */
export function levelMap (table: SupportTable): Map<string, string> {
  return new Map(table.modules.flatMap((module) => module.rows.flatMap((row) => row.members.map((member) => [`${module.name}.${member}`, row.level] as const))))
}

/**
 * The shim's table as the page shows it: an Electron export with no working function is one unsupported member of the module `electron`,
 * whether the table's `missing.electron` names it or every row of its own module is unsupported.
 */
export function shimLevelsAsShown (): Map<string, string> {
  const table = shimSupport()
  const whole = (module: SupportTable['modules'][number]): boolean =>
    module.runtime === 'electron' && module.name.startsWith('electron.') && module.rows.length > 0 && module.rows.every((row) => row.level === 'unsupported')
  const shown = levelMap({ ...table, modules: table.modules.filter((module) => !whole(module)) })
  for (const name of [...table.missing.electron, ...table.modules.filter(whole).map((module) => module.name.slice('electron.'.length))]) shown.set(`electron.${name}`, 'unsupported')
  return shown
}

/** The members of the table of the page that the shim's table gives another level, or none; and the members the shim has that the page has not. */
export async function tableMismatches (): Promise<string[]> {
  const page = levelMap(await tableFromData())
  const shim = shimLevelsAsShown()
  const names = new Set([...page.keys(), ...shim.keys()])
  return [...names].filter((name) => page.get(name) !== shim.get(name)).map((name) => `${name}: page ${page.get(name) ?? 'none'}, shim ${shim.get(name) ?? 'none'}`)
}

/**
 * A row for each name a printed support report holds: its level in the table of the pages, and in the shim's `support.json`. The names
 * in `notInShim` are those the shim's table does not carry at that level yet; their second row is expected to fail. The names in
 * `stale` are at a level the page's block no longer has: both rows are expected to fail until the page is written again.
 */
export function reportMemberRows (place: string, report: string, notInShim: ReadonlySet<string>, stale: ReadonlySet<string> = new Set()): void {
  for (const line of report.split('\n').filter((entry) => /^ {2}\S/.test(entry))) {
    const [mark, level, name] = line.trim().split(/\s+/) as [string, string, string]
    const wanted = levelOfMark(`${mark} ${level}`)
    const shown = stale.has(name) ? fails : holds
    shown(`${place} ${name} is ${wanted} in the table the page shows`, async () => {
      expect(await pageLevelsOf(name)).toContain(wanted)
    })
    const row = notInShim.has(name) || stale.has(name) ? fails : holds
    row(`${place} ${name} is ${wanted} in the shim's support.json`, withShim('support.json', () => {
      expect(levelsOf(name, shimSupport().modules)).toContain(wanted)
    }))
  }
}

/** The file a subpath of the `orivon-sdk` package's `exports` names (`.`, `./next`, `./globals`), its types file for a subpath with no code; throws while the package is not there. */
export function orivonSdkFile (subpath: string): string {
  const root = join(REPO_ROOT, 'packages/orivon-sdk')
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { exports?: Record<string, unknown> }
  const entry = manifest.exports?.[subpath]
  const file = typeof entry === 'string' ? entry : ((entry as Record<string, unknown> | undefined)?.['default'] ?? (entry as Record<string, unknown> | undefined)?.['import'] ?? (entry as Record<string, unknown> | undefined)?.['types'])
  if (typeof file !== 'string') throw new Error(`the orivon-sdk package exports nothing at ${subpath}`)
  return join(root, file)
}

/** What the `orivon-sdk` package exports at its root, imported from its folder; throws while the package is not there. */
export async function orivonSdkExports (): Promise<Record<string, unknown>> {
  return await import(pathToFileURL(orivonSdkFile('.')).href) as Record<string, unknown>
}

/** The folder of the package `name` in the `node_modules` that `ORIVON_SDK_FIXTURE_MODULES` names, when that holds it. */
export function fixturePackage (name: string): string | undefined {
  const named = process.env[FIXTURE_MODULES_VARIABLE]
  return named !== undefined && named !== '' && existsSync(join(named, name, 'package.json')) ? realpathSync(join(named, name)) : undefined
}

/**
 * The body of a row that builds with `packages`, which a unit test cannot install: skipped, naming the ones missing, unless the shim
 * has its aliases and `ORIVON_SDK_FIXTURE_MODULES` names a `node_modules` that holds each of them.
 */
export function withPackages (packages: readonly string[], body: Body): Body {
  return withShim('aliases', (context) => {
    const missing = packages.filter((name) => fixturePackage(name) === undefined)
    if (missing.length > 0) context.skip(`needs ${missing.join(', ')}: set ${FIXTURE_MODULES_VARIABLE} to a node_modules that holds them`)
    return body(context)
  })
}

/** The packages the template of `framework` builds with, and with `checked` those its type check reads as well. */
export function templateNeeds (framework: string, checked: boolean): string[] {
  const needs = TEMPLATE_PACKAGES[framework]
  if (needs === undefined) throw new Error(`no packages are listed for the template of ${framework}`)
  return checked ? [...needs.build, ...needs.checker, ...needs.types] : needs.build
}

const SDK_ADAPTERS = join(REPO_ROOT, 'packages/sdk/src/adapters')
const WITH_ORIVON_TYPES = 'export declare function withOrivon<Config extends object> (config: Config, options?: { shim?: string, project?: string }): Config\n'
const GIT = [['init', '--quiet'], ['-c', 'user.name=docs', '-c', 'user.email=docs@example.com', '-c', 'commit.gpgsign=false', 'commit', '--quiet', '--allow-empty', '--message', 'docs']]

/**
 * `from` and what is in it written at `to` as hard links, so a project holds the files of a folder of packages without a copy of
 * them; a file that cannot be linked (another disk) is copied, and a link is made again as it was read. Not the entries of the top
 * folder named in `leave`.
 */
function linkTree (from: string, to: string, leave: ReadonlySet<string> = new Set()): void {
  mkdirSync(to, { recursive: true })
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    if (leave.has(entry.name)) continue
    const source = join(from, entry.name)
    const target = join(to, entry.name)
    if (entry.isDirectory()) linkTree(source, target)
    else if (entry.isSymbolicLink()) symlinkSync(readlinkSync(source), target)
    else {
      try {
        linkSync(source, target)
      } catch {
        copyFileSync(source, target)
      }
    }
  }
}

/**
 * The template of `framework` in `language` with `file` written as `text`, as `init` leaves it once installed: what it builds and
 * checks with linked into its `node_modules` from the fixture modules (the router a stand-in where they hold none), this repository's
 * `typescript` and Node's types, and an `orivon-sdk` that answers `orivon-sdk/globals`, `/types/electron`, `/vite` and `/next` from
 * this repository, as the smoke's does. A Next project is made beside the fixture modules and holds the files of its packages as
 * hard links to theirs, not as symbolic links: it is a git repository of its own (its `generateBuildId` reads the commit), and Next
 * takes no lock file above a git repository for the root of a build, so the folder of the project is the root, which Turbopack
 * reads no file outside of and in which it refuses a link that leaves it.
 * `extra` are more files of the project.
 */
export async function installedTemplate (framework: string, language: string | null, file: string, text: string, extra: Readonly<Record<string, string>> = {}): Promise<string> {
  const needs = TEMPLATE_PACKAGES[framework]
  if (needs === undefined) throw new Error(`no packages are listed for the template of ${framework}`)
  const next = framework === 'next'
  const modules = dirname(fixturePackage(needs.build[0] as string) ?? '')
  const dir = templateWith(framework, language, file, text, next ? dirname(modules) : undefined)
  for (const [path, body] of Object.entries(extra)) writeAt(join(dir, path), body)
  const link = (name: string, from: string): void => {
    mkdirSync(dirname(join(dir, 'node_modules', name)), { recursive: true })
    symlinkSync(from, join(dir, 'node_modules', name), 'junction')
  }
  if (next) linkTree(modules, join(dir, 'node_modules'), new Set(['orivon-sdk']))
  else for (const name of [...needs.build, ...needs.checker, ...needs.types]) if (fixturePackage(name) !== undefined) link(name, fixturePackage(name) as string)
  for (const name of ['typescript', '@types/node']) if (!existsSync(join(dir, 'node_modules', name))) link(name, join(REPO_ROOT, 'node_modules', name))
  if (needs.router !== undefined) {
    const router = fixturePackage(needs.router)
    if (router !== undefined && !next) link(needs.router, router)
    else for (const [path, body] of Object.entries(ROUTER_STAND_INS[needs.router] ?? {})) writeAt(join(dir, 'node_modules', needs.router, path), body)
  }
  const standIn = join(dir, 'node_modules', 'orivon-sdk')
  writeAt(join(standIn, 'package.json'), JSON.stringify({ name: 'orivon-sdk', version: '0.0.0', private: true, type: 'module', exports: { './next': { types: './next.d.ts', default: './next.js' }, './vite': './vite.js', ...TYPES_EXPORTS } }))
  writeAt(join(standIn, 'next.js'), `export * from ${JSON.stringify(pathToFileURL(join(SDK_ADAPTERS, 'next.ts')).href)}\n`)
  writeAt(join(standIn, 'next.d.ts'), WITH_ORIVON_TYPES)
  writeAt(join(standIn, 'vite.js'), `export * from ${JSON.stringify(pathToFileURL(join(SDK_ADAPTERS, 'vite.ts')).href)}\n`)
  const failed = await standInTypes(standIn)
  if (failed !== undefined) throw new Error(failed)
  if (next) for (const args of GIT) spawnSync('git', args, { cwd: dir, env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1' } })
  return dir
}

const writeAt = (path: string, text: string): void => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}

/** What `orivon-sdk build` makes of the installed template: its exit code, what it printed, and the files of `dist` as paths from it. */
export async function builtTemplate (framework: string, language: string | null, file: string, text: string, extra: Readonly<Record<string, string>> = {}): Promise<{ code: number | null, text: string, files: Record<string, string> }> {
  const dir = await installedTemplate(framework, language, file, text, extra)
  const run = await runCli(dir, ['build'], undefined, 280_000)
  return { code: run.code, text: run.text, files: existsSync(join(dir, 'dist')) ? treeOf(join(dir, 'dist')) : {} }
}

/** What the type check the installed template runs on its own files says is wrong, as the smoke runs it; undefined when it passes. */
export async function checkedTemplate (framework: string, language: string | null, file: string, text: string): Promise<string | undefined> {
  return typeCheck(await installedTemplate(framework, language, file, text), framework, process.env)
}
