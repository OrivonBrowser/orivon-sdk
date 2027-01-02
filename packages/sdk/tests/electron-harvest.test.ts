// What the app's own bundler would replace in the main process and the preload, read from the app's config in a process of
// its own: webpack's DefinePlugin, EnvironmentPlugin and resolve.alias, Vite's define, resolve.alias and import.meta.env,
// electron-vite's two sections, and the names Electron Forge's plugins define. Each fixture is a small app with a stand-in for
// the tool its config loads; a config that throws, ends its process or never answers is a warning, and the build goes on.
import { existsSync, mkdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { APP_PATH } from '../src/electron/app.ts'
import { bundleParts } from '../src/electron/bundles.ts'
import { harvestApp } from '../src/electron/harvest.ts'
import type { Finding } from '../src/findings.ts'
import type { ElectronSettings, Project } from '../src/project.ts'
import * as words from '../src/words.ts'
import { bootShim, recordingBundler } from './electron-support.ts'
import { folder, projectOf } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 300_000 })

/** A stand-in for webpack: the two plugins keep what they are given under the names webpack's own keep it. */
const WEBPACK = {
  'node_modules/webpack/package.json': '{ "name": "webpack", "version": "0.0.0", "main": "index.js" }',
  'node_modules/webpack/index.js': [
    'class DefinePlugin { constructor (definitions) { this.definitions = definitions } }',
    'class EnvironmentPlugin {',
    '  constructor (...keys) {',
    '    const [first] = keys',
    '    const listed = keys.length === 1 && Array.isArray(first)',
    '    const defaults = keys.length === 1 && !listed && typeof first === "object"',
    '    this.keys = listed ? first : defaults ? Object.keys(first) : keys',
    '    this.defaultValues = defaults ? first : {}',
    '  }',
    '}',
    'module.exports = { DefinePlugin, EnvironmentPlugin }',
    ''
  ].join('\n')
}

/** A stand-in for Vite: `defineConfig` answers what it is given. */
const VITE = {
  'node_modules/vite/package.json': '{ "name": "vite", "version": "0.0.0", "type": "module", "exports": "./index.js" }',
  'node_modules/vite/index.js': 'export const defineConfig = (config) => config\n'
}

const BUNDLED = { name: 'bundled-app', version: '1.0.0', main: './dist/main.js' }

/** An app whose own build bundles `src/main.js` and `src/preload.js` into `dist/`. */
function app (files: Readonly<Record<string, string>>, scripts: Readonly<Record<string, string>> = {}, electron: Readonly<Record<string, unknown>> = {}): { project: Project, electron: ElectronSettings } {
  const project = projectOf({
    'package.json': JSON.stringify({ ...BUNDLED, scripts }),
    'orivon.json': JSON.stringify({ electron: { main: 'src/main.js', preload: 'src/preload.js', page: 'dist/index.html', ...electron } }),
    'src/main.js': "require('electron')\n",
    'src/preload.js': "require('electron')\n",
    ...files
  })
  return { project, electron: project.settings.electron as ElectronSettings }
}

const lines = (findings: readonly Finding[], level: Finding['level']): string[] => findings.filter((finding) => finding.level === level).map((finding) => `${finding.file}: ${finding.what}`)

const WEBPACK_MAIN = [
  "const path = require('path')",
  "const webpack = require('webpack')",
  'module.exports = {',
  "  name: 'main',",
  "  target: 'electron-main',",
  "  entry: { main: path.join(__dirname, '../src/main.js') },",
  "  output: { path: path.join(__dirname, '../dist'), filename: '[name].js' },",
  "  resolve: { alias: { 'colors$': path.join(__dirname, 'few-colors.json'), '@lib': path.join(__dirname, '../src/lib'), fsevents: false, './local': '/elsewhere' } },",
  '  plugins: [',
  '    new webpack.DefinePlugin({',
  "      'process.platform': `'${process.platform}'`,",
  "      'process.env.IS_MAIN': true,",
  "      APP_LABEL: JSON.stringify('Toy'),",
  "      QUOTED: \"'single'\",",
  "      BUILT_AT: 'Date.now()',",
  '      LIMITS: { max: 3, name: \'"n"\' },',
  "      WHERE: JSON.stringify(process.cwd()),",
  "      MODE: JSON.stringify(process.env.NODE_ENV),",
  "      'typeof window': JSON.stringify('undefined'),",
  '      MADE: () => 1',
  '    }),',
  "    new webpack.EnvironmentPlugin({ CHANNEL: 'stable' })",
  '  ]',
  '}',
  ''
].join('\n')

