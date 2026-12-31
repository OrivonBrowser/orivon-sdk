// @ts-check
// What a project is built with and which sets of libraries it asks for, read from its own build files.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const SYSTEMS = /** @type {[string, string[]][]} */ ([['meson', ['meson.build']], ['cmake', ['CMakeLists.txt']], ['configure', ['configure', 'configure.ac', 'configure.in', 'autogen.sh']], ['make', ['GNUmakefile', 'makefile', 'Makefile']]])
/** qmake's projects are named by their files, so they have no fixed name to look for; a Makefile beside one is its own output. */
export const proOf = (/** @type {string} */ dir) => readdirSync(dir).filter((name) => name.endsWith('.pro'))

/** Files of a project whose Makefile is only how it is driven: the program is not C or C++. */
const OTHER = ['Cargo.toml', 'go.mod', 'pom.xml', 'build.gradle', 'build.gradle.kts', 'binding.gyp']
const COMPILES = /\$[({](CC|CXX|CFLAGS|CXXFLAGS)[)}]|(^|[\s;|])(cc|gcc|g\+\+|c\+\+|clang(\+\+)?|orivon-cc|orivon-c\+\+)\s|\.(c|cc|cpp|cxx)\b/m

const SOURCE = /\.(c|cc|cpp|cxx)$/

/** Whether the Makefile of `dir` compiles C or C++: by its text or the sources beside it. */
function compilesC (/** @type {string} */ dir) {
  if (OTHER.some((file) => existsSync(join(dir, file)))) return false
  const names = readdirSync(dir)
  if (names.some((name) => SOURCE.test(name))) return true
  const text = ['GNUmakefile', 'makefile', 'Makefile'].filter((name) => names.includes(name)).map((name) => readFileSync(join(dir, name), 'utf8')).join('\n')
  // A Makefile that only runs those below it: the sources are one or two folders down.
  return COMPILES.test(text) || (/\$[({]MAKE[)}]/.test(text) && holdsSources(dir, 2))
}

/** @returns {boolean} */
function holdsSources (/** @type {string} */ dir, /** @type {number} */ depth) {
  return readdirSync(dir, { withFileTypes: true }).some((entry) => entry.isDirectory()
    ? depth > 0 && !/^(\.|node_modules)/.test(entry.name) && holdsSources(join(dir, entry.name), depth - 1)
    : SOURCE.test(entry.name))
}

export function systemOf (/** @type {string} */ dir) {
  const found = SYSTEMS.find(([, files]) => files.some((file) => existsSync(join(dir, file))))?.[0]
  if ((found === undefined || found === 'make') && proOf(dir).length > 0) return 'qmake'
  return found === 'make' && !compilesC(dir) ? undefined : /** @type {'meson' | 'cmake' | 'configure' | 'make' | undefined} */ (found)
}

/** A library named to pkg-config on a line of a Makefile, as `$(PKG_CONFIG) --libs vulkan`. */
const asked = (/** @type {RegExp} */ pattern, /** @type {string} */ names) => new RegExp(String.raw`${pattern.source}|pkg[-_]config\b[^\n]*?\s(?:${names})(?![\w.+-])`, 'i')

/** @type {Record<string, RegExp>} */
const ASKS = {
  gtk4: /\bgtk4\b/, gtk3: /\bgtk\+-(wayland-)?3\.0\b|PKG_CHECK_MODULES[^)]*gtk\+-3/i, qt6: /\bQt6\b|\bqt6\b|qt_add_executable|find_package\s*\(\s*(QT|Qt\$)/,
  sdl3: /\bsdl3\b|\bSDL3\b/, sdl2: /\bsdl2\b|\bSDL2\b|sdl2-config|AM_PATH_SDL2/, gl: asked(/dependency\('(egl|glesv2|epoxy|wayland-egl)'|\bOpenGL::(EGL|GLES)|pkg_check_modules[^)]*\b(egl|glesv2)\b/, 'egl|glesv2|epoxy|wayland-egl'),
  libgl: asked(/dependency\('(gl|glu|opengl)'|\bOpenGL::(GL|GLU)\b|-lGLU?(?![\w])|pkg_check_modules[^)]*\bgl[u]?\b|AC_CHECK_LIB\(\s*\[?GLU?\b/, 'gl|glu'),
  icu: asked(/dependency\('icu-(uc|i18n|io)'|find_package\s*\(\s*ICU\b|-licu(uc|i18n|io)\b|PKG_CHECK_MODULES[^)]*\bicu-/, 'icu-uc|icu-i18n|icu-io'),
  vulkan: asked(/dependency\('vulkan'|find_package\s*\(\s*Vulkan|-lvulkan|pkg_check_modules[^)]*\bvulkan\b|\bVulkan::Vulkan\b/, 'vulkan'),
  x11: /dependency\('(x11|xt|xaw7|xcb|xext)'|find_package\s*\(\s*X11\b|-lX11\b|-lXt\b|-lXm\b|-lXaw\b|-lxcb\b|AC_PATH_XT?RA\b|AC_PATH_XTRA|AC_PATH_X\b|PKG_CHECK_MODULES[^)]*[\s,\[](x11|xt|xaw7|xcb)\b|pkg-config[^\n]*[\s](x11|xt|xaw7|xcb)\b/i
}

/** The text of the build files, this folder's and the ones below it. */
function buildFiles (/** @type {string} */ dir, depth = 0) {
  let text = ''
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (depth < 2 && !/^(\.|build|node_modules|dist|program|subprojects|orivon-libs|tests?|po|data)/.test(entry.name)) text += buildFiles(join(dir, entry.name), depth + 1)
    } else if (/^(meson\.build|CMakeLists\.txt|configure\.(ac|in)|Makefile(\.(am|common|linux))?|makefile|GNUmakefile)$|\.(cmake|mk)$/.test(entry.name)) text += readFileSync(join(dir, entry.name), 'utf8')
  }
  return text
}

export function setsOf (/** @type {string} */ dir) {
  const text = buildFiles(dir).replace(/^\s*#.*$/gm, '')
  const sets = Object.keys(ASKS).filter((name) => /** @type {RegExp} */ (ASKS[name]).test(text) || (name === 'qt6' && systemOf(dir) === 'qmake'))
  // A program that can be built with either of two versions is built with the newer.
  /** @type {Record<string, string>} */
  const older = { gtk3: 'gtk4', sdl2: 'sdl3' }
  const chosen = sets.filter((name) => !sets.includes(older[name] ?? ''))
  return chosen.length > 0 ? chosen : ['base']
}

/** The older toolkit a project asks for and no set holds, where it names no newer one: Qt 5 or GTK 2. */
export function olderOf (/** @type {string} */ dir) {
  const text = buildFiles(dir).replace(/^\s*#.*$/gm, '')
  if (/find_package\s*\(\s*Qt5\b|\bQt5(Core|Gui|Widgets|Quick)\b|\bqt5_(add|wrap)_/.test(text) && !/Qt6|QT_VERSION_MAJOR|NAMES[^)]*Qt6/i.test(text)) return 'Qt 5'
  if (/\bgtk\+-2\.0\b|AM_PATH_GTK_2_0/.test(text) && !/gtk\+-(wayland-)?3\.0|\bgtk4\b/.test(text)) return 'GTK 2'
  return undefined
}

/** Qt needs C++ exceptions; the C toolkits need fork(). */
export const kindFor = (/** @type {readonly string[]} */ sets) => /** @type {'eh' | 'fork'} */ (sets.includes('qt6') ? 'eh' : 'fork')
