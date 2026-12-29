// The page of an Electron app as `init` finds it: what each tool that builds one writes, each way main's code names what its
// window loads (a helper of another file, a field of a class, `url.format`, a scheme of its own), which of several pages is
// the first window's, and the apps it says it cannot tell of. The layouts are those of public templates and apps, written new.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { findElectron } from '../src/commands/init-electron-find.ts'
import type { Found } from '../src/commands/init-electron-find.ts'
import { electronMainOf } from '../src/commands/init-electron-files.ts'
import { main } from '../src/main.ts'
import type { Io } from '../src/main.ts'
import { listProject } from '../src/project-files.ts'
import * as words from '../src/words.ts'
import { writeFolder } from './docs-pages-support.ts'

type Files = Readonly<Record<string, string>>
const PAGE = '<!doctype html>\n<body><script type="module" src="./main.js"></script></body>\n'
const lines = (...rows: string[]): string => `${rows.join('\n')}\n`

/** What init finds in a project of `files`, whose package.json is `pkg` with `electron` among its dependencies and `dev` beside it. */
function find (pkg: Record<string, unknown>, files: Files, ...dev: string[]): Found {
  const own = { name: 'app', version: '1.0.0', ...pkg, devDependencies: Object.fromEntries(['electron', ...dev].map((name) => [name, '6.0.0'])) }
  const root = writeFolder({ 'package.json': JSON.stringify(own), ...files })
  return findElectron(root, own, listProject(root), electronMainOf(root, own))
}

/** A main whose first window loads `load`, with `head` before it. */
const mainThat = (load: string, ...head: string[]): string => lines("import { app, BrowserWindow } from 'electron'", "import path, { join } from 'node:path'", ...head, `app.whenReady().then(() => { const win = new BrowserWindow({}); win.${load} })`)