describe('the settings of an app that webpack builds', () => {
  const files = { ...WEBPACK, 'build/webpack.main.config.js': WEBPACK_MAIN, 'build/few-colors.json': '{ "red": 1 }\n' }
  const scripts = { 'pack:main': 'webpack --mode=production --config build/webpack.main.config.js' }

  it('are the values of its DefinePlugin and EnvironmentPlugin and the aliases of resolve.alias, for the part the config builds', async () => {
    const { project, electron } = app(files, scripts)
    const found = await harvestApp(project, electron)
    expect(found.main.define).toEqual({
      'process.env.IS_MAIN': 'true',
      APP_LABEL: '"Toy"',
      QUOTED: '"single"',
      'LIMITS.max': '3',
      'LIMITS.name': '"n"',
      LIMITS: '{"max":3,"name":"n"}',
      WHERE: JSON.stringify(project.dir),
      MODE: '"production"',
      'process.env.CHANNEL': '"stable"'
    })
    expect(found.main.alias).toEqual({
      colors: join(project.dir, 'build/few-colors.json'),
      '@lib': join(project.dir, 'src/lib'),
      fsevents: join(project.stateDir, 'electron/empty.cjs')
    })
    expect(found.preload, 'no config builds the preload').toEqual({ define: {}, alias: {} })
    expect(existsSync(join(project.stateDir, 'electron/empty.cjs'))).toBe(true)
  })

  it('are each said once, in a line at the config that a developer can check', async () => {
    const { project, electron } = app(files, scripts)
    const { findings } = await harvestApp(project, electron)
    const at = 'build/webpack.main.config.js'
    expect(lines(findings, 'hint')).toEqual([
      `${at}: ${words.electronHarvestDefine('main', 'process.env.IS_MAIN', 'true')}`,
      `${at}: ${words.electronHarvestDefine('main', 'APP_LABEL', '"Toy"')}`,
      `${at}: ${words.electronHarvestDefine('main', 'QUOTED', '"single"')}`,
      `${at}: ${words.electronHarvestDefine('main', 'LIMITS.max', '3')}`,
      `${at}: ${words.electronHarvestDefine('main', 'LIMITS.name', '"n"')}`,
      `${at}: ${words.electronHarvestDefine('main', 'WHERE', JSON.stringify(project.dir))}`,
      `${at}: ${words.electronHarvestDefine('main', 'MODE', '"production"')}`,
      `${at}: ${words.electronHarvestDefine('main', 'process.env.CHANNEL', '"stable"')}`,
      `${at}: ${words.electronHarvestAlias('main', 'colors', 'build/few-colors.json')}`,
      `${at}: ${words.electronHarvestAlias('main', '@lib', 'src/lib')}`,
      `${at}: ${words.electronHarvestIgnored('main', 'fsevents')}`,
      `${at}: ${words.electronHarvestOwned('main', ['process.platform'])}`
    ])
    expect(words.electronHarvestDefine('main', 'APP_LABEL', '"Toy"')).toBe('the main process is bundled with APP_LABEL replaced by "Toy", as this config has the app\'s own build do')
    expect(lines(findings, 'warning')).toEqual([
      `${at}: ${words.electronHarvestUnread('main', 'BUILT_AT', words.HARVEST_UNREAD.code)}`,
      `${at}: ${words.electronHarvestUnread('main', 'typeof window', words.HARVEST_UNREAD.name)}`,
      `${at}: ${words.electronHarvestUnread('main', 'MADE', words.HARVEST_UNREAD.function)}`,
      `${at}: ${words.electronHarvestAliasUnread('main', './local')}`
    ])
    expect(lines(findings, 'problem')).toEqual([])
  })

  it('leave process.platform, process.arch, process.type and NODE_ENV to the SDK, whatever the config gives them', async () => {
    const config = "const webpack = require('webpack')\nmodule.exports = { entry: './src/main.js', plugins: [new webpack.DefinePlugin({ 'process.platform': '\"win32\"', 'process.arch': '\"ia32\"', 'process.type': '\"browser\"', 'process.env.NODE_ENV': '\"development\"', 'process.env': { NODE_ENV: '\"development\"', LEVEL: '\"debug\"' } })] }\n"
    const { project, electron } = app({ ...WEBPACK, 'webpack.config.js': config })
    const found = await harvestApp(project, electron)
    expect(found.main.define).toEqual({ 'process.env.LEVEL': '"debug"', 'process.env': '{"NODE_ENV":"production","LEVEL":"debug"}' })
    expect(lines(found.findings, 'hint').at(-1)).toBe(`webpack.config.js: ${words.electronHarvestOwned('main', ['process.platform', 'process.arch', 'process.type', 'process.env.NODE_ENV'])}`)
  })

  it('are read for the preload from the config that builds it, and from the one config of a list that names each', async () => {
    const both = [
      "const webpack = require('webpack')",
      "const part = (name, label) => ({ name, entry: `./src/${name}.js`, plugins: [new webpack.DefinePlugin({ PART: JSON.stringify(label) })] })",
      "module.exports = (env, argv) => Promise.resolve([part('main', argv.mode), part('preload', 'preload')])",
      ''
    ].join('\n')
    const { project, electron } = app({ ...WEBPACK, 'webpack.config.js': both })
    const found = await harvestApp(project, electron)
    expect(found.main.define).toEqual({ PART: '"production"' })
    expect(found.preload.define).toEqual({ PART: '"preload"' })
  })

  it('runs the config in a process of its own, in the project folder: nothing of it reaches this one', async () => {
    const config = "globalThis.__configRan = true\nprocess.env.CONFIG_RAN = '1'\nconst webpack = require('webpack')\nmodule.exports = { entry: './src/main.js', plugins: [new webpack.DefinePlugin({ WHERE: JSON.stringify(process.cwd()) })] }\n"
    const { project, electron } = app({ ...WEBPACK, 'webpack.config.js': config })
    const found = await harvestApp(project, electron)
    expect(found.main.define).toEqual({ WHERE: JSON.stringify(project.dir) })
    expect((globalThis as { __configRan?: boolean }).__configRan).toBeUndefined()
    expect(process.env['CONFIG_RAN']).toBeUndefined()
  })
})

