// `npm run stage:packages`: the six packages laid out as a release publishes them, in `out/release/<name>/`. From source
// each package's `exports` name `.ts` files and the package is `private`; the folder staged here has `dist/` (from
// `npm run build:packages`), the files a package ships, a `package.json` whose `exports` and `bin` name `dist/`, and for
// `orivon-cli` a copy of `templates/` and of the Claude Code skill in `skills/`. `orivon-sdk` is plain JavaScript and declaration
// files that name no `.ts`, so it has no `dist/` and is staged as it is written. The source `package.json` files are never
// changed: this is what a release does to them.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { REPO_ROOT, isInvokedDirectly } from './lib.ts'
import { BUILD_OUT, LINUX_BUNDLE, LINUX_OUT } from './build-packages.ts'

/** In the order they must be published: a package after those it depends on. */
export const PACKAGES = ['contracts', 'standards', 'integration', 'site', 'sdk', 'orivon-sdk'] as const
export type PackageName = typeof PACKAGES[number]

/** The name npm knows the package by: `orivon-<name>`, but `orivon-cli` for the command's own code in `packages/sdk`, since `orivon-sdk` is the package people install. */
export function npmName (name: PackageName): string {
  if (name === 'orivon-sdk') return name
  return name === 'sdk' ? 'orivon-cli' : `orivon-${name}`
}

/** The packages with nothing to compile, which a release publishes as they are written: no `dist/`, no `exports` moved. */
export const AS_WRITTEN: ReadonlySet<PackageName> = new Set<PackageName>(['orivon-sdk'])

/** What each package publishes, besides `package.json` and `dist/`: the files of the package folder that are not TypeScript sources. */
export const SHIPPED: Readonly<Record<PackageName, readonly string[]>> = {
  contracts: ['manifest.schema.json', 'surface.txt', 'wit', 'README.md', 'LICENSE', 'NOTICE'],
  standards: ['generated/compat.json', 'README.md', 'LICENSE', 'NOTICE'],
  integration: ['src/index.js', 'src/index.d.ts', 'README.md', 'LICENSE', 'NOTICE'],
  site: ['src/index.js', 'src/index.d.ts', 'gate', 'linux/site.js', 'linux/site.d.ts', 'linux/tool.js', 'linux/tool.d.ts', 'linux/serve', 'linux/tool', 'linux/downloads.json', 'linux/NOTICES.md', 'linux/README.md', 'README.md', 'LICENSE', 'NOTICE'],
  sdk: ['bin', 'README.md', 'commands.md', 'LICENSE'],
  'orivon-sdk': ['bin', 'index.js', 'index.d.ts', 'globals.d.ts', 'vite.js', 'vite.d.ts', 'next.js', 'next.d.ts', 'webpack.js', 'webpack.d.ts', 'esbuild.js', 'esbuild.d.ts', 'plugin.js', 'plugin.d.ts', 'linux.js', 'linux.d.ts', 'electron.js', 'electron.cjs', 'node', 'types', 'README.md', 'LICENSE', 'NOTICE']
}

/** Where the staged `exports` name what the build made elsewhere than `dist/`: the page library of Linux programs. */
const BUILT_EXPORTS: Partial<Record<PackageName, Json>> = {
  site: { './linux': { types: './linux/dist/types/page/index.d.ts', default: './linux/dist/lib/index.js' } }
}

/** Names inside a template folder that a project written from it never holds. */
const NOT_SHIPPED = new Set(['node_modules', 'out', 'smoke.test.ts', 'smoke.test.mts', 'smoke.lock.json'])

/** What `.npmignore` says in a staged folder: nothing, so that npm does not fall back to the repository's `.gitignore`. */
const NPMIGNORE = '# the files list of package.json decides what is published\n'

type Json = Record<string, unknown>

const isRecord = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)

/** The `dist/` spelling of a path that names a TypeScript source (`./src/x.ts` is `./dist/src/x.js`, or `.d.ts` for `types`); any other path is shipped as it is. */
export function distPath (path: string, condition: string): string {
  if (!path.endsWith('.ts') || path.endsWith('.d.ts')) return path
  return `./dist/${path.replace(/^\.\//, '').replace(/\.ts$/, condition === 'types' ? '.d.ts' : '.js')}`
}

function mapExports (value: unknown, condition: string): unknown {
  if (typeof value === 'string') return distPath(value, condition)
  if (!isRecord(value)) return value
  return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, mapExports(inner, key)]))
}

/**
 * The `package.json` of the staged `name`: the source one without `private`, with its published files, its `exports` and
 * `bin` moved to `dist/`, and, when the build runs in GitHub Actions, the `repository` that provenance checks the package against.
 */
export function stagedManifest (name: PackageName, source: Json, env: NodeJS.ProcessEnv = process.env): Json {
  const staged: Json = { ...source }
  delete staged['private']
  staged['files'] = [...(AS_WRITTEN.has(name) ? [] : ['dist']), ...(name === 'sdk' ? ['templates', 'skills'] : []), ...(name === 'site' ? ['linux/dist'] : []), ...SHIPPED[name]]
  if (source['exports'] !== undefined) staged['exports'] = { ...(mapExports(source['exports'], 'default') as Json), ...BUILT_EXPORTS[name] }
  if (isRecord(source['bin'])) staged['bin'] = Object.fromEntries(Object.entries(source['bin']).map(([command, path]) => [command, distPath(String(path), 'default')]))
  const repository = env['GITHUB_REPOSITORY']
  if (repository !== undefined && repository !== '') {
    staged['repository'] = { type: 'git', url: `git+${env['GITHUB_SERVER_URL'] ?? 'https://github.com'}/${repository}.git`, directory: `packages/${name}` }
  }
  return staged
}

