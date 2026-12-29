// The harness page as one script. The display it opens is the package's where the sources have one, else the stand-in of
// standin/display.ts, which has the same openDisplay.
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { coveragePlugin, RUNTIME } from '../../../build/coverage.js'

export const ROOT = fileURLToPath(new URL('../../../', import.meta.url))
export const HERE = join(ROOT, 'tests/run')
const PLACES = ['src/page/display.ts', 'src/page/index.ts', 'src/index.ts']

export function displayModule (asked) {
  if (asked === 'standin') return join(HERE, 'standin/display.ts')
  if (asked !== undefined) return resolve(asked)
  const found = PLACES.map((place) => join(ROOT, place)).find((file) => existsSync(file) && /\bopenDisplay\b/.test(readFileSync(file, 'utf8')))
  return found ?? join(HERE, 'standin/display.ts')
}

function esbuild () {
  const require = createRequire(import.meta.url)
  const places = ['esbuild', ...(process.env.SHIM === undefined ? [] : [join(process.env.SHIM, 'node_modules/esbuild')])]
  for (const place of places) { try { return require(place) } catch {} }
  throw new Error('no esbuild: npm install, or set SHIM to a checkout of orivon-shim that has its packages')
}

const WORKERS = ['src/display/worker.ts', 'src/display/index.ts', 'src/display/main.ts', 'src/display.ts']

/** The entry of the package's display Worker, where the sources have one. */
export function workerModule (asked) {
  if (asked !== undefined) return resolve(asked)
  return WORKERS.map((place) => join(ROOT, place)).find((file) => existsSync(file) && /\bserveDisplay\(/.test(readFileSync(file, 'utf8')))
}

async function bundle (entry, alias, plugins, format = 'esm') {
  const counted = process.env.ORIVON_LINUX_COVERAGE === '1'
  const built = await esbuild().build({
    entryPoints: [entry], bundle: true, format, platform: 'browser', target: 'es2022', write: false, logLevel: 'error',
    absWorkingDir: ROOT, alias, define: { 'process.env.NODE_ENV': '"production"' }, plugins: counted ? [coveragePlugin(), ...plugins] : plugins,
    ...(counted ? { banner: { js: RUNTIME } } : {})
  })
  return built.outputFiles[0].text
}

/** The scripts of the harness's page: `page.js`, and `display.js` for the package's display. */
export async function bundlePage (display, worker) {
  const real = !display.startsWith(join(HERE, 'standin'))
  const shim = process.env.SHIM
  const alias = { '#display': display, '#memory-fs': join(HERE, 'standin/memory-fs.ts'), '#globals': join(HERE, 'standin/globals.ts') }
  const plugins = []
  // The display runs programs with the shim, whose bundler plugin says what Node's names are in a page.
  if (real) {
    if (shim === undefined) throw new Error('set SHIM to a checkout of orivon-shim: it runs the programs')
    alias['#memory-fs'] = join(shim, 'scripts/wasix-tab/memory-fs.ts')
    alias['#globals'] = join(HERE, 'page/globals.ts')
    alias['#shim-globals'] = join(shim, 'src/shim/globals.ts')
    // The session's pickers use the shim's handles for the person's files.
    alias['orivon-shim/electron'] = join(shim, 'src/shim-electron')
    plugins.push((await import(join(shim, 'src/shim/bundler/index.js'))).orivonShimPlugin())
  }
  // Node's globals run before anything of the page's script: a module of it reads `process` as it loads, and imports run
  // before the code that imports them. The library of a site has a chunk of its own for this (build/bundle.js).
  const boot = real ? await bundle(join(HERE, 'page/globals.ts'), { '#shim-globals': alias['#shim-globals'] }, [], 'iife') : ''
  const scripts = { 'page.js': boot + await bundle(join(HERE, 'page/harness.ts'), alias, plugins) }
  if (real) {
    const entry = workerModule(worker)
    if (entry === undefined) throw new Error('src/ has the page but no entry of the display Worker (one that calls serveDisplay): name it with --worker')
    scripts['display.js'] = await bundle(entry, {}, [])
    // The decoder Workers' script, which the display starts from beside itself.
    scripts['gpu-worker.js'] = await bundle(join(ROOT, 'src/display/decoder/worker.ts'), {}, [])
    // The sound server's scripts, where the package serves them.
    for (const [name, from] of [['sound.js', 'src/sound/worker.ts'], ['worklet.js', 'src/sound/web/worklet.ts']]) {
      if (existsSync(join(ROOT, from))) scripts[`orivon-linux/${name}`] = await bundle(join(ROOT, from), {}, [])
    }
  }
  return scripts
}