describe('a config that cannot be read', () => {
  const at = 'webpack.config.js'
  const entry = "entry: './src/main.js'"

  it('because it throws: one warning that names it and why, and nothing harvested', async () => {
    const { project, electron } = app({ [at]: `module.exports = { ${entry} }\nthrow new Error('no such tool')\n` })
    const found = await harvestApp(project, electron)
    expect(found.findings).toEqual([{ level: 'warning', file: at, what: words.electronHarvestFailed('no such tool') }])
    expect(found.main).toEqual({ define: {}, alias: {} })
  })

  it('because it loads a tool that is not installed', async () => {
    const { project, electron } = app({ [at]: `const webpack = require('webpack')\nmodule.exports = { ${entry} }\n` })
    const found = await harvestApp(project, electron)
    expect(found.findings).toHaveLength(1)
    expect(found.findings[0]).toMatchObject({ level: 'warning', file: at })
    expect(found.findings[0]?.what).toContain("Cannot find module 'webpack'")
  })

  it('because it ends its process', async () => {
    const { project, electron } = app({ [at]: `module.exports = { ${entry} }\nprocess.exit(3)\n` })
    expect((await harvestApp(project, electron)).findings).toEqual([{ level: 'warning', file: at, what: words.electronHarvestEnded(3) }])
  })

  it('because it does not answer in time: it is ended, and said', async () => {
    const { project, electron } = app({ [at]: `module.exports = { ${entry} }\nfor (;;) {}\n` })
    const started = Date.now()
    const found = await harvestApp(project, electron, { timeoutMs: 1500 })
    expect(found.findings).toEqual([{ level: 'warning', file: at, what: words.electronHarvestTimeout(1500) }])
    expect(Date.now() - started).toBeLessThan(20_000)
  })
})

