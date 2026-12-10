// `npm run smoke` for a framework template: the first section of the Web3sites page, word for word, in a new folder. `npm install
// orivon-sdk` (a local stand-in package of that name: it is not on npm yet, and the commands run from this repository), then
// `orivon-sdk init --yes`, which writes the project and installs it from the template's frozen lock (`smoke.lock.json`, so the
// same packages build the same bytes), then `build`, `check` and `pack`, whose CID the template freezes. Then the page's first
// example, as the synced page holds it for the template's framework and language, goes into the page file: the framework's own
// type check reads it, `build` builds it, and detection finds the server it starts.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { SDK_VERSION } from '../packages/sdk/src/version.ts'
import { projectNoSite } from '../packages/sdk/src/words.ts'
import { readPageFrom } from './docs-page-extract.ts'
import { REPO_ROOT } from './lib.ts'

const CLI = join(REPO_ROOT, 'packages', 'sdk', 'src', 'cli.ts')
export const LOCK_FILE = 'smoke.lock.json'
/** The folder the project is written in, whose name is the site's id and name: its package.json has none. */
const PROJECT = 'web3site'
const STAND_IN = 'orivon-sdk'
/** What `npm install` is told: the cache first, and no audit, funding note or update check, which reach the network. */
const NPM_QUIET = { npm_config_prefer_offline: 'true', npm_config_audit: 'false', npm_config_fund: 'false', npm_config_update_notifier: 'false' }
/** The build `orivon.json` names while `build` takes no framework from it alone: the template's own Vite. */
const VITE_BUILD = { command: 'vite build', output: 'dist' }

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
/** The type check a framework's project runs on its own files, from its `node_modules`: `tsc` reads no `.vue` or `.svelte` file. */
const TYPE_CHECK: Readonly<Record<string, readonly string[]>> = {
  vue: ['vue-tsc/bin/vue-tsc.js', '--noEmit', '-p', '.'],
  svelte: ['svelte-check/bin/svelte-check', '--tsconfig', './tsconfig.json', '--fail-on-warnings']
}
const TSC = ['typescript/bin/tsc', '--noEmit', '-p', '.']
/**
 * The frameworks whose component files detection does not read yet (`.vue`, `.svelte`): there the walk holds that it finds
 * nothing in the first example, and fails once it finds the server, so the framework leaves this list.
 */
export const DETECTION_PENDING: ReadonlySet<string> = new Set(['vue', 'svelte'])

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
}

function metaOf (name: string): Meta {
  const raw = JSON.parse(readFileSync(join(REPO_ROOT, 'templates', name, 'template.json'), 'utf8')) as { framework: string, lang: string, page: string, smoke?: { cid?: string } }
  return { framework: raw.framework, lang: raw.lang, page: raw.page, ...(raw.smoke?.cid === undefined || raw.smoke.cid === '' ? {} : { cid: raw.smoke.cid }) }
}

/** The environment a developer's shell gives: no `NODE_ENV`, which a test runner sets and which makes Vite bundle React's development build. */
function shellEnv (): NodeJS.ProcessEnv {
  const { NODE_ENV: _test, ...env } = process.env
  return { ...env, ...NPM_QUIET, NODE_OPTIONS: '' }
}

function run (cwd: string, argv: string[]): { status: number | null, text: string } {
  const ran = spawnSync(process.execPath, [CLI, ...argv], { cwd, encoding: 'utf8', env: shellEnv(), timeout: 300_000 })
  return { status: ran.status, text: `${ran.stdout}${ran.stderr}`.trim() }
}

const ended = (argv: string[], status: number | null, text: string): string =>
  `orivon-sdk ${argv.join(' ')} ended with ${status === null ? 'no exit code' : `exit ${String(status)}`}: ${text.split('\n').slice(-8).join(' | ')}`

/** The package versions a lock holds, by their place in `node_modules`, for a comparison no npm version's own fields upset; the stand-in, whose version is the SDK's, is left out. */
function versionsOf (text: string): Record<string, string> {
  const lock = JSON.parse(text) as { packages?: Record<string, { version?: string, resolved?: string }> }
  return Object.fromEntries(Object.entries(lock.packages ?? {}).filter(([path]) => path.startsWith('node_modules/') && path !== `node_modules/${STAND_IN}`).map(([path, entry]) => [path, entry.version ?? '']))
}

