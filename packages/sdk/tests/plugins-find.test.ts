// Which plugins a project has, what each answers to `setup`, and each way one is refused.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { sourceDigest } from '../src/bundle/build-source.ts'
import { problem, warning } from '../src/findings.ts'
import { installedPlugins, loadPlugins, pluginsLine } from '../src/plugins/find.ts'
import * as words from '../src/words.ts'
import { EXAMPLE, installExample, installPlugin, packageWith, setupCode } from './plugins-support.ts'
import { folder, projectOf } from './own-bundler-support.ts'

const project = (lists: Readonly<Record<string, readonly string[]>>, more: Record<string, string> = {}) => projectOf({ 'package.json': packageWith(lists), ...more })
const load = (dir: ReturnType<typeof project>) => loadPlugins(dir, { mode: 'build', env: {} })
const OK = setupCode('return {}')

describe('which packages are plugins', () => {
  it('are the listed ones that say so, of dependencies, devDependencies and optionalDependencies, each list sorted', async () => {
    const app = project({ dependencies: ['zed', 'plain'], devDependencies: ['dev', 'gone'], optionalDependencies: ['@scope/opt'] })
    installPlugin(app.dir, 'zed', OK)
    installPlugin(app.dir, 'dev', OK, { version: '2.0.0' })
    installPlugin(app.dir, '@scope/opt', OK)
    installPlugin(app.dir, 'unlisted', OK)
    writeFileSync(join(app.dir, 'node_modules', 'zed', 'package.json'), JSON.stringify({ name: 'zed', version: '1.0.0', orivon: { plugin: './plugin.js' }, type: 'module', exports: { '.': './nothing.js' } }))
    installPlugin(app.dir, 'plain', OK)
    writeFileSync(join(app.dir, 'node_modules', 'plain', 'package.json'), '{"name":"plain","version":"1.0.0"}')
    expect(installedPlugins(app).map((plugin) => plugin.name)).toEqual(['zed', 'dev', '@scope/opt'])
    const loaded = await load(app)
    expect(pluginsLine(loaded)).toBe('plugins: zed 1.0.0, dev 2.0.0, @scope/opt 1.0.0')
    expect(loaded.findings).toEqual([])
  })

  it('are found above the project folder as Node finds a package', async () => {
    const top = folder()
    installPlugin(top, 'up', OK)
    const app = projectOf({ 'package.json': packageWith({ dependencies: ['up'] }) }, join(top, 'nested'))
    expect((await load(app)).plugins.map((plugin) => plugin.name)).toEqual(['up'])
  })

  it('give nothing, say nothing and write nothing in a project with none', async () => {
    const app = project({ dependencies: ['missing', 'plain'] })
    installPlugin(app.dir, 'plain', OK)
    writeFileSync(join(app.dir, 'node_modules', 'plain', 'package.json'), '{"name":"plain","version":"1.0.0"}')
    const loaded = await load(app)
    expect([loaded.plugins, loaded.findings, pluginsLine(loaded)]).toEqual([[], [], undefined])
    expect(existsSync(app.stateDir)).toBe(false)
    const without = project({})
    expect(sourceDigest(app)).toBe(sourceDigest(without))
  })

  it('takes options and false from orivon.json, and warns of a name that is no plugin', async () => {
    const app = project({ dependencies: ['a', 'b'] }, { 'orivon.json': JSON.stringify({ plugins: { a: { size: 3 }, b: false, c: {} } }) })
    installPlugin(app.dir, 'a', setupCode('return { findings: [{ level: "hint", file: "a", what: JSON.stringify(app.options) }] }'))
    installPlugin(app.dir, 'b', OK)
    const loaded = await load(app)
    expect(loaded.plugins.map((plugin) => plugin.name)).toEqual(['a'])
    expect(loaded.findings.map((finding) => finding.what)).toEqual([words.pluginNotInstalled('c'), '{"size":3}'])
    expect(loaded.findings[0]).toEqual(warning('orivon.json', words.pluginNotInstalled('c')))
  })

  it('changes the digest with a plugin, its version, its options and its module', () => {
    const app = project({ dependencies: ['a'] })
    const none = sourceDigest(app)
    installPlugin(app.dir, 'a', OK)
    const one = sourceDigest(app)
    installPlugin(app.dir, 'a', OK, { version: '1.0.1' })
    const newer = sourceDigest(app)
    installPlugin(app.dir, 'a', `${OK}// edited\n`, { version: '1.0.1' })
    expect(new Set([none, one, newer, sourceDigest(app)]).size).toBe(4)
  })
})

