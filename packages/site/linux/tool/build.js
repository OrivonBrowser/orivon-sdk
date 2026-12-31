// @ts-check
// Fetches the compiler, the C library and the project's libraries, runs the project's own build with them, and lays the
// program and what it reads while running into program/.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, delimiter, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { autogen } from './autogen.js'
import { configureAndMake } from './configure.js'
import { kindFor, proOf, setsOf, systemOf } from './detect.js'
import { LinuxError } from './errors.js'
import { compilerEnv, ensureKit } from './kit.js'
import { addLibs, pkgEnv, setsMark } from './libs.js'
import { locked } from './lock.js'
import { choose, CMAKE_QUERY, cmakeAhead, cmakeElsewhere, mesonAhead, natives, programs } from './product.js'
import { resourceFlags } from './resources.js'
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
  const lacking = sets.filter((name) => !(/** @type {string[]} */ (SETS[/** @type {keyof typeof SETS} */ (name)].kinds)).includes(chosen))
  // Silently skipped, a set of the other build shows as a header the compiler cannot find. One the developer asked for,
  // or a build kind they chose, is said at once; one only detected is left out with a line.
  if (lacking.length > 0) {
    const words = `the set "${lacking.join('", "')}" is not made for the ${chosen} build (GTK, SDL and X11 need fork, Qt needs eh)`
    if (libs !== undefined || kind !== undefined || env.ORIVON_BUILD !== undefined) throw new LinuxError(`${words}: change "linux.build.kind" or ORIVON_BUILD, or leave the set out`)
    say(`linux: ${words}: it is left out`)
  }
  let name = basename(dir)
  try { name = JSON.parse(read(join(dir, 'package.json')) || '{}').name ?? name } catch { /* the folder's name */ }
  return { dir, system, libs: sets.filter((name) => !lacking.includes(name)), kind: chosen, name: String(name).toLowerCase().replace(/[^a-z0-9-]+/g, '-'), program, configure: [...configure], say }
}

/**
 * A project's Makefile may strip what it built by name, and this computer's strip refuses WebAssembly. The site is stripped
 * anyway, so such a file is left alone; anything else goes on to the computer's strip.
 */
export const STRIP = `#!/bin/sh
out=
previous=
for arg in "$@"; do
  [ "$previous" = -o ] && out=$arg
  previous=$arg
done
for file in "$@"; do
  if [ "$file" != "$out" ] && [ -f "$file" ] && [ "$(head -c 4 "$file" | od -An -tx1 | tr -d ' ')" = 0061736d ]; then
    # \`-o\` names where the stripped file is to be: the next line of a Makefile looks for it there.
    [ -z "$out" ] || cp "$file" "$out"
    exit
  fi
done
PATH=$(echo "$PATH" | tr ':' '\\n' | grep -v '/build/orivon-bin$' | tr '\\n' ':') exec strip "$@"
`

/**
 * Where a build looks for programs: the compiler, the project's own, the libraries' scripts (sdl2-config and its like) and
 * the tools of this computer that a set brings, as Qt's lrelease, which a project may call by name.
 */
export function buildPath (/** @type {string} */ kit, /** @type {string} */ prefix, /** @type {string} */ dir, /** @type {string | undefined} */ path) {
  return [join(kit, 'bin'), join(dir, 'node_modules/.bin'), join(prefix, 'bin'), join(prefix, 'host/linux-x64/bin'), path ?? ''].join(delimiter)
}

