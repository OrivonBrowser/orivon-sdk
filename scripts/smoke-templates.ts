// `npm run smoke`: every template through the whole path a developer takes, on the command line as a developer runs it:
// init with the default answers, then check, test, hash --check, pack and listing. The CID of the packed bundle must be
// the one the template freezes (`smoke.cid` in its template.json), and the draft must pass the Store's reader.
// The project's own test file then runs under vitest, which a developer installs beside it; here the repository's copy is linked in.
// A template that needs a build the smoke does not run (a component) freezes `smoke.expectCheck`: `check` must then end with exactly one
// problem, and that problem must name the text it holds (the module the build would write), so the rest of the path still runs.
// A template or the page runtime that changes on purpose changes the CID: freeze the new one in template.json.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { REPO_ROOT, isInvokedDirectly } from './lib.ts'

export const TEMPLATES = join(REPO_ROOT, 'templates')
const CLI = join(REPO_ROOT, 'packages', 'sdk', 'src', 'cli.ts')
const VITEST = join(REPO_ROOT, 'node_modules', 'vitest', 'vitest.mjs')
const READER = join(REPO_ROOT, 'packages', 'sdk', 'src', 'synced-store', 'listing-schema.js')

export interface SmokeResult {
  template: string
  problems: string[]
  /** The CID of the packed bundle, when the path got as far as `pack`. */
  cid?: string
  /** The folder the project was written to, kept when something failed. */
  kept?: string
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

function frozenCid (name: string): string | undefined {
  try {
    const meta = JSON.parse(readFileSync(join(TEMPLATES, name, 'template.json'), 'utf8')) as { smoke?: { cid?: unknown } }
    return typeof meta.smoke?.cid === 'string' && meta.smoke.cid !== '' ? meta.smoke.cid : undefined
  } catch {
    return undefined
  }
}

/** What is wrong when the packed CID is not the frozen one, or none is frozen. */
export function cidProblem (name: string, frozen: string | undefined, packed: string): string | undefined {
  if (frozen === undefined) return `templates/${name}/template.json holds no smoke.cid: freeze ${packed}`
  if (frozen !== packed) return `the bundle packs to ${packed} and templates/${name}/template.json freezes ${frozen}: if the template or the page runtime changed on purpose, freeze the new CID`
  return undefined
}

function run (cwd: string, argv: string[]): { status: number | null, text: string } {
  const ran = spawnSync(process.execPath, [CLI, ...argv], { cwd, encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '' }, timeout: 120_000 })
  return { status: ran.status, text: `${ran.stdout}${ran.stderr}`.trim() }
}

function ended (argv: string[], status: number | null, text: string): string {
  return `orivon-sdk ${argv.join(' ')} ended with ${status === null ? 'no exit code' : `exit ${String(status)}`}: ${text.split('\n').slice(-6).join(' | ')}`
}

function step (cwd: string, argv: string[]): string | undefined {
  const { status, text } = run(cwd, argv)
  return status === 0 ? undefined : ended(argv, status, text)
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

function expectedCheck (name: string): string | undefined {
  try {
    const meta = JSON.parse(readFileSync(join(TEMPLATES, name, 'template.json'), 'utf8')) as { smoke?: { expectCheck?: unknown } }
    return typeof meta.smoke?.expectCheck === 'string' && meta.smoke.expectCheck !== '' ? meta.smoke.expectCheck : undefined
  } catch {
    return undefined
  }
}

/** The project's own test file, run the way a developer runs it once vitest and the SDK's test host are installed beside it. */
function ownTests (project: string): string | undefined {
  if (!existsSync(join(project, 'test'))) return undefined
  symlinkSync(join(REPO_ROOT, 'node_modules'), join(project, 'node_modules'), 'junction')
  const ran = spawnSync(process.execPath, [VITEST, 'run'], { cwd: project, encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '' }, timeout: 120_000 })
  if (ran.status === 0) return undefined
  return `the project's own tests (vitest run) ended with ${ran.status === null ? 'no exit code' : `exit ${String(ran.status)}`}: ${`${ran.stdout}${ran.stderr}`.trim().split('\n').slice(-12).join(' | ')}`
}

/** One template through the path, in a folder of its own that goes away when everything passed. */
export async function smokeTemplate (name: string): Promise<SmokeResult> {
  const parent = mkdtempSync(join(tmpdir(), 'orivon-sdk-smoke-'))
  const project = join(parent, 'project')
  const problems: string[] = []
  const result: SmokeResult = { template: name, problems }
  const mention = expectedCheck(name)
  for (const argv of [['init', 'project', '--template', name], ['check'], ['test'], ['hash', '--check'], ['pack'], ['listing']]) {
    let failed: string | undefined
    if (argv[0] === 'check' && mention !== undefined) {
      const { status, text } = run(project, argv)
      failed = expectedCheckProblem(status, text, mention)
    } else failed = step(argv[0] === 'init' ? parent : project, argv)
    if (failed !== undefined) {
      problems.push(failed)
      break
    }
  }
  if (problems.length === 0) {
    const frozen = frozenCid(name)
    const packed = JSON.parse(readFileSync(join(project, 'out', 'pack.json'), 'utf8')) as { cid: string }
    result.cid = packed.cid
    const moved = cidProblem(name, frozen, packed.cid)
    if (moved !== undefined) problems.push(moved)
    const reader = await import(pathToFileURL(READER).href) as Reader
    const verdict = reader.checkListing(readFileSync(join(project, 'out', 'listing.draft.json'), 'utf8'))
    if (!verdict.ok) problems.push(`the Store's reader refuses out/listing.draft.json: ${String(verdict.reason)} (${String(verdict.field)})`)
    const own = ownTests(project)
    if (own !== undefined) problems.push(own)
  }
  if (problems.length === 0) rmSync(parent, { recursive: true, force: true })
  else result.kept = parent
  return result
}

if (isInvokedDirectly(import.meta.url)) {
  const names = templateNames()
  let failed = names.length === 0
  if (names.length === 0) process.stderr.write('smoke: there is no template to run\n')
  for (const name of names) {
    const result = await smokeTemplate(name)
    if (result.problems.length === 0) {
      process.stdout.write(`smoke ${name}: ok · CID ${String(result.cid)}\n`)
      continue
    }
    failed = true
    process.stderr.write(`smoke ${name}: ${String(result.problems.length)} problem(s), the project is kept in ${String(result.kept)}\n${result.problems.map((line) => `  ${line}`).join('\n')}\n`)
  }
  if (failed) process.exitCode = 1
}