describe('the page each tool writes', () => {
  it('is electron-vite\'s, with main and the preload from the folders it takes, and with folders of the config\'s own', () => {
    const files = {
      'electron.vite.config.ts': "import { defineConfig, externalizeDepsPlugin } from 'electron-vite'\nexport default defineConfig({ main: { plugins: [externalizeDepsPlugin()] }, preload: {}, renderer: {} })\n",
      'src/main/index.ts': mainThat("loadFile(join(__dirname, '../renderer/index.html'))").replace('({})', "({ webPreferences: { preload: join(__dirname, '../preload/index.js') } })"),
      'src/preload/index.ts': "import { contextBridge } from 'electron'\ncontextBridge.exposeInMainWorld('api', {})\n",
      'src/renderer/index.html': PAGE
    }
    const found = find({ main: './out/main/index.js', scripts: { build: 'electron-vite build', dev: 'electron-vite dev' } }, files, 'electron-vite', 'vite')
    expect([found.main?.path, found.preload?.path, found.page, found.build]).toEqual(['src/main/index.ts', 'src/preload/index.ts', 'out/renderer/index.html', 'npm run build'])
    expect(found.start?.command, 'its dev command starts Electron, so init makes one').toBe('node orivon.start.mjs')

    const moved = find({ main: 'dist/main/main.js' }, {
      'electron.vite.config.mjs': "export default { main: { build: { outDir: 'dist/main', lib: { entry: 'app/main.js' } } }, renderer: { root: 'app/ui', build: { outDir: 'dist/ui', rollupOptions: { input: { main: 'app/ui/main/index.html', settings: 'app/ui/settings/index.html' } } } } }\n",
      'app/main.js': mainThat('loadFile(pageOf(name))', "const pageOf = (name) => join(__dirname, '../ui', name)", 'const name = process.argv[2]'),
      'app/ui/main/index.html': PAGE,
      'app/ui/settings/index.html': PAGE
    }, 'electron-vite', 'vite')
    expect([moved.main?.path, moved.page], 'the folder is written out and the page is told when it runs').toEqual(['app/main.js', 'dist/ui/main/index.html'])
  })

  it('is Electron Forge\'s with its plugin for Vite, by the globals the plugin puts in main', () => {
    const found = find({ main: '.vite/build/main.js', scripts: { start: 'electron-forge start', make: 'electron-forge make' } }, {
      'forge.config.ts': "import { VitePlugin } from '@electron-forge/plugin-vite'\nexport default { plugins: [new VitePlugin({ build: [{ entry: 'src/main.ts', config: 'vite.main.config.ts', target: 'main' }, { entry: 'src/preload.ts', config: 'vite.preload.config.ts', target: 'preload' }], renderer: [{ name: 'main_window', config: 'vite.renderer.config.ts' }] })] }\n",
      'vite.main.config.ts': 'export default {}\n',
      'vite.preload.config.ts': 'export default {}\n',
      'vite.renderer.config.ts': 'export default {}\n',
      'index.html': PAGE,
      'src/main.ts': mainThat('loadFile(path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`))'),
      'src/preload.ts': '\n'
    }, 'vite')
    expect([found.main?.path, found.page]).toEqual(['src/main.ts', '.vite/renderer/main_window/index.html'])
    expect(found.build, 'Forge has no command that builds and packages nothing').toBe('vite build --config vite.renderer.config.ts --base ./ --outDir .vite/renderer/main_window')
    expect(found.start?.command).toBe('vite --config vite.renderer.config.ts')
  })

  it('is Electron Forge\'s with its plugin for webpack', () => {
    const found = find({ main: '.webpack/main' }, {
      'forge.config.js': "module.exports = { plugins: [{ name: '@electron-forge/plugin-webpack', config: { mainConfig: './webpack.main.config.js', renderer: { config: './webpack.renderer.config.js', entryPoints: [{ html: './src/index.html', js: './src/renderer.js', name: 'main_window', preload: { js: './src/preload.js' } }] } } }] }\n",
      'webpack.main.config.js': "module.exports = { entry: './src/main.js' }\n",
      'webpack.renderer.config.js': 'module.exports = {}\n',
      'src/main.js': mainThat('loadURL(MAIN_WINDOW_WEBPACK_ENTRY)'),
      'src/index.html': PAGE,
      'src/renderer.js': '\n',
      'src/preload.js': '\n'
    }, 'webpack')
    expect([found.main?.path, found.page]).toEqual(['src/main.js', '.webpack/renderer/main_window/index.html'])
  })

  it('is Vite\'s beside the plugin that builds main, and its own dev script, which starts Electron, is not taken', () => {
    const found = find({ main: 'dist-electron/main.js', scripts: { dev: 'vite', build: 'tsc && vite build && electron-builder' } }, {
      'vite.config.ts': "import { defineConfig } from 'vite'\nimport electron from 'vite-plugin-electron/simple'\nexport default defineConfig({ plugins: [electron({ main: { entry: 'electron/main.ts' }, preload: { input: 'electron/preload.ts' } })] })\n",
      'index.html': PAGE,
      'electron/main.ts': mainThat("loadFile(path.join(RENDERER_DIST, 'index.html'))", "process.env.APP_ROOT = path.join(__dirname, '..')", "export const RENDERER_DIST = path.join(process.env.APP_ROOT, 'dist')"),
      'electron/preload.ts': '\n'
    }, 'vite', 'vite-plugin-electron')
    expect([found.main?.path, found.page, found.build, found.start?.command]).toEqual(['electron/main.ts', 'dist/index.html', 'vite build', 'node orivon.start.mjs'])
    expect(found.start?.script?.text).toContain('vite-plugin-electron')
  })

  it.each([
    ['Create React App', { main: 'public/electron.js' }, { 'public/electron.js': mainThat("loadURL(isDev ? 'http://localhost:3000' : `file://${path.join(__dirname, '../build/index.html')}`)"), 'public/index.html': PAGE }, ['react-scripts'], 'build/index.html'],
    ['Angular', { main: 'app/main.js' }, { 'angular.json': JSON.stringify({ projects: { app: { architect: { build: { builder: '@angular/build:application', options: { outputPath: 'dist/app' } } } } } }), 'app/main.ts': mainThat("loadURL(new URL(path.join('file:', __dirname, '../dist/app/browser/index.html')).href)"), 'src/index.html': PAGE }, ['@angular/core'], 'dist/app/browser/index.html'],
    ['Vue\'s command line', { main: 'background.js', scripts: { build: 'vue-cli-service build' } }, { 'src/background.js': mainThat("loadURL('app://./index.html')"), 'public/index.html': PAGE }, ['@vue/cli-service', 'vue-cli-plugin-electron-builder'], 'dist/index.html'],
    ['Nextron', { main: 'app/background.js' }, { 'main/background.ts': mainThat("loadURL('app://./home')"), 'renderer/pages/home.tsx': '\n', 'renderer/pages/next.tsx': '\n' }, ['nextron'], 'app/home.html'],
    ['Parcel', { main: 'main.js', scripts: { build: 'parcel build ui/index.html --dist-dir out' } }, { 'main.js': mainThat("loadFile('out/index.html')"), 'ui/index.html': PAGE }, ['parcel'], 'out/index.html']
  ] as [string, Record<string, unknown>, Files, string[], string][])('is that of %s', (_name, pkg, files, dev, page) => {
    expect(find(pkg, files, ...dev).page).toBe(page)
  })

  it('is webpack\'s where the folder is written after the config, comes from a file of its own, or stands in a merged config', () => {
    const app = { 'src/main/index.js': mainThat("loadFile(join(__dirname, '../page/index.html'))"), 'src/index.html': PAGE }
    const later = find({ main: 'out/main/index.js' }, { ...app, 'webpack.config.js': "const path = require('path')\nconst HtmlWebpackPlugin = require('html-webpack-plugin')\nconst config = { output: {}, plugins: [new HtmlWebpackPlugin({ template: 'src/index.html' })] }\nconfig.output = { path: path.join(__dirname, 'out/page') }\nmodule.exports = config\n" })
    expect(later.page).toBe('out/page/index.html')
    const merged = find({ main: 'out/main/index.js' }, {
      ...app,
      'configs/paths.js': "const path = require('path')\nmodule.exports = { page: path.join(__dirname, '../out/page') }\n",
      'configs/base.js': "module.exports = { output: { path: process.env.NODE_ENV === 'test' ? 'e2e' : undefined } }\n",
      'configs/webpack.config.page.js': "const { merge } = require('webpack-merge')\nconst HtmlWebpackPlugin = require('html-webpack-plugin')\nconst paths = require('./paths')\nmodule.exports = merge(require('./base'), { output: { path: paths.page }, plugins: [new HtmlWebpackPlugin()] })\n"
    })
    expect(merged.page).toBe('out/page/index.html')
  })
})