/** The environment in which the project's own build finds the compiler and the libraries. */
async function buildEnv (/** @type {Project} */ project, /** @type {NodeJS.ProcessEnv} */ base) {
  const { say, libs, kind, dir } = project
  const tools = { meson: ['meson', 'ninja'], cmake: ['cmake'], configure: ['make'], qmake: ['make'], make: ['make'] }
  need(['pkg-config', ...tools[project.system]], base)
  const kit = await ensureKit({ say, env: base })
  await addLibs(libs, { kind, say, env: base, dir })
  const shown = pkgEnv(kind, kit, base, dir)
  const own = join(dir, 'build/orivon-bin')
  mkdirSync(own, { recursive: true })
  writeFileSync(join(own, 'strip'), STRIP, { mode: 0o755 })
  const path = `${own}${delimiter}${buildPath(kit, shown.ORIVON_PREFIX, dir, base.PATH)}`
  // A Makefile's own LDFLAGS may be a default that one of the environment would take the place of; meson reads its cross file.
  const flags = ['configure', 'cmake'].includes(project.system) && base.LDFLAGS === undefined ? resourceFlags(dir) : []
  // Every library here is static: a program links what a .pc file calls private too, which --static alone lists.
  return /** @type {NodeJS.ProcessEnv} */ ({ ...base, ...(flags.length === 0 ? {} : { LDFLAGS: flags.join(' ') }), ...compilerEnv(kit, base), ...shown, ORIVON_KIT: kit, ORIVON_BUILD: kind, PKG_CONFIG: 'orivon-pkg-config --static', PATH: path })
}

/**
 * Meson reads a compiler's version from the first number it prints, and the kit's prints its driver's before clang's: a
 * project that asks for C17 or C++20 was told that this compiler has neither. It also writes the C++ library a .pc file
 * names as a path in the sysroot it was shown, and in the fork build a program with C++ in it is linked with another one's.
 */
const compiler = (/** @type {string} */ name) => `#!/bin/sh
if [ "$*" = --version ]; then ${name} --version | sed '1,/clang version/{/clang version/!d;}'; exit; fi
for arg do
  shift
  case $arg in */sysroots/*/libc++.a) arg=-lc++ ;; */sysroots/*/libc++abi.a) arg=-lc++abi ;; esac
  set -- "$@" "$arg"
done
exec ${name} "$@"
`

