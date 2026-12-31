// @ts-check
// The plugin of orivon-sdk that makes a site of a Linux program: the program that orivon.json's "linux" block names is
// served with its files and an `app.json` that the page starts it from. It asks for a cross-origin isolated page, and for
// "fs" where the program is given files. The SDK calls it itself.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { AHEAD_FILE, APP, inPack, aheadList, asksForFonts, CACHE_DIR, compose, FONT_DIR, fonts, KEYBOARD, keyboard, MOST_BYTES, MOST_FILES, served as servedFile, walk } from './serve/files.js'
import { mismatch } from './serve/linked.js'
import { asksForCompose, asksForKeyboardFolder, isModule, makesKeymaps, records, startsPrograms, unlinkedGl, usesGlib, usesVulkan } from './serve/needs.js'
import { gtkData, isGtk } from './serve/gtk.js'
import { imports } from './serve/imports.js'
import { carried, MOST_ASSET, strip } from './serve/small.js'
import { packed, pattern } from './serve/packs.js'
import { measure } from './serve/measure.js'
import * as words from './serve/words.js'
import * as x11 from './serve/x11.js'
import { builtDir, libraryFolder, pageFolder } from './tool/pages.js'
import { ensureRuntime, ensureX11Runtime } from './tool/runtime.js'
import { SETS } from './tool/sets.js'

export { carried }
/** The program rewritten once here, so that no start has to and the browser compiles it while it arrives. */
async function madeReady (/** @type {Uint8Array} */ small, /** @type {string} */ built) {
  const { runnable } = await import(pathToFileURL(join(built, 'lib/runnable.js')).href)
  return /** @type {Uint8Array} */ (runnable(small))
}

/** @typedef {{ level: 'problem' | 'warning' | 'hint', file: string, what: string }} Finding */

const sha256 = (/** @type {Uint8Array} */ bytes) => createHash('sha256').update(bytes).digest('hex')
const problem = (/** @type {string} */ file, /** @type {string} */ what) => /** @type {Finding} */ ({ level: 'problem', file, what })

/** A path of the project: below its folder, or none. */
function inProject (/** @type {string} */ dir, /** @type {string} */ path) {
  if (isAbsolute(path) || path === '') return undefined
  const full = resolve(dir, path)
  const from = relative(dir, full)
  return from === '..' || from.startsWith(`..${sep}`) ? undefined : full
}

/** @returns {value is Record<string, string>} */
const isStrings = (/** @type {unknown} */ value) => typeof value === 'object' && value !== null && !Array.isArray(value) && Object.values(value).every((each) => typeof each === 'string' && !each.includes('\0'))

/** What a program is started with besides what app.json says: the page's own (src/page/env.ts). */
const PAGE_ENV = ['XDG_RUNTIME_DIR', 'WAYLAND_DISPLAY', 'ORIVON_GPU', 'ORIVON_XWM', 'PULSE_SERVER', 'PULSE_COOKIE', 'DBUS_SESSION_BUS_ADDRESS', 'ORIVON_MEMFD_OWN', 'GDK_BACKEND', 'QT_QPA_PLATFORM', 'SDL_VIDEODRIVER', 'XDG_SESSION_TYPE', 'DISPLAY', 'ORIVON_X_DISPLAY']

/** What "build" may say: whether to build, or how. */
function checkBuild (/** @type {unknown} */ build, /** @type {Finding[]} */ findings) {
  const at = 'orivon.json'
  if (build === undefined || typeof build === 'boolean') return
  if (typeof build !== 'object' || build === null || Array.isArray(build)) { findings.push(problem(at, words.shape('build', 'true, false or an object', build))); return }
  const { libs, kind, program, configure, ...rest } = /** @type {Record<string, unknown>} */ (build)
  for (const key of Object.keys(rest)) findings.push(problem(at, words.unknownOption(`build.${key}`)))
  if (libs !== undefined && !(Array.isArray(libs) && libs.every((each) => typeof each === 'string' && Object.hasOwn(SETS, each)))) findings.push(problem(at, words.shape('build.libs', `a list of ${Object.keys(SETS).join(', ')}`, libs)))
  if (kind !== undefined && kind !== 'fork' && kind !== 'eh') findings.push(problem(at, words.shape('build.kind', '"fork" or "eh"', kind)))
  if (program !== undefined && (typeof program !== 'string' || program === '')) findings.push(problem(at, words.shape('build.program', 'the name of the program the build makes', program)))
  if (configure !== undefined && !(Array.isArray(configure) && configure.every((each) => typeof each === 'string' && !each.includes('\0')))) findings.push(problem(at, words.shape('build.configure', 'a list of strings', configure)))
}