/** Every path an `exports` map or `bin` names, as the folder-relative paths a consumer or npm opens. */
export function targetsOf (manifest: Json): string[] {
  const found: string[] = []
  const visit = (value: unknown): void => {
    if (typeof value === 'string') found.push(value)
    else if (isRecord(value)) Object.values(value).forEach(visit)
  }
  visit(manifest['exports'])
  visit(manifest['bin'])
  return found.filter((path) => path.startsWith('./'))
}

/** Whether the folder holds what the path of an `exports` map or `bin` names: the file, or for a path with a `*` one file that matches it. */
function holds (folder: string, target: string): boolean {
  const star = target.indexOf('*')
  if (star === -1) return existsSync(join(folder, target))
  const before = target.slice(0, star)
  const after = target.slice(star + 1)
  const base = join(folder, before.slice(0, before.lastIndexOf('/') + 1))
  if (!existsSync(base)) return false
  return readdirSync(base, { recursive: true, withFileTypes: true }).some((entry) => {
    if (!entry.isFile()) return false
    const path = `./${join(entry.parentPath, entry.name).slice(folder.length + 1).split('\\').join('/')}`
    return path.startsWith(before) && path.endsWith(after) && path.length >= before.length + after.length
  })
}

/** Renames each `.gitignore` under `dir` to `_gitignore`: npm never packs the first, and `init` writes the name back. */
export function storeGitignores (dir: string): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) storeGitignores(path)
    else if (entry.name === '.gitignore') renameSync(path, join(dir, '_gitignore'))
  }
}

export interface StageResult {
  /** The staged folder of each package. */
  folders: Record<PackageName, string>
  problems: string[]
}

/** Lays out the six packages under `out` from `dist/` and the package folders of `root`. */
export function stagePackages (root: string = REPO_ROOT, out: string = join(root, 'out', 'release')): StageResult {
  rmSync(out, { recursive: true, force: true })
  const problems: string[] = []
  const folders = {} as Record<PackageName, string>
  for (const name of PACKAGES) {
    const source = join(root, 'packages', name)
    const built = join(root, BUILD_OUT, name)
    const folder = join(out, name)
    folders[name] = folder
    if (!AS_WRITTEN.has(name) && !existsSync(built)) {
      problems.push(`${name}: ${BUILD_OUT}/${name} does not exist: run npm run build:packages first`)
      continue
    }
    mkdirSync(folder, { recursive: true })
    if (!AS_WRITTEN.has(name)) cpSync(built, join(folder, 'dist'), { recursive: true })
    for (const entry of SHIPPED[name]) {
      if (!existsSync(join(source, entry))) problems.push(`${name}: ${entry} is shipped and does not exist in packages/${name}`)
      else cpSync(join(source, entry), join(folder, entry), { recursive: true })
    }
    if (name === 'sdk') {
      cpSync(join(root, 'templates'), join(folder, 'templates'), { recursive: true, filter: (path) => !NOT_SHIPPED.has(basename(path)) })
      storeGitignores(join(folder, 'templates'))
      if (existsSync(join(root, 'skills'))) cpSync(join(root, 'skills'), join(folder, 'skills'), { recursive: true })
      else problems.push('sdk: skills/ does not exist at the root, and orivon-cli ships it')
    }
    if (name === 'site' && existsSync(join(root, LINUX_BUNDLE))) {
      const display = join(root, BUILD_OUT, LINUX_OUT)
      if (!existsSync(display)) problems.push(`${name}: ${BUILD_OUT}/${LINUX_OUT} does not exist: run npm run build:packages first`)
      else cpSync(display, join(folder, 'linux', 'dist'), { recursive: true })
    }
    writeFileSync(join(folder, '.npmignore'), NPMIGNORE)
    const staged = stagedManifest(name, JSON.parse(readFileSync(join(source, 'package.json'), 'utf8')) as Json)
    const text = `${JSON.stringify(staged, null, 2)}\n`
    writeFileSync(join(folder, 'package.json'), text)
    // The command line reads its own version and engines from the package.json beside `dist/src/`, which the compiler emitted as a copy.
    if (existsSync(join(folder, 'dist', 'package.json'))) writeFileSync(join(folder, 'dist', 'package.json'), text)
    for (const target of targetsOf(staged)) {
      if (!holds(folder, target)) problems.push(`${name}: package.json names ${target}, which ${target.includes('*') ? 'no file of the folder matches' : 'the folder does not hold'}`)
    }
  }
  return { folders, problems }
}

if (isInvokedDirectly(import.meta.url)) {
  const { folders, problems } = stagePackages()
  if (problems.length > 0) {
    process.stderr.write(`stage:packages: ${String(problems.length)} problem(s)\n${problems.map((line) => `  ${line}`).join('\n')}\n`)
    process.exitCode = 1
  } else {
    process.stdout.write(`stage:packages: ok\n${PACKAGES.map((name) => `  ${folders[name]}`).join('\n')}\n`)
  }
}
