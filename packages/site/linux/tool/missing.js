// What a failed configure or build lacked, said by the name of the package: ours, or Ubuntu's for a tool of this computer.

/** Programs run while building, by the Ubuntu package that holds them. */
export const TOOLS = {
  make: 'make', cmake: 'cmake', meson: 'meson', ninja: 'ninja-build', 'pkg-config': 'pkg-config', autoreconf: 'autoconf automake libtool',
  'wayland-scanner': 'libwayland-bin', 'glib-compile-resources': 'libglib2.0-dev-bin', 'glib-compile-schemas': 'libglib2.0-bin',
  'glib-mkenums': 'libglib2.0-dev-bin', 'glib-genmarshal': 'libglib2.0-dev-bin', 'gdbus-codegen': 'libglib2.0-dev-bin',
  msgfmt: 'gettext', intltoolize: 'intltool', libtoolize: 'libtool', xsltproc: 'xsltproc', perl: 'perl', gperf: 'gperf', bison: 'bison', flex: 'flex', aclocal: 'automake', automake: 'automake', autoconf: 'autoconf', autopoint: 'autopoint', gtkdocize: 'gtk-doc-tools', itstool: 'itstool', 'desktop-file-validate': 'desktop-file-utils', 'intltool-update': 'intltool', g_ir_scanner: 'gobject-introspection'
}

/** Libraries a program commonly asks for that no set holds. */
const ABSENT = {
  'qt5|Qt5.*': 'Qt 5 (the libraries hold Qt 6 only)', 'gtksourceview-.*': 'GtkSourceView (libs/gtksourceview.sh builds it)',
  'libadwaita-1': 'libadwaita', 'sdl3?_(image|mixer|ttf|net)|SDL3_(image|mixer|ttf|net)|SDL2_net': 'this SDL add-on library',
  libcurl: 'libcurl', openssl: 'OpenSSL', 'gstreamer.*': 'GStreamer'
}

const set = (sets) => (name) => sets[name]

/** @returns {string[]} one line each, what the log says is missing. */
export function explain (log, provides = {}) {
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
  for (const [, header] of built.matchAll(/fatal error: '([^']+)' file not found/g)) add(header, `${header}: a header no added library has. Add the library that owns it, or configure the program without that part`)
  for (const [, name] of log.matchAll(/configure: error: ([\w.+-]+) (?:is )?(?:required|not found)/g)) if (TOOLS[name] !== undefined) add(name, tool(name))
  // The C library's own names appear where a configure only tries the compiler.
  for (const [, name] of log.matchAll(/unable to find library -l([\w.+-]+)/g)) if (!/^(c|m|dl|rt|pthread|util|resolv)$/.test(name)) add(name, `lib${name}: ${library(name)}`)
  return [...found.values()]
}
