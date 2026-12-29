// What `init` writes as `electron.start` where no script serves the page alone: the command and the script of each bundler, and
// each case where nothing is written because the server could start Electron or serve the page elsewhere.
import { describe, expect, it } from 'vitest'
import { liveStart } from '../src/commands/init-electron-live.ts'
import type { Config } from '../src/commands/init-electron-configs.ts'
import { writeFolder } from './docs-pages-support.ts'

const config = (tool: Config['tool'], file: string, more: Partial<Config> = {}): Config => ({ tool, file, entries: [], pages: [], ...more })
const deps = (...names: string[]): Record<string, unknown> => ({ devDependencies: Object.fromEntries(names.map((name) => [name, '^9.0.0'])) })

const serve = (files: Record<string, string>, pkg: Record<string, unknown>, producer: Config): ReturnType<typeof liveStart> =>
  liveStart(writeFolder(files), pkg, [producer])

describe("vite's server", () => {
  const vite = deps('vite')

  it('is `vite` for the usual config, at the port the config gives', () => {
    expect(serve({ 'vite.config.ts': 'export default {}' }, vite, config('vite', 'vite.config.ts'))).toEqual({ command: 'vite', address: 'http://localhost:5173' })
    expect(serve({ 'vite.config.ts': '' }, vite, config('vite', 'vite.config.ts', { server: { host: '::1', port: 3000 } }))?.address).toBe('http://[::1]:3000')
  })

  it('names another config, quoted where a shell would split it', () => {
    expect(serve({ 'build/vite.config.mjs': '' }, vite, config('vite', 'build/vite.config.mjs'))?.command).toBe('vite --config build/vite.config.mjs')
    expect(serve({ 'my app/vite.mjs': '' }, vite, config('vite', 'my app/vite.mjs'))?.command).toBe('vite --config "my app/vite.mjs"')
    expect(serve({ 'a$b/vite.mjs': '' }, vite, config('vite', 'a$b/vite.mjs'))).toBeUndefined()
  })

  it('is not written without vite, or with a base that moves the page', () => {
    expect(serve({ 'vite.config.ts': '' }, {}, config('vite', 'vite.config.ts'))).toBeUndefined()
    expect(serve({ 'vite.config.ts': "export default { base: '/app/' }" }, vite, config('vite', 'vite.config.ts'))).toBeUndefined()
    expect(serve({ 'vite.config.ts': "export default { base: './' }" }, vite, config('vite', 'vite.config.ts'))?.command).toBe('vite')
  })
})

describe('a vite config that starts Electron by vite-plugin-electron', () => {
  const vite = deps('vite', 'vite-plugin-electron')
  const starting = config('vite', 'vite.config.ts', { startsApp: true })
  const simple = "import electron from 'vite-plugin-electron/simple'\n"

  it('runs a script that leaves the plugin out and keeps the renderer one', () => {
    const got = serve({ 'vite.config.ts': simple }, vite, starting)
    expect(got?.command).toBe('node orivon.start.mjs')
    expect(got?.script?.path).toBe('orivon.start.mjs')
    const text = got?.script?.text ?? ''
    expect(text.split('\n').slice(0, 2).every((line) => line.startsWith('// '))).toBe(true)
    expect(text).toContain('loadConfigFromFile')
    expect(text).not.toMatch(/\bport\b/)
    const startsElectron = new Function(`${/const startsElectron = .*/.exec(text)?.[0] ?? ''}; return startsElectron`)() as (name?: string) => boolean
    expect(['vite-plugin-electron', 'vite-plugin-electron:dev', 'vite-plugin-electron-multi-env:dev'].every(startsElectron)).toBe(true)
    expect([undefined, 'vite-plugin-electron-renderer', 'vite:vue'].some(startsElectron)).toBe(false)
  })

  it.each([
    ['no plugin it can leave out', "import x from './x'\n", { 'x.ts': '' }],
    ['a program the config runs', `${simple}import { spawn } from 'node:child_process'\n`, {}],
    ['electron imported', `${simple}const electron = require('electron')\n`, {}],
    ['a program a file of the config runs', `${simple}import './build/dev'\n`, { 'build/dev.ts': "import 'child_process'" }],
    ['a file of the config that is not there', `${simple}import './gone'\n`, {}],
    ['another plugin that starts Electron', `${simple}import other from 'vite-electron-plugin'\n`, {}],
    ["the plugin's startup called by the config", "import electron, { startup } from 'vite-plugin-electron'\n", {}]
  ])('writes nothing with %s', (_why, text, more) => {
    expect(serve({ 'vite.config.ts': text, ...more }, vite, starting)).toBeUndefined()
  })
})