/** The "linux" block of orivon.json, checked. */
export function optionsOf (/** @type {Readonly<Record<string, unknown>>} */ options) {
  const findings = /** @type {Finding[]} */ ([])
  const at = 'orivon.json'
  for (const key of Object.keys(options)) if (!['program', 'args', 'files', 'installed', 'env', 'alone', 'microphone', 'build'].includes(key)) findings.push(problem(at, words.unknownOption(key)))
  const { program, args = [], files, installed, env = {}, alone = [], microphone = false, build: made } = options
  if (program === undefined && made === false) findings.push(problem(at, words.noProgram))
  else if (program !== undefined && (typeof program !== 'string' || program === '')) findings.push(problem(at, words.shape('program', 'the path of a .wasm file', program)))
  if (!Array.isArray(args) || !args.every((arg) => typeof arg === 'string' && !arg.includes('\0'))) findings.push(problem(at, words.shape('args', 'a list of strings', args)))
  if (files !== undefined && (typeof files !== 'string' || files === '')) findings.push(problem(at, words.shape('files', 'the path of a folder', files)))
  if (!isStrings(env)) findings.push(problem(at, words.shape('env', 'an object of names and strings', env)))
  else for (const name of Object.keys(env)) if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) findings.push(problem(at, words.envName(name)))
  if (!Array.isArray(alone) || !alone.every((each) => typeof each === 'string' && each !== '')) findings.push(problem(at, words.shape('alone', 'a list of file patterns', alone)))
  if (typeof microphone !== 'boolean') findings.push(problem(at, words.shape('microphone', 'true or false', microphone)))
  checkBuild(made, findings)
  return { findings, program: /** @type {string | undefined} */ (program), args: /** @type {string[]} */ (args), files: /** @type {string | undefined} */ (files), installed: typeof installed === 'string' ? installed : undefined, env: /** @type {Record<string, string>} */ (env), alone: /** @type {string[]} */ (alone), microphone: microphone === true }
}

/** What the module asks of its host says which kind it is. */
export function kindOf (/** @type {Uint8Array} */ bytes) {
  if (Buffer.from(bytes.subarray(0, 8)).compare(Buffer.from([0, 97, 115, 109, 1, 0, 0, 0])) !== 0) return 'not-wasm'
  try {
    return imports(bytes).some((one) => one.module.startsWith('wasix') || (one.kind === 'memory')) ? 'wasix' : 'wasi'
  } catch {
    return 'unread'
  }
}

/** @param {any} app */
function prepare (app) {
  const options = optionsOf(app.options)
  const findings = options.findings
  if (findings.length > 0) return { findings }
  // Left out where the project's build makes it: nothing is here to read yet.
  const program = options.program === undefined ? undefined : inProject(app.dir, options.program)
  if (options.program !== undefined && program === undefined) return { findings: [problem('orivon.json', words.outside('program', options.program))] }
  const folder = options.files === undefined ? undefined : inProject(app.dir, options.files)
  if (options.files !== undefined && folder === undefined) return { findings: [problem('orivon.json', words.outside('files', options.files))] }
  // What the project's build installed, beside a folder the block names. One that is or lies in the other is not told twice.
  const share = options.installed === undefined ? undefined : inProject(app.dir, options.installed)
  const apart = share !== undefined && existsSync(share) && (folder === undefined || !`${share}/`.startsWith(`${folder}/`) && !`${folder}/`.startsWith(`${share}/`))
  return { findings, options, program, folder, installed: apart ? share : undefined }
}

