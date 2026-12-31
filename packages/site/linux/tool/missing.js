// What a failed configure or build lacked, said by the name of the package: ours, or Ubuntu's for a tool of this computer.

import { SETS } from './sets.js'

/** Programs run while building, by the Ubuntu package that holds them. */
export const TOOLS = {
  make: 'make', cmake: 'cmake', meson: 'meson', ninja: 'ninja-build', 'pkg-config': 'pkg-config', autoreconf: 'autoconf automake libtool',
  'wayland-scanner': 'libwayland-bin', 'glib-compile-resources': 'libglib2.0-dev-bin', 'glib-compile-schemas': 'libglib2.0-bin',
  'glib-mkenums': 'libglib2.0-dev-bin', 'glib-genmarshal': 'libglib2.0-dev-bin', 'gdbus-codegen': 'libglib2.0-dev-bin',
  msgfmt: 'gettext', intltoolize: 'intltool', 'intltool-merge': 'intltool', 'update-desktop-database': 'desktop-file-utils', libtoolize: 'libtool', xsltproc: 'xsltproc', perl: 'perl', gperf: 'gperf', bison: 'bison', flex: 'flex', aclocal: 'automake', automake: 'automake', autoconf: 'autoconf', autopoint: 'autopoint', gtkdocize: 'gtk-doc-tools', itstool: 'itstool', 'desktop-file-validate': 'desktop-file-utils', 'intltool-update': 'intltool', g_ir_scanner: 'gobject-introspection'
}

/** Libraries a program commonly asks for that no set holds. */
const ABSENT = {
  'gtk\\+-(wayland-)?2\\.0': 'GTK 2 (the libraries hold GTK 3 and 4: where the project builds with either, ask for 3 in "linux.build.configure", as ["--enable-gtk3"])',
  'qt5|Qt5.*': 'Qt 5 (the libraries hold Qt 6 only)', 'gtksourceview-.*': 'GtkSourceView (libs/gtksourceview.sh builds it)',
  'libadwaita-1': 'libadwaita', 'sdl3?_(image|mixer|ttf|net)|SDL3_(image|mixer|ttf|net)': 'this SDL add-on library',
  libcurl: 'libcurl', openssl: 'OpenSSL', 'gstreamer.*': 'GStreamer'
}

