// The small projects the tests of the pages describe: one script that uses a permission, one that a permission cannot be
// read from, the four calls of the support report a page prints, the React project of the first section, what each framework's
// template builds with, and a folder shaped like the Electron app the port page walks through.
import { plainSite, placed } from './docs-pages-support.ts'

export interface PermissionFixture {
  /** Source that uses the permission with values written in it. */
  code: string
  /** The script's name when it is not plain JavaScript. */
  script?: string
  /** What detection puts at the permission's path for `code`. */
  value: unknown
  /** Source that the page says is not detected (a value not written in the code); absent where the permission is always or never detected. */
  hidden?: string
  /** A permission that `code` also uses and detection does find, for a permission that is never detected: a row that passes only when detection ran. */
  control?: string
}

/** One use for each of the thirteen permissions of the table, keyed by the name the table gives. */
export const PERMISSIONS: Readonly<Record<string, PermissionFixture>> = {
  'net.https.connect': { code: "import https from 'node:https'\nhttps.get('https://api.example.com/v1')\n", value: ['api.example.com:443'], hidden: "import https from 'node:https'\nhttps.get(process.argv[2])\n" },
  'net.tcp.connect': { code: "import net from 'node:net'\nnet.connect(6667, 'irc.libera.chat')\n", value: ['irc.libera.chat:6667'], hidden: "import net from 'node:net'\nnet.connect(Number(process.argv[2]), process.argv[3])\n" },
  'net.tcp.listen': { code: "import http from 'node:http'\nhttp.createServer(() => undefined).listen(8080, '127.0.0.1')\n", value: { local: ['8080'] }, hidden: "import http from 'node:http'\nhttp.createServer(() => undefined).listen(Number(process.argv[2]))\n" },
  'net.udp.bind': { code: "import dgram from 'node:dgram'\ndgram.createSocket('udp4').bind(6881, '127.0.0.1')\n", value: { local: ['6881'] }, hidden: "import dgram from 'node:dgram'\ndgram.createSocket('udp4').bind(Number(process.argv[2]))\n" },
  'net.udp.send': { code: "import dgram from 'node:dgram'\ndgram.createSocket('udp4').send('x', 6881, 'router.example.com')\n", value: ['router.example.com:6881'], hidden: "import dgram from 'node:dgram'\ndgram.createSocket('udp4').send('x', Number(process.argv[2]), process.argv[3])\n" },
  'fs': { code: "import fs from 'node:fs'\nfs.existsSync('a')\n", value: {} },
  'secrets': { code: "import { safeStorage } from 'electron'\nsafeStorage.encryptString('x')\n", value: {} },
  'fetch': { code: "await orivon.fetch('docs.orivonstack.eth')\n", value: {} },
  'web.embed': { code: "document.body.innerHTML = '<webview src=\"https://example.com\"></webview>'\n", value: { origins: ['https://example.com'] }, hidden: "document.body.innerHTML = `<webview src=\"${location.hash.slice(1)}\"></webview>`\n" },
  'media': { code: "await navigator.mediaDevices.getUserMedia({ video: true, audio: true })\nawait navigator.mediaDevices.getDisplayMedia()\n", value: { camera: true, microphone: true, screen: true } },
  'integrations': { code: "await orivon.getStandards()\n", value: { list: true } },
  'devices': { code: "import fs from 'node:fs'\nfs.existsSync('a')\nawait navigator.hid.requestDevice({ filters: [{ vendorId: 4660 }] })\n", value: undefined, control: 'fs' },
  'protocols': { code: "import { app } from 'electron'\napp.setAsDefaultProtocolClient('magnet')\n", value: ['magnet'], hidden: "import { app } from 'electron'\napp.setAsDefaultProtocolClient(process.argv[2])\n" }
}

