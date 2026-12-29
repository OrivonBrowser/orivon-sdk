// @ts-check
// Fetches the compiler, the C library and the project's libraries, runs the project's own build with them, and lays the
// program and what it reads while running into program/.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, delimiter, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { kindFor, proOf, setsOf, systemOf } from './detect.js'
import { LinuxError } from './errors.js'
import { ensureKit } from './kit.js'
import { addLibs, pkgEnv } from './libs.js'
import { locked } from './lock.js'
import { choose, programs } from './product.js'
import { need, run } from './run.js'
import { SETS } from './sets.js'

/** @typedef {(line: string) => void} Say */
/** @typedef {'meson' | 'cmake' | 'qmake' | 'configure' | 'make'} System */
/** @typedef {{ dir: string, system: System, libs: string[], kind: 'fork' | 'eh', name: string, program: string | undefined, configure: string[], say: Say }} Project */

const HERE = fileURLToPath(new URL('./', import.meta.url))
/** Where an installed program finds what it was installed with: the site's own files. */
const PREFIX = '/orivon/app'
/** What a static Qt needs last on every link line: the list cmake/qt.cmake gives. */
const QT_LAST = '-lfontconfig -lexpat -lfreetype -lpng16 -lz -lEGL -lGLESv2 -lwayland-client -lffi'
/** A Makefile that names the compiler for the web or the libraries' pkg-config cross-compiles by itself. */
const OWN_CROSS = /orivon-cc|orivon-c\+\+|orivon-pkg-config|linux pkg-config/

const read = (/** @type {string} */ path) => (existsSync(path) ? readFileSync(path, 'utf8') : '')

/**
 * @param {string} dir @param {{ libs?: readonly string[], kind?: string, program?: string, configure?: readonly string[], env?: NodeJS.ProcessEnv, say: Say }} options
 * @returns {Project}
 */
export function readProject (dir, { libs, kind, program, configure = [], env = process.env, say }) {
  const system = systemOf(dir)
  if (system === undefined) throw new LinuxError(`${dir} has no meson.build, CMakeLists.txt, configure, .pro file or Makefile that compiles C or C++ to build with`)
  const sets = libs === undefined || libs.length === 0 ? setsOf(dir) : [...libs]
  const unknown = sets.find((name) => !Object.hasOwn(SETS, name))
  if (unknown !== undefined) throw new LinuxError(`there is no set "${unknown}": ${Object.keys(SETS).join(', ')}`)
  const chosen = kind ?? env.ORIVON_BUILD ?? kindFor(sets)
  if (chosen !== 'fork' && chosen !== 'eh') throw new LinuxError(`there is no build "${chosen}": fork or eh`)
  let name = basename(dir)
  try { name = JSON.parse(read(join(dir, 'package.json')) || '{}').name ?? name } catch { /* the folder's name */ }
  return { dir, system, libs: sets, kind: chosen, name: String(name).toLowerCase().replace(/[^a-z0-9-]+/g, '-'), program, configure: [...configure], say }
}

/** The environment in which the project's own build finds the compiler and the libraries. */
async function buildEnv (/** @type {Project} */ project, /** @type {NodeJS.ProcessEnv} */ base) {
  const { say, libs, kind, dir } = project
  const tools = { meson: ['meson', 'ninja'], cmake: ['cmake'], configure: ['make'], qmake: ['make'], make: ['make'] }
  need(['pkg-config', ...tools[project.system]], base)
  const kit = await ensureKit({ say, env: base })
  await addLibs(libs, { kind, say, env: base, dir })
  const shown = pkgEnv(kind, kit, base, dir)
  // sdl2-config and its like: scripts that answer for the added libraries.
  const path = [join(kit, 'bin'), join(dir, 'node_modules/.bin'), join(shown.ORIVON_PREFIX, 'bin'), base.PATH ?? ''].join(delimiter)
  // Every library here is static: a program links what a .pc file calls private too, which --static alone lists.
  return /** @type {NodeJS.ProcessEnv} */ ({ ...base, ...shown, ORIVON_KIT: kit, ORIVON_BUILD: kind, PKG_CONFIG: 'orivon-pkg-config --static', PATH: path })
}

