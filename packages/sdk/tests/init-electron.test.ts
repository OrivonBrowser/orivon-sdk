// `init` in an Electron app: each key of the `electron` block found from each place an app keeps it, the "Electron app found"
// block the port page prints, the line that says what to write by hand for a key it cannot find, and orivon.json written with
// that block alone, nothing else touched. A project that is not an Electron app goes on as before (`init-site.test.ts`).
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { main } from '../src/main.ts'
import type { Io } from '../src/main.ts'
import * as words from '../src/words.ts'
import { pageOf, writeFolder } from './docs-pages-support.ts'
import { INVITE_FILES, INVITE_LINE, withoutInvite } from './init-invite-support.ts'

const ELECTRON = { electron: '43.4.0' }

interface Ran { code: number, out: string[], err: string[], questions: string[] }

async function init (cwd: string, argv: string[] = [], terminal = false): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const questions: string[] = []
  const io: Io = { cwd, env: { PATH: '/nonexistent' }, out: (line) => out.push(line), err: (line) => err.push(line) }
  if (terminal) io.ask = async (question) => { questions.push(question); return '' }
  return { code: await main(['init', ...argv], io), out, err, questions }
}

/** Every file under `root`, `.orivon` and hidden files included, as its path to its text. */
function snapshot (root: string, at = ''): Record<string, string> {
  const found: Record<string, string> = {}
  for (const entry of readdirSync(join(root, at))) {
    const path = at === '' ? entry : `${at}/${entry}`
    if (statSync(join(root, path)).isDirectory()) Object.assign(found, snapshot(root, path))
    else found[path] = readFileSync(join(root, path), 'utf8')
  }
  return found
}

/** The orivon.json init wrote, without the gate of the visitor page, which `init-visitor-paths.test.ts` holds. */
const written = (root: string): unknown => withoutInvite(JSON.parse(readFileSync(join(root, 'orivon.json'), 'utf8')) as Record<string, unknown>)

/** The row of the block whose label is `label`, its cells split where the printer padded them. */
function row (out: readonly string[], label: string): string[] | undefined {
  return out.find((line) => line.startsWith(`  ${label} `))?.trim().split(/ {3,}/)
}

const pkg = (fields: Record<string, unknown>): string => `${JSON.stringify({ name: 'app', version: '1.0.0', ...fields }, null, 2)}\n`

const webpackConfig = (name: string, entry: string, extra: string): string => [
  "const path = require('path')",
  '',
  'module.exports = {',
  `  name: '${name}',`,
  `  entry: { ${name}: path.join(__dirname, '${entry}') },`,
  "  output: { path: path.join(__dirname, '../dist'), filename: '[name].js' },",
  `  ${extra}`,
  '}',
  ''
].join('\n')

const rendererConfig = (out: string): string => [
  "const path = require('path')",
  "const HtmlWebpackPlugin = require('html-webpack-plugin')",
  '',
  'const config = {',
  "  name: 'renderer',",
  "  entry: { renderer: path.join(__dirname, '../src/renderer/main.js') },",
  `  output: { path: path.join(__dirname, '${out}'), filename: '[name].js' },`,
  "  plugins: [new HtmlWebpackPlugin({ filename: 'index.html', template: path.resolve(__dirname, '../src/index.ejs') })],",
  "  target: 'web'",
  '}',
  '',
  'module.exports = config',
  ''
].join('\n')

const handlers = (kinds: Readonly<Record<string, number>>): string => Object.entries(kinds)
  .flatMap(([kind, count]) => Array.from({ length: count }, (_none, index) => `ipcMain.${kind}('${kind}-${String(index)}', () => ${String(index)})`))
  .join('\n')

/**
 * An app laid out as FreeTube's repository is, written new: webpack configs for main, preload, page and a web version, a pnpm
 * project whose `pack` runs the three desktop ones through a pattern and `build` packages the app, a dev runner that starts
 * Electron, a main whose window loads the app's own scheme and whose preload depends on the environment, and 28 handlers
 * split over main and a file it imports.
 */
