// @ts-check
// The display's library, its page and its Workers. An installed package holds them built; in a checkout of the SDK they
// are built on first use, into dist/, and again when a source changes. The program host's own files are the installed
// orivon-shim's: a copy of the library gets them when a site asks for it.
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import * as esbuild from 'esbuild-wasm'
import { cacheBase } from './downloads.js'
import { LinuxError } from './errors.js'
import { locked } from './lock.js'
import { shimAt } from './shim.js'

// A counting build (the tests') never stands where an ordinary build would take it for its own.
const BUILT = fileURLToPath(new URL(process.env.ORIVON_LINUX_COVERAGE === '1' ? '../dist-coverage/' : '../dist/', import.meta.url))
const BUNDLE = new URL('../build/bundle.js', import.meta.url)
/** What a program that can start no other never runs. */
const PROGRAMS = ['dash.wasm.gzip', 'toybox.wasm.gzip', 'LICENSE.dash.txt', 'LICENSE.toybox.txt']

export async function builtDir () {
  if (!existsSync(BUNDLE)) {
    if (!existsSync(join(BUILT, 'lib/display.js'))) throw new LinuxError('this installation of orivon-site holds no display: install orivon-sdk again')
    return BUILT
  }
  const { freshBundle } = await import(BUNDLE.href)
  await locked(join(BUILT, `../.${basename(BUILT)}.lock`), async () => { await freshBundle(BUILT) })
  return BUILT
}

/** The files orivon-shim puts beside a bundle that runs programs: its Workers, its shell and its utilities. */
async function addShimFiles (/** @type {string} */ into, /** @type {string} */ shim) {
  const { orivonShimPlugin } = await import(pathToFileURL(join(shim, 'src/shim/bundler/index.js')).href)
  const work = mkdtempSync(join(into, '.shim-'))
  try {
    await esbuild.build({ stdin: { contents: "import { spawn } from 'node:child_process'\nspawn('')\n", resolveDir: into, loader: 'js' }, bundle: true, format: 'esm', platform: 'browser', outdir: work, logLevel: 'silent', plugins: [orivonShimPlugin({ workerRuntime: 'file' })] })
    for (const name of ['orivon-shim-worker-wasix.js', 'orivon-shim-worker-wasix-window.js', 'orivon-programs']) {
      if (existsSync(join(work, name))) cpSync(join(work, name), join(into, name), { recursive: true })
    }
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

/** The folder of the page of a project with none of its own: an index.html and a script that loads the library. */
export async function pageFolder () {
  return join(await builtDir(), 'page')
}

/**
 * The folder of the display's library as a site serves it, complete. Without `programs` the shell and utilities are left
 * out, for a program that can start none. Made once for each build of the library and each shim.
 */
export async function libraryFolder ({ programs = true } = {}) {
  const host = join(await builtDir(), 'host')
  const shim = shimAt()
  const key = createHash('sha256').update(readFileSync(join(host, 'library.js'))).update(shim).update(readFileSync(join(shim, 'package.json'))).update(String(programs)).digest('hex').slice(0, 12)
  const at = join(cacheBase(), 'library', key)
  await locked(`${at}.lock`, async () => {
    if (existsSync(at)) return
    rmSync(`${at}.new`, { recursive: true, force: true })
    mkdirSync(`${at}.new`, { recursive: true })
    cpSync(host, `${at}.new`, { recursive: true })
    await addShimFiles(`${at}.new`, shim)
    if (!programs) for (const name of PROGRAMS) rmSync(join(`${at}.new`, 'orivon-programs', name), { force: true })
    renameSync(`${at}.new`, at)
  })
  return at
}