/** A second cross file for meson: the compiler as it reads it, and GLib's tools, which run while building and are this computer's. */
export function mesonTools (/** @type {string} */ dir, /** @type {NodeJS.ProcessEnv} */ env) {
  const found = ['glib-mkenums', 'glib-genmarshal', 'glib-compile-resources', 'glib-compile-schemas', 'gdbus-codegen', 'wayland-scanner', 'msgfmt']
    .flatMap((tool) => {
      const at = (env.PATH ?? '').split(delimiter).map((each) => join(each, tool)).find((each) => /^\/(usr|opt)\//.test(each) && existsSync(each))
      return at === undefined ? [] : [`${tool} = '${at}'`]
    })
  const file = join(dir, 'build/orivon-tools.ini')
  mkdirSync(join(dir, 'build/orivon-tools'), { recursive: true })
  for (const [key, name] of [['c', 'orivon-cc'], ['cpp', 'orivon-c++']]) {
    const at = join(dir, 'build/orivon-tools', String(name))
    writeFileSync(at, compiler(String(name)), { mode: 0o755 })
    found.push(`${key} = '${at}'`)
  }
  const flags = resourceFlags(dir).map((flag) => `'${flag}'`).join(', ')
  writeFileSync(file, `[binaries]\n${found.join('\n')}\n${flags === '' ? '' : `[built-in options]\nc_link_args = [${flags}]\ncpp_link_args = [${flags}]\n`}`)
  return ['--cross-file', file]
}

/** The tools configure.ac's macros come with: without them autogen writes a configure that does not run. */
const autotoolsOf = (/** @type {string} */ text) => /** @type {[string, RegExp][]} */ ([['intltoolize', /(AC|IT)_PROG_INTLTOOL/], ['libtoolize', /(LT_INIT|AC_PROG_LIBTOOL)/], ['autopoint', /AM_GNU_GETTEXT/], ['gtkdocize', /GTK_DOC_CHECK/]])
  .flatMap(([tool, macro]) => (macro.test(text) ? [tool] : []))
const unexpanded = (/** @type {string} */ path) => read(path).match(/^\s*((AC|AM|IT|LT|PKG|GLIB|GTK)_[A-Z0-9_]+)\(/m)?.[1]

/**
 * No precompiled headers: the kit's compiler compiles some files a second time with a flag the header was not made with, and clang then
 * refuses the header. A source that stands on its own is built the same without them.
 */
export const NO_PCH = { meson: '-Db_pch=false', cmake: '-DCMAKE_DISABLE_PRECOMPILE_HEADERS=ON', qmake: 'CONFIG-=precompile_header' }

/**
 * `make -B` makes the Makefile itself again too, by a `.DEFAULT` rule where a project has one for the systems it builds on
 * (`make linux`), and stops there: an empty rule of its own leaves the file alone.
 * @param {string} dir
 */
export function remade (dir) {
  const file = ['GNUmakefile', 'makefile', 'Makefile'].find((name) => existsSync(join(dir, name)))
  return file !== undefined && /^\.DEFAULT\s*:/m.test(read(join(dir, file))) ? [`--eval=${file}: ;`] : []
}

/** Stops before the compiler runs where the build makes several programs and nothing says which one is meant. */
export function oneIsMeant (/** @type {Pick<Project, 'program' | 'name'>} */ project, /** @type {string} */ out, /** @type {string[]} */ ahead) {
  if (project.program === undefined && ahead.length > 1 && choose(ahead, undefined, project.name) === undefined) throw new LinuxError(noChoice(out, ahead, undefined))
}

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
  const stamp = JSON.stringify([NO_PCH, env.ORIVON_KIT, env.ORIVON_PREFIX, env.PKG_CONFIG, configure, project.libs, setsMark(String(env.ORIVON_PREFIX), project.libs), ['qt', 'sdl', 'static'].map((name) => read(join(HERE, `cmake/${name}.cmake`)))])
  if (system !== 'make') {
    if (existsSync(out) && read(join(out, '.orivon-configured')) !== stamp) for (const old of [out, `${out}-src`]) rmSync(old, { recursive: true, force: true })
    mkdirSync(out, { recursive: true })
    writeFileSync(join(out, '.orivon-configured'), stamp)
  }
  if (system === 'meson') {
    if (!existsSync(join(out, 'build.ninja'))) {
      await run('meson', ['setup', out, dir, '--cross-file', join(String(env.ORIVON_KIT), 'share/orivon.meson'), ...mesonTools(dir, env), `--prefix=${PREFIX}`, '--buildtype=release', '-Ddefault_library=static',
        // Every library here is static, and what its .pc file calls private is linked only when meson asks with --static.
        '-Dprefer_static=true', NO_PCH.meson, ...configure], { cwd: dir, env, say, log: () => read(join(out, 'meson-logs/meson-log.txt')) })
    }
    oneIsMeant(project, out, mesonAhead(out, execFileSync('meson', ['introspect', '--targets', out], { env, encoding: 'utf8', maxBuffer: 1 << 28 })))
    await run('ninja', ['-C', out], { env, say })
    return { out, install: () => run('meson', ['install', '-C', out, '--no-rebuild', '--destdir', stage], { env, say }) }
  }
  if (system === 'cmake') {
    const qt = project.libs.includes('qt6')
    // CMake takes one file here until 3.29: Qt's includes the other.
    const more = [`-DCMAKE_PROJECT_INCLUDE=${join(HERE, qt ? 'cmake/qt-wayland.cmake' : 'cmake/static.cmake')}`]
    if (qt) more.push(`-DQT_HOST_PATH=${join(String(env.ORIVON_PREFIX), 'host/linux-x64')}`)
    const sdl = project.libs.some((name) => name.startsWith('sdl'))
    const toolchain = qt ? join(HERE, 'cmake/qt.cmake') : sdl ? join(HERE, 'cmake/sdl.cmake') : join(String(env.ORIVON_KIT), 'share/orivon.cmake')
    // CMake's FindVulkan carries no link flags, and SDL opens Vulkan by its soname: the driver linked in answers that only with these.
    if (sdl && project.libs.includes('vulkan')) more.push('-DORIVON_VULKAN=ON')
    mkdirSync(join(out, dirname(CMAKE_QUERY)), { recursive: true })
    writeFileSync(join(out, CMAKE_QUERY), '')
    await run('cmake', ['-S', dir, '-B', out, `-DCMAKE_TOOLCHAIN_FILE=${toolchain}`, '-DCMAKE_BUILD_TYPE=Release', '-DBUILD_SHARED_LIBS=OFF', '-DPKG_CONFIG_ARGN=--static', '-DCMAKE_SKIP_RPATH=ON', NO_PCH.cmake, `-DCMAKE_INSTALL_PREFIX=${PREFIX}`, ...more, ...configure], { env, say })
    oneIsMeant(project, out, cmakeAhead(out))
    await run('cmake', ['--build', out, '--parallel', '2'], { env, say })
    return { out, install: () => run('cmake', ['--install', out], { env: { ...env, DESTDIR: stage }, say }) }
  }
  if (system === 'configure') {
    if (!existsSync(join(dir, 'configure')) || unexpanded(join(dir, 'configure'))) {
      need(['autoreconf', ...autotoolsOf(read(join(dir, 'configure.ac')))], env)
      await autogen(dir, { env, say })
      const macro = unexpanded(join(dir, 'configure'))
      if (macro !== undefined) throw new LinuxError(`configure.ac uses a macro that is not installed (${macro}): install the package that brings it, then build again`)
    }
    const built = await configureAndMake(dir, { args: [`--prefix=${PREFIX}`, ...configure], out, env, say, log: (from) => read(join(from, 'config.log')) })
    return { out: built, install: () => run('make', [`DESTDIR=${stage}`, 'install'], { cwd: built, env, say }) }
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
      // Shared Qt loads the portal's platform theme when the session names it; a static one links it in, as cmake/qt-wayland.cmake does.
      const theme = existsSync(join(String(env.ORIVON_PREFIX), 'plugins/platformthemes/libqxdgdesktopportal.a')) ? ['QTPLUGIN.platformthemes+=qxdgdesktopportal'] : []
      await run(join(String(env.ORIVON_PREFIX), 'bin/qmake'), [join(dir, pro), 'CONFIG+=release', NO_PCH.qmake, ...theme, ...configure, '-after', `QMAKE_LIBS+=${last}`], { cwd: out, env, say })
    }
    await run('make', ['-j2'], { cwd: out, env, say })
    return { out }
  }
  const mark = join(dir, 'build/.orivon-configured')
  const marked = () => { mkdirSync(join(dir, 'build'), { recursive: true }); writeFileSync(mark, stamp) }
  if (OWN_CROSS.test(['GNUmakefile', 'makefile', 'Makefile'].map((name) => read(join(dir, name))).join('\n'))) {
    // Such a Makefile keeps paths of the libraries it was run with: with others, it starts again.
    if (existsSync(mark) && read(mark) !== stamp) await run('make', ['clean'], { cwd: dir, env, say })
    marked()
    await run('make', ['-j2', ...configure], { cwd: dir, env, say })
    return { out: join(dir, 'program'), own: true }
  }
  // A Makefile often says `pkg-config` where a build system takes $(PKG_CONFIG): that name answers for the kit's libraries too.
  // Make does not see a library that changed: with another stamp than the last build's, everything is made again.
  const again = read(mark) === stamp ? [] : ['-B', ...remade(dir)]
  const shim = mkdtempSync(join(tmpdir(), 'pkg-config-'))
  try {
    writeFileSync(join(shim, 'pkg-config'), `#!/bin/sh\nPATH='${(env.PATH ?? '').replaceAll("'", "'\\''")}' exec orivon-pkg-config --static "$@"\n`, { mode: 0o755 })
    await run('make', ['-j2', 'CC=orivon-cc', 'CXX=orivon-c++', 'AR=orivon-ar', 'RANLIB=orivon-ranlib', 'PKG_CONFIG=orivon-pkg-config --static', ...again, ...configure], { cwd: dir, env: { ...env, PATH: [shim, env.PATH ?? ''].join(delimiter) }, say })
    marked()
  } finally {
    rmSync(shim, { recursive: true, force: true })
  }
  return { out: dir }
}