describe('the page main loads', () => {
  it.each([
    ['through a function of another file', { 'main.js': mainThat("loadURL(resolveHtml('index.html'))", "import { resolveHtml } from './util.js'"), 'util.js': "import path from 'node:path'\nexport function resolveHtml (name) {\n  if (process.env.PORT) return `http://localhost:${process.env.PORT}/${name}`\n  return `file://${path.resolve(__dirname, 'ui', name)}`\n}\n" }],
    ['from a constant of another file', { 'main.js': mainThat('loadURL(config.WINDOW)', "import config from './config.js'"), 'config.js': "import path from 'node:path'\nexport default { WINDOW: 'file://' + path.join(__dirname, 'ui', 'index.html') }\n" }],
    ['with url.format', { 'main.js': mainThat("loadURL(url.format({ pathname: path.join(__dirname, 'ui/index.html'), protocol: 'file:', slashes: true }))", "import url from 'node:url'") }],
    ['as an address made of a path, with a query told when it runs', { 'main.js': mainThat('loadURL(`${pathToFileURL(join(__dirname, "ui/index.html")).href}?lang=${app.getLocale()}`)', "import { pathToFileURL } from 'node:url'") }],
    ['with new URL and import.meta.url', { 'main.js': mainThat("loadURL(new URL('./ui/index.html', import.meta.url).href)") }],
    ['from a field of a class', { 'main.js': lines("import { app, BrowserWindow } from 'electron'", 'class Shell {', "  #page = 'ui/index.html'", '  open () { new BrowserWindow({}).loadFile(this.#page) }', '}', 'app.whenReady().then(() => new Shell().open())') }],
    ['given to the function that opens the window', { 'main.js': lines("import { app, BrowserWindow } from 'electron'", 'function open (page) { new BrowserWindow({}).loadFile(page) }', "app.whenReady().then(() => open('ui/index.html'))") }]
  ] as [string, Files][])('is found %s', (_name, files) => {
    const found = find({ main: 'main.js' }, { ...files, 'ui/index.html': PAGE, 'other/index.html': PAGE })
    expect([found.page, found.pageBy?.by]).toEqual(['ui/index.html', 'load'])
  })

  it('is the first window\'s, not that of a splash, a settings window or a page of tests', () => {
    const files = {
      'main.js': lines("import { app, BrowserWindow } from 'electron'", 'app.whenReady().then(() => {', "  new BrowserWindow({}).loadFile('ui/splash.html')", "  new BrowserWindow({}).loadFile('ui/settings/index.html')", "  new BrowserWindow({}).loadFile('ui/app.html')", '})'),
      'ui/splash.html': PAGE,
      'ui/settings/index.html': PAGE,
      'ui/app.html': PAGE,
      'test/index.html': PAGE
    }
    expect(find({ main: 'main.js' }, files).page).toBe('ui/app.html')
  })

  it('is the one a config writes at that path of the packaged app, where main\'s own folder is another before the build', () => {
    const found = find({ main: './.dev/main.js' }, {
      'src/main/main.ts': mainThat("loadURL(`file://${path.resolve(__dirname, '../renderer/', 'index.html')}`)"),
      'vite.config.ts': "export default { root: 'src/renderer', build: { outDir: '../../release/app/dist/renderer' } }\n",
      'src/renderer/index.html': PAGE
    }, 'vite')
    expect([found.main?.path, found.page]).toEqual(['src/main/main.ts', 'release/app/dist/renderer/index.html'])
  })

  it('is the file its own scheme answers with, by the handler or by the folder it is told to serve', () => {
    const handled = find({ main: 'main.js' }, {
      'main.js': mainThat("loadURL('app://main')", "import { protocol, net } from 'electron'", "protocol.handle('app', (request) => net.fetch('file://' + path.join(__dirname, 'web-build', new URL(request.url).pathname)))"),
      'web-build/index.html': PAGE
    })
    expect([handled.page, handled.pageBy?.by, handled.pageBy?.scheme]).toEqual(['web-build/index.html', 'scheme', 'app'])
    const served = find({ main: 'main.js' }, { 'main.js': mainThat("loadURL('app://-')", "import serve from 'electron-serve'", "serve({ directory: 'public' })"), 'public/index.html': PAGE })
    expect([served.page, served.pageBy?.by]).toEqual(['public/index.html', 'scheme'])
  })

  it('is asked to be checked where nothing init reads writes it, and where it is only the one page of the source', () => {
    const unseen = find({ main: 'main.js' }, { 'main.js': mainThat("loadFile('made/index.html')") })
    expect([unseen.page, unseen.pageBy?.known]).toEqual(['made/index.html', false])
    const only = find({ main: 'main.js' }, { 'main.js': mainThat('loadURL(startOf(process.argv))', "import { startOf } from 'some-package'"), 'src/index.html': PAGE })
    expect([only.page, only.pageBy?.by]).toEqual(['src/index.html', 'file'])
  })

  it('is none for a window that opens an address of the web, and for one whose only page is a second window\'s', () => {
    const remote = find({ main: 'main.js' }, { 'main.js': mainThat("loadURL('https://example.com/app')"), 'index.html': PAGE })
    expect([remote.page, remote.remote]).toEqual([undefined, true])
    const second = find({ main: 'main.js' }, { 'main.js': lines("import { app, BrowserWindow, ipcMain } from 'electron'", "app.whenReady().then(() => new BrowserWindow({}).loadFile('splash/index.html'))", "ipcMain.on('open', (_event, address) => new BrowserWindow({}).loadURL(address))"), 'splash/index.html': PAGE })
    expect(second.page).toBeUndefined()
  })
})

