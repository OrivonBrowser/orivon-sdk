// The manifest a plugin adds to, its build, the folder its files are placed in, and `check`, which runs no build.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { walkSite } from '../src/bundle/walk.ts'
import { hint, problem } from '../src/findings.ts'
import { composeManifest, NO_DETECTION } from '../src/manifest/compose.ts'
import type { Detection } from '../src/detect/types.ts'
import { buildPlugins } from '../src/plugins/build.ts'
import { loadPlugins, pluginManifests } from '../src/plugins/find.ts'
import { placePlugins } from '../src/plugins/place.ts'
import * as words from '../src/words.ts'
import { EXAMPLE, installExample, installPlugin, packageWith, setupCode } from './plugins-support.ts'
import { folder, projectOf } from './own-bundler-support.ts'
import { filesIn } from './electron-support.ts'
import { run } from './bundle-support.ts'

const project = (names: readonly string[], more: Record<string, string> = {}) => projectOf({ 'package.json': packageWith({ dependencies: names }), ...more })
const load = (app: ReturnType<typeof project>, mode: 'build' | 'check' = 'build') => loadPlugins(app, { mode, env: {} })

describe('the manifest', () => {
  const detected: Detection = { uses: [], rows: [], warnings: [], capabilities: { net: { tcp: { connect: ['a.example:443'] } }, secrets: true } as Detection['capabilities'] }

  it('is what detection found, then what the plugins add, then what orivon.json writes, and each value added is said', () => {
    const app = project([], { 'orivon.json': JSON.stringify({ capabilities: { net: { concurrentSockets: 8 }, secrets: false } }) })
    const made = composeManifest(app, detected, [
      { plugin: 'a', manifest: { crossOriginIsolated: true, capabilities: { net: { concurrentSockets: 512, tcp: { connect: ['b.example:443', 'a.example:443'] } } } } },
      { plugin: 'b', manifest: { capabilities: { net: { udp: { bind: ['0'] } } } } }
    ])
    expect(made.manifest.crossOriginIsolated).toBe(true)
    expect(made.manifest.capabilities).toEqual({ net: { concurrentSockets: 8, tcp: { connect: ['b.example:443', 'a.example:443'] }, udp: { bind: ['0'] } }, secrets: false })
    expect(made.problems.filter((one) => one.what.includes(' adds '))).toEqual([
      hint('orivon.json', words.pluginAdds('a', 'crossOriginIsolated')),
      hint('orivon.json', words.pluginAdds('a', 'net.tcp.connect', 'b.example:443', 'connect to this server')),
      // Said though detection found it too.
      hint('orivon.json', words.pluginAdds('a', 'net.tcp.connect', 'a.example:443', 'connect to this server')),
      hint('orivon.json', words.pluginAdds('b', 'net.udp.bind', '0'))
    ])
  })

  it('takes the plugins values with detectPermissions off, and is the same with no plugin', () => {
    const app = project([], { 'orivon.json': JSON.stringify({ detectPermissions: false }) })
    expect(composeManifest(app, detected).manifest.capabilities).toEqual({})
    expect(composeManifest(app, detected, [{ plugin: 'a', manifest: { capabilities: { secrets: true } } }]).manifest.capabilities).toEqual({ secrets: true })
    expect(composeManifest(app, NO_DETECTION, []).manifest).toEqual(composeManifest(app, NO_DETECTION).manifest)
  })
})

