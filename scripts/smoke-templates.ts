// `npm run smoke`: every template through the whole path a developer takes, on the command line as a developer runs it:
// init with the default answers (in a folder named as the package default ends, so the package is that default), then check, test, hash --check, pack and listing. The CID of the packed bundle must be
// the one the template freezes (`smoke.cid` in its template.json), and the draft must pass the Store's reader.
// The project's own test file then runs under vitest, which a developer installs beside it; here the repository's copy is linked in.
// A template that needs a build the smoke does not run (a component) freezes `smoke.expectCheck`: `check` must then end with exactly one
// problem, and that problem must name the text it holds (the module the build would write). `pack` and `listing` must refuse the
// project and say to run `check`, so no CID exists to compare: the bundle hash `hash --check` prints is frozen instead, as `smoke.bundleHash`.
// `test` ends with exit 0 for a project that declares no integration, so an integration template must also show at least one tested.
// A site template (a Web3site, no integration) goes through init, check, test, hash and pack: the Store lists integrations, so there is no
// listing to draft, and its own test file is the only test it has, so that must have run at least one case.
// A desktop template (kind `desktop`) goes through `smoke-desktop.ts`: its dependencies are installed from a frozen lock and `build` makes the worker.
// A template whose site a plugin builds (kind `plugin`) is only written by `init`: its plugin is not in this repository.
// A framework template (kind `web3site`) goes through the first section of the Web3sites page instead (`smoke-web3site.ts`), and
// one that holds a desktop shell then through `init --desktop`, which has a row of its own.
// A template or the page runtime that changes on purpose changes the CID or the hash: freeze the new one in template.json.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { REPO_ROOT, isInvokedDirectly } from './lib.ts'
import { smokeDesktop } from './smoke-desktop.ts'
import { shellRow, smokeWeb3site } from './smoke-web3site.ts'
import { managerScript, pathWith, writeStandIn } from '../packages/sdk/tests/stand-in.ts'
import { checkFirst } from '../packages/sdk/src/words.ts'

export const TEMPLATES = join(REPO_ROOT, 'templates')
const CLI = join(REPO_ROOT, 'packages', 'sdk', 'src', 'cli.ts')
const VITEST = join(REPO_ROOT, 'node_modules', 'vitest', 'vitest.mjs')
const READER = join(REPO_ROOT, 'packages', 'sdk', 'src', 'synced-store', 'listing-schema.js')

export interface SmokeResult {
  template: string
  problems: string[]
  /** The CID of the packed bundle, when the path got as far as `pack`. */
  cid?: string
  /** The bundle hash `hash --check` printed, for a template `pack` must refuse. */
  bundleHash?: string
  /** The folder the project was written to, kept when something failed. */
  kept?: string
  /** Whether a framework template's project then took its desktop shell and passed with it. */
  desktop?: true
  /** What a desktop template said and did not fail on. */
  notes?: string[]
  /** The sha256 of a desktop template's worker bundle. */
  workerSha256?: string
}

interface Reader {
  checkListing(input: string): { ok: boolean, reason?: string, field?: string }
}

/** The templates under `root`: the folders that hold a template.json. */
export function templateNames (root: string = TEMPLATES): string[] {
  try {
    return readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory() && existsSync(join(root, entry.name, 'template.json'))).map((entry) => entry.name).sort()
  } catch {
    return []
  }
}

/** What a template freezes under `smoke`, as the text `key` holds there. */
function frozen (name: string, key: string): string | undefined {
  try {
    const meta = JSON.parse(readFileSync(join(TEMPLATES, name, 'template.json'), 'utf8')) as { smoke?: Record<string, unknown> }
    const value = meta.smoke?.[key]
    return typeof value === 'string' && value !== '' ? value : undefined
  } catch {
    return undefined
  }
}

/** What a template says it makes (`integration` or `site`, as its template.json holds), or undefined when it says nothing readable. */
export function kindOf (name: string): string | undefined {
  try {
    const meta = JSON.parse(readFileSync(join(TEMPLATES, name, 'template.json'), 'utf8')) as { kind?: unknown }
    return typeof meta.kind === 'string' ? meta.kind : undefined
  } catch {
    return undefined
  }
}