describe('the main process', () => {
  it('is told by what it does where package.json names a built file no config writes', () => {
    const found = find({ main: 'build/main.js' }, { 'src/desktop/main.ts': mainThat("loadFile('index.html')"), 'src/desktop/menu.ts': "import { Menu } from 'electron'\nexport const menu = Menu\n", 'index.html': PAGE })
    expect([found.main?.path, found.page]).toEqual(['src/desktop/main.ts', 'index.html'])
  })

  it('is that of the package.json the app is packaged with, where its own names none', () => {
    const pkg = { name: 'app', devDependencies: { electron: '43.4.0' } }
    const root = writeFolder({ 'package.json': JSON.stringify(pkg), 'app/package.json': JSON.stringify({ name: 'app', main: 'main.js' }), 'app/main.js': mainThat("loadFile(path.join(app.getAppPath(), 'index.html'))"), 'app/index.html': PAGE })
    expect(electronMainOf(root, pkg)).toBe('app/main.js')
    const found = findElectron(root, pkg, listProject(root), 'app/main.js')
    expect([found.main?.path, found.page]).toEqual(['app/main.js', 'app/index.html'])
    expect(electronMainOf(writeFolder({ 'package.json': JSON.stringify(pkg) }), pkg), 'a project that only tests with Electron is no app').toBeUndefined()
  })
})

