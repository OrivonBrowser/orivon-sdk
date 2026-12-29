// `npm run verify:packed`: the six packages built, staged, packed, and then used the way a developer who installed
// them would: a project that holds only the tarballs compiles one import of each library under a strict NodeNext
// `tsconfig.json`, the packed `orivon-sdk` answers `--version` and `--help`, and the packed command line writes a
// project, checks, tests and packs it on its own. This is the
// release's proof that what is published works without this repository; it publishes nothing.
// Third-party dependencies come from the registry (`--install`, which the release runs) or are linked from this
// repository's `node_modules` (the default, for a run with no network, which reads the same package files).
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { REPO_ROOT, isInvokedDirectly } from './lib.ts'
import { buildPackages } from './build-packages.ts'
import { PACKAGES, npmName, stagePackages } from './stage-packages.ts'
import type { PackageName } from './stage-packages.ts'

export const TEMPLATE = 'name-resolution'

/** The file that makes each folder `orivon-cli` carries a skill Claude Code loads. */
export const SKILL_FILES = ['skills/orivon-integration/SKILL.md', 'skills/orivon-web3site/SKILL.md']

/** What the consumer project compiles: one import of each library, the page runtimes, and the globals the contracts bring. */
export const CONSUMER_SOURCE = `import type { OrivonIntegrationHost } from 'orivon-contracts'
import { createOfficialRegistry } from 'orivon-standards'
import { CODE_META } from 'orivon-standards/codes'
import compat from 'orivon-standards/compat' with { type: 'json' }
import { defineIntegration, refuse } from 'orivon-integration'
import { createTestHost } from 'orivon-integration/test-host'
import { explain, getOrivon, grants, siteState } from 'orivon-site'
import { createFakeOrivon } from 'orivon-site/testing'
import { isOrivon } from 'orivon-sdk'

export const known: number = (createOfficialRegistry().lookup('NAMES_0_3') === null ? 0 : 1) + Object.keys(CODE_META).length + compat.entries.length
export const testHost: typeof createTestHost = createTestHost
export const siteApi: [typeof explain, typeof getOrivon, typeof siteState, typeof createFakeOrivon] = [explain, getOrivon, siteState, createFakeOrivon]
export const grantsLoaded: boolean = grants.get().loaded
export const inOrivon: boolean = isOrivon()
export const host: OrivonIntegrationHost | undefined = typeof window === 'undefined' ? undefined : window.orivonIntegration

defineIntegration({
  NAMES_0_3: {
    async resolve (_context, name) {
      if (!name.endsWith('.acme')) throw refuse('invalid', 'not a .acme name')
      return { ownerDefault: null, records: [], provenance: { by: 'consumer check', proven: false } }
    }
  }
}, { id: 'names' })
`

/** What a project that installed only `orivon-sdk` compiles, in a folder of its own: nothing but the package is named, `window.orivon` is typed and possibly `undefined`, and the import of `orivon` is `Orivon`, with no check first. */
export const ORIVON_ONLY_SOURCE = `import { isOrivon, orivon } from 'orivon-sdk'

export const inOrivon: boolean = isOrivon()
export const version: number | undefined = window.orivon?.version
export const page = (): Promise<Response> => orivon.fetch('docs.orivonstack.eth')
`

export const CONSUMER_TSCONFIG = {
  compilerOptions: {
    target: 'ES2023',
    module: 'NodeNext',
    moduleResolution: 'NodeNext',
    strict: true,
    noEmit: true,
    skipLibCheck: false,
    resolveJsonModule: true,
    types: ['node']
  },
  include: ['check.ts']
}

export interface VerifyOptions {
  /** Install the tarballs and their dependencies with npm, which needs the registry; the default links the dependencies. */
  install?: boolean
  /** Where the packages are staged, and the tarballs go beside it: `out/release` and `out/tarballs` by default. */
  stage?: string
}

export interface VerifyResult {
  problems: string[]
  /** What ran, one line each. */
  steps: string[]
  /** The tarballs, in the order they must be published. */
  tarballs: string[]
  /** The folder of the consumer project, kept when something failed. */
  kept?: string
}

