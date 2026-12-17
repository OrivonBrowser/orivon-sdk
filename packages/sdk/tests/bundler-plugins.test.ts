// The webpack and esbuild plugins in the bundlers themselves, with the real shim: a page that imports `node:http` and a CommonJS
// package that requires `events`, built as the page says, then run; a built-in the shim has none for; a build for Node; and the
// plugin line read by the compiler against each bundler's own config types. Each part runs where the environment names a built
// shim (`ORIVON_SHIM_ROOT`) and a `node_modules` that holds the bundler (`ORIVON_SDK_FIXTURE_MODULES`), and is skipped elsewhere.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, symlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import vm from 'node:vm'
import { describe, expect, it } from 'vitest'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { orivon as esbuildPlugin } from '../src/adapters/esbuild.ts'
import { orivon as webpackPlugin } from '../src/adapters/webpack.ts'
import * as words from '../src/words.ts'
import { FIXTURE_MODULES_VARIABLE, builtShim, folderOf } from './adapter-support.ts'

const shim = builtShim()

/** The folder of `name` in the fixture modules the environment names, when it is there. */
function installed (name: string): string | undefined {
  const named = process.env[FIXTURE_MODULES_VARIABLE]
  return named !== undefined && named !== '' && existsSync(join(named, name, 'package.json')) ? realpathSync(join(named, name)) : undefined
}

const skipped = (name: string): string => [shim === undefined ? 'no built shim: set ORIVON_SHIM_ROOT' : '', installed(name) === undefined ? `no ${name}: set ${FIXTURE_MODULES_VARIABLE}` : ''].filter((why) => why !== '').join('; ')

