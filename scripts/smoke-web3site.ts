// `npm run smoke` for a framework template: the first section of the Web3sites page, word for word, in a new folder. `npm install
// orivon-sdk` (a local stand-in package of that name, so that the commands run from this repository), then
// `orivon-sdk init --yes`, which writes the project and installs it from the template's frozen lock (`smoke.lock.json`, so the
// same packages build the same bytes), then `build`, `check` and `pack`, whose CID the template freezes. Then the page's first
// example, as the synced page holds it for the template's framework and language, goes into the page file: the framework's own
// type check reads it, `build` builds it, and detection finds the server it starts. Before it, in a template written in TypeScript,
// the first example of the Orivon functions page goes there as the page writes it, with its import, and the type check must read
// `orivon` as orivon-sdk types it (`smoke-types.ts`). A template whose build id
// is the commit (Next.js) gets one first, the same one every time. A template that holds a desktop shell (`desktop/`) then
// takes it, with the first example still its page: `init --desktop` in the project just built, then `build`, `check` and `pack`
// again. The page must be one build in both places, and the site must still declare the port the example listens on. Nothing
// more is installed for it and no Electron is started: the page and the site are built without either. No CID is frozen for
// it: that site holds the shim's runtime, whose bytes are the shim's to change.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { SDK_VERSION } from '../packages/sdk/src/version.ts'
import { readPageFrom } from './docs-page-extract.ts'
import { REPO_ROOT } from './lib.ts'
import { TYPES_EXPORTS, orivonProblems, typeCheck } from './smoke-types.ts'

const CLI = join(REPO_ROOT, 'packages', 'sdk', 'src', 'cli.ts')
export const LOCK_FILE = 'smoke.lock.json'
/** The folder the project is written in, whose name `init` gives the project in its package.json, and so is the site's id and name. */
const PROJECT = 'web3site'
const STAND_IN = 'orivon-sdk'
/** What `npm install` is told: the cache first, and no audit, funding note or update check, which reach the network. */
const NPM_QUIET = { npm_config_prefer_offline: 'true', npm_config_audit: 'false', npm_config_fund: 'false', npm_config_update_notifier: 'false' }
/** What a template's configuration imports from the package, answered by the stand-in from this repository's sources. */
const STAND_IN_EXPORTS = { './next': './next.js', './vite': './vite.js', ...TYPES_EXPORTS, './package.json': './package.json' }
const WITH_ORIVON = join(REPO_ROOT, 'packages', 'sdk', 'src', 'adapters', 'next.ts')
const VITE_PLUGIN = join(REPO_ROOT, 'packages', 'sdk', 'src', 'adapters', 'vite.ts')
const WITH_ORIVON_TYPES = 'export declare function withOrivon<Config extends object> (config: Config, options?: { shim?: string, project?: string }): Config\n'
/** The frameworks whose template reads its build id from the commit, and what makes the one commit their project gets the same every time. */
const BUILT_FROM_COMMIT = new Set(['next'])
/** The global configuration is `/dev/null`, which git reads as an empty file on every system; Git for Windows cannot open `os.devNull`. */
const COMMIT_ENV = { GIT_AUTHOR_NAME: 'smoke', GIT_AUTHOR_EMAIL: 'smoke@example.com', GIT_AUTHOR_DATE: '2026-01-01T00:00:00Z', GIT_COMMITTER_NAME: 'smoke', GIT_COMMITTER_EMAIL: 'smoke@example.com', GIT_COMMITTER_DATE: '2026-01-01T00:00:00Z', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }
const COMMIT_COMMANDS = [['init', '--quiet', '--initial-branch', 'main'], ['-c', 'commit.gpgsign=false', 'commit', '--quiet', '--allow-empty', '--message', 'smoke']]

/** The part of the SDK's own detection the smoke reads: loaded by its path, since the SDK's sources are not of this program. */
interface Detecting {
  loadProject (dir: string): { project?: object, findings: { what: string }[] }
  detect (project: object): Promise<{ rows: { permission: string, value: string | null, file: string, line: number }[] }>
  composeManifest (project: object, detection: object): { manifest: { capabilities?: unknown } }
}