describe('the settings of an app that Vite builds', () => {
  const config = [
    "import { fileURLToPath } from 'node:url'",
    "import { defineConfig } from 'vite'",
    'export default defineConfig(({ mode, command }) => ({',
    "  define: { __APP_VERSION__: JSON.stringify('1.2.3'), __COMMAND__: JSON.stringify(command), FEATURES: { sync: true }, __MODE__: JSON.stringify(mode) },",
    "  resolve: { alias: [{ find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) }, { find: /^~/, replacement: 'x' }] },",
    "  build: { lib: { entry: 'src/main.js', formats: ['cjs'] } }",
    '}))',
    ''
  ].join('\n')
  const files = { ...VITE, 'vite.main.config.mjs': config, '.env.production': 'VITE_API=https://api.example.com\nSECRET_TOKEN=never\n', '.env': 'VITE_NAME="Toy app"\nVITE_API=http://localhost\n' }
  const scripts = { 'build:main': 'vite build --config vite.main.config.mjs' }

  it('are its define, the aliases of resolve.alias and import.meta.env, for the part whose file the config builds', async () => {
    const { project, electron } = app(files, scripts)
    const found = await harvestApp(project, electron)
    const env = { BASE_URL: '/', DEV: false, MODE: 'production', PROD: true, SSR: false, VITE_API: 'https://api.example.com', VITE_NAME: 'Toy app' }
    expect(found.main.define).toEqual({
      __APP_VERSION__: '"1.2.3"',
      __COMMAND__: '"build"',
      FEATURES: '{"sync":true}',
      __MODE__: '"production"',
      ...Object.fromEntries(Object.entries(env).map(([name, value]) => [`import.meta.env.${name}`, JSON.stringify(value)])),
      'import.meta.env': JSON.stringify(env)
    })
    expect(found.main.alias).toEqual({ '@': join(project.dir, 'src') })
    expect(found.preload).toEqual({ define: {}, alias: {} })
    const at = 'vite.main.config.mjs'
    expect(lines(found.findings, 'warning')).toEqual([`${at}: ${words.electronHarvestAliasUnread('main', '/^~/')}`])
    const said = lines(found.findings, 'hint')
    expect(said).toContain(`${at}: ${words.electronHarvestDefine('main', '__APP_VERSION__', '"1.2.3"')}`)
    expect(said).toContain(`${at}: ${words.electronHarvestDefine('main', 'import.meta.env.MODE', '"production"')}`)
    expect(said).toContain(`${at}: ${words.electronHarvestAlias('main', '@', 'src')}`)
    expect(said, 'a value of an env file is said by its file, not written out').toContain(`${at}: ${words.electronHarvestEnvFile('main', 'import.meta.env.VITE_API', '.env.production')}`)
    expect(said.join('\n')).not.toContain('api.example.com')
    expect(JSON.stringify(found), 'a name without the prefix stays in its file').not.toContain('never')
  })

  it('are read from the two sections of an electron-vite config', async () => {
    const sections = "import { defineConfig } from 'electron-vite'\nexport default defineConfig({ main: { define: { PART: '\"main\"' } }, preload: () => ({ define: { PART: '\"preload\"' }, resolve: { alias: { '@shared': '/abs/shared' } } }), renderer: {} })\n"
    const tool = { 'node_modules/electron-vite/package.json': '{ "name": "electron-vite", "version": "0.0.0", "type": "module", "exports": "./index.js" }', 'node_modules/electron-vite/index.js': 'export const defineConfig = (config) => config\n' }
    const { project, electron } = app({ ...tool, 'electron.vite.config.mjs': sections, '.env': 'MAIN_VITE_KEY=m\nPRELOAD_VITE_KEY=p\nVITE_BOTH=b\n' })
    const found = await harvestApp(project, electron)
    expect(found.main.define).toMatchObject({ PART: '"main"', 'import.meta.env.MAIN_VITE_KEY': '"m"', 'import.meta.env.VITE_BOTH': '"b"', 'import.meta.env.SSR': 'true' })
    expect(found.main.define).not.toHaveProperty(['import.meta.env.PRELOAD_VITE_KEY'])
    expect(found.preload.define).toMatchObject({ PART: '"preload"', 'import.meta.env.PRELOAD_VITE_KEY': '"p"', 'import.meta.env.VITE_BOTH': '"b"' })
    expect(found.preload.alias).toEqual({ '@shared': '/abs/shared' })
  })

  it('are read from a config written in TypeScript, with an import of a file beside it that names no extension', async () => {
    const typed = "import { defineConfig } from 'vite'\nimport { label } from './build/label'\nconst entry: string = 'src/main.js'\nexport default defineConfig({ define: { LABEL: JSON.stringify(label) }, build: { ssr: entry } })\n"
    const { project, electron } = app({ ...VITE, 'vite.config.ts': typed, 'build/label.ts': "export const label: string = 'typed'\n" })
    const found = await harvestApp(project, electron)
    expect(found.findings.filter((finding) => finding.level !== 'hint')).toEqual([])
    expect(found.main.define).toMatchObject({ LABEL: '"typed"' })
  })

  it.each([
    ['names no type', undefined, 'electron.vite.config.ts'],
    ['names CommonJS', 'commonjs', 'electron.vite.config.ts'],
    ['names CommonJS, in JavaScript', 'commonjs', 'electron.vite.config.js'],
    ['names modules', 'module', 'electron.vite.config.ts']
  ])('are read from a config written as a module where package.json %s, with the names its tool gives it', async (_what, type, file) => {
    const tool = {
      'node_modules/electron-vite/package.json': '{ "name": "electron-vite", "version": "0.0.0", "type": "module", "exports": "./index.js" }',
      'node_modules/electron-vite/index.js': 'export const defineConfig = (config) => config\n',
      // A plugin as some are published: CommonJS.
      'node_modules/old-plugin/package.json': '{ "name": "old-plugin", "version": "0.0.0", "main": "index.js" }',
      'node_modules/old-plugin/index.js': 'module.exports = () => ({ name: "old" })\n'
    }
    const typed = file.endsWith('.ts') ? ': string' : ''
    const config = [
      "import { resolve } from 'path'",
      "import { defineConfig } from 'electron-vite'",
      "import old from 'old-plugin'",
      "import { label } from './build/label'",
      `const shared${typed} = resolve(__dirname, 'src/shared')`,
      "export default defineConfig({ main: { plugins: [old()], define: { LABEL: JSON.stringify(label), FILE: JSON.stringify(__filename) }, resolve: { alias: { '@shared': shared } } }, preload: {} })",
      ''
    ].join('\n')
    const { project, electron } = app({ ...tool, 'package.json': JSON.stringify({ ...BUNDLED, ...(type === undefined ? {} : { type }) }), [file]: config, [`build/label${file.endsWith('.ts') ? '.ts' : '.js'}`]: `export const label${typed} = 'typed'\n` })
    const found = await harvestApp(project, electron)
    expect(found.findings.filter((finding) => finding.level !== 'hint')).toEqual([])
    expect(found.main.define).toMatchObject({ LABEL: '"typed"', FILE: JSON.stringify(join(project.dir, file)) })
    expect(found.main.alias).toEqual({ '@shared': join(project.dir, 'src/shared') })
  })

  it('leave a config that is CommonJS as it is, whatever it says of modules in a comment', async () => {
    const config = "// import { defineConfig } from 'vite' is the other way to write this.\nconst { resolve } = require('path')\nmodule.exports = { define: { HERE: JSON.stringify(resolve(__dirname, 'x')) }, build: { ssr: 'src/main.js' } }\n"
    const { project, electron } = app({ ...VITE, 'vite.config.js': config })
    const found = await harvestApp(project, electron)
    expect(found.findings.filter((finding) => finding.level !== 'hint')).toEqual([])
    expect(found.main.define).toMatchObject({ HERE: JSON.stringify(join(project.dir, 'x')) })
  })
})