/** The page of the frameworks page's last section, in small: a built-in the page imports, and one a package requires. */
const PAGE = "import http from 'node:http'\nimport dep from 'cjs-dep'\nexport const createServer = http.createServer\nglobalThis.fixtureResult = { emits: dep.emits, server: typeof http.createServer }\n"
const CJS_DEP = {
  'node_modules/cjs-dep/package.json': '{ "name": "cjs-dep", "version": "1.0.0", "main": "index.js" }',
  'node_modules/cjs-dep/index.js': "const EventEmitter = require('events')\nmodule.exports = { emits: typeof EventEmitter === 'function' && typeof new EventEmitter().on === 'function' }\n"
}
/** A sentence of the `events` module the shim carries: once in a bundle that holds one copy of it. */
const EVENTS_MARK = 'Possible EventEmitter memory leak'
const SHIM_NOTICE = '@orivon/shim, MIT License.'
const STAND_INS = [/\(ignored\)/, /__vite-browser-external/, /\brequire\(["'](?:node:)?(?:http|events)["']\)/, /\bfrom\s*["'](?:node:)?(?:http|events)["']/]

/** A project of `files` with `bundler` installed in it. */
function project (bundler: string, files: Readonly<Record<string, string>>): string {
  const root = folderOf({ 'package.json': '{ "name": "fixture", "private": true }', ...CJS_DEP, ...files })
  mkdirSync(join(root, 'node_modules'), { recursive: true })
  symlinkSync(installed(bundler) as string, join(root, 'node_modules', bundler), 'junction')
  return root
}

/** What a page script leaves on its global when it runs in a realm that has no Node and no window but the global itself. */
function ran (code: string): unknown {
  const context = vm.createContext({ console, setTimeout, clearTimeout, queueMicrotask, TextEncoder, TextDecoder, URL })
  vm.runInContext('globalThis.window = globalThis', context)
  vm.runInContext(code, context)
  return JSON.parse(JSON.stringify(vm.runInContext('globalThis.fixtureResult', context))) as unknown
}

const count = (text: string, part: string): number => text.split(part).length - 1
const textsOf = (folder: string, pattern: RegExp): Record<string, string> => Object.fromEntries(readdirSync(folder).filter((name) => pattern.test(name)).map((name) => [name, readFileSync(join(folder, name), 'utf8')]))

interface Stats { hasErrors (): boolean, toJson (options: object): { errors?: { message: string, moduleName?: string }[] } }
type Webpack = (config: object, done: (error: Error | null, stats: Stats | undefined) => void) => void

/** One webpack build of the project at `root`: its errors, and the files it wrote. */
async function webpackBuild (root: string, config: object): Promise<{ errors: { message: string, moduleName?: string }[], out: string }> {
  const webpack = createRequire(join(root, 'package.json'))('webpack') as Webpack
  const out = join(root, 'out')
  return await new Promise((resolve, reject) => {
    webpack({ context: root, entry: './src/page.js', output: { path: out }, performance: false, ...config }, (error, stats) => {
      if (error !== null || stats === undefined) reject(error ?? new Error('no stats'))
      else resolve({ errors: stats.hasErrors() ? stats.toJson({ all: false, errors: true }).errors ?? [] : [], out })
    })
  })
}

describe.skipIf(skipped('webpack') !== '')(`the webpack plugin in webpack (${skipped('webpack') || 'found'})`, () => {
  it.each(['production', 'development'])('builds the page in %s mode with one copy of the shim and no stand-in, and the page runs', async (mode) => {
    const root = project('webpack', { 'src/page.js': PAGE })
    const built = await webpackBuild(root, { mode, devtool: false, plugins: [webpackPlugin({ shim: shim as string })] })
    expect(built.errors).toEqual([])
    const code = readFileSync(join(built.out, 'main.js'), 'utf8')
    expect(count(code, EVENTS_MARK)).toBe(1)
    for (const standIn of STAND_INS) expect(code).not.toMatch(standIn)
    expect(ran(code)).toEqual({ emits: true, server: 'function' })
  }, 120_000)

  it('keeps the shim\'s notice beside a minified script, and puts it back where the minifier wrote it nowhere', async () => {
    const root = project('webpack', { 'src/page.js': PAGE })
    const plain = await webpackBuild(root, { mode: 'production', plugins: [webpackPlugin({ shim: shim as string })] })
    expect(Object.values(textsOf(plain.out, /\.(?:js|txt)$/)).join('\n')).toContain(SHIM_NOTICE)
    const webpackFolder = installed('webpack') as string
    const minimizer = createRequire(join(webpackFolder, 'package.json'))('minimizer-webpack-plugin') as new (options: object) => object
    const dropping = new minimizer({ extractComments: false, minimizerOptions: { format: { comments: false } } })
    const bare = await webpackBuild(root, { mode: 'production', devtool: 'source-map', optimization: { minimizer: [dropping] }, plugins: [webpackPlugin({ shim: shim as string })] })
    const code = readFileSync(join(bare.out, 'main.js'), 'utf8')
    expect(count(code, SHIM_NOTICE)).toBe(1)
    expect(code.trimEnd().split('\n').at(-1)).toBe('//# sourceMappingURL=main.js.map')
  }, 120_000)

  it('stops on a built-in the shim has no module for, by name, in the file that imports it', async () => {
    const root = project('webpack', { 'src/page.js': "import cluster from 'node:cluster'\nexport const fork = () => cluster.fork()\n" })
    const built = await webpackBuild(root, { mode: 'production', plugins: [webpackPlugin({ shim: shim as string })] })
    expect(built.errors.map((error) => [error.moduleName, error.message])).toEqual([['./src/page.js', `Module not found: Error: ${words.adaptersUnmapped('node:cluster')}`]])
  }, 120_000)

  it('leaves a build for Node its own modules, and gives electron the shim\'s stand-in', async () => {
    const root = project('webpack', { 'src/page.js': "import fs from 'node:fs'\nimport { app } from 'electron'\nexport const both = [fs, app]\n" })
    const built = await webpackBuild(root, { mode: 'production', target: 'node', optimization: { minimize: false }, output: { path: join(root, 'out'), library: { type: 'commonjs2' } }, plugins: [webpackPlugin({ shim: shim as string })] })
    expect(built.errors).toEqual([])
    const code = readFileSync(join(built.out, 'main.js'), 'utf8')
    expect(code).toContain('require("node:fs")')
    expect(code).toContain('this is a server render')
  }, 120_000)
})

interface EsbuildApi { build (options: object): Promise<{ errors: unknown[] }> }
interface EsbuildFailure { errors?: { text: string }[] }

/** One esbuild build of the project at `root` into one file: the file's text, or the texts of the errors that stopped it. */
async function esbuildBuild (root: string, options: object): Promise<{ code?: string, errors: string[] }> {
  const esbuild = createRequire(join(root, 'package.json'))('esbuild') as EsbuildApi
  const outfile = join(root, 'out', 'page.js')
  try {
    await esbuild.build({ absWorkingDir: root, entryPoints: ['src/page.js'], bundle: true, outfile, logLevel: 'silent', format: 'iife', ...options })
    return { code: readFileSync(outfile, 'utf8'), errors: [] }
  } catch (failure) {
    return { errors: ((failure as EsbuildFailure).errors ?? []).map((error) => error.text) }
  }
}

describe.skipIf(skipped('esbuild') !== '')(`the esbuild plugin in esbuild (${skipped('esbuild') || 'found'})`, () => {
  it.each([{}, { minify: true, legalComments: 'none' }])('builds the page (%o) with one copy of the shim, its notice and no stand-in, and the page runs', async (more) => {
    const root = project('esbuild', { 'src/page.js': PAGE })
    const built = await esbuildBuild(root, { platform: 'browser', ...more, plugins: [esbuildPlugin({ shim: shim as string })] })
    expect(built.errors).toEqual([])
    const code = built.code as string
    expect(count(code, EVENTS_MARK)).toBe(1)
    expect(count(code, SHIM_NOTICE)).toBe(1)
    for (const standIn of STAND_INS) expect(code).not.toMatch(standIn)
    expect(ran(code)).toEqual({ emits: true, server: 'function' })
  }, 120_000)

  it('stops on a built-in the shim has no module for, by name, with the file that imports it', async () => {
    const root = project('esbuild', { 'src/page.js': "import cluster from 'node:cluster'\nexport const fork = () => cluster.fork()\n" })
    const built = await esbuildBuild(root, { platform: 'browser', plugins: [esbuildPlugin({ shim: shim as string })] })
    expect(built.errors).toHaveLength(1)
    expect(built.errors[0]).toContain(words.adaptersUnmapped('node:cluster'))
    expect(built.errors[0]).toContain(join(root, 'src/page.js'))
  }, 120_000)

  it('leaves a build for Node its own modules, and gives electron the shim\'s stand-in', async () => {
    const root = project('esbuild', { 'src/page.js': "import fs from 'node:fs'\nimport { app } from 'electron'\nexport const both = [fs, app]\n" })
    const built = await esbuildBuild(root, { platform: 'node', format: 'esm', plugins: [esbuildPlugin({ shim: shim as string })] })
    expect(built.errors).toEqual([])
    expect(built.code).toMatch(/from "node:fs"/)
    expect(built.code).toContain('this is a server render')
  }, 120_000)
})

const TSC = join(REPO_ROOT, 'node_modules', 'typescript', 'bin', 'tsc')

/** What the compiler says of `config.ts` in a project that installed orivon-sdk and `bundler`, under the repository's strictest settings. */
function compiled (bundler: string, config: string): { ok: boolean, said: string } {
  const root = folderOf({
    'package.json': '{ "name": "typed", "private": true, "type": "module" }',
    'tsconfig.json': JSON.stringify({ extends: join(REPO_ROOT, 'tsconfig.base.json'), compilerOptions: { typeRoots: [join(REPO_ROOT, 'node_modules/@types')] }, files: ['config.ts'] }),
    'config.ts': config
  })
  mkdirSync(join(root, 'node_modules'))
  symlinkSync(installed(bundler) as string, join(root, 'node_modules', bundler), 'junction')
  symlinkSync(join(REPO_ROOT, 'packages/orivon-sdk'), join(root, 'node_modules/orivon-sdk'), 'junction')
  const run = spawnSync(process.execPath, [TSC, '--noEmit', '-p', join(root, 'tsconfig.json')], { encoding: 'utf8', cwd: dirname(root) })
  return { ok: run.status === 0, said: `${run.stdout}${run.stderr}`.trim() }
}

describe.skipIf(installed('webpack') === undefined)('the plugin line, read against webpack\'s own types', () => {
  it('is a plugin of webpack\'s Configuration, and the esbuild plugin is not', () => {
    const good = compiled('webpack', "import type { Configuration } from 'webpack'\nimport { orivon } from 'orivon-sdk/webpack'\n\nexport const config: Configuration = { mode: 'production', plugins: [orivon()] }\n")
    expect(good.said).toBe('')
    expect(good.ok).toBe(true)
    const wrong = compiled('webpack', "import type { Configuration } from 'webpack'\nimport { orivon } from 'orivon-sdk/esbuild'\n\nexport const config: Configuration = { plugins: [orivon()] }\n")
    expect(wrong.ok).toBe(false)
    expect(wrong.said).toContain('config.ts')
  }, 120_000)
})

describe.skipIf(installed('esbuild') === undefined)('the plugin line, read against esbuild\'s own types', () => {
  it('is a plugin of esbuild\'s BuildOptions, and the webpack plugin is not', () => {
    const good = compiled('esbuild', "import type { BuildOptions } from 'esbuild'\nimport { orivon } from 'orivon-sdk/esbuild'\n\nexport const options: BuildOptions = { bundle: true, plugins: [orivon()] }\n")
    expect(good.said).toBe('')
    expect(good.ok).toBe(true)
    const wrong = compiled('esbuild', "import type { BuildOptions } from 'esbuild'\nimport { orivon } from 'orivon-sdk/webpack'\n\nexport const options: BuildOptions = { plugins: [orivon()] }\n")
    expect(wrong.ok).toBe(false)
    expect(wrong.said).toContain('config.ts')
  }, 120_000)
})