function tubeApp (): Record<string, string> {
  return {
    'package.json': pkg({
      main: './dist/main.js',
      packageManager: 'pnpm@10.0.0',
      scripts: {
        build: 'pnpm run pack && pnpm run build-release',
        'build-release': 'node _scripts/build.mjs',
        dev: 'node _scripts/dev-runner.js',
        pack: 'pnpm run "/^pack:(main|renderer|preload)$/" && node _scripts/after-pack.mjs',
        'pack:main': 'webpack --mode=production --config _scripts/webpack.main.config.js',
        'pack:renderer': 'webpack --mode=production --config _scripts/webpack.renderer.config.js',
        'pack:preload': 'webpack --mode=production --config _scripts/webpack.preload.config.js',
        'pack:web': 'webpack --mode=production --config _scripts/webpack.web.config.js'
      },
      devDependencies: { ...ELECTRON, 'electron-builder': '26.0.0', 'html-webpack-plugin': '5.6.0', webpack: '5.100.0', 'webpack-cli': '7.0.0' }
    }),
    'pnpm-lock.yaml': "lockfileVersion: '9.0'\n",
    '.gitignore': 'node_modules/\ndist/\n',
    '_scripts/build.mjs': "import { build } from 'electron-builder'\n\nawait build({})\n",
    '_scripts/dev-runner.js': "const electron = require('electron')\nconst { spawn } = require('child_process')\n\nspawn(electron, ['.'])\n",
    '_scripts/after-pack.mjs': "import { readdirSync } from 'fs'\n\nconsole.log(readdirSync('dist').length)\n",
    '_scripts/webpack.main.config.js': webpackConfig('main', '../src/main/index.js', "target: 'electron-main'"),
    '_scripts/webpack.preload.config.js': webpackConfig('preload', '../src/preload/main.js', "target: 'electron-preload'"),
    '_scripts/webpack.renderer.config.js': rendererConfig('../dist'),
    '_scripts/webpack.web.config.js': rendererConfig('../dist/web'),
    'src/main/index.js': [
      "import { app, BrowserWindow, ipcMain } from 'electron'",
      "import path from 'path'",
      "import { registerStore } from './store.js'",
      '',
      "const ROOT_APP_URL = process.env.NODE_ENV === 'development' ? 'http://localhost:9080' : 'app://bundle/index.html'",
      '',
      'function createWindow () {',
      '  const win = new BrowserWindow({',
      '    webPreferences: {',
      "      preload: process.env.NODE_ENV === 'development'",
      "        ? path.resolve(__dirname, '../../dist/preload.js')",
      "        : path.resolve(__dirname, 'preload.js')",
      '    }',
      '  })',
      '  win.loadURL(ROOT_APP_URL)',
      '}',
      '',
      handlers({ handle: 7, on: 10, once: 3 }),
      'registerStore()',
      'app.whenReady().then(createWindow)',
      ''
    ].join('\n'),
    'src/main/store.js': `import { ipcMain } from 'electron'\n\nexport function registerStore () {\n${handlers({ handle: 8 })}\n}\n`,
    'src/preload/main.js': "import { contextBridge, ipcRenderer } from 'electron'\n\nconst api = { send: (name) => ipcRenderer.send(name) }\ncontextBridge.exposeInMainWorld('ftElectron', api)\n",
    'src/renderer/main.js': "document.title = 'tube'\n",
    'src/index.ejs': '<!doctype html>\n<div id="app"></div>\n'
  }
}

/** A small app with no build: main and preload at the root beside package.json, and the page main loads. */
function plainApp (mainCode: string, extra: Readonly<Record<string, string>> = {}, fields: Record<string, unknown> = {}): Record<string, string> {
  return {
    'package.json': pkg({ main: 'main.js', devDependencies: ELECTRON, ...fields }),
    'main.js': mainCode,
    'index.html': '<!doctype html>\n',
    ...extra
  }
}

const PLAIN_MAIN = [
  "const { app, BrowserWindow } = require('electron')",
  "const path = require('node:path')",
  '',
  'app.whenReady().then(() => {',
  "  const win = new BrowserWindow({ webPreferences: { preload: path.join(__dirname, 'preload.js') } })",
  "  win.loadFile('index.html')",
  '})',
  ''
].join('\n')
const PRELOAD = "const { contextBridge } = require('electron')\ncontextBridge.exposeInMainWorld('app', {})\ncontextBridge.exposeInMainWorld('versions', {})\n"