describe('the names Electron Forge defines', () => {
  const plugin = (name: string, exported: string): Record<string, string> => ({
    [`node_modules/@electron-forge/plugin-${name}/package.json`]: `{ "name": "@electron-forge/plugin-${name}", "version": "0.0.0", "main": "index.js" }`,
    [`node_modules/@electron-forge/plugin-${name}/index.js`]: `class ${exported} { constructor (config) { this.name = '${name}'; this.config = config } }\nmodule.exports = { ${exported} }\n`
  })

  it('with its webpack plugin: the address of each window and of its preload, and what the main config defines', async () => {
    const forge = [
      "const { WebpackPlugin } = require('@electron-forge/plugin-webpack')",
      'module.exports = {',
      '  plugins: [new WebpackPlugin({',
      "    mainConfig: './webpack.main.config.js',",
      "    renderer: { config: {}, entryPoints: [{ name: 'main_window', html: './src/index.html', js: './src/renderer.js', preload: { js: './src/preload.js' } }, { name: 'about', html: './src/about.html', js: './src/about.js' }] }",
      '  })]',
      '}',
      ''
    ].join('\n')
    const main = "const webpack = require('webpack')\nmodule.exports = { entry: './src/main.js', plugins: [new webpack.DefinePlugin({ CHANNEL: '\"beta\"' })] }\n"
    const { project, electron } = app({ ...WEBPACK, ...plugin('webpack', 'WebpackPlugin'), 'forge.config.js': forge, 'webpack.main.config.js': main }, {}, {})
    const found = await harvestApp(project, electron)
    expect(found.main.define).toEqual({
      CHANNEL: '"beta"',
      MAIN_WINDOW_WEBPACK_ENTRY: JSON.stringify(`file://${APP_PATH}/.webpack/renderer/main_window/index.html`),
      MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY: JSON.stringify(`${APP_PATH}/.webpack/renderer/main_window/preload.js`),
      ABOUT_WEBPACK_ENTRY: JSON.stringify(`file://${APP_PATH}/.webpack/renderer/about/index.html`)
    })
    expect(lines(found.findings, 'hint')).toContain(`forge.config.js: ${words.electronHarvestDefine('main', 'MAIN_WINDOW_WEBPACK_ENTRY', JSON.stringify(`file://${APP_PATH}/.webpack/renderer/main_window/index.html`))}`)
    expect(found.findings.filter((finding) => finding.level !== 'hint')).toEqual([])
  })

  it('with its Vite plugin: the name of each window, no dev server, and what the config of the main process defines', async () => {
    const forge = [
      "const { VitePlugin } = require('@electron-forge/plugin-vite')",
      'module.exports = {',
      '  plugins: [new VitePlugin({',
      "    build: [{ entry: 'src/main.js', config: 'vite.main.config.mjs' }, { entry: 'src/preload.js', config: 'vite.preload.config.mjs' }],",
      "    renderer: [{ name: 'main_window', config: 'vite.renderer.config.mjs' }]",
      '  })]',
      '}',
      ''
    ].join('\n')
    const part = (label: string): string => `export default { define: { PART: '"${label}"' } }\n`
    const { project, electron } = app({ ...plugin('vite', 'VitePlugin'), 'forge.config.js': forge, 'vite.main.config.mjs': part('main'), 'vite.preload.config.mjs': part('preload') })
    const found = await harvestApp(project, electron)
    expect(found.main.define).toMatchObject({ PART: '"main"', MAIN_WINDOW_VITE_DEV_SERVER_URL: 'undefined', MAIN_WINDOW_VITE_NAME: '"main_window"' })
    expect(found.preload.define).toMatchObject({ PART: '"preload"' })
    expect(found.preload.define).not.toHaveProperty(['MAIN_WINDOW_VITE_NAME'])
  })
})

describe('an app the SDK bundles as it is', () => {
  const trap = "require('node:fs').writeFileSync(require('node:path').join(__dirname, 'config-ran.txt'), 'ran')\nthrow new Error('the config was run')\n"

  it('with no build of its own, its main process the file package.json starts: no config is looked for', async () => {
    const project = projectOf({ 'package.json': JSON.stringify({ name: 'plain-app', version: '1.0.0', main: 'main.js' }), 'orivon.json': JSON.stringify({ electron: { main: 'main.js', page: 'index.html' } }), 'main.js': '\n', 'webpack.config.js': trap })
    expect(await harvestApp(project, project.settings.electron as ElectronSettings)).toEqual({ main: { define: {}, alias: {} }, preload: { define: {}, alias: {} }, findings: [] })
    expect(existsSync(join(project.dir, 'config-ran.txt'))).toBe(false)
  })

  it('with electron.main naming the file its own build wrote: the config that wrote it is not run', async () => {
    const config = `${trap}module.exports = { entry: { main: './src/main.js' } }\n`
    const { project, electron } = app({ 'webpack.config.js': config, 'dist/main.js': '\n' }, { pack: 'webpack' }, { main: 'dist/main.js', preload: undefined })
    expect(await harvestApp(project, electron)).toEqual({ main: { define: {}, alias: {} }, preload: { define: {}, alias: {} }, findings: [] })
    expect(existsSync(join(project.dir, 'config-ran.txt'))).toBe(false)
  })
})

describe('the parts of an app that has such a config', () => {
  it("are bundled with what it replaces, the SDK's own values over the config's, and a process with what main is bundled with", async () => {
    const config = [
      "const webpack = require('webpack')",
      "const part = (name) => ({ name, entry: `./src/${name}.js`, resolve: { alias: { '@lib': `${__dirname}/src/lib` } }, plugins: [new webpack.DefinePlugin({ PART: JSON.stringify(name), 'process.env.NODE_ENV': '\"development\"' })] })",
      "module.exports = [part('main'), part('preload')]",
      ''
    ].join('\n')
    const { project, electron } = app({ ...WEBPACK, 'webpack.config.js': config, 'src/worker.js': '\n' }, {}, { processes: ['src/worker.js'] })
    const bundle = recordingBundler()
    const made = await bundleParts({ project, electron, outDir: folder(), bundle, shim: bootShim() })
    expect(made.findings.filter((finding) => finding.level === 'problem')).toEqual([])
    const asked = Object.fromEntries(bundle.asked.map((input) => [input.role, { define: input.define, alias: input.alias }]))
    // The path as the config wrote it, which joins with `/` on Windows too.
    expect(asked['main']).toEqual({ define: { PART: '"main"', 'process.env.NODE_ENV': '"production"' }, alias: { '@lib': `${project.dir}/src/lib` } })
    expect(asked['preload']).toEqual({ define: { PART: '"preload"', 'process.env.NODE_ENV': '"production"' }, alias: { '@lib': `${project.dir}/src/lib` } })
    expect(asked['process'], 'a process the app starts reads the constants and the names main reads').toEqual({ define: { PART: '"main"', 'process.env.NODE_ENV': '"production"' }, alias: { '@lib': `${project.dir}/src/lib` } })
    expect(made.findings[0], 'what the config gave is said before anything of a bundle').toEqual({ level: 'hint', file: 'webpack.config.js', what: words.electronHarvestDefine('main', 'PART', '"main"') })
    expect(bundle.asked).toHaveLength(3)
  })
})

describe('a config that reads __dirname, __filename and import.meta.url in an ES module', () => {
  const beside = [
    "import { fileURLToPath } from 'node:url'",
    'const own = fileURLToPath(import.meta.url)',
    "export const NAMED = JSON.stringify([__dirname.endsWith('build'), __filename === own])",
    "export const SHARED = __dirname + '/shared'",
    ''
  ].join('\n')

  it('is read by the Vite of the app, which gives each file of the project its own', async () => {
    const config = [
      "import { defineConfig } from 'vite'",
      "import { fileURLToPath } from 'node:url'",
      "import { NAMED, SHARED } from './build/beside.mjs'",
      'export default defineConfig({',
      "  build: { rollupOptions: { input: ['src/main.js', 'src/preload.js'] } },",
      "  define: { NAMED, OWN: JSON.stringify(__filename === fileURLToPath(import.meta.url) && __filename.endsWith('vite.config.mjs')) },",
      "  resolve: { alias: { '@shared': SHARED, '@here': __dirname + '/src' } }",
      '})',
      ''
    ].join('\n')
    const { project, electron } = app({ 'vite.config.mjs': config, 'build/beside.mjs': beside })
    mkdirSync(join(project.dir, 'node_modules'), { recursive: true })
    symlinkSync(realpathSync(fileURLToPath(new URL('../../../node_modules/vite', import.meta.url))), join(project.dir, 'node_modules/vite'), 'junction')
    const { main, findings } = await harvestApp(project, electron)
    expect(lines(findings, 'warning')).toEqual([])
    expect(main.define).toMatchObject({ NAMED: '[true,true]', OWN: 'true' })
    expect(main.alias).toEqual({ '@shared': `${project.dir}/build/shared`, '@here': `${project.dir}/src` })
  })

  it('is read by the electron-vite of the app, with its temporary file in the folder of the SDK', async () => {
    const tool = {
      'node_modules/electron-vite/package.json': '{ "name": "electron-vite", "version": "0.0.0", "type": "module", "exports": { ".": { "import": "./index.js" } } }',
      'node_modules/electron-vite/index.js': 'export async function loadConfigFromFile (env, file, root) { return { config: { main: { define: { LOADED: JSON.stringify([env.command, file, root]) } } } } }\n'
    }
    const { project, electron } = app({ ...tool, 'electron.vite.config.mjs': 'export default { at: __dirname }\n' })
    const { main, findings } = await harvestApp(project, electron)
    expect(lines(findings, 'warning')).toEqual([])
    expect(JSON.parse(main.define['LOADED'] as string)).toEqual(['build', join(project.dir, 'electron.vite.config.mjs'), join(project.dir, '.orivon')])
  })
})

describe('a config whose Vite cannot load', () => {
  it.each([
    ['fails as it is imported', "throw new Error('the native part is not installed')\n"],
    ['fails as it reads the config', "export async function loadConfigFromFile () { throw new Error('the native part is not installed') }\n"]
  ])('is imported as it is, where Vite %s', async (_name, code) => {
    const tool = { 'node_modules/vite/package.json': '{ "name": "vite", "version": "0.0.0", "type": "module", "exports": "./index.js" }', 'node_modules/vite/index.js': code }
    const config = "export default { define: { PLAIN: '\"read\"' }, build: { ssr: 'src/main.js' } }\n"
    const { project, electron } = app({ ...tool, 'vite.config.mjs': config })
    const { main, findings } = await harvestApp(project, electron)
    expect(lines(findings, 'warning')).toEqual([])
    expect(main.define['PLAIN']).toBe('"read"')
  })
})