/** The folder `init` is given, which a developer names as the package default ends (`names` for `com.acme.names`) to take that default; `project` for a template with none. */
export function folderOf (name: string): string {
  try {
    const meta = JSON.parse(readFileSync(join(TEMPLATES, name, 'template.json'), 'utf8')) as { prompts?: { key?: string, default?: string }[] }
    return meta.prompts?.find((prompt) => prompt.key === 'package')?.default?.split('.').pop() || 'project'
  } catch {
    return 'project'
  }
}

/** What is wrong when the packed CID is not the frozen one, or none is frozen. */
export function cidProblem (name: string, held: string | undefined, packed: string): string | undefined {
  if (held === undefined) return `templates/${name}/template.json holds no smoke.cid: freeze ${packed}`
  if (held !== packed) return `the bundle packs to ${packed} and templates/${name}/template.json freezes ${held}: if the template or the page runtime changed on purpose, freeze the new CID`
  return undefined
}

/** What is wrong when the bundle hash `hash --check` printed is not the frozen one, or none is frozen. */
export function bundleHashProblem (name: string, held: string | undefined, text: string): string | undefined {
  const printed = /^Bundle (sha256:[0-9a-f]{64}) /m.exec(text)?.[1]
  if (printed === undefined) return `orivon-sdk hash --check printed no bundle hash: ${text.split('\n').slice(-3).join(' | ')}`
  if (held === undefined) return `templates/${name}/template.json holds no smoke.bundleHash: freeze ${printed}`
  if (held !== printed) return `the bundle hashes to ${printed} and templates/${name}/template.json freezes ${held}: if the template or the page runtime changed on purpose, freeze the new hash`
  return undefined
}

function run (cwd: string, argv: string[], env: NodeJS.ProcessEnv = {}): { status: number | null, text: string } {
  const ran = spawnSync(process.execPath, [CLI, ...argv], { cwd, encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '', ...env }, timeout: 120_000 })
  return { status: ran.status, text: `${ran.stdout}${ran.stderr}`.trim() }
}

function ended (argv: string[], status: number | null, text: string): string {
  return `orivon-sdk ${argv.join(' ')} ended with ${status === null ? 'no exit code' : `exit ${String(status)}`}: ${text.split('\n').slice(-6).join(' | ')}`
}

/** What is wrong when `test` of an integration template, which ends with exit 0 for a project that declares none, tested no integration: its summary must count at least one. */
export function testedNothingProblem (name: string, text: string): string | undefined {
  return /^[1-9][0-9]* integrations? · /m.test(text) ? undefined : `orivon-sdk test of the ${name} template tested no integration, and exits 0 for a project that declares none: ${text.split('\n').slice(-3).join(' | ')}`
}

/** What is wrong when the project's own test run, whose vitest report is `text`, ran no case: a file whose cases are all skipped ends with exit 0 too. */
export function ownTestsRanNothing (name: string, text: string): string | undefined {
  return /^\s*Tests\s+(?:\d+ failed \| )?[1-9][0-9]* passed/m.test(text) ? undefined : `the own test of the ${name} template ran no case, and a site template has no other test: ${text.split('\n').slice(-3).join(' | ')}`
}

/** The commands a template is taken through, each as the arguments of one run: a site has no listing to draft, since the Store lists integrations. */
export function stepsOf (name: string, folder: string): string[][] {
  const steps = [['init', folder, '--template', name], ['check'], ['test'], ['hash', '--check'], ['pack']]
  return kindOf(name) === 'site' ? steps : [...steps, ['listing']]
}

/** What is wrong when `check` was expected to end with exactly one problem, the one that names `mention`. */
export function expectedCheckProblem (status: number | null, text: string, mention: string): string | undefined {
  const lines = text.split('\n').filter((line) => line.startsWith('problem '))
  if (status !== 1) return `orivon-sdk check was expected to end with exit 1 and the one problem naming ${mention}, and ended with ${status === null ? 'no exit code' : `exit ${String(status)}`}`
  if (lines.length !== 1) return `orivon-sdk check was expected to give exactly one problem, naming ${mention}, and gave ${String(lines.length)}: ${lines.join(' | ')}`
  const [only = ''] = lines
  if (!only.includes(mention)) return `orivon-sdk check gave one problem, and it does not name ${mention}: ${only}`
  return undefined
}