describe("electron-vite's renderer", () => {
  const bundled = deps('electron-vite', 'vite')

  it('runs a script on the renderer config, naming the config only when it is not the usual one', () => {
    const usual = serve({}, bundled, config('bundle', 'electron.vite.config.ts'))
    expect(usual).toMatchObject({ command: 'node orivon.start.mjs', address: 'http://localhost:5173' })
    expect(usual?.script?.text).toContain("resolveConfig({}, 'serve', 'development')")
    expect(usual?.script?.text).toContain('createServer({ ...config.renderer')
    expect(serve({}, bundled, config('bundle', 'config/dev.mjs'))?.script?.text).toContain('resolveConfig({ configFile: "config/dev.mjs" }')
  })

  it('is not written without electron-vite and vite, or for electron-vite 1', () => {
    const producer = config('bundle', 'electron.vite.config.ts')
    expect(serve({}, deps('vite'), producer)).toBeUndefined()
    expect(serve({}, deps('electron-vite'), producer)).toBeUndefined()
    expect(serve({}, { devDependencies: { 'electron-vite': '^1.0.29', vite: '^4' } }, producer)).toBeUndefined()
  })
})

describe("webpack's dev server", () => {
  const webpack = deps('webpack-cli', 'webpack-dev-server')
  const producer = config('webpack', 'webpack.config.js', { server: { host: 'localhost', port: 8080 } })

  it('is `webpack serve` on a config that describes its dev server', () => {
    expect(serve({ 'webpack.config.js': 'module.exports = {}' }, webpack, producer)).toEqual({ command: 'webpack serve --config webpack.config.js', address: 'http://localhost:8080' })
  })

  it("moves a public path of './', under which the dev server answers no page", () => {
    expect(serve({ 'webpack.config.js': "module.exports = { output: { publicPath: './' } }" }, webpack, producer)?.command)
      .toBe('webpack serve --config webpack.config.js --output-public-path auto')
  })

  it('writes nothing for a config that describes no dev server: a script of the app may serve it with options of its own, as FreeTube\'s does', () => {
    expect(serve({ 'webpack.config.js': 'module.exports = {}' }, webpack, config('webpack', 'webpack.config.js'))).toBeUndefined()
  })

  it('takes the config that describes a dev server, not the one of the release', () => {
    const root = writeFolder({ 'webpack.prod.config.js': '', 'webpack.dev.config.js': '' })
    const found = liveStart(root, webpack, [config('webpack', 'webpack.prod.config.js'), config('webpack', 'webpack.dev.config.js', { server: { host: 'localhost', port: 1212 } })])
    expect(found).toEqual({ command: 'webpack serve --config webpack.dev.config.js', address: 'http://localhost:1212' })
  })

  it.each([
    ['a program the config runs', "const { spawn } = require('child_process')"],
    ['electron required', "require('electron')"],
    ['a public path of its own', "module.exports = { output: { publicPath: '/dist/' } }"]
  ])('writes nothing with %s', (_why, text) => {
    expect(serve({ 'webpack.config.js': text }, webpack, producer)).toBeUndefined()
  })

  it('writes nothing without its command line and server, or where it starts the app', () => {
    expect(serve({ 'webpack.config.js': '' }, deps('webpack-cli'), producer)).toBeUndefined()
    expect(serve({ 'webpack.config.js': '' }, webpack, { ...producer, startsApp: true })).toBeUndefined()
  })

  it('writes nothing for tsc, which serves no page', () => {
    expect(serve({}, webpack, config('tsc', 'tsconfig.json'))).toBeUndefined()
  })
})