describe('a plugin that is refused', () => {
  const refused = async (code: string, options: { written?: string } = {}): Promise<string[]> => {
    const app = project({ dependencies: ['bad'] })
    installPlugin(app.dir, 'bad', code, options)
    const loaded = await load(app)
    expect(loaded.plugins).toEqual([])
    expect(loaded.findings.every((finding) => finding.level === 'problem' && finding.file === 'bad')).toBe(true)
    return loaded.findings.map((finding) => finding.what)
  }

  it('is a problem that names the package', async () => {
    expect((await refused('this is not javascript'))[0]).toContain('failed as a plugin')
    expect(await refused('export default {}\n')).toEqual([words.PLUGIN_NO_SETUP])
    expect(await refused('export default { api: 2, setup () {} }\n')).toEqual(['needs plugin api 2, this orivon-sdk has 1'])
    expect(await refused(setupCode('throw new Error("no luck")'))).toEqual([words.pluginThrew('no luck')])
    expect(await refused(OK, { written: '../x.js' })).toEqual([words.pluginNoModule('../x.js')])
    expect(await refused(OK, { written: './none.js' })).toEqual([words.pluginNoModule('./none.js')])
  })

  it.each([
    ['return 3', 'setup'],
    ['return { imports: { x: "relative.js" } }', 'imports.x'],
    ['return { imports: { x: { file: "/a.js", since: "4" } } }', 'imports.x.since'],
    ['return { deferAddons: "x" }', 'deferAddons'],
    ['return { manifest: { crossOriginIsolated: false } }', 'manifest.crossOriginIsolated'],
    ['return { sources: ["../out.js"] }', 'sources[0]'],
    ['return { findings: [{ level: "bad", file: "a", what: "b" }] }', 'findings[0].level'],
    ['return { build: 1 }', 'build']
  ])('for a value of the wrong shape: %s', async (body, at) => {
    expect((await refused(setupCode(body)))[0]).toContain(`wrong shape at ${at}:`)
  })

  it('replaces an import another plugin replaces', async () => {
    const app = project({ dependencies: ['a', 'b'] })
    for (const name of ['a', 'b']) installPlugin(app.dir, name, setupCode('return { imports: { x: "/x.js" } }'))
    expect((await load(app)).findings).toEqual([problem('b', words.pluginImportTwice('x', 'a'))])
  })
})

describe('what a plugin is given', () => {
  it('is the project: its folders, parts, limits, and its own sources read once', async () => {
    const app = project({ dependencies: ['a'] }, {
      'orivon.json': JSON.stringify({ electron: { main: 'main.js', page: 'pages/index.html' } }),
      'main.js': "require('./lib/util')\nconst fs = require('fs')\n",
      'lib/util.js': 'module.exports = 1\n',
      'pages/index.html': '<!doctype html>\n',
      '.hidden/x.js': '1\n',
      'dist-orivon/y.js': '1\n',
      'node_modules/dep/index.js': '1\n'
    })
    installPlugin(app.dir, 'a', setupCode('globalThis.__seen = { app, sources: app.sources(), again: app.sources() }; return {}'))
    const loaded = await load(app)
    const seen = (globalThis as unknown as { __seen: { app: Record<string, unknown>, sources: unknown, again: unknown } }).__seen
    expect(seen.app).toMatchObject({ dir: app.dir, mode: 'build', options: {}, address: '/orivon-plugins/a/', appPath: '/orivon/app/.orivon/install/app', scratch: join(app.stateDir, 'plugins', 'a'), electron: { main: 'main.js', processes: [] } })
    expect((seen.app['limits'] as Record<string, number>)['concurrentSockets']).toBeGreaterThan(0)
    expect(existsSync(join(app.stateDir, 'plugins', 'a'))).toBe(true)
    expect(seen.again).toBe(seen.sources)
    expect(seen.sources).toEqual([
      { path: 'lib/util.js', text: readFileSync(join(app.dir, 'lib/util.js'), 'utf8'), loads: [] },
      { path: 'main.js', text: readFileSync(join(app.dir, 'main.js'), 'utf8'), loads: [{ specifier: './lib/util', line: 1, file: 'lib/util.js' }, { specifier: 'fs', line: 2 }] }
    ])
    expect(loaded.read()).toEqual(['lib/util.js', 'main.js'])
  })

  it('is the folder of a site that is no Electron app', async () => {
    const app = project({ dependencies: [EXAMPLE] }, { 'page.js': "require('greeter')\n" })
    installExample(app.dir)
    const loaded = await load(app)
    expect(loaded.sources).toEqual(['page.js'])
    expect(loaded.plugins[0]?.setup.imports?.['stamp']).toBe(join(app.stateDir, 'plugins', EXAMPLE, 'stamp.cjs'))
  })
})