async function detecting (): Promise<Detecting> {
  const at = (path: string): string => pathToFileURL(join(REPO_ROOT, 'packages', 'sdk', 'src', path)).href
  const [project, detection, compose] = await Promise.all([import(at('project.ts')), import(at('detect/index.ts')), import(at('manifest/compose.ts'))]) as [Pick<Detecting, 'loadProject'>, Pick<Detecting, 'detect'>, Pick<Detecting, 'composeManifest'>]
  return { loadProject: project.loadProject, detect: detection.detect, composeManifest: compose.composeManifest }
}

/** The documentation pages as this repository syncs them, whose Web3sites page holds the first example in each framework. */
const SYNCED_DOCS = join(REPO_ROOT, 'packages', 'sdk', 'tests', 'synced-docs')
/** The page's name for the first example (`docs/build/_examples/first-app.mdx`): a server started from the page. */
const FIRST_EXAMPLE = 'FirstApp'
/** What the first example declares, and the text of the line that declares it. */
const FIRST_EXAMPLE_LISTENS = { permission: 'net.tcp.listen.local 8080', line: '.listen(8080' }
/** The local ports a manifest's capabilities declare a listener on, as text; what the first example's are. */
const listensOn = (capabilities: unknown): string | undefined => JSON.stringify((capabilities as { net?: { tcp?: { listen?: { local?: string[] } } } } | undefined)?.net?.tcp?.listen?.local)
const FIRST_EXAMPLE_PORTS = '["8080"]'

/** The first example in `framework` and `lang` as the synced page has it: a framework the page shows in TypeScript alone takes that one for JavaScript too. */
export async function firstExampleOf (framework: string, lang: string): Promise<string | undefined> {
  const page = await readPageFrom(SYNCED_DOCS, 'web3sites')
  const variants = page.fences.filter((fence) => fence.variant?.example === FIRST_EXAMPLE && fence.variant.framework === framework)
  return (variants.find((fence) => (fence.variant?.lang ?? 'ts') === lang) ?? variants.find((fence) => fence.variant?.lang === null))?.body
}

/** What detection finds in the first example `text`, as `<permission> <value> <file>:<line>` with the page file's name for `<file>`. */
export const firstExampleFinds = (page: string, text: string): string[] => [`${FIRST_EXAMPLE_LISTENS.permission} ${page}:${String(text.split('\n').findIndex((line) => line.includes(FIRST_EXAMPLE_LISTENS.line)) + 1)}`]

interface Meta {
  framework: string
  lang: string
  page: string
  cid?: string
  /** The other sites the framework's own build makes of the same files: Next.js' gives one of two on Linux and macOS, and a third on Windows. Each is frozen as `cid` is. */
  otherCids: string[]
}

function metaOf (name: string): Meta {
  const raw = JSON.parse(readFileSync(join(REPO_ROOT, 'templates', name, 'template.json'), 'utf8')) as { framework: string, lang: string, page: string, smoke?: { cid?: string, otherCids?: string[] } }
  return { framework: raw.framework, lang: raw.lang, page: raw.page, ...(raw.smoke?.cid === undefined || raw.smoke.cid === '' ? {} : { cid: raw.smoke.cid }), otherCids: raw.smoke?.otherCids ?? [] }
}

/**
 * The environment of every command: this process's own, `NODE_ENV` as a test runner sets it (`test`) among it, since `build`
 * makes a production build whatever it holds; without git's variables, which a hook sets and which would answer for another
 * repository than the project's. Next.js is told to send nothing of the run to its makers.
 */