describe('the port page\'s example', async () => {
  const page = await pageOf('port-an-app')
  const block = page.fences.find((fence) => fence.lang === 'text' && fence.body.startsWith(words.ELECTRON_FOUND))
  const file = page.fences.find((fence) => fence.lang === 'json' && fence.body.startsWith('{\n  "electron"'))

  // The page's block ends where the line of the visitor page starts, which init prints last.
  const shown = (out: readonly string[]): string => out.filter((line) => line !== INVITE_LINE).join('\n')

  it('prints the page\'s block byte for byte, then the line of the visitor page, and writes the page\'s electron block, for an app laid out as FreeTube is', async () => {
    const root = writeFolder(tubeApp())
    const ran = await init(root)
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(shown(ran.out)).toBe(block?.body)
    expect(ran.out.at(-1)).toBe(INVITE_LINE)
    expect(written(root)).toEqual(JSON.parse(file?.body ?? 'null'))
  })

  it('edits nothing else: not package.json, not .gitignore, and writes no other file but the visitor page\'s pictures', async () => {
    const root = writeFolder(tubeApp())
    const before = snapshot(root)
    await init(root)
    const { 'orivon.json': made, ...rest } = snapshot(root)
    expect(`${JSON.stringify(withoutInvite(JSON.parse(made ?? 'null') as Record<string, unknown>), null, 2)}\n`).toBe(`${JSON.stringify(JSON.parse(file?.body ?? 'null'), null, 2)}\n`)
    expect(Object.keys(rest).sort()).toEqual([...Object.keys(before), ...INVITE_FILES].sort())
    for (const path of Object.keys(before)) expect(rest[path], path).toBe(before[path])
  })

  it('asks nothing at a terminal, and prints the same with --yes', async () => {
    const asked = await init(writeFolder(tubeApp()), [], true)
    const yes = await init(writeFolder(tubeApp()), ['--yes'])
    expect(asked.questions).toEqual([])
    expect(asked.out).toEqual(yes.out)
    expect(shown(yes.out)).toBe(block?.body)
  })
})

describe('main', () => {
  it('is the source a bundler config builds into package.json\'s main, with the handlers of every file it imports', async () => {
    const ran = await init(writeFolder(tubeApp()))
    expect(row(ran.out, 'main')).toEqual(['main', 'src/main/index.js', words.electronHandlers(28)])
  })

  it('is read from webpack.config.js with webpack\'s own output folder, and from a path.join whose path no line requires', async () => {
    const root = writeFolder({
      'package.json': pkg({ main: 'dist/main.js', devDependencies: ELECTRON, scripts: { build: 'webpack --mode production' } }),
      'webpack.config.js': "module.exports = { target: 'electron-main', entry: { main: path.join(__dirname, 'src/main.js') } }\n",
      'src/main.js': "const { BrowserWindow } = require('electron')\nnew BrowserWindow({}).loadFile('static/index.html')\n",
      'static/index.html': '<!doctype html>\n'
    })
    const ran = await init(root)
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(written(root)).toEqual({ electron: { main: 'src/main.js', page: 'static/index.html', build: 'npm run build' } })
  })

  it('is package.json\'s main itself when no config builds it and it is in the project', async () => {
    const root = writeFolder(plainApp(`${PLAIN_MAIN}require('electron').ipcMain.handle('one', () => 1)\n`, { 'preload.js': PRELOAD }))
    const ran = await init(root)
    expect(row(ran.out, 'main')).toEqual(['main', 'main.js', words.electronHandlers(1)])
    expect(written(root)).toMatchObject({ electron: { main: 'main.js' } })
  })

  it('is the TypeScript source tsconfig.json compiles into package.json\'s main', async () => {
    const root = writeFolder({
      'package.json': pkg({ main: 'build/app/index.js', devDependencies: { ...ELECTRON, typescript: '5.9.3' }, scripts: { 'build:dist': 'tsc', build: 'npm run build:dist && electron-builder' } }),
      'tsconfig.json': JSON.stringify({ compilerOptions: { outDir: 'build', rootDir: '.' } }),
      'app/index.ts': "import { BrowserWindow } from 'electron'\nnew BrowserWindow({ webPreferences: { preload: __dirname + '/preload.js' } }).loadFile('static/index.html')\n",
      'app/preload.ts': "import { contextBridge } from 'electron'\ncontextBridge.exposeInMainWorld('desk', {})\n",
      'static/index.html': '<!doctype html>\n'
    })
    const ran = await init(root)
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(written(root)).toEqual({ electron: { main: 'app/index.ts', preload: 'app/preload.ts', page: 'static/index.html', build: 'npm run build:dist' } })
  })

  it('is a line that says to write it by hand when package.json names a file no config builds and the project lacks, and orivon.json holds the rest', async () => {
    const root = writeFolder({ 'package.json': pkg({ main: 'dist/main.js', devDependencies: ELECTRON }) })
    const ran = await init(root)
    expect(ran.code).toBe(1)
    expect(row(ran.out, 'main')).toEqual(['main', words.electronNoneFound, words.electronMainByHand('dist/main.js')])
    expect(words.electronMainByHand('dist/main.js'), 'the key takes the built file too, which build looks for once the app\'s own build has run').toBe(
      'package.json names dist/main.js, which is not here, and no config init reads says what it is built from: write electron.main in orivon.json by hand, as its source or as dist/main.js with the command that writes it as electron.build')
    expect(written(root)).toEqual({ electron: {} })
    expect(ran.out.at(-2)).toBe(words.electronWrote(['orivon.json']))
  })
})