/** The sites the seven rows of "What detection cannot see" describe, in the table's order, with the warning each one gives. */
export const CANNOT_SEE: readonly { kind: string, code: string, extra?: Record<string, string> }[] = [
  { kind: 'host', code: "import net from 'node:net'\nnet.connect(6667, prompt('Which server?'))\n" },
  { kind: 'port', code: "import net from 'node:net'\nimport settings from './settings.json'\nnet.connect(settings.port, 'irc.libera.chat')\n", extra: { 'settings.json': '{ "port": 6667 }\n' } },
  { kind: 'built-address', code: "import net from 'node:net'\nconst host = ['irc', 'libera', 'chat'].join('.')\nnet.connect(6667, host)\n" },
  { kind: 'network-reach', code: "import http from 'node:http'\nhttp.createServer(() => undefined).listen(8080, process.env.HOST)\n" },
  { kind: 'webview', code: "document.body.innerHTML = '<webview src=\"' + prompt('Which site?') + '\"></webview>'\n" },
  { kind: 'quota', code: "import fs from 'node:fs'\nfs.writeFileSync('big.bin', new Uint8Array(512 * 1024 * 1024))\n" },
  { kind: 'not-declared', code: "import { fork } from 'node:child_process'\nfork(prompt('Which script?'))\n" }
]

/** A project that makes the four calls of the support report the Web3sites page prints, each on the line and in the file the page names. */
export function reportSite (): Record<string, string> {
  return {
    ...plainSite("import './api.ts'\nimport './settings.ts'\nimport './mail.ts'\nimport './About.tsx'\n", 'src/main.ts'),
    'src/api.ts': placed({ 1: "import { net } from 'electron'", 8: "net.request('https://api.example.com/items')" }),
    'src/settings.ts': placed({ 1: "import { readFileSync } from 'node:fs'", 4: "readFileSync('settings.json', 'utf8')" }),
    'src/mail.ts': placed({ 1: "import tls from 'node:tls'", 21: "tls.connect({ host: 'mail.example.com', port: 993, minVersion: 'TLSv1.3' })" }),
    'src/About.tsx': placed({ 1: "import os from 'node:os'", 9: 'os.hostname()' })
  }
}

/**
 * `react` and `react-dom` as far as the React project below imports them: the names, each doing the least it can. `useEffect` runs its
 * effect, as React does, so that a bundler keeps the effect's code rather than dropping it as never called.
 */
const REACT_STAND_IN: Readonly<Record<string, string>> = {
  'node_modules/react/package.json': JSON.stringify({ name: 'react', version: '19.0.0', type: 'module', exports: { '.': './index.js', './jsx-runtime': './jsx-runtime.js' } }),
  'node_modules/react/index.js': 'export const useState = (value) => [value, () => undefined]\nexport const useEffect = (effect) => { effect() }\n',
  'node_modules/react/jsx-runtime.js': "export const Fragment = Symbol.for('react.fragment')\nexport const jsx = (type, props) => ({ type, props })\nexport const jsxs = jsx\n",
  'node_modules/react-dom/package.json': JSON.stringify({ name: 'react-dom', version: '19.0.0', type: 'module', exports: { './client': './client.js' } }),
  'node_modules/react-dom/client.js': 'export const createRoot = () => ({ render: () => undefined })\n'
}

/**
 * The React project of the Web3sites page's first section as `init` leaves it (`orivon.json` names the framework), with `app` as its
 * `src/App.tsx`. This repository installs no React, so `react` and `react-dom` are stand-ins that export what the entry and the example
 * import: Vite compiles and bundles the project as it does a real one, and what React does in the page is part of no row.
 */
export function reactProject (app: string): Record<string, string> {
  return {
    'orivon.json': '{ "framework": "react" }\n',
    'package.json': JSON.stringify({ name: 'acme-shop', version: '1.0.0', dependencies: { react: '19.0.0', 'react-dom': '19.0.0' } }),
    'index.html': '<!doctype html>\n<html><head><title>Acme shop</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>\n',
    'src/main.tsx': "import { createRoot } from 'react-dom/client'\nimport App from './App.tsx'\n\ncreateRoot(document.getElementById('root')!).render(<App />)\n",
    'src/App.tsx': app,
    ...REACT_STAND_IN
  }
}