function shellEnv (): NodeJS.ProcessEnv {
  return { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_'))), ...NPM_QUIET, NODE_OPTIONS: '', NEXT_TELEMETRY_DISABLED: '1' }
}

/** One commit in `project`, with nothing in it and the same name every time: what a build id read from the commit is then. */
function commit (project: string): string | undefined {
  for (const argv of COMMIT_COMMANDS) {
    const ran = spawnSync('git', argv, { cwd: project, encoding: 'utf8', env: { ...shellEnv(), ...COMMIT_ENV } })
    if (ran.status !== 0) return `git ${argv.join(' ')} ended with ${ran.status === null ? 'no exit code' : `exit ${String(ran.status)}`}: ${`${ran.stdout}${ran.stderr}`.trim()}`
  }
  return undefined
}

function run (cwd: string, argv: string[], env: NodeJS.ProcessEnv = shellEnv()): { status: number | null, text: string } {
  const ran = spawnSync(process.execPath, [CLI, ...argv], { cwd, encoding: 'utf8', env, timeout: 300_000 })
  return { status: ran.status, text: `${ran.stdout}${ran.stderr}`.trim() }
}

const ended = (argv: string[], status: number | null, text: string): string =>
  `orivon-sdk ${argv.join(' ')} ended with ${status === null ? 'no exit code' : `exit ${String(status)}`}: ${text.split('\n').slice(-8).join(' | ')}`

/** The package versions a lock holds, by their place in `node_modules`, for a comparison no npm version's own fields upset; the stand-in, whose version is the SDK's, is left out. */
function versionsOf (text: string): Record<string, string> {
  const lock = JSON.parse(text) as { packages?: Record<string, { version?: string, resolved?: string }> }
  return Object.fromEntries(Object.entries(lock.packages ?? {}).filter(([path]) => path.startsWith('node_modules/') && path !== `node_modules/${STAND_IN}`).map(([path, entry]) => [path, entry.version ?? '']))
}

/** `build` as a developer runs it. */
function build (project: string): string | undefined {
  const built = run(project, ['build'])
  return built.status === 0 ? undefined : ended(['build'], built.status, built.text)
}

/** The page's first example in the page file of the project: the framework's type check passes in TypeScript, it builds, and detection finds its server. */
async function firstExample (project: string, meta: Meta): Promise<string[]> {
  const example = await firstExampleOf(meta.framework, meta.lang)
  if (example === undefined) return [`the Web3sites page holds no first example for ${meta.framework}`]
  writeFileSync(join(project, meta.page), `${example}\n`)
  const problems: string[] = []
  const failed = meta.lang === 'ts' ? typeCheck(project, meta.framework, shellEnv()) : undefined
  if (failed !== undefined) problems.push(`the first example in ${meta.page}: ${failed}`)
  const built = build(project)
  if (built !== undefined) problems.push(`with the first example in ${meta.page}: ${built}`)
  const { loadProject, detect, composeManifest } = await detecting()
  const loaded = loadProject(project)
  if (loaded.project === undefined) return [...problems, `the project does not load: ${loaded.findings.map((finding) => finding.what).join('; ')}`]
  const detection = await detect(loaded.project)
  const found = detection.rows.map((row) => `${row.permission}${row.value === null ? '' : ` ${row.value}`} ${row.file}:${String(row.line)}`)
  const wanted = firstExampleFinds(meta.page, example)
  if (JSON.stringify(found) !== JSON.stringify(wanted)) problems.push(`detection found ${JSON.stringify(found)} in the first example, and the page's permission is ${JSON.stringify(wanted)}`)
  const { manifest } = composeManifest(loaded.project, detection)
  if (listensOn(manifest.capabilities) !== FIRST_EXAMPLE_PORTS) problems.push(`the composed manifest declares ${JSON.stringify(manifest.capabilities)}, and the first example listens on 8080`)
  return problems
}

/** The folder of a template that holds its desktop shell, the folder the shell's script builds the page in, and the one `build` then writes the site of an Electron app to. */
const SHELL_FOLDER = 'desktop'
const DESKTOP_PAGE = 'dist'
const DESKTOP_SITE = 'dist-orivon'
/** What the page of an Electron app's site loads before the page's own script: the boot, which runs the main file first. */
const BOOT = 'orivon-electron/boot.'

/** Each file below `dir`, from it with `/` between folders, as the problems below name it on every system. */
const filesUnder = (dir: string, at = ''): string[] =>
  readdirSync(join(dir, at), { withFileTypes: true }).flatMap((entry) => {
    const path = at === '' ? entry.name : `${at}/${entry.name}`
    return entry.isDirectory() ? filesUnder(dir, path) : [path]
  }).sort()

/**
 * What stops the built desktop project in `project` from being one build in both places: the page Vite wrote in `dist/` must
 * name its scripts beside it, so the same files are served at the desktop app's address and at the site's; the site in `dist-orivon/` must hold every
 * other file of that page byte for byte; and the site's page must load the boot before the page's own script.
 */
export function oneBuildProblems (project: string): string[] {
  const page = readFileSync(join(project, DESKTOP_PAGE, 'index.html'), 'utf8')
  const scripts = [...page.matchAll(/<script[^>]* src="([^"]+)"/g)].map((match) => match[1] as string)
  const problems = scripts.filter((src) => !src.startsWith('./')).map((src) => `${DESKTOP_PAGE}/index.html names its script ${src}, which is not beside the page: the desktop configuration sets base to './'`)
  if (scripts.length === 0) problems.push(`${DESKTOP_PAGE}/index.html names no script`)
  for (const file of filesUnder(join(project, DESKTOP_PAGE)).filter((name) => name !== 'index.html')) {
    const inSite = join(project, DESKTOP_SITE, file)
    if (!existsSync(inSite) || !readFileSync(inSite).equals(readFileSync(join(project, DESKTOP_PAGE, file)))) problems.push(`${DESKTOP_SITE}/${file} is not the file ${DESKTOP_PAGE}/${file} byte for byte: the site was made from another build than the one the desktop app loads`)
  }
  const held = readFileSync(join(project, DESKTOP_SITE, 'index.html'), 'utf8')
  const boot = held.indexOf(BOOT)
  // The site names the page's script as the page does, or the file made from it, whose name has a hash before the ending.
  const own = Math.min(...scripts.map((src) => held.indexOf(`src="${src.replace(/\.js$/, '')}`)).filter((at) => at !== -1))
  if (boot === -1 || boot > own) problems.push(`${DESKTOP_SITE}/index.html does not load the boot (${BOOT}*) before the page's own script: the main file would not run first`)
  return problems
}

/**
 * What is wrong when the site of the built desktop project in `project` does not declare the port the first example listens
 * on; undefined when it does. The built page asks for each Node module when it runs and names none, so the permissions of
 * such a project are the ones read from its source.
 */
export function portProblem (project: string): string | undefined {
  const manifest = JSON.parse(readFileSync(join(project, DESKTOP_SITE, '.well-known', 'orivon.json'), 'utf8')) as { capabilities?: unknown }
  if (listensOn(manifest.capabilities) === FIRST_EXAMPLE_PORTS) return undefined
  return `the manifest of the site declares ${JSON.stringify(manifest.capabilities)}, and the first example in the page listens on 8080: the built page of a project that is a desktop app as well names no Node module, so its permissions are read from its source, through the framework orivon.json names`
}

/**
 * The desktop shell added to the project the steps above built, whose page is still the first example: `init --desktop`, then
 * `build`, `check` and `pack`. The page must be one build in both places, and the site must declare the example's port. The
 * page is built by the project's own script, which takes `NODE_ENV` as it finds it where the SDK's own build of a page sets
 * it, so the one a test runner sets is taken out: a developer's shell has none.
 */
function desktop (project: string): string[] {
  const env = Object.fromEntries(Object.entries(shellEnv()).filter(([variable]) => variable !== 'NODE_ENV'))
  for (const argv of [['init', '--desktop'], ['build'], ['check'], ['pack']]) {
    const ran = run(project, argv, env)
    if (ran.status !== 0) return [`with the desktop shell: ${ended(argv, ran.status, ran.text)}`]
  }
  const undeclared = portProblem(project)
  return [...oneBuildProblems(project), ...(undeclared === undefined ? [] : [undeclared])].map((problem) => `with the desktop shell: ${problem}`)
}

export interface Web3siteSmoke {
  problems: string[]
  cid?: string
  kept?: string
  /** Whether the project then took the template's desktop shell and passed with it. */
  desktop?: true
}

/** The row `npm run smoke` prints for a template whose project took the desktop shell; undefined for any other. */
export const shellRow = (name: string, result: Web3siteSmoke): string | undefined =>
  (result.desktop === true ? `smoke ${name} with init --desktop: ok · one build of the first example, in ${DESKTOP_PAGE}/ for the desktop app and behind the boot in ${DESKTOP_SITE}/, its port declared\n` : undefined)

/** What is wrong when the built site packs to `packed` and the template freezes `frozen`: every site its framework makes of the same files, each by its exact CID. */
export function siteCidProblem (name: string, frozen: readonly string[], packed: string, at: string): string | undefined {
  if (frozen.length === 0) return `templates/${name}/template.json holds no smoke.cid: freeze ${packed} ${at}`
  if (frozen.includes(packed)) return undefined
  return `the built site packs to ${packed} and templates/${name}/template.json freezes ${frozen.join(', ')}: if the template, its lock or build changed on purpose, freeze the new CID ${at}`
}

/** One framework template through the page's path; `lock` writes the lock the install made into the template instead of holding the install to it. */
export async function smokeWeb3site (name: string, lock = false): Promise<Web3siteSmoke> {
  const meta = metaOf(name)
  const parent = mkdtempSync(join(tmpdir(), 'orivon-sdk-smoke-'))
  const project = join(parent, PROJECT)
  const frozen = join(REPO_ROOT, 'templates', name, LOCK_FILE)
  mkdirSync(join(parent, STAND_IN))
  writeFileSync(join(parent, STAND_IN, 'package.json'), `${JSON.stringify({ name: STAND_IN, version: SDK_VERSION, private: true, type: 'module', exports: STAND_IN_EXPORTS }, null, 2)}\n`)
  writeFileSync(join(parent, STAND_IN, 'next.js'), `export * from ${JSON.stringify(pathToFileURL(WITH_ORIVON).href)}\n`)
  writeFileSync(join(parent, STAND_IN, 'next.d.ts'), WITH_ORIVON_TYPES)
  writeFileSync(join(parent, STAND_IN, 'vite.js'), `export * from ${JSON.stringify(pathToFileURL(VITE_PLUGIN).href)}\n`)
  mkdirSync(project)
  writeFileSync(join(project, 'package.json'), `${JSON.stringify({ dependencies: { [STAND_IN]: `file:../${STAND_IN}` } }, null, 2)}\n`)
  if (!lock && existsSync(frozen)) writeFileSync(join(project, 'package-lock.json'), readFileSync(frozen, 'utf8'))
  const problems: string[] = []
  const result: Web3siteSmoke = { problems }
  const init = run(project, ['init', '--yes', '--framework', meta.framework, '--lang', meta.lang])
  if (init.status !== 0) problems.push(ended(['init', '--yes'], init.status, init.text))
  if (problems.length === 0 && lock) writeFileSync(frozen, readFileSync(join(project, 'package-lock.json'), 'utf8'))
  if (problems.length === 0 && !lock) {
    if (!existsSync(frozen)) problems.push(`templates/${name}/${LOCK_FILE} is missing: write it with node scripts/smoke-templates.ts --lock ${name}`)
    else {
      // The JavaScript twin installs fewer packages from the same lock: every one it installs must be the lock's.
      const held = versionsOf(readFileSync(frozen, 'utf8'))
      const moved = Object.entries(versionsOf(readFileSync(join(project, 'package-lock.json'), 'utf8'))).filter(([path, version]) => held[path] !== version).map(([path]) => path)
      if (moved.length > 0) problems.push(`the install took ${moved.join(', ')} at another version than templates/${name}/${LOCK_FILE}: after a change of a version, write it again with node scripts/smoke-templates.ts --lock ${name}`)
    }
  }
  if (problems.length === 0 && BUILT_FROM_COMMIT.has(meta.framework)) {
    const committed = commit(project)
    if (committed !== undefined) problems.push(committed)
  }
  if (problems.length === 0) {
    const built = build(project)
    if (built !== undefined) problems.push(built)
  }
  for (const argv of [['check'], ['pack']]) {
    if (problems.length > 0) break
    const ran = run(project, argv)
    if (ran.status !== 0) problems.push(ended(argv, ran.status, ran.text))
  }
  if (problems.length === 0) {
    const packed = JSON.parse(readFileSync(join(project, '.orivon', 'pack.json'), 'utf8')) as { cid: string }
    result.cid = packed.cid
    // A twin is generated: its CID is its template's, or the one its template names as `smoke.jsCid`.
    const at = meta.lang === 'js' && name.endsWith('-js') ? `as smoke.jsCid in templates/${name.slice(0, -3)}/template.json, then run npm run generate:templates` : `in templates/${name}/template.json`
    const moved = siteCidProblem(name, meta.cid === undefined ? [] : [meta.cid, ...meta.otherCids], packed.cid, at)
    if (moved !== undefined) problems.push(moved)
    if (meta.lang === 'ts') problems.push(...await orivonProblems(project, meta.framework, meta.page, join(parent, STAND_IN), shellEnv()))
    problems.push(...await firstExample(project, meta))
    if (problems.length === 0 && existsSync(join(REPO_ROOT, 'templates', name, SHELL_FOLDER))) {
      problems.push(...desktop(project))
      if (problems.length === 0) result.desktop = true
    }
  }
  if (problems.length === 0) rmSync(parent, { recursive: true, force: true })
  else result.kept = parent
  return result
}