/** `build` as a developer runs it; while `build` reads no framework from `orivon.json` alone, again with the template's own Vite named there. */
function build (project: string): string | undefined {
  const first = run(project, ['build'])
  if (first.status === 0) return undefined
  if (!first.text.includes(projectNoSite)) return ended(['build'], first.status, first.text)
  const file = join(project, 'orivon.json')
  writeFileSync(file, `${JSON.stringify({ ...(JSON.parse(readFileSync(file, 'utf8')) as object), build: VITE_BUILD }, null, 2)}\n`)
  const second = run(project, ['build'])
  return second.status === 0 ? undefined : ended(['build'], second.status, second.text)
}

/** The page's first example in the page file of the project: the framework's type check passes in TypeScript, it builds, and detection finds its server. */
async function firstExample (project: string, meta: Meta): Promise<string[]> {
  const example = await firstExampleOf(meta.framework, meta.lang)
  if (example === undefined) return [`the Web3sites page holds no first example for ${meta.framework}`]
  writeFileSync(join(project, meta.page), `${example}\n`)
  const problems: string[] = []
  if (meta.lang === 'ts') {
    const [checker = '', ...flags] = TYPE_CHECK[meta.framework] ?? TSC
    const checked = spawnSync(process.execPath, [join(project, 'node_modules', checker), ...flags], { cwd: project, encoding: 'utf8', env: shellEnv() })
    if (checked.status !== 0) problems.push(`${checker.split('/')[0] as string} of the first example in ${meta.page} ended with exit ${String(checked.status)}: ${`${checked.stdout}${checked.stderr}`.trim().split('\n').slice(-6).join(' | ')}`)
  }
  const built = build(project)
  if (built !== undefined) problems.push(`with the first example in ${meta.page}: ${built}`)
  const { loadProject, detect, composeManifest } = await detecting()
  const loaded = loadProject(project)
  if (loaded.project === undefined) return [...problems, `the project does not load: ${loaded.findings.map((finding) => finding.what).join('; ')}`]
  const detection = await detect(loaded.project)
  const found = detection.rows.map((row) => `${row.permission}${row.value === null ? '' : ` ${row.value}`} ${row.file}:${String(row.line)}`)
  const wanted = DETECTION_PENDING.has(meta.framework) ? [] : firstExampleFinds(meta.page, example)
  if (JSON.stringify(found) !== JSON.stringify(wanted)) {
    problems.push(DETECTION_PENDING.has(meta.framework)
      ? `detection now finds ${JSON.stringify(found)} in the first example in ${meta.page}: take ${meta.framework} out of DETECTION_PENDING in scripts/smoke-web3site.ts`
      : `detection found ${JSON.stringify(found)} in the first example, and the page's permission is ${JSON.stringify(wanted)}`)
  }
  if (DETECTION_PENDING.has(meta.framework)) return problems
  const { manifest } = composeManifest(loaded.project, detection)
  const listen = (manifest.capabilities as { net?: { tcp?: { listen?: { local?: string[] } } } }).net?.tcp?.listen?.local
  if (JSON.stringify(listen) !== '["8080"]') problems.push(`the composed manifest declares ${JSON.stringify(manifest.capabilities)}, and the first example listens on 8080`)
  return problems
}

/** One framework template through the page's path; `lock` writes the lock the install made into the template instead of holding the install to it. */
export async function smokeWeb3site (name: string, lock = false): Promise<{ problems: string[], cid?: string, kept?: string }> {
  const meta = metaOf(name)
  const parent = mkdtempSync(join(tmpdir(), 'orivon-sdk-smoke-'))
  const project = join(parent, PROJECT)
  const frozen = join(REPO_ROOT, 'templates', name, LOCK_FILE)
  mkdirSync(join(parent, STAND_IN))
  writeFileSync(join(parent, STAND_IN, 'package.json'), `${JSON.stringify({ name: STAND_IN, version: SDK_VERSION, private: true }, null, 2)}\n`)
  mkdirSync(project)
  writeFileSync(join(project, 'package.json'), `${JSON.stringify({ dependencies: { [STAND_IN]: `file:../${STAND_IN}` } }, null, 2)}\n`)
  if (!lock && existsSync(frozen)) writeFileSync(join(project, 'package-lock.json'), readFileSync(frozen, 'utf8'))
  const problems: string[] = []
  const result: { problems: string[], cid?: string, kept?: string } = { problems }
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
    if (meta.cid === undefined) problems.push(`templates/${name}/template.json holds no smoke.cid: freeze ${packed.cid} ${at}`)
    else if (meta.cid !== packed.cid) problems.push(`the built site packs to ${packed.cid} and templates/${name}/template.json freezes ${meta.cid}: if the template, its lock or build changed on purpose, freeze the new CID ${at}`)
    problems.push(...await firstExample(project, meta))
  }
  if (problems.length === 0) rmSync(parent, { recursive: true, force: true })
  else result.kept = parent
  return result
}