/** GLib's tools run while building are this computer's: a second cross file names them to meson. */
function hostTools (/** @type {string} */ dir, /** @type {NodeJS.ProcessEnv} */ env) {
  const found = ['glib-mkenums', 'glib-genmarshal', 'glib-compile-resources', 'glib-compile-schemas', 'gdbus-codegen', 'wayland-scanner', 'msgfmt']
    .flatMap((tool) => {
      const at = (env.PATH ?? '').split(delimiter).map((each) => join(each, tool)).find((each) => /^\/(usr|opt)\//.test(each) && existsSync(each))
      return at === undefined ? [] : [`${tool} = '${at}'`]
    })
  const file = join(dir, 'build/orivon-tools.ini')
  mkdirSync(join(dir, 'build'), { recursive: true })
  writeFileSync(file, `[binaries]\n${found.join('\n')}\n`)
  return ['--cross-file', file]
}

/** The tools configure.ac's macros come with: without them autogen writes a configure that does not run. */
const autotoolsOf = (/** @type {string} */ text) => /** @type {[string, RegExp][]} */ ([['intltoolize', /(AC|IT)_PROG_INTLTOOL/], ['libtoolize', /(LT_INIT|AC_PROG_LIBTOOL)/], ['autopoint', /AM_GNU_GETTEXT/], ['gtkdocize', /GTK_DOC_CHECK/]])
  .flatMap(([tool, macro]) => (macro.test(text) ? [tool] : []))
const unexpanded = (/** @type {string} */ path) => read(path).match(/^\s*((AC|AM|IT|LT|PKG|GLIB|GTK)_[A-Z0-9_]+)\(/m)?.[1]

/**
 * Configures and compiles. Answers the folder that holds the products and, but for a Makefile, how to install them.
 * @param {Project} project @param {NodeJS.ProcessEnv} env
 * @returns {Promise<{ out: string, own?: boolean, install?: () => Promise<unknown> }>}
 */
async function compile (project, env) {
  const { dir, system, configure, say } = project
  const out = join(dir, 'build/orivon')
  const stage = join(dir, 'build/orivon-stage')
  // What was configured with another compiler, other libraries or other arguments is configured again.
  const stamp = JSON.stringify([env.ORIVON_KIT, env.ORIVON_PREFIX, env.PKG_CONFIG, configure, project.libs, ['qt', 'sdl'].map((name) => read(join(HERE, `cmake/${name}.cmake`)))])
  if (system !== 'make') {
    if (existsSync(out) && read(join(out, '.orivon-configured')) !== stamp) rmSync(out, { recursive: true, force: true })
    mkdirSync(out, { recursive: true })
    writeFileSync(join(out, '.orivon-configured'), stamp)
  }
  if (system === 'meson') {
    if (!existsSync(join(out, 'build.ninja'))) {
      await run('meson', ['setup', out, dir, '--cross-file', join(String(env.ORIVON_KIT), 'share/orivon.meson'), ...hostTools(dir, env), `--prefix=${PREFIX}`, '--buildtype=release', '-Ddefault_library=static',
        // Every library here is static, and what its .pc file calls private is linked only when meson asks with --static.
        '-Dprefer_static=true', ...configure], { cwd: dir, env, say, log: () => read(join(out, 'meson-logs/meson-log.txt')) })
    }
    await run('ninja', ['-C', out], { env, say })
    return { out, install: () => run('meson', ['install', '-C', out, '--no-rebuild', '--destdir', stage], { env, say }) }
  }
  if (system === 'cmake') {
    const qt = project.libs.includes('qt6')
    const more = qt ? [`-DQT_HOST_PATH=${join(String(env.ORIVON_PREFIX), 'host/linux-x64')}`, `-DCMAKE_PROJECT_INCLUDE=${join(HERE, 'cmake/qt-wayland.cmake')}`] : []
    const sdl = project.libs.some((name) => name.startsWith('sdl'))
    const toolchain = qt ? join(HERE, 'cmake/qt.cmake') : sdl ? join(HERE, 'cmake/sdl.cmake') : join(String(env.ORIVON_KIT), 'share/orivon.cmake')
    await run('cmake', ['-S', dir, '-B', out, `-DCMAKE_TOOLCHAIN_FILE=${toolchain}`, '-DCMAKE_BUILD_TYPE=Release', '-DPKG_CONFIG_ARGN=--static', '-DCMAKE_SKIP_RPATH=ON', `-DCMAKE_INSTALL_PREFIX=${PREFIX}`, ...more, ...configure], { env, say })
    await run('cmake', ['--build', out, '--parallel', '2'], { env, say })
    return { out, install: () => run('cmake', ['--install', out], { env: { ...env, DESTDIR: stage }, say }) }
  }
  if (system === 'configure') {
    if (!existsSync(join(dir, 'configure')) || unexpanded(join(dir, 'configure'))) {
      need(['autoreconf', ...autotoolsOf(read(join(dir, 'configure.ac')))], env)
      // NOCONFIGURE is what such a script reads so as not to configure for this computer.
      const [command, args] = existsSync(join(dir, 'autogen.sh')) ? ['sh', ['autogen.sh']] : ['autoreconf', ['-fi']]
      await run(/** @type {string} */ (command), /** @type {string[]} */ (args), { cwd: dir, env: { ...env, NOCONFIGURE: '1' }, say })
      const macro = unexpanded(join(dir, 'configure'))
      if (macro !== undefined) throw new LinuxError(`configure.ac uses a macro that is not installed (${macro}): install the package that brings it, then build again`)
    }
    mkdirSync(out, { recursive: true })
    if (!existsSync(join(out, 'Makefile'))) await run('orivon-configure', ['../../configure', `--prefix=${PREFIX}`, ...configure], { cwd: out, env, say, log: () => read(join(out, 'config.log')) })
    await run('make', ['-j2'], { cwd: out, env, say })
    return { out, install: () => run('make', [`DESTDIR=${stage}`, 'install'], { cwd: out, env, say }) }
  }
  if (system === 'qmake') {
    const pros = proOf(dir)
    const pro = pros.length === 1 ? pros[0] : pros.find((file) => file.toLowerCase() === `${project.name}.pro`)
    if (pro === undefined) throw new LinuxError(`${dir} has ${pros.length} .pro files: name one after the project (${project.name}.pro)`)
    mkdirSync(out, { recursive: true })
    if (!existsSync(join(out, 'Makefile'))) {
      // What Qt's plugins need in turn: D-Bus, and OpenSSL for TLS, which qmake learns only where the plugin has a .prl.
      const last = [QT_LAST, ...[['libdbus-1.a', '-ldbus-1'], ['libssl.a', '-lssl -lcrypto']].filter(([file]) => existsSync(join(String(env.ORIVON_PREFIX), 'lib', String(file)))).map(([, flags]) => flags)].join(' ')
      // -after: what a static Qt needs comes last on the link line, after what the project names.
      await run(join(String(env.ORIVON_PREFIX), 'bin/qmake'), [join(dir, pro), 'CONFIG+=release', ...configure, '-after', `QMAKE_LIBS+=${last}`], { cwd: out, env, say })
    }
    await run('make', ['-j2'], { cwd: out, env, say })
    return { out }
  }
  if (OWN_CROSS.test(['GNUmakefile', 'makefile', 'Makefile'].map((name) => read(join(dir, name))).join('\n'))) {
    // Such a Makefile keeps paths of the libraries it was run with: with others, it starts again.
    const mark = join(dir, 'build/.orivon-configured')
    if (existsSync(mark) && read(mark) !== stamp) await run('make', ['clean'], { cwd: dir, env, say })
    mkdirSync(join(dir, 'build'), { recursive: true })
    writeFileSync(mark, stamp)
    await run('make', ['-j2', ...configure], { cwd: dir, env, say })
    return { out: join(dir, 'program'), own: true }
  }
  // A Makefile often says `pkg-config` where a build system takes $(PKG_CONFIG): that name answers for the kit's libraries too.
  const shim = mkdtempSync(join(tmpdir(), 'pkg-config-'))
  try {
    writeFileSync(join(shim, 'pkg-config'), `#!/bin/sh\nPATH='${(env.PATH ?? '').replaceAll("'", "'\\''")}' exec orivon-pkg-config --static "$@"\n`, { mode: 0o755 })
    await run('make', ['-j2', 'CC=orivon-cc', 'CXX=orivon-c++', 'AR=orivon-ar', 'RANLIB=orivon-ranlib', 'PKG_CONFIG=orivon-pkg-config --static', ...configure], { cwd: dir, env: { ...env, PATH: [shim, env.PATH ?? ''].join(delimiter) }, say })
  } finally {
    rmSync(shim, { recursive: true, force: true })
  }
  return { out: dir }
}

/** What `install` put below the prefix's share/ is what the program reads while running: program/share. */
async function data (/** @type {Project} */ project, /** @type {() => Promise<unknown>} */ install, /** @type {NodeJS.ProcessEnv} */ env) {
  const stage = join(project.dir, 'build/orivon-stage')
  rmSync(stage, { recursive: true, force: true })
  await install()
  const from = join(stage, PREFIX, 'share')
  const to = join(project.dir, 'program/share')
  rmSync(to, { recursive: true, force: true })
  if (!existsSync(from)) return false
  // Read by a desktop's menus and software centre, never by the program.
  const unread = /\/(applications|metainfo|appdata|man|doc|bash-completion|dbus-1)(\/|$)/
  cpSync(from, to, { recursive: true, dereference: true, filter: (path) => !unread.test(path.slice(from.length)) })
  const schemas = join(to, 'glib-2.0/schemas')
  if (existsSync(schemas) && readdirSync(schemas).some((file) => file.endsWith('.gschema.xml'))) {
    need(['glib-compile-schemas'], env)
    await run('glib-compile-schemas', [schemas], { env, say: project.say })
  }
  return existsSync(to) && readdirSync(to).length > 0
}

/**
 * @param {string} dir
 * @param {{ libs?: readonly string[], kind?: string, program?: string, configure?: readonly string[], env?: NodeJS.ProcessEnv, say: Say }} options
 * @returns {Promise<{ program: string, files?: string }>} paths from `dir`
 */
export async function buildProgram (dir, options) {
  const at = resolve(dir)
  if (!existsSync(at)) throw new LinuxError(`there is no folder ${at}`)
  const project = readProject(at, options)
  return await locked(join(at, 'build/.orivon-building'), async () => {
    const started = Date.now()
    project.say(`linux: ${project.name}: ${project.system}, ${project.kind} build, libraries ${project.libs.join(', ')}`)
    const env = await buildEnv(project, options.env ?? process.env)
    const since = Date.now() - 2000
    const { out, own, install } = await compile(project, env)
    let found = programs(out, project.system === 'make' ? since : 0)
    // A Makefile with nothing to do leaves the program of the run before: that is the one.
    if (found.length === 0 && project.system === 'make') found = programs(out, 0)
    let chosen = choose(found, project.program, project.name)
    // A project may put its program outside the build folder: the path then names it.
    if (chosen === undefined && project.program !== undefined && existsSync(resolve(at, project.program))) chosen = resolve(at, project.program)
    if (chosen === undefined) throw new LinuxError(found.length === 0 ? `the build made no program in ${out}: where the project puts it elsewhere, name the file ("linux.build.program" in orivon.json)` : `the build made ${found.length} programs: name one ("linux.build.program" in orivon.json): ${found.join(', ')}`)
    const name = basename(chosen).replace(/\.wasm$/, '')
    const program = `program/${name}.wasm`
    mkdirSync(join(at, 'program'), { recursive: true })
    if (resolve(out, chosen) !== join(at, program)) cpSync(resolve(out, chosen), join(at, program))
    const withData = install === undefined || own === true ? false : await data(project, install, env)
    project.say(`linux: ${program} is built (${Math.round((Date.now() - started) / 1000)} s)`)
    return withData ? { program, files: 'program/share' } : { program }
  })
}

/** `make linux`: the same source for this computer. */
export async function forThisComputer (/** @type {string} */ dir, { say = /** @type {Say} */ ((line) => { process.stdout.write(`${line}\n`) }), env = process.env } = {}) {
  if (!['GNUmakefile', 'makefile', 'Makefile'].some((name) => existsSync(join(dir, name)))) throw new LinuxError('this builds a project that has a `make linux`: build yours as its own documents say')
  need(['make'], env)
  await run('make', ['linux'], { cwd: dir, env, say })
}