describe('preload', () => {
  it('is the file main names in webPreferences.preload, with what it puts on window', async () => {
    const root = writeFolder(plainApp(PLAIN_MAIN, { 'preload.js': PRELOAD }))
    const ran = await init(root)
    expect(row(ran.out, 'preload')).toEqual(['preload', 'preload.js', 'window.app, window.versions'])
    expect(written(root)).toMatchObject({ electron: { preload: 'preload.js' } })
  })

  it('is the source of the built file main names, by the config that builds it', async () => {
    const ran = await init(writeFolder(tubeApp()))
    expect(row(ran.out, 'preload')).toEqual(['preload', 'src/preload/main.js', 'window.ftElectron'])
  })

  it('is the entry of a bundler config made for a preload when main names none', async () => {
    const files = tubeApp()
    files['src/main/index.js'] = `import { ipcMain } from 'electron'\n${handlers({ handle: 2 })}\n`
    const ran = await init(writeFolder(files))
    expect(row(ran.out, 'preload')).toEqual(['preload', 'src/preload/main.js', 'window.ftElectron'])
  })

  it('is left out of orivon.json for an app without one', async () => {
    const root = writeFolder(plainApp("const { app, BrowserWindow } = require('electron')\napp.whenReady().then(() => new BrowserWindow({}).loadFile('index.html'))\n"))
    const ran = await init(root)
    expect(ran.code).toBe(0)
    expect(row(ran.out, 'preload')).toEqual(['preload', words.electronNoneFound])
    expect(written(root)).toEqual({ electron: { main: 'main.js', page: 'index.html' } })
  })

  it('is a line that says to write it by hand, with where main sets it, when the path is not one init can read', async () => {
    const root = writeFolder(plainApp("const { BrowserWindow } = require('electron')\nmodule.exports = (where) => new BrowserWindow({\n  webPreferences: { preload: where }\n}).loadFile('index.html')\n"))
    const ran = await init(root)
    expect(ran.code).toBe(0)
    expect(row(ran.out, 'preload')).toEqual(['preload', words.electronNoneFound, words.electronPreloadByHand('main.js', 3)])
    expect(written(root)).toEqual({ electron: { main: 'main.js', page: 'index.html' } })
  })
})