describe('the build', () => {
  it('is never a script that builds on the way to something else', () => {
    const found = find({ main: 'main.js', scripts: { 'test:e2e': 'npm run pack:page && playwright test', 'pack:page': 'vite build', 'lint:fix': 'vite build && eslint --fix' } }, { 'main.js': mainThat("loadFile('dist/index.html')"), 'vite.config.js': 'export default {}\n', 'index.html': PAGE }, 'vite')
    expect([found.page, found.build]).toEqual(['dist/index.html', 'npm run pack:page'])
  })
})

describe('the start init makes', () => {
  async function init (root: string): Promise<{ code: number, out: string[] }> {
    const out: string[] = []
    const io: Io = { cwd: root, env: { PATH: '/nonexistent' }, out: (line) => out.push(line), err: (line) => out.push(line) }
    return { code: await main(['init'], io), out }
  }
  const app = {
    'package.json': JSON.stringify({ name: 'app', version: '1.0.0', main: 'out/main/index.js', scripts: { build: 'electron-vite build' }, devDependencies: { electron: '43.4.0', 'electron-vite': '6.0.0', vite: '8.0.0' } }),
    'electron.vite.config.js': 'export default { main: {}, renderer: {} }\n',
    'src/main/index.js': mainThat("loadFile(join(__dirname, '../renderer/index.html'))"),
    'src/renderer/index.html': PAGE
  }

  it('is written with its script beside orivon.json, and said to be init\'s', async () => {
    const root = writeFolder(app)
    const ran = await init(root)
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(ran.out).toContain(words.electronWrote(['orivon.json', 'orivon.start.mjs']))
    expect(ran.out.find((line) => line.startsWith('  start '))).toContain(words.electronStartMade)
    expect((JSON.parse(readFileSync(join(root, 'orivon.json'), 'utf8')) as { electron: { start: string } }).electron.start).toBe('node orivon.start.mjs')
    expect(existsSync(join(root, 'orivon.start.mjs'))).toBe(true)
  })

  it('leaves a script of that name as it is', async () => {
    const root = writeFolder({ ...app, 'orivon.start.mjs': '// mine\n' })
    expect((await init(root)).code).toBe(0)
    expect(readFileSync(join(root, 'orivon.start.mjs'), 'utf8')).toBe('// mine\n')
  })

  it('is left out where a script of package.json serves the page alone', async () => {
    const found = find({ main: 'main.js', scripts: { 'dev:page': 'vite --port 4000', dev: 'concurrently "npm:dev:page" "electron ."' } }, { 'main.js': mainThat("loadFile('dist/index.html')"), 'vite.config.js': 'export default {}\n', 'index.html': PAGE }, 'vite')
    expect(found.start).toEqual({ command: 'npm run dev:page', address: 'http://localhost:4000' })
  })
})