interface Ran {
  status: number
  /** Standard output and standard error, in that order. */
  said: string
  /** Standard output alone. */
  out: string
}

function run (command: string, args: string[], cwd: string): Ran {
  const ran = spawnSync(command, args, { cwd, encoding: 'utf8', shell: process.platform === 'win32' && command === 'npm' })
  return { status: ran.status ?? 1, said: `${ran.stdout}${ran.stderr}`.trim(), out: ran.stdout.trim() }
}

const tail = (text: string): string => text.split('\n').slice(-12).join('\n')

/** The paths of a tarball that should not be in it: TypeScript sources, tests and anything of node_modules; a template's files are a project's, tests included. */
export function strayFiles (paths: readonly string[]): string[] {
  return paths.filter((path) => !path.startsWith('templates/') && ((path.endsWith('.ts') && !path.endsWith('.d.ts')) || /\.test\./.test(path) || path.includes('node_modules/')))
}

/** The files of `orivon-sdk` that make it what it is called: the command, the import and the types of `window.orivon` and of `electron`. */
export const ORIVON_SDK_FILES = ['bin/orivon-sdk.js', 'index.js', 'index.d.ts', 'globals.d.ts', 'types/electron.d.ts']

/** What `orivon-site` holds of Linux programs: the seam, the built library and the display's Workers. */
export const LINUX_FILES = ['linux/site.js', 'linux/tool.js', 'linux/downloads.json', 'linux/dist/lib/index.js', 'linux/dist/lib/display.js', 'linux/dist/lib/runnable.js', 'linux/dist/host/library.js', 'linux/dist/page/index.html']

/** The files the tarball of `name` must hold: the three every package has, the NOTICE of an MIT package, the skills `orivon-cli` carries and the files `orivon-sdk` is for. */
export function wantedFiles (name: PackageName, license: unknown): string[] {
  return ['package.json', 'LICENSE', 'README.md', ...(license === 'MIT' ? ['NOTICE'] : []), ...(name === 'sdk' ? SKILL_FILES : []), ...(name === 'site' ? LINUX_FILES : []), ...(name === 'orivon-sdk' ? ORIVON_SDK_FILES : [])]
}

/**
 * The tarball of the staged `folder`, kept in `into` as `<name>-<version>.tgz`, by the folder's name and not the package's:
 * `release.yml` publishes them by it.
 */