describe('page', () => {
  it('is the file main loads with loadFile, from the app\'s folder', async () => {
    const ran = await init(writeFolder(plainApp(PLAIN_MAIN, { 'preload.js': PRELOAD })))
    expect(row(ran.out, 'page')).toEqual(['page', 'index.html'])
  })

  it('is the file:// address main loads, from the folder of main', async () => {
    const root = writeFolder(plainApp("const { BrowserWindow } = require('electron')\nconst page = `file://${__dirname}/static/main.html`\nnew BrowserWindow({}).loadURL(page)\n", { 'static/main.html': '<!doctype html>\n' }))
    const ran = await init(root)
    expect(row(ran.out, 'page')).toEqual(['page', 'static/main.html'])
  })

  it('is the page a webpack config writes, the one beside the built main when there are several, when main loads an address of its own', async () => {
    const ran = await init(writeFolder(tubeApp()))
    expect(row(ran.out, 'page')).toEqual(['page', 'dist/index.html'])
  })

  it('is the index.html Vite builds, with its build and its dev server', async () => {
    const root = writeFolder({
      'package.json': pkg({ main: 'electron/main.js', devDependencies: { ...ELECTRON, vite: '8.0.0' }, scripts: { dev: 'vite', build: 'vite build', 'build:app': 'npm run build && electron-builder', desktop: 'electron .' } }),
      'vite.config.ts': "import { defineConfig } from 'vite'\n\nexport default defineConfig({ build: { outDir: 'out/renderer' }, server: { port: 5174 } })\n",
      'index.html': '<!doctype html>\n<script type="module" src="/src/main.ts"></script>\n',
      'electron/main.js': "const { BrowserWindow } = require('electron')\nnew BrowserWindow({})\n"
    })
    const ran = await init(root)
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(row(ran.out, 'page')).toEqual(['page', 'out/renderer/index.html'])
    expect(row(ran.out, 'start')).toEqual(['start', 'npm run dev', 'http://localhost:5174'])
    expect(row(ran.out, 'output')).toEqual(['output', 'dist-orivon/'])
    expect(written(root)).toEqual({ electron: { main: 'electron/main.js', page: 'out/renderer/index.html', build: 'npm run build', start: 'npm run dev' } })
  })

  it('is a line that says to write it by hand when main loads nothing init can read and no config writes a page', async () => {
    const root = writeFolder(plainApp("const { BrowserWindow } = require('electron')\nnew BrowserWindow({}).loadURL(process.argv[2])\n"))
    const ran = await init(root)
    expect(ran.code).toBe(1)
    expect(row(ran.out, 'page')).toEqual(['page', words.electronNoneFound, words.electronPageByHand])
    expect(words.electronPageByHand, 'the key, what it takes, and where its path starts').toBe(
      'main loads no page init can read, and no config says which page it writes: write electron.page in orivon.json by hand, as the path of the HTML file main\'s window loads, where electron.build writes it, from the folder that holds orivon.json')
    expect(written(root)).toEqual({ electron: { main: 'main.js' } })
    expect(ran.out.at(-2)).toBe(words.electronWrote(['orivon.json']))
  })
})

describe('build', () => {
  it('is the widest script that builds the page and packages nothing: pack, not pack:renderer and not build', async () => {
    const ran = await init(writeFolder(tubeApp()))
    expect(row(ran.out, 'build')).toEqual(['build', 'pnpm run pack'])
  })

  it('climbs through run-p and npm run, and stops below a script that starts Electron or keeps running', async () => {
    const files = tubeApp()
    files['package.json'] = pkg({
      main: './dist/main.js',
      scripts: {
        all: 'npm run pack',
        pack: 'run-p pack:*',
        'pack:main': 'webpack --config _scripts/webpack.main.config.js',
        'pack:renderer': 'webpack --config=_scripts/webpack.renderer.config.js',
        start: 'npm run all && electron .',
        preview: 'npm run all && http-server dist',
        watch: 'npm run all && npm run watch:renderer',
        'watch:renderer': 'webpack --watch --config _scripts/webpack.renderer.config.js'
      },
      devDependencies: { ...ELECTRON, 'npm-run-all': '4.1.5' }
    })
    const ran = await init(writeFolder(files))
    expect(row(ran.out, 'build')).toEqual(['build', 'pnpm run all'])
  })

  it('is the script that builds the preload when the page is in the source and main is not built', async () => {
    const root = writeFolder(plainApp(PLAIN_MAIN.replace("'preload.js'", "'dist/preload.js'"), {
      'webpack.preload.config.js': "const path = require('path')\nmodule.exports = { entry: { preload: './src/preload.js' }, target: 'electron-preload' }\n",
      'src/preload.js': PRELOAD
    }, { scripts: { 'build:preload': 'webpack --config webpack.preload.config.js', build: 'npm run build:preload && electron-builder' } }))
    const ran = await init(root)
    expect(written(root)).toEqual({ electron: { main: 'main.js', preload: 'src/preload.js', page: 'index.html', build: 'npm run build:preload' } })
    expect(row(ran.out, 'output')).toEqual(['output', 'dist-orivon/', words.electronOutBeside])
  })

  it('is the project\'s own build script when no config it reads writes a page or main and that script packages nothing', async () => {
    const root = writeFolder(plainApp(PLAIN_MAIN, { 'preload.js': PRELOAD }, { scripts: { build: 'babel src --out-dir build', start: 'npm run build && electron .' } }))
    const ran = await init(root)
    expect(row(ran.out, 'build')).toEqual(['build', 'npm run build'])
  })

  it('is none for a page in the source that nothing builds, with no line to write it by hand', async () => {
    const ran = await init(writeFolder(plainApp(PLAIN_MAIN, { 'preload.js': PRELOAD }, { scripts: { build: 'electron-builder' } })))
    expect(row(ran.out, 'build')).toEqual(['build', words.electronNoneFound])
  })

  it('is a line that says to write it by hand when the page is built and no script builds it', async () => {
    const files = tubeApp()
    files['package.json'] = pkg({ main: './dist/main.js', devDependencies: ELECTRON, scripts: { dist: 'electron-builder' } })
    const root = writeFolder(files)
    const ran = await init(root)
    expect(ran.code).toBe(0)
    expect(row(ran.out, 'build')).toEqual(['build', words.electronNoneFound, words.electronBuildByHand('dist/index.html')])
    expect(written(root)).toEqual({ electron: { main: 'src/main/index.js', preload: 'src/preload/main.js', page: 'dist/index.html' } })
  })
})