/**
 * What the install staged below a share/ into `to`: the program's own prefix, and the libraries' prefix, where a project
 * puts what it asks pkg-config the folder of (Xt programs their app-defaults).
 */
export function collectShare (/** @type {string} */ stage, /** @type {string | undefined} */ libraries, /** @type {string} */ to) {
  rmSync(to, { recursive: true, force: true })
  // Read by a desktop's menus and software centre, never by the program.
  const unread = /\/(applications|metainfo|appdata|man|doc|bash-completion|dbus-1)(\/|$)/
  for (const from of [join(stage, PREFIX, 'share'), ...(libraries === undefined ? [] : [join(stage, libraries, 'share')])]) {
    if (existsSync(from)) cpSync(from, to, { recursive: true, dereference: true, filter: (path) => !unread.test(path.slice(from.length)) })
  }
}

/** What `install` put below a share/ is what the program reads while running: program/share. */
async function data (/** @type {Project} */ project, /** @type {() => Promise<unknown>} */ install, /** @type {NodeJS.ProcessEnv} */ env) {
  const stage = join(project.dir, 'build/orivon-stage')
  rmSync(stage, { recursive: true, force: true })
  await install()
  const to = join(project.dir, 'program/share')
  collectShare(stage, env.ORIVON_PREFIX, to)
  if (!existsSync(to)) return false
  const schemas = join(to, 'glib-2.0/schemas')
  if (existsSync(schemas) && readdirSync(schemas).some((file) => file.endsWith('.gschema.xml'))) {
    need(['glib-compile-schemas'], env)
    await run('glib-compile-schemas', [schemas], { env, say: project.say })
  }
  return readdirSync(to).length > 0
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
    if (project.system === 'cmake') found = [...found, ...cmakeElsewhere(out)]
    let chosen = choose(found, project.program, project.name)
    // A project may put its program outside the build folder: the path then names it.
    if (chosen === undefined && project.program !== undefined && existsSync(resolve(at, project.program))) chosen = resolve(at, project.program)
    const computers = found.length === 0 && chosen === undefined ? natives(out, project.system === 'make' ? since : 0) : []
    if (computers.length > 0) throw new LinuxError(`the build made a program for this computer, not WebAssembly (${computers.join(', ')}): it calls the computer's own compiler, as a Makefile that names gcc or cc does; write $(CC) and $(CXX) there`)
    if (chosen === undefined) throw new LinuxError(noChoice(out, found, project.program))
    const name = basename(chosen).replace(/\.wasm$/, '')
    const program = `program/${name}.wasm`
    mkdirSync(join(at, 'program'), { recursive: true })
    if (resolve(out, chosen) !== join(at, program)) cpSync(resolve(out, chosen), join(at, program))
    const withData = install === undefined || own === true ? false : await data(project, install, env)
    project.say(`linux: ${program} is built (${Math.round((Date.now() - started) / 1000)} s)`)
    return withData ? { program, files: 'program/share' } : { program }
  })
}

/** Why none of the programs a build made was taken. */
export function noChoice (/** @type {string} */ out, /** @type {string[]} */ found, /** @type {string | undefined} */ asked) {
  if (found.length === 0) return `the build made no program in ${out}: where the project puts it elsewhere, name the file ("linux.build.program" in orivon.json)`
  if (asked !== undefined) return `the build made no program "${asked}" ("linux.build.program" in orivon.json), only: ${found.join(', ')}`
  return `the build makes ${found.length} programs: name one ("linux.build.program" in orivon.json): ${found.join(', ')}`
}

/** `make linux`: the same source for this computer. */
export async function forThisComputer (/** @type {string} */ dir, { say = /** @type {Say} */ ((line) => { process.stdout.write(`${line}\n`) }), env = process.env } = {}) {
  if (!['GNUmakefile', 'makefile', 'Makefile'].some((name) => existsSync(join(dir, name)))) throw new LinuxError('this builds a project that has a `make linux`: build yours as its own documents say')
  need(['make'], env)
  await run('make', ['linux'], { cwd: dir, env, say })
}