/**
 * What a framework's template builds with that a unit test cannot install, by the name of each package in `node_modules`, and the
 * router its entry imports, if any. The checker is the type check the project runs on its own files (`tsc` reads no `.vue` or
 * `.svelte` file), and `types` the packages of types its `tsconfig.json` and its files name beside Node's.
 */
export const TEMPLATE_PACKAGES: Readonly<Record<string, { build: string[], router?: string, checker: string[], types: string[] }>> = {
  react: { build: ['vite', '@vitejs/plugin-react', 'react', 'react-dom'], router: 'react-router', checker: [], types: ['@types/react', '@types/react-dom'] },
  vue: { build: ['vite', '@vitejs/plugin-vue', 'vue'], router: 'vue-router', checker: ['vue-tsc'], types: [] },
  svelte: { build: ['vite', '@sveltejs/vite-plugin-svelte', 'svelte'], checker: ['svelte-check'], types: [] },
  next: { build: ['next', 'react', 'react-dom'], checker: [], types: ['@types/react', '@types/react-dom'] }
}

/**
 * The routers the React and Vue templates' entries import, as far as they import them, for a project built from fixture modules that
 * hold none: the example is the component the route shows, and what the router does in the page is part of no row.
 */
export const ROUTER_STAND_INS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'react-router': {
    'package.json': JSON.stringify({ name: 'react-router', version: '0.0.0', type: 'module', exports: { '.': { types: './index.d.ts', default: './index.js' } } }),
    'index.js': 'export const createHashRouter = (routes) => ({ routes })\nexport const RouterProvider = ({ router }) => router.routes[0].element\n',
    'index.d.ts': "import type { ReactNode } from 'react'\nexport interface Route { path: string, element: ReactNode }\nexport declare function createHashRouter (routes: Route[]): { routes: Route[] }\nexport declare function RouterProvider (props: { router: { routes: Route[] } }): ReactNode\n"
  },
  'vue-router': {
    'package.json': JSON.stringify({ name: 'vue-router', version: '0.0.0', type: 'module', exports: { '.': { types: './index.d.ts', default: './index.js' } } }),
    'index.js': "export const createWebHashHistory = () => ({})\nexport const createRouter = (options) => ({ options, install: () => undefined })\nexport const RouterView = { name: 'RouterView', render: () => null }\n",
    'index.d.ts': "import type { Component, Plugin } from 'vue'\nexport declare function createWebHashHistory (): object\nexport declare function createRouter (options: { history: object, routes: { path: string, component: Component }[] }): Plugin\nexport declare const RouterView: Component\n"
  }
}

/** An Electron app laid out as FreeTube's repository is: webpack configurations for the main process, the preload and the page, and a package manager. */
export function freetubeConfig (): Record<string, string> {
  const config = (name: string, entry: string): string => `module.exports = { name: '${name}', entry: { ${name}: path.join(__dirname, '${entry}') } }\n`
  return {
    'package.json': JSON.stringify({ name: 'freetube', version: '0.0.0', main: './dist/main.js', packageManager: 'pnpm@10.0.0', scripts: { dev: 'node _scripts/dev-runner.js', pack: 'run-p pack:main pack:preload pack:renderer', 'pack:main': 'webpack --config _scripts/webpack.main.config.js', 'pack:preload': 'webpack --config _scripts/webpack.preload.config.js', 'pack:renderer': 'webpack --config _scripts/webpack.renderer.config.js' }, devDependencies: { electron: '^43.4.0' } }, null, 2),
    'pnpm-lock.yaml': 'lockfileVersion: 9\n',
    '_scripts/webpack.main.config.js': config('main', '../src/main/index.js'),
    '_scripts/webpack.preload.config.js': config('preload', '../src/preload/main.js'),
    '_scripts/webpack.renderer.config.js': "module.exports = { name: 'renderer', output: { path: path.join(__dirname, '../dist') }, plugins: [new HtmlWebpackPlugin({ filename: 'index.html' })] }\n",
    'src/main/index.js': `import { ipcMain } from 'electron'\n${Array.from({ length: 28 }, (_none, index) => `ipcMain.handle('ft:${String(index)}', () => ${String(index)})`).join('\n')}\n`,
    'src/preload/main.js': "import { contextBridge } from 'electron'\nconst api = {}\ncontextBridge.exposeInMainWorld('ftElectron', api)\n"
  }
}