describe('build', () => {
  it('hands back every plugin file, wasm seen, the first program started early, with a hint for the second', async () => {
    const app = project([EXAMPLE, 'second'], { 'orivon.json': JSON.stringify({ electron: { main: 'main.js', page: 'pages/index.html' }, plugins: { [EXAMPLE]: { early: true } } }) })
    installExample(app.dir)
    installPlugin(app.dir, 'second', setupCode('return { async build () { return { early: { command: "/x", argv0: "x", args: [], env: {}, cwd: "/", pipes: [], sha256: "0".repeat(64), files: [] } } } }'))
    const loaded = await load(app)
    const { built, findings } = await buildPlugins(app, loaded)
    expect(findings).toEqual([hint('second', words.pluginEarlyUnused(EXAMPLE))])
    expect(built?.wasm).toBe(true)
    expect(built?.early?.command).toBe(`/orivon-plugins/${EXAMPLE}/tool.wasm`)
    expect(readFileSync(join(app.stateDir, 'plugins', EXAMPLE, 'stamp.cjs'), 'utf8')).toContain('stamp of build')
  })

  it.each([
    ['return { async build () { throw new Error("broke") } }', words.pluginThrew('broke')],
    ['return { async build () { return { files: { "../x": new Uint8Array(1) } } } }', words.pluginPathLeaves('../x')],
    ['return { async build () { return { files: { "a/../x": new Uint8Array(1) } } } }', words.pluginPathLeaves('a/../x')],
    ['return { async build () { return { early: {} } } }', 'wrong shape at early.command'],
    ['return { imports: { x: "/no/such/file.js" }, async build () { return {} } }', words.pluginNoFile('x', resolve('/no/such/file.js'))]
  ])('gives nothing to write when one fails: %s', async (body, said) => {
    const app = project(['bad', 'good'])
    installPlugin(app.dir, 'bad', setupCode(body))
    installPlugin(app.dir, 'good', setupCode('return { async build () { return { files: { a: new Uint8Array(1) } } } }'))
    const { built, findings } = await buildPlugins(app, await load(app))
    expect(built).toBeUndefined()
    expect(findings).toEqual([problem('bad', expect.stringContaining(said) as unknown as string)])
  })
})

describe('the folder of the plugins files', () => {
  const built = (files: Record<string, Record<string, string>>) => ({
    files: new Map(Object.entries(files).map(([name, own]) => [name, new Map(Object.entries(own).map(([path, text]) => [path, Buffer.from(text)]))])),
    wasm: false,
    sources: []
  })

  it('holds what the last build gave and nothing else, and a second run writes nothing', () => {
    const out = folder()
    mkdirSync(join(out, 'keep'), { recursive: true })
    writeFileSync(join(out, 'keep', 'page.html'), 'x')
    const first = built({ '@a/b': { 'x/y.txt': '1', 'node_modules/n/m.txt': '2' }, gone: { z: '3' } })
    expect(placePlugins(out, first).changed).toBe(3)
    expect(placePlugins(out, first).changed).toBe(0)
    expect(placePlugins(out, built({ '@a/b': { 'x/y.txt': '1' } })).changed).toBe(2)
    expect(filesIn(out)).toEqual(['keep/page.html', 'orivon-plugins/@a/b/x/y.txt'])
    placePlugins(out, built({}))
    expect(existsSync(join(out, 'orivon-plugins'))).toBe(false)
  })

  it('is walked into the bundle with a node_modules folder inside it, and only there', () => {
    const out = folder()
    placePlugins(out, built({ a: { 'node_modules/n/m.txt': '2' } }))
    expect(walkSite(out).files.map((file) => file.relative)).toEqual(['orivon-plugins/a/node_modules/n/m.txt'])
    mkdirSync(join(out, 'node_modules'))
    writeFileSync(join(out, 'node_modules', 'x'), '1')
    expect(walkSite(out).problems.map((found) => found.file)).toEqual(['node_modules'])
  })
})

describe('check', () => {
  it('runs setup, says what a plugin adds, and builds nothing', async () => {
    const app = projectOf({
      'package.json': packageWith({ dependencies: [EXAMPLE] }),
      'orivon.json': JSON.stringify({ id: 'a.b', name: 'x', framework: 'html' }),
      'index.html': '<!doctype html>\n'
    })
    installExample(app.dir)
    expect((await run(app.dir, {}, 'build')).code).toBe(0)
    rmSync(app.stateDir + '/plugins', { recursive: true, force: true })
    const ran = await run(app.dir, {}, 'check')
    expect(ran.out[0]).toBe(`plugins: ${EXAMPLE} 1.2.3`)
    expect(ran.out.join('\n')).toContain(words.pluginAdds(EXAMPLE, 'net.concurrentSockets', '256'))
    expect(existsSync(join(app.stateDir, 'plugins', EXAMPLE, 'stamp.cjs'))).toBe(false)
    expect(pluginManifests(await load(app, 'check'))).toHaveLength(1)
  })
})