/** The sets whose headers a program names by folder. */
const HEADERS = [[/^X11\//, 'x11'], [/^X11\/Xm\//, 'x11'], [/^Xm\//, 'x11'], [/^SDL2\//, 'sdl2'], [/^SDL3\//, 'sdl3'], [/^SDL(_\w+)?\.h$/, 'sdl2'], [/^gtk\//, 'gtk3" or "gtk4'], [/^vulkan\//, 'vulkan'], [/^(EGL|GLES[23]?)\//, 'gl'], [/^GL\//, 'libgl'], [/^(Qt\w*\/|Q[A-Z]\w*$)/, 'qt6']]

/** @param {string} header */
function headerLine (header) {
  // GTK here has the Wayland backend alone, as on a Linux built without X11.
  if (/^gdk\/(gdkx|x11\/)/.test(header)) return `${header}: GTK here draws with Wayland only, so it has no X11 parts. The program needs a build without them`
  const owner = HEADERS.find(([pattern]) => pattern.test(header))
  const only = owner === undefined ? undefined : SETS[/** @type {keyof typeof SETS} */ (owner[1])]?.kinds
  const kind = only?.length === 1 ? ` (a set of the ${only[0]} build only)` : ''
  return owner === undefined
    ? `${header}: a header no added library has. Add the library that owns it, or configure the program without that part`
    : `${header}: a header of the set "${owner[1]}"${kind}: add it ("linux.build.libs" in orivon.json, or npx orivon-sdk linux libs add <set>)`
}

/**
 * Where a configure stopped, what it tried before went well without: a library counts that its last check wanted, or that
 * its own words name. Anywhere else, the whole log.
 * @param {string} log
 */
function asked (log) {
  const error = [...log.matchAll(/^configure:\d+: error: (.*)$/mg)].pop()
  if (error === undefined) return log
  const before = log.slice(0, error.index)
  const last = before.slice([...before.matchAll(/^configure:\d+: checking /mg)].pop()?.index ?? 0)
  const named = [...before.matchAll(/unable to find library -l([\w.+-]+)/g)].filter(([, name]) => name.length > 2 && error[1].toLowerCase().includes(name.toLowerCase()))
  return [last, ...named.map(([line]) => line)].join('\n')
}

/**
 * A configure that has to run a check's program cannot in a build for the web: it takes an answer written into it, often
 * "no", and may stop on that. The line to write, where the script stopped below such an answer.
 * @param {string} script configure's text @param {string} log config.log
 * @returns {string | undefined}
 */
export function guessedNo (script, log) {
  const at = Number([...log.matchAll(/^configure:(\d+): error: /mg)].pop()?.[1])
  if (!(at > 0)) return undefined
  const above = script.split('\n').slice(Math.max(0, at - 200), at).join('\n')
  const name = [...above.matchAll(/"?\$cross_compiling"? = "?yes"?; then(?: :)?\s*\n\s*(\w+_cv_\w+)="?no"?\s*$/mg)].pop()?.[1]
  if (name === undefined || !new RegExp(`^${name}=['"]?no`, 'm').test(log)) return undefined
  return `configure cannot run its check here and answered "no" for itself (${name}). Where the program has what is asked for, say so: "linux": { "build": { "configure": ["${name}=yes"] } } in orivon.json`
}

/** How each build system is told to have the linker take the first of two definitions, in "linux.build.configure". */
const TAKE_FIRST = {
  meson: '"-Dc_link_args=-Wl,--allow-multiple-definition" ("-Dcpp_link_args=..." for a C++ program)',
  cmake: '"-DCMAKE_EXE_LINKER_FLAGS=-Wl,--allow-multiple-definition"',
  qmake: '"QMAKE_LFLAGS+=-Wl,--allow-multiple-definition"',
  configure: '"LDFLAGS=-Wl,--allow-multiple-definition"',
  make: '"CC=orivon-cc -Wl,--allow-multiple-definition" ("CXX=orivon-c++ ..." where that links: an LDFLAGS here takes the place of the Makefile\'s own)'
}

const set = (sets) => (name) => sets[name]

/**
 * @param {string} log @param {Record<string, string>} [provides] @param {keyof typeof TAKE_FIRST} [system]
 * @returns {string[]} one line each, what the log says is missing.
 */
export function explain (log, provides = {}, system = 'configure') {
  const found = new Map()
  const of = set(provides)
  const library = (name) => {
    const ours = of(name)
    if (ours !== undefined) return `${name}: add the set "${ours}" ("linux.build.libs" in orivon.json, or npx orivon-sdk linux libs add ${ours})`
    const known = Object.entries(ABSENT).find(([pattern]) => new RegExp(`^(${pattern})$`, 'i').test(name))
    return known === undefined
      ? `${name}: not among the libraries. Build it into the same folder with orivon-configure, CMake or meson (the compiler kit's GUIDE.md), or configure the program without it`
      : `${name}: ${known[1]} is not among the libraries`
  }
  const tool = (name) => `${name}: a program of this computer, needed while building (sudo apt install ${TOOLS[name] ?? name})`
  const add = (key, line) => found.set(key, line)
  const patterns = [
    /Dependency "([^"]+)" not found/g, /Dependency '([^']+)' (?:is required but not found|not found)/g,
    /No package '([^']+)' found/g, /Package '([^']+)',? (?:required by[^,]*, )?not found/g, /Package ([\w.+-]+) was not found/g,
    /Could not find a (?:package configuration|configuration) file (?:provided by|for package) "([^"]+)"/g,
    /Could NOT find ([\w.+-]+)/g, /The following required packages were not found:\s+- ([\w.+-]+)/g
  ]
  for (const pattern of patterns) for (const [, name] of log.matchAll(pattern)) add(name, library(name))
  for (const [, name] of log.matchAll(/(?:Program '([^']+)' not found|(?:^|\n)[^\n]*?: ([\w.-]+): (?:command )?not found)/g)) if (name) add(name, tool(name))
  for (const [, , name] of log.matchAll(/(?:^|\n)([^\n]*?): line \d+: ([\w.-]+): command not found/g)) add(name, tool(name))
  // A configure tries headers of other systems and goes on: only a build's own compile says one is missing.
  const built = /^configure: (?:error|exit)/m.test(log) ? '' : log
  for (const [, header] of built.matchAll(/fatal error: '([^']+)' file not found/g)) add(header, headerLine(header))
  for (const [, name] of log.matchAll(/configure: error: ([\w.+-]+) (?:is )?(?:required|not found)/g)) if (TOOLS[name] !== undefined) add(name, tool(name))
  // The C library's own names appear where a configure only tries the compiler.
  for (const [, name] of asked(log).matchAll(/unable to find library -l([\w.+-]+)/g)) if (!/^(c|m|dl|rt|pthread|util|resolv|c\+\+|c\+\+abi|stdc\+\+)$/.test(name)) add(name, `lib${name}: ${library(name)}`)
  // The compiler's words name a variable the SDK sets itself: here the build is chosen in orivon.json.
  if (/fork\(\) is not in the "eh" build/.test(log)) add('fork', 'fork(): this program needs the build that can fork ("linux": { "build": { "kind": "fork" } } in orivon.json)')
  const twice = log.match(/wasm-ld: error: duplicate symbol: (\S+)/)?.[1]
  if (twice !== undefined) add('duplicate', `${twice}: defined in several files. Where a header of old C defines it (gcc 10 and later ask for -fcommon, which does nothing here), let the linker take the first: in "linux.build.configure" of orivon.json, ${TAKE_FIRST[system]}`)
  const ran = log.match(/([^\s:]+): (?:cannot execute binary file: )?Exec format error/)?.[1]
  if (ran !== undefined) add('ran', `${ran}: the build runs a program it has just compiled, and this computer runs no WebAssembly by itself: docs/site-linux.md, "Where the build differs", says how to have it do so`)
  return [...found.values()]
}