/** What is wrong when `command` (`pack` or `listing`) was expected to refuse a project `check` finds a problem in, with the line that says to run `check`. */
export function expectedRefusal (command: string, status: number | null, text: string): string | undefined {
  const line = `problem .well-known/orivon.json: ${checkFirst(1, `orivon-sdk ${command}`)}`
  if (status === 1 && text === line) return undefined
  return `orivon-sdk ${command} was expected to refuse with exit 1 and "${line}", and ended with ${status === null ? 'no exit code' : `exit ${String(status)}`}: ${text.split('\n').slice(-3).join(' | ')}`
}

/** The project's own test file, run the way a developer runs it once vitest and the SDK's test host are installed beside it. */
function ownTests (name: string, project: string): string | undefined {
  if (!existsSync(join(project, 'test'))) return undefined
  symlinkSync(join(REPO_ROOT, 'node_modules'), join(project, 'node_modules'), 'junction')
  const ran = spawnSync(process.execPath, [VITEST, 'run'], { cwd: project, encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '', NO_COLOR: '1' }, timeout: 120_000 })
  const text = `${ran.stdout}${ran.stderr}`.trim()
  if (ran.status === 0) return kindOf(name) === 'site' ? ownTestsRanNothing(name, text) : undefined
  return `the project's own tests (vitest run) ended with ${ran.status === null ? 'no exit code' : `exit ${String(ran.status)}`}: ${text.split('\n').slice(-12).join(' | ')}`
}

/** A plugin's template: the plugin is a package of another repository, so what runs here is `init` alone, and that it filled every placeholder. */
function smokePlugin (name: string): SmokeResult {
  const parent = mkdtempSync(join(tmpdir(), 'orivon-sdk-smoke-'))
  const folder = folderOf(name)
  const { status, text } = run(parent, ['init', folder, '--template', name])
  const result: SmokeResult = { template: name, problems: [], notes: ['its plugin is not in this repository: the site is built and tested where the plugin is'] }
  if (status !== 0) result.problems.push(ended(['init', folder, '--template', name], status, text))
  else for (const file of (JSON.parse(readFileSync(join(TEMPLATES, name, 'template.json'), 'utf8')) as { placeholders: string[] }).placeholders) {
    if (!existsSync(join(parent, folder, file))) result.problems.push(`init wrote no ${file}`)
    else if (/\{\{[A-Za-z]+\}\}/.test(readFileSync(join(parent, folder, file), 'utf8'))) result.problems.push(`${file} holds a placeholder no prompt answered`)
  }
  if (result.problems.length === 0) rmSync(parent, { recursive: true, force: true })
  else result.kept = parent
  return result
}

/** A Linux program's template: building it needs the compiler, so what runs here is `init`, and that what it wrote is whole. */
function smokeLinux (name: string): SmokeResult {
  const parent = mkdtempSync(join(tmpdir(), 'orivon-sdk-smoke-'))
  const folder = folderOf(name)
  // `init` installs what the template names; a stand-in takes the install, so no network is asked.
  const bin = mkdtempSync(join(parent, 'bin-'))
  writeStandIn(bin, 'npm', managerScript('npm', join(bin, 'log')))
  const { status, text } = run(parent, ['init', folder, '--template', name], { PATH: pathWith(bin) })
  const result: SmokeResult = { template: name, problems: [], notes: ['built where the compiler is: here it is written from its template only'] }
  if (status !== 0) result.problems.push(ended(['init', folder, '--template', name], status, text))
  else for (const file of ['package.json', 'orivon.json', 'README.md', 'Makefile', name === 'linux-qt6' ? 'main.cpp' : 'hello.c']) {
    if (!existsSync(join(parent, folder, file))) result.problems.push(`init wrote no ${file}`)
    else if (/\{\{[A-Za-z]+\}\}/.test(readFileSync(join(parent, folder, file), 'utf8'))) result.problems.push(`${file} holds a placeholder no prompt answered`)
  }
  if (result.problems.length === 0) rmSync(parent, { recursive: true, force: true })
  else result.kept = parent
  return result
}

