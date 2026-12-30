// The claims of the Qt 6 part, listed from Qt's own sources and the built set, never by hand.
// list.mjs <qtbase source> <qtsvg source> <installed prefix> > claims.tsv
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, join, relative } from 'node:path'

const [base, svg, prefix] = process.argv.slice(2)
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)])
const rows = []
const add = (id, part, must) => rows.push([id, part, must])

const parent = new Map()
const inWidgets = new Set()
for (const root of [join(base, 'src/widgets'), join(base, 'src/gui'), join(base, 'src/corelib'), join(svg, 'src')]) {
  for (const file of walk(root)) {
    if (!/\/q[a-z0-9_]+\.h$/.test(file) || /_p\.h$|_(mac|win|wasm|android|qpa)\.h$/.test(file)) continue
    for (const m of readFileSync(file, 'utf8').matchAll(/^class\s+(?:Q_\w+_EXPORT\s+)?(Q[A-Za-z0-9]+)\s*(?:final\s*)?:\s*public\s+(Q[A-Za-z0-9]+)/gm)) {
      parent.set(m[1], m[2])
      if (root.endsWith('src/widgets') || (root.includes('qtsvg') && /svgwidgets/.test(file))) inWidgets.add(m[1])
    }
  }
}
const is = (name, top) => { for (let c = name; c !== undefined; c = parent.get(c)) if (c === top) return true; return false }
for (const c of [...inWidgets].sort()) {
  if (is(c, 'QWidget')) add(`W.${c}`, 'widgets', `${c} is drawn as under Linux and takes its input`)
  else add(`C.${c}`, 'widgets-other', `${c} does in a tab what it does under Linux`)
}
for (const lib of readdirSync(join(prefix, 'lib')).filter((f) => /^libQt6\w+\.a$/.test(f) && !/Bundled|Quick|Qml|Labs|Example|Support|Compiler|Dom|ToolingSettings|Effects|Particles|Shapes|Layouts|Templates|Dialogs/.test(f)).sort()) {
  const name = lib.slice('libQt6'.length, -2)
  add(`M.${name}`, 'module', `a program linked with Qt ${name} builds and uses it in a tab`)
}
for (const file of walk(join(prefix, 'plugins')).filter((f) => f.endsWith('.a')).sort()) {
  const id = relative(join(prefix, 'plugins'), file).replace(/\.a$/, '').replace(/\/lib/, '/')
  if (/qml/.test(id)) continue
  add(`P.${id}`, 'plugin', `the plugin ${basename(id)} is linked into a program and used`)
}
for (const area of ['widgets', 'gui', 'opengl', 'sql', 'network', 'dbus', 'corelib']) {
  const root = join(base, 'examples', area)
  for (const file of walk(root).filter((f) => f.endsWith('CMakeLists.txt')).sort()) {
    if (!/qt_add_executable|add_executable/.test(readFileSync(file, 'utf8'))) continue
    const id = relative(join(base, 'examples'), join(file, '..'))
    add(`E.${id}`, 'example', `the example ${id} builds, opens and is used as under Linux`)
  }
}
for (const area of ['widgets', 'gui']) {
  for (const file of walk(join(base, 'tests/auto', area)).filter((f) => f.endsWith('CMakeLists.txt')).sort()) {
    for (const m of readFileSync(file, 'utf8').matchAll(/qt_internal_add_test\(\s*(tst_\w+)/g)) add(`T.${area}.${m[1]}`, 'qtbase-test', `${m[1]} counts what it counts under Linux`)
  }
}
const features = {
  dialogs: 'every kind of dialog opens, is used and closed', docks: 'dock widgets torn off and docked again', mdi: 'MDI subwindows move, tile and close',
  systray: 'no system tray: the program is told so', completer: 'a completer offers and completes', bigview: 'item views hold 100,000 rows and scroll',
  richtext: 'rich text and tables are laid out as under Linux', dnd: 'drag and drop inside and between windows', clipboard: 'clipboard carries text, HTML and images, both ways with the browser',
  inputmethod: 'input methods compose text', deadkeys: 'dead keys compose', shortcuts: 'shortcuts reach the program', tablet: 'tablet events', touch: 'touch events',
  dpi: 'zooming the tab changes the scale factor and text stays sharp', rtl: 'right to left layout and text', styles: 'Fusion and Windows styles', dark: 'the page dark setting gives a dark palette',
  printpdf: 'QPrinter writes a PDF', svgrender: 'QSvgRenderer draws SVG', movie: 'QMovie plays GIF', concurrent: 'QtConcurrent runs on threads', thread: 'QThread and signals across threads',
  timers: 'timers are as precise as under Linux', https: 'QNetworkAccessManager loads over HTTPS', tcp: 'QTcpSocket connects, with the permission given and refused', sqlite: 'QSqlDatabase with SQLite',
  settings: 'QSettings keeps values between visits', filedialog: 'QFileDialog opens and saves', process: 'QProcess starts a program', dbus: 'QtDBus calls a session bus', openurl: 'QDesktopServices::openUrl'
}
for (const [k, v] of Object.entries(features)) add(`F.${k}`, 'feature', v)
const docs = { dlopen: 'dlopen() fails', spawn: 'QProcess starts programs with posix_spawn and refuses a child process modifier', folded: 'a program that names only Qt GUI modules opens a window' }
for (const [k, v] of Object.entries(docs)) add(`D.${k}`, 'docs', v)
add('G.featherpad', 'program', 'FeatherPad edits, saves and reopens a file')
add('G.cmake-stranger', 'program', 'an unmodified CMake project builds with orivon-sdk alone and runs')
add('G.qmake-stranger', 'program', 'an unmodified qmake project builds with orivon-sdk alone and runs')
if (!existsSync(join(prefix, 'lib'))) throw new Error('no set')
for (const r of rows) console.log(r.join('\t'))