/** @param {any} app @param {ReturnType<typeof prepare>} ready */
async function build (app, ready) {
  const findings = /** @type {Finding[]} */ ([])
  const { options, program, folder, installed } = /** @type {Required<ReturnType<typeof prepare>>} */ (ready)
  const shownProgram = options.program
  if (program === undefined || shownProgram === undefined) return { findings: [problem('orivon.json', words.noProgram)] }
  if (!existsSync(program) || !statSync(program).isFile()) return { findings: [problem(shownProgram, words.programMissing(shownProgram))] }
  const size = statSync(program).size
  const most = app.limits?.MAX_ASSET_BYTES ?? MOST_ASSET
  if (size > MOST_BYTES) return { findings: [problem(shownProgram, words.tooBig('the program', MOST_BYTES))] }
  const bytes = readFileSync(program)
  const kind = kindOf(bytes)
  if (kind === 'not-wasm') return { findings: [problem(shownProgram, words.notWasm)] }
  if (kind === 'wasi') return { findings: [problem(shownProgram, words.notWasix)] }
  if (kind === 'unread') findings.push({ level: 'warning', file: shownProgram, what: words.unchecked })
  const linked = mismatch(bytes)
  if (linked !== undefined) return { findings: [problem(shownProgram, linked)] }
  const libraries = unlinkedGl(bytes)
  if (libraries.length > 0) findings.push({ level: 'warning', file: shownProgram, what: words.unlinkedGl(libraries) })

  const built = app.built ?? await builtDir()
  // Fetched once and only for a program that needs what it holds.
  /** @type {string | undefined} */
  let held = app.runtime
  const runtime = async () => (held ??= await ensureRuntime({ say: (line) => { process.stderr.write(`${line}\n`) } }))
  const wantsX = x11.wanted(bytes, folder)
  const xFolder = async () => app.runtime === undefined ? ensureX11Runtime({ say: (line) => { process.stderr.write(`${line}\n`) } }) : join(app.runtime, 'x11')
  const forX = wantsX ? x11.runtime(await xFolder()) : undefined
  if (wantsX && forX === undefined) return { findings: [problem('orivon.json', words.noRuntime('the X server'))] }
  // A program the rewriting cannot read is served as it was built: its start says what is wrong with it. One that an X
  // server runs is a file of that family, so it is only made small.
  const small = kind === 'unread' ? bytes : strip(bytes)
  const shipped = kind === 'unread' || forX !== undefined ? small : await madeReady(small, built).catch(() => small)
  const served = /** @type {Record<string, Uint8Array>} */ ({ 'app.wasm': shipped })
  const files = /** @type {any[]} */ ([])
  const env = /** @type {Record<string, string>} */ ({})
  let later = 0
  const given = /** @type {{ path: string, content: Uint8Array }[]} */ ([])
  const serve = (/** @type {string} */ inApp, /** @type {Uint8Array} */ content) => {
    given.push({ path: inApp, content })
    later += content.length
  }
  // Any of them may be started: a site carries what one of its programs reads, not only what the first does.
  const modules = [bytes]
  const any = (/** @type {(module: Buffer) => boolean} */ asks) => modules.some(asks)
  const data = /** @type {[string, string][]} */ ([[folder, options.files], [installed, options.installed]].filter(([at]) => at !== undefined))
  for (const [at, shownFolder] of data) {
    if (!existsSync(at) || !statSync(at).isDirectory()) return { findings: [problem(shownFolder, words.filesMissing(shownFolder))] }
    const walked = walk(at)
    if (walked.over !== undefined) return { findings: [problem(shownFolder, walked.over === 'count' ? words.tooMany(MOST_FILES) : words.tooBig('the folder', MOST_BYTES))] }
    if (walked.left.length > 0) findings.push({ level: 'warning', file: shownFolder, what: words.leftOut(walked.left.length, /** @type {string} */ (walked.left[0])) })
    const name = basename(at)
    const already = new Set(given.map((file) => file.path))
    for (const file of walked.files) {
      if (already.has(`${APP}/${name}/${file}`)) continue
      const content = readFileSync(join(at, file))
      // A library the program opens as it runs is read like the program.
      const wrong = isModule(content) ? mismatch(content) : undefined
      if (wrong !== undefined) return { findings: [problem(`${shownFolder}/${file}`, wrong)] }
      if (isModule(content)) modules.push(content)
      serve(`${APP}/${name}/${file}`, content)
    }
    // libxkbcommon looks at the path it was built with: a folder that carries the keyboard data is named to it.
    if (walked.files.some((file) => file.startsWith('X11/xkb/'))) env.XKB_CONFIG_ROOT ??= `${APP}/${name}/X11/xkb`
  }
  const names = [...new Set(data.map(([at]) => basename(at)))]
  if (names.length > 0) env.XDG_DATA_DIRS = [...names.map((name) => `${APP}/${name}`), '/usr/local/share', '/usr/share'].join(':')
  let argv0 = basename(program, '.wasm')
  let args = options.args
  if (forX !== undefined) {
    // xsession is what the page starts; the program is a file it runs.
    const inApp = `${APP}/x11/program/${argv0}`
    for (const [path, content] of forX) serve(`${APP}/x11/${path}`, content)
    serve(inApp, shipped)
    served['app.wasm'] = /** @type {Uint8Array} */ (forX.find(([path]) => path === 'bin/xsession')?.[1])
    Object.assign(env, x11.environment)
    // A program's own widget defaults, which its build installs below share/, are read before the server's.
    if (names.length > 0) env.XFILESEARCHPATH = [...names.flatMap((name) => [`${APP}/${name}/X11/%T/%N%C%S`, `${APP}/${name}/X11/%T/%N%S`]), env.XFILESEARCHPATH].join(':')
    args = [inApp, ...args]
    argv0 = 'xsession'
  }
  const own = given.length
  let withFonts = false
  if (any(asksForFonts)) {
    const set = fonts(join(await runtime(), 'fonts'))
    if (set === undefined) findings.push({ level: 'warning', file: shownProgram, what: words.noRuntime('fonts') })
    else {
      for (const [name, content] of set) {
        const inApp = name === 'fonts.conf' ? `${APP}/fonts/${name}` : name.startsWith('cache/') ? `${APP}${CACHE_DIR}/${name.slice(6)}` : `${APP}${FONT_DIR}/${name}`
        serve(inApp, content)
      }
      env.FONTCONFIG_FILE = `${APP}/fonts/fonts.conf`
      withFonts = true
    }
  }
  const gtk = any(isGtk)
  if (gtk) {
    const data = gtkData(env.XDG_DATA_DIRS, join(await runtime(), 'gtk'))
    if (data === undefined) findings.push({ level: 'warning', file: shownProgram, what: words.noRuntime('GTK settings and icons') })
    else {
      for (const [name, content] of data.files) serve(`${APP}/gtk/${name}`, content)
      Object.assign(env, data.env)
    }
  }
  // A program with libxkbcommon and no keymap of its own only needs the folder to be there.
  const keymaps = any(makesKeymaps)
  if (!keymaps && any(asksForKeyboardFolder)) serve(`${APP}/${KEYBOARD[0]}`, Buffer.from(KEYBOARD[1]))
  // A folder of the project that carries the keyboard data is used as it is.
  const keys = keymaps && env.XKB_CONFIG_ROOT === undefined
  if (keys) {
    const set = keyboard(join(await runtime(), 'xkb'))
    if (set === undefined) findings.push({ level: 'warning', file: shownProgram, what: words.noRuntime('keyboard data') })
    else {
      for (const [name, content] of set) serve(`${APP}/xkb/${name}`, content)
      env.XKB_CONFIG_ROOT = `${APP}/xkb`
    }
  }
  // X programs are given libX11's data above.
  if (any(asksForCompose) && env.XLOCALEDIR === undefined) {
    const set = compose(join(await runtime(), 'locale'))
    if (set === undefined) findings.push({ level: 'warning', file: shownProgram, what: words.noRuntime('Compose tables') })
    else {
      for (const [name, content] of set) serve(`${APP}/locale/${name}`, content)
      env.XLOCALEDIR = `${APP}/locale`
    }
  }
  for (const name of ['display.js', 'gpu-worker.js', 'sound.js', 'worklet.js']) served[name] = readFileSync(join(built, 'lib', name))
  // The library that `openDisplay` loads, the program host with it.
  const library = app.library ?? await libraryFolder({ programs: any(startsPrograms) })
  for (const name of walk(library).files) served[name] = readFileSync(join(library, name))
  // The shader translator is 0.8 MB, for Vulkan programs alone.
  if (any(usesVulkan)) {
    const naga = join(await runtime(), 'naga.wasm')
    if (existsSync(naga)) served['naga.wasm'] = readFileSync(naga)
    else findings.push({ level: 'warning', file: shownProgram, what: words.noRuntime('the shader translator') })
  }
  // A program built on GLib calls some of its handlers with fewer arguments than they take, as Linux allows.
  if (any(usesGlib)) env.ORIVON_CALL_CASTS = '1'
  // With files of its own a site has "fs", and what a program saves below its home is kept from visit to visit.
  if (data.length > 0 || withFonts || gtk) env.HOME = APP
  const taken = Object.keys(options.env).filter((name) => name in env || PAGE_ENV.includes(name))
  if (taken.length > 0) findings.push({ level: 'warning', file: 'orivon.json', what: words.envTaken(taken) })
  Object.assign(env, options.env)
  const started = served['app.wasm'] ?? shipped
  const carry = carried(started, forX === undefined ? small : started, most)
  if (carry === undefined) return { findings: [problem(shownProgram, words.tooBig('the program, compressed too,', most))] }
  if (carry.only) delete served['app.wasm']
  else served['app.wasm'] = carry.bytes
  served['app.wasm.gz'] = carry.gzip
  const list = join(app.dir, AHEAD_FILE)
  const recorded = existsSync(list) ? aheadList(readFileSync(list, 'utf8'), new Set(given.map((file) => file.path))) : []
  const kept = options.alone.map(pattern)
  const below = folder === undefined ? '' : `${APP}/${basename(folder)}/`
  // A core font of the X server is fetched when a program opens it, never beside others in a pack.
  const laid = packed(given, { ahead: recorded, alone: (path) => path.startsWith(x11.CORE_FONTS) || below !== '' && path.startsWith(below) && kept.some((one) => one.test(path.slice(below.length))) })
  const assetsOf = (/** @type {string} */ path, /** @type {Uint8Array} */ content) => {
    const { entry, assets } = servedFile(path, content, app.address)
    for (const [name, part] of assets) served[name] = part
    return /** @type {any} */ (entry)
  }
  for (const file of laid.alone) files.push(assetsOf(file.path, file.content))
  const packs = /** @type {any[]} */ ([])
  const where = /** @type {Map<string, string>} */ (new Map())
  for (const [at, pack] of laid.packs.entries()) {
    const path = `${APP}/.packs/${at}`
    const { mtime: _, executable: __, ...entry } = assetsOf(path, pack.content)
    packs.push(entry)
    for (const { file, offset } of pack.members) {
      files.push(inPack(file.path, file.content, path, offset))
      where.set(file.path, path)
    }
  }
  files.sort((a, b) => a.path < b.path ? -1 : 1)
  // A start opens few of a pack's files: the pack is named once.
  const ahead = [...new Set(recorded.map((entry) => where.get(entry.replace(/#\d+$/, '')) ?? entry))]
  // A program starts itself again by argv[0] (a "New Window", GLib's test subprocesses): in a site with a file system it
  // has a path among its files, the page adding the one already served rather than a second copy.
  const itself = needsFiles(ready) && forX === undefined && !carry.only ? { itself: carry.bytes.length } : {}
  if (itself.itself !== undefined) argv0 = `${APP}/.bin/${argv0}`
  served['app.json'] = Buffer.from(JSON.stringify({ program: `${app.address}app.wasm`, gzip: `${app.address}app.wasm.gz`, sha256: sha256(carry.bytes), ...(carry.only ? { gzipOnly: true } : {}), argv0, args, env, cwd: APP, files, ...itself, ...(packs.length === 0 ? {} : { packs }), ...(ahead.length === 0 ? {} : { ahead }) }))
  const site = measure(served, app.address, app.limits)
  if (site.over.length > 0) return { findings: [...findings, problem(options.files ?? shownProgram, words.overLimits(site.over))] }
  findings.push({ level: 'hint', file: shownProgram, what: words.served(basename(program), shipped.length, own, withFonts) })
  findings.push({ level: 'hint', file: shownProgram, what: words.siteSize(site, packs.length, packs.length === 0 ? 0 : laid.packs.reduce((total, pack) => total + pack.members.length, 0)) })
  if (files.length > 0) findings.push({ level: 'hint', file: shownProgram, what: words.later(files.length, later, ahead.length) })
  if (!needsFiles(ready)) findings.push({ level: 'hint', file: 'orivon.json', what: words.plainServer })
  return { files: served, findings }
}

/** Whether the program is given anything to read. */
function needsFiles (/** @type {ReturnType<typeof prepare>} */ ready) {
  if (ready.options === undefined) return false
  if (ready.folder !== undefined || ready.installed !== undefined) return true
  if (ready.program === undefined || !existsSync(ready.program) || !statSync(ready.program).isFile()) return false
  const bytes = readFileSync(ready.program)
  return asksForFonts(bytes) || makesKeymaps(bytes) || asksForKeyboardFolder(bytes) || asksForCompose(bytes) || isGtk(bytes) || x11.needsX(bytes)
}

/** @type {{ api: 1, setup: (app: any) => object }} */
const plugin = {
  api: 1,
  setup (app) {
    const ready = prepare(app)
    // The files and fonts are read as the program's files, which a site declares as "fs": a program given neither asks for
    // nothing. The microphone is asked for only where the program records or the block says so.
    const said = ready.options?.microphone === true
    const heard = !said && ready.program !== undefined && existsSync(ready.program) && statSync(ready.program).isFile() && records(readFileSync(ready.program))
    const capabilities = { ...(needsFiles(ready) ? { fs: {} } : {}), ...(said || heard ? { media: { microphone: true } } : {}) }
    return {
      manifest: { crossOriginIsolated: true, ...(Object.keys(capabilities).length > 0 ? { capabilities } : {}) },
      findings: heard ? [...ready.findings, { level: 'hint', file: 'orivon.json', what: words.microphone }] : ready.findings,
      build: async () => (ready.findings.length > 0 ? { findings: [] } : await build(app, ready))
    }
  }
}

export default plugin

/** The folder that holds the program's own index.html and its script, for a project with no page of its own. */
export async function pagesDir () {
  return await pageFolder()
}