/** One template through the path, in a folder of its own that goes away when everything passed. */
export async function smokeTemplate (name: string): Promise<SmokeResult> {
  if (kindOf(name) === 'web3site') return { template: name, ...await smokeWeb3site(name) }
  if (kindOf(name) === 'desktop') return { template: name, ...smokeDesktop(name) }
  if (kindOf(name) === 'plugin') return smokePlugin(name)
  if (kindOf(name) === 'linux') return smokeLinux(name)
  const parent = mkdtempSync(join(tmpdir(), 'orivon-sdk-smoke-'))
  const folder = folderOf(name)
  const project = join(parent, folder)
  const problems: string[] = []
  const result: SmokeResult = { template: name, problems }
  const mention = frozen(name, 'expectCheck')
  let hashed = ''
  for (const argv of stepsOf(name, folder)) {
    const [command = ''] = argv
    let failed: string | undefined
    if (mention !== undefined && ['check', 'pack', 'listing'].includes(command)) {
      const { status, text } = run(project, argv)
      failed = command === 'check' ? expectedCheckProblem(status, text, mention) : expectedRefusal(command, status, text)
    } else {
      const { status, text } = run(command === 'init' ? parent : project, argv)
      if (command === 'hash') hashed = text
      failed = status === 0 ? undefined : ended(argv, status, text)
      if (failed === undefined && command === 'test' && kindOf(name) === 'integration') failed = testedNothingProblem(name, text)
    }
    if (failed !== undefined) {
      problems.push(failed)
      break
    }
  }
  if (problems.length === 0) {
    if (mention === undefined) {
      const packed = JSON.parse(readFileSync(join(project, '.orivon', 'pack.json'), 'utf8')) as { cid: string }
      result.cid = packed.cid
      const moved = cidProblem(name, frozen(name, 'cid'), packed.cid)
      if (moved !== undefined) problems.push(moved)
      if (kindOf(name) !== 'site') {
        const reader = await import(pathToFileURL(READER).href) as Reader
        const verdict = reader.checkListing(readFileSync(join(project, '.orivon', 'listing.draft.json'), 'utf8'))
        if (!verdict.ok) problems.push(`the Store's reader refuses .orivon/listing.draft.json: ${String(verdict.reason)} (${String(verdict.field)})`)
      }
    } else {
      const printed = /^Bundle (sha256:[0-9a-f]{64}) /m.exec(hashed)?.[1]
      if (printed !== undefined) result.bundleHash = printed
      const moved = bundleHashProblem(name, frozen(name, 'bundleHash'), hashed)
      if (moved !== undefined) problems.push(moved)
    }
    const own = ownTests(name, project)
    if (own !== undefined) problems.push(own)
  }
  if (problems.length === 0) rmSync(parent, { recursive: true, force: true })
  else result.kept = parent
  return result
}

if (isInvokedDirectly(import.meta.url) && process.argv[2] === '--lock') {
  // `--lock <name>`: the framework template `name` installed with no lock, and the lock that install wrote kept as the template's.
  const name = process.argv[3] ?? ''
  const result = kindOf(name) === 'web3site' ? await smokeWeb3site(name, true) : kindOf(name) === 'desktop' ? smokeDesktop(name, true) : { problems: [`${name} is no framework or desktop template, which alone has a lock`] }
  process.stdout.write(`smoke ${name}: wrote templates/${name}/smoke.lock.json${result.problems.length === 0 ? '' : `; then ${result.problems.join('; ')}`}\n`)
} else if (isInvokedDirectly(import.meta.url)) {
  const names = templateNames()
  let failed = names.length === 0
  if (names.length === 0) process.stderr.write('smoke: there is no template to run\n')
  for (const name of names) {
    const result = await smokeTemplate(name)
    if (result.problems.length === 0) {
      process.stdout.write(kindOf(name) === 'plugin' || kindOf(name) === 'linux' ? `smoke ${name}: ok · init only\n` : result.workerSha256 !== undefined ? `smoke ${name}: ok · worker ${result.workerSha256}\n` : kindOf(name) === 'desktop' ? `smoke ${name}: ok · no worker made\n` : result.cid === undefined ? `smoke ${name}: ok · pack and listing refuse until the build is run · ${String(result.bundleHash)}\n` : `smoke ${name}: ok · CID ${result.cid}\n`)
      for (const note of result.notes ?? []) process.stdout.write(`smoke ${name}: note · ${note}\n`)
      process.stdout.write(shellRow(name, result) ?? '')
      continue
    }
    failed = true
    process.stderr.write(`smoke ${name}: ${String(result.problems.length)} problem(s), the project is kept in ${String(result.kept)}\n${result.problems.map((line) => `  ${line}`).join('\n')}\n`)
  }
  if (failed) process.exitCode = 1
}