function packOne (name: PackageName, folder: string, into: string, problems: string[]): string | undefined {
  const scratch = join(into, name)
  mkdirSync(scratch, { recursive: true })
  try {
    const found = packIn(name, folder, scratch, problems)
    if (found === undefined) return undefined
    const { filename, version } = found
    const kept = join(into, `${name}-${version}.tgz`)
    renameSync(join(scratch, filename), kept)
    return kept
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

function packIn (name: PackageName, folder: string, into: string, problems: string[]): { filename: string, version: string } | undefined {
  const packed = run('npm', ['pack', folder, '--pack-destination', into, '--json', '--ignore-scripts'], folder)
  if (packed.status !== 0) {
    problems.push(`npm pack of ${name} failed:\n${tail(packed.said)}`)
    return undefined
  }
  let listing: Array<{ filename: string, files: Array<{ path: string }> }>
  try {
    listing = JSON.parse(packed.out) as typeof listing
  } catch {
    problems.push(`npm pack of ${name} printed no listing`)
    return undefined
  }
  const paths = (listing[0]?.files ?? []).map((file) => file.path)
  for (const stray of strayFiles(paths)) problems.push(`the ${name} tarball holds ${stray}, which is not a file to publish`)
  const manifest = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as { license?: unknown, version: string }
  for (const wanted of wantedFiles(name, manifest.license)) if (!paths.includes(wanted)) problems.push(`the ${name} tarball holds no ${wanted}`)
  return { filename: listing[0]?.filename ?? '', version: manifest.version }
}

const OWN: ReadonlySet<string> = new Set(PACKAGES.map(npmName))

/** The dependencies of the staged packages that are not the SDK's own: what a consumer's `node_modules` needs besides them. */
function outsideDependencies (stage: string): string[] {
  const names = new Set<string>()
  for (const name of PACKAGES) {
    const manifest = JSON.parse(readFileSync(join(stage, name, 'package.json'), 'utf8')) as { dependencies?: Record<string, string> }
    for (const dependency of Object.keys(manifest.dependencies ?? {})) if (!OWN.has(dependency)) names.add(dependency)
  }
  return [...names].sort()
}

function link (root: string, project: string, dependency: string, problems: string[]): void {
  const from = join(root, 'node_modules', dependency)
  if (!existsSync(from)) {
    problems.push(`${dependency} is not installed in the repository, so it cannot be linked into the consumer project`)
    return
  }
  mkdirSync(dirname(join(project, 'node_modules', dependency)), { recursive: true })
  symlinkSync(from, join(project, 'node_modules', dependency), process.platform === 'win32' ? 'junction' : 'dir')
}

function installTarballs (root: string, project: string, tarballs: string[], stage: string, install: boolean, problems: string[]): void {
  writeFileSync(join(project, 'package.json'), `${JSON.stringify({ name: 'consumer', private: true, type: 'module' }, null, 2)}\n`)
  if (install) {
    const done = run('npm', ['install', '--no-audit', '--no-fund', '--ignore-scripts', ...tarballs, '@types/node@24'], project)
    if (done.status !== 0) problems.push(`npm install of the tarballs failed:\n${tail(done.said)}`)
    return
  }
  for (const [index, name] of PACKAGES.entries()) {
    const into = join(project, 'node_modules', ...npmName(name).split('/'))
    mkdirSync(into, { recursive: true })
    const unpacked = run('tar', ['-xzf', tarballs[index] as string, '-C', into, '--strip-components=1'], project)
    if (unpacked.status !== 0) problems.push(`unpacking the ${name} tarball failed:\n${tail(unpacked.said)}`)
  }
  for (const dependency of [...outsideDependencies(stage), '@types/node']) link(root, project, dependency, problems)
}

/** Builds, stages and packs the packages of `root`, and tries them in a consumer project. */
export async function verifyPacked (root: string = REPO_ROOT, options: VerifyOptions = {}): Promise<VerifyResult> {
  const stage = options.stage ?? join(root, 'out', 'release')
  const result: VerifyResult = { problems: [], steps: [], tarballs: [] }
  const built = await buildPackages(root)
  if (built.problems.length > 0) return { ...result, problems: built.problems }
  result.steps.push(`built dist/, ${String(built.declarations)} declaration files rewritten`)
  const staged = stagePackages(root, stage)
  if (staged.problems.length > 0) return { ...result, problems: staged.problems }
  result.steps.push(`staged ${PACKAGES.join(', ')}`)

  const tarballDir = join(dirname(stage), 'tarballs')
  rmSync(tarballDir, { recursive: true, force: true })
  mkdirSync(tarballDir, { recursive: true })
  for (const name of PACKAGES) {
    const tarball = packOne(name, staged.folders[name], tarballDir, result.problems)
    if (tarball !== undefined) result.tarballs.push(tarball)
  }
  if (result.problems.length > 0) return result
  result.steps.push(`packed ${String(result.tarballs.length)} tarballs`)

  const project = mkdtempSync(join(tmpdir(), 'orivon-consumer-'))
  installTarballs(root, project, result.tarballs, stage, options.install === true, result.problems)
  if (result.problems.length > 0) return { ...result, kept: project }
  result.steps.push(options.install === true ? 'installed the tarballs with npm' : 'unpacked the tarballs, dependencies linked')

  writeFileSync(join(project, 'check.ts'), CONSUMER_SOURCE)
  writeFileSync(join(project, 'tsconfig.json'), `${JSON.stringify(CONSUMER_TSCONFIG, null, 2)}\n`)
  const compiled = run(process.execPath, [join(root, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', 'tsconfig.json'], project)
  if (compiled.status !== 0) result.problems.push(`the consumer project does not compile under a strict NodeNext tsconfig:\n${compiled.said}`)
  else result.steps.push('the consumer project compiles: one import of each library and a defineIntegration call')

  mkdirSync(join(project, 'orivon-only'))
  writeFileSync(join(project, 'orivon-only', 'check.ts'), ORIVON_ONLY_SOURCE)
  writeFileSync(join(project, 'orivon-only', 'tsconfig.json'), `${JSON.stringify({ ...CONSUMER_TSCONFIG, include: ['check.ts'] }, null, 2)}\n`)
  const only = run(process.execPath, [join(root, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', join('orivon-only', 'tsconfig.json')], project)
  if (only.status !== 0) result.problems.push(`a project that holds only orivon-sdk does not type window.orivon, the import of orivon and isOrivon():\n${only.said}`)
  else result.steps.push('a project that holds only orivon-sdk types window.orivon, the import of orivon and isOrivon()')

  const cli = join(project, 'node_modules', 'orivon-sdk', 'bin', 'orivon-sdk.js')
  const sdk = (args: string[], cwd: string): Ran => run(process.execPath, [cli, ...args], cwd)
  const version = sdk(['--version'], project)
  const help = sdk(['--help'], project)
  if (version.status !== 0 || !/^orivon-sdk \d+\.\d+\.\d+/.test(version.out) || help.status !== 0 || help.out.split('\n')[0] !== 'usage: orivon-sdk <command> [options]') {
    result.problems.push(`the packed orivon-sdk does not answer --version and --help as orivon-sdk:\n${tail(`${version.said}\n${help.said}`)}`)
  } else result.steps.push('the packed orivon-sdk answers --version and --help')
  const answers = ['--package', 'com.acme.names', '--name', 'Acme names', '--namespace', '.acme']
  const written = sdk(['init', 'demo', '--template', TEMPLATE, ...answers], project)
  if (written.status !== 0) result.problems.push(`the packed orivon-sdk could not init a project:\n${tail(written.said)}`)
  else {
    const demo = join(project, 'demo')
    for (const args of [['check'], ['test'], ['hash', '--check']]) {
      const ran = sdk(args, demo)
      if (ran.status !== 0) result.problems.push(`the packed orivon-sdk ${args.join(' ')} failed in the new project:\n${tail(ran.said)}`)
    }
    const packed = sdk(['pack'], demo)
    const cid = /^CID (\S+)$/m.exec(packed.said)?.[1]
    const frozen = (JSON.parse(readFileSync(join(root, 'templates', TEMPLATE, 'template.json'), 'utf8')) as { smoke?: { cid?: string } }).smoke?.cid
    if (packed.status !== 0 || cid === undefined) result.problems.push(`the packed orivon-sdk pack failed in the new project:\n${tail(packed.said)}`)
    else if (cid !== frozen) result.problems.push(`the project written by the packed orivon-sdk packs to ${cid}, and the template freezes ${String(frozen)}`)
    if (!existsSync(join(demo, '.gitignore'))) result.problems.push('the project holds no .gitignore: npm leaves it out of the package unless it is stored under another name')
    const runtime = join(project, 'node_modules', 'orivon-integration', 'src', 'index.js')
    if (readFileSync(join(demo, 'site', 'vendor', 'orivon-integration.js'), 'utf8') !== readFileSync(runtime, 'utf8')) result.problems.push('the project holds a page runtime that is not the one orivon-integration ships')
    if (result.problems.length === 0) result.steps.push(`the packed orivon-sdk wrote, checked, tested and packed a ${TEMPLATE} project to the frozen CID`)
  }
  if (result.problems.length > 0) return { ...result, kept: project }
  rmSync(project, { recursive: true, force: true })
  return result
}

if (isInvokedDirectly(import.meta.url)) {
  const result = await verifyPacked(REPO_ROOT, { install: process.argv.includes('--install') })
  for (const step of result.steps) process.stdout.write(`verify:packed: ${step}\n`)
  if (result.problems.length > 0) {
    process.stderr.write(`verify:packed: ${String(result.problems.length)} problem(s)${result.kept === undefined ? '' : `, the consumer project is kept in ${result.kept}`}\n${result.problems.map((line) => `  ${line.replace(/\n/g, '\n  ')}`).join('\n')}\n`)
    process.exitCode = 1
  } else {
    process.stdout.write(`verify:packed: ok · tarballs ${result.tarballs.join(' ')}\n`)
  }
}