describe('start', () => {
  it('is the script that serves the page with webpack\'s dev server, at the port it names', async () => {
    const files = tubeApp()
    const own = JSON.parse(files['package.json'] ?? '{}') as { scripts: Record<string, string> }
    files['package.json'] = pkg({ ...own, scripts: { ...own.scripts, 'dev:renderer': 'webpack serve --config _scripts/webpack.renderer.config.js --port 9080' } })
    const root = writeFolder(files)
    const ran = await init(root)
    expect(row(ran.out, 'start')).toEqual(['start', 'pnpm run dev:renderer', 'http://localhost:9080'])
    expect(written(root)).toMatchObject({ electron: { start: 'pnpm run dev:renderer' } })
  })

  it('is the port of the config\'s devServer when the script names none', async () => {
    const files = tubeApp()
    files['_scripts/webpack.renderer.config.js'] = rendererConfig('../dist').replace("  target: 'web'", "  target: 'web',\n  devServer: { port: 9090 }")
    const own = JSON.parse(files['package.json'] ?? '{}') as { scripts: Record<string, string> }
    files['package.json'] = pkg({ ...own, scripts: { ...own.scripts, serve: 'webpack-dev-server --config _scripts/webpack.renderer.config.js' } })
    const ran = await init(writeFolder(files))
    expect(row(ran.out, 'start')).toEqual(['start', 'pnpm run serve', 'http://localhost:9090'])
  })

  it('is none when the only dev script starts Electron as well', async () => {
    const ran = await init(writeFolder(tubeApp()))
    expect(row(ran.out, 'start')).toEqual(['start', words.electronNoneFound])
  })
})

describe('output', () => {
  it('says dist/ belongs to the desktop build when the app writes there, and nothing more when it does not', async () => {
    expect(row((await init(writeFolder(tubeApp()))).out, 'output')).toEqual(['output', 'dist-orivon/', words.electronOutBeside])
    expect(row((await init(writeFolder(plainApp(PLAIN_MAIN, { 'preload.js': PRELOAD })))).out, 'output')).toEqual(['output', 'dist-orivon/'])
  })
})

describe('a project that is not an Electron app', () => {
  it('goes on as before without electron among its dependencies, or without a main', async () => {
    const noElectron = await init(writeFolder({ 'package.json': pkg({ main: 'main.js', devDependencies: { vite: '8.0.0', react: '19.0.0' } }), 'index.html': '<!doctype html>\n' }))
    const noMain = await init(writeFolder({ 'package.json': pkg({ devDependencies: { ...ELECTRON, vite: '8.0.0', react: '19.0.0' } }), 'index.html': '<!doctype html>\n' }))
    for (const ran of [noElectron, noMain]) {
      expect(ran.out).not.toContain(words.ELECTRON_FOUND)
      expect(ran.out[0]).toBe(words.initDetected('Vite', words.initByDependency('vite')))
    }
  })

  it('stops at an orivon.json that is there, as for any project', async () => {
    const root = writeFolder({ ...tubeApp(), 'orivon.json': '{}\n' })
    const ran = await init(root)
    expect(ran.code).toBe(1)
    expect(ran.out).toEqual([words.findingLine({ level: 'problem', file: 'orivon.json', what: words.initFileExists })])
  })
})
