// @ts-check
// Builds the page library, the page's own files and the display's Workers into one folder, with the SDK's esbuild and the
// installed orivon-shim (ORIVON_SHIM_ROOT names another). Two builds of the same sources give the same bytes.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import * as esbuild from 'esbuild-wasm'
import { LinuxError } from '../tool/errors.js'
import { shimAt } from '../tool/shim.js'
import { coverageMap, coveragePlugin, RUNTIME } from './coverage.js'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const require = createRequire(import.meta.url)
const STAMP = 'stamp.json'

/** @returns {string[]} */
function files (/** @type {string} */ dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)]))
}

/** What a build depends on, as one number: the sources' sizes and times, and the shim. */
function stampOf (/** @type {string} */ shim, /** @type {boolean} */ counted) {
  const hash = createHash('sha256').update(counted ? 'counted' : '').update(shim).update(readFileSync(join(shim, 'package.json')))
  for (const file of [...files(join(ROOT, 'src')), fileURLToPath(import.meta.url), join(ROOT, 'build/coverage.js')].sort()) {
    const { size, mtimeMs } = statSync(file)
    hash.update(`${file}\0${size}\0${mtimeMs}\n`)
  }
  return hash.digest('hex')
}

/** The declarations of the page library, their relative specifiers as the files they name are emitted. */
function types (/** @type {string} */ into) {
  const tsc = require.resolve('typescript/bin/tsc')
  const ran = spawnSync(process.execPath, [tsc, '-p', join(ROOT, 'build/tsconfig.types.json'), '--outDir', into], { cwd: ROOT, encoding: 'utf8' })
  if (ran.status !== 0) throw new LinuxError(`the types of the page library did not build:\n${ran.stdout}${ran.stderr}`)
  // Only what the library's own declaration reaches is kept: the rest names types a developer's project may lack.
  const used = new Set([join(into, 'page/index.d.ts')])
  for (const file of used) {
    const text = readFileSync(file, 'utf8').replace(/(\bfrom\s*|\bimport\s*\(\s*)(["'])(\.{1,2}\/[^"'\n]*?)\.ts\2/g, '$1$2$3.js$2')
    writeFileSync(file, text)
    for (const [, path] of text.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*)["'](\.{1,2}\/[^"'\n]*?)\.js["']/g)) used.add(join(dirname(file), `${path}.d.ts`))
  }
  for (const file of files(into)) if (!used.has(file)) rmSync(file)
}

/** @param {string} out an empty or missing folder */
export async function bundle (out, { env = process.env } = {}) {
  const shim = shimAt(env)
  const src = (/** @type {string} */ path) => join(ROOT, 'src', path)
  const { orivonShimPlugin } = await import(pathToFileURL(join(shim, 'src/shim/bundler/index.js')).href)
  mkdirSync(join(out, 'page'), { recursive: true })
  const alias = { 'orivon-shim/electron': join(shim, 'src/shim-electron'), 'orivon-shim/globals.js': join(shim, 'src/shim/globals.ts') }
  /** @type {import('esbuild-wasm').BuildOptions} */
  const common = { bundle: true, format: 'esm', target: 'es2023', minify: true, legalComments: 'linked', absWorkingDir: ROOT, logLevel: 'silent' }
  const counted = env.ORIVON_LINUX_COVERAGE === '1'
  const make = async (/** @type {import('esbuild-wasm').BuildOptions} */ options) => {
    const count = counted ? { plugins: [coveragePlugin(), ...(options.plugins ?? [])], banner: { js: `${options.banner?.js ?? ''}${RUNTIME}` } } : {}
    try { await esbuild.build({ ...common, ...options, ...count }) } catch (error) { throw new LinuxError(`the display did not build: ${/** @type {Error} */ (error).message}`, { cause: error }) }
  }
  // What a developer's page imports, and the page of a project with none of its own: both load the library from the site.
  await make({ minify: false, platform: 'neutral', entryPoints: { index: src('page/index.ts') }, outdir: join(out, 'lib') })
  await make({ platform: 'browser', entryPoints: { page: src('page/start.ts') }, outdir: join(out, 'page') })
  copyFileSync(src('page/index.html'), join(out, 'page/index.html'))
  await make({ platform: 'browser', entryPoints: { display: src('display/main.ts'), 'gpu-worker': src('display/decoder/worker.ts'), sound: src('sound/worker.ts'), worklet: src('sound/web/worklet.ts') }, outdir: join(out, 'lib') })
  // Node's globals, a file of their own that every chunk of the library imports first: a chunk's body runs before that of
  // the entry that imports it, and the shim's `util` reads `process` as it loads.
  await make({ platform: 'browser', entryPoints: { globals: src('page/node-globals.ts') }, outdir: join(out, 'host'), alias })
  // Split, so that what is loaded only when asked for (the shim's shell for `exec`, its compressors) is no part of every start.
  await make({ platform: 'browser', splitting: true, chunkNames: 'chunk-[hash]', banner: { js: "import './globals.js';" }, entryPoints: { library: src('page/library.ts') }, outdir: join(out, 'host'), plugins: [orivonShimPlugin({ workerRuntime: 'file' })], alias })
  // What a site's build does to a program before it is served.
  await make({ minify: false, platform: 'node', entryPoints: { runnable: join(shim, 'src/shim/wasix/kernel/programs/prepare.ts') }, outdir: join(out, 'lib') })
  // The program host's own files (its Workers, its shell) are the installed orivon-shim's: added when a site is made.
  for (const name of readdirSync(join(out, 'host'))) if (name.startsWith('orivon-')) rmSync(join(out, 'host', name), { recursive: true, force: true })
  types(join(out, 'types'))
  if (counted) writeFileSync(join(out, 'coverage-map.json'), JSON.stringify(coverageMap()))
}

/** `bundle` into `out` unless what it holds was made from the same sources. */
export async function freshBundle (/** @type {string} */ out, { env = process.env } = {}) {
  const stamp = JSON.stringify({ stamp: stampOf(shimAt(env), env.ORIVON_LINUX_COVERAGE === '1') })
  const at = join(out, STAMP)
  if (existsSync(at) && readFileSync(at, 'utf8') === stamp) return false
  mkdirSync(dirname(resolve(out)), { recursive: true })
  const work = mkdtempSync(join(dirname(resolve(out)), '.new-built-'))
  try {
    await bundle(work, { env })
    writeFileSync(join(work, STAMP), stamp)
    rmSync(out, { recursive: true, force: true })
    renameSync(work, out)
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
  return true
}