/** FreeTube's repository with a built page, `dist/renderer.js`, that writes the three hosts its code reaches: the page's own searches, its release check and its list of Invidious instances. */
export function freetubeRenderer (): Record<string, string> {
  return {
    ...freetubeConfig(),
    'dist/index.html': '<!doctype html>\n<html><body><script src="./renderer.js"></script></body></html>\n',
    'dist/renderer.js': [
      "fetch('https://www.youtube.com/youtubei/v1/search', { method: 'POST' })",
      "fetch('https://api.github.com/repos/freetubeapp/freetube/releases')",
      "fetch('https://api.invidious.io/instances.json')",
      ''
    ].join('\n')
  }
}

/** The files of FreeTube's repository that hold the five calls of the port page's report, on the lines the page names. */
export function freetubeCalls (): Record<string, string> {
  return {
    ...freetubeConfig(),
    'src/main/index.js': placed({
      1: "import { BrowserWindow, Tray, protocol, session } from 'electron'",
      2: "import './externalPlayer.js'",
      553: 'session.defaultSession.setProxy({ proxyRules: proxyUrl })',
      673: "protocol.handle('imagecache', () => new Response())",
      1011: 'new BrowserWindow({})',
      1091: "new Tray('icon.png')"
    }),
    'src/main/externalPlayer.js': placed({ 1: "import { spawn } from 'node:child_process'", 193: "spawn('mpv', [])" })
  }
}

const BUILD_SCRIPT = [
  "const fs = require('node:fs')",
  "fs.mkdirSync('dist', { recursive: true })",
  "fs.writeFileSync('dist/index.html', '<!doctype html><html><body><script src=\"./page.js\"></script></body></html>')",
  "fs.writeFileSync('dist/page.js', 'document.title = \"app\"')",
  ''
].join('\n')

/** A small Electron app with a build command that writes its page: the folder an `electron` block of `orivon.json` describes. */
export function electronSite (extra: Readonly<Record<string, string>> = {}, electron: Readonly<Record<string, unknown>> = {}): Record<string, string> {
  return {
    'package.json': JSON.stringify({ name: 'toy-app', version: '1.0.0', main: 'main.js' }),
    'orivon.json': JSON.stringify({ electron: { main: 'main.js', preload: 'preload.js', page: 'dist/index.html', build: 'node build.js', ...electron } }),
    'build.js': BUILD_SCRIPT,
    'main.js': "const { app, BrowserWindow } = require('electron')\napp.whenReady().then(() => new BrowserWindow({}).loadFile('dist/index.html'))\n",
    'preload.js': "const { contextBridge } = require('electron')\ncontextBridge.exposeInMainWorld('toy', {})\n",
    ...extra
  }
}

/** The folder of FreeTube's five calls with an `orivon.json` that builds a page, so `start` can run: the port page's second report. */
export function freetubeProject (): Record<string, string> {
  return {
    ...freetubeCalls(),
    'orivon.json': JSON.stringify({ electron: { main: 'src/main/index.js', preload: 'src/preload/main.js', page: 'dist/index.html', build: 'node build.js', files: ['external-player-map.json'] } }),
    'external-player-map.json': '{}\n',
    'build.js': BUILD_SCRIPT
  }
}

/** A folder `init` takes for an Angular project: one project in `angular.json`, so `ng build` would write `dist/demo-app/browser`. */
export const ANGULAR_PROJECT: Readonly<Record<string, string>> = {
  'angular.json': '{ "projects": { "demo-app": {} } }\n',
  'package.json': '{ "name": "ng-app", "version": "0.0.0", "dependencies": { "@angular/core": "^20.0.0" } }\n',
  'src/index.html': '<!doctype html>\n<title>ng</title>\n'
}
