// What a plugin adds, says and may do: each value it adds to the manifest is printed, an answer the SDK refuses names the
// plugin, `check` writes nothing, and an import its own code writes is left as it is.
import { execFile } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { build } from 'esbuild-wasm'
import { describe, expect, it, vi } from 'vitest'
import { orivon } from '../src/adapters/esbuild.ts'
import { replacedOf } from '../src/adapters/replaced.ts'
import { ownBundler } from '../src/bundle/own-bundler.ts'
import { hint, problem, warning } from '../src/findings.ts'
import { NO_DETECTION, composeManifest } from '../src/manifest/compose.ts'
import { buildOf, setupOf } from '../src/plugins/answer.ts'
import { buildPlugins } from '../src/plugins/build.ts'
import { inPlugin } from '../src/plugins/guard.ts'
import { loadPlugins, pluginManifests } from '../src/plugins/find.ts'
import { livePlugins } from '../src/plugins/live.ts'
import * as words from '../src/words.ts'
import { installPlugin, packageWith, setupCode } from './plugins-support.ts'
import { SHIM, folder, pageInput, projectOf, read } from './own-bundler-support.ts'
import { run } from './bundle-support.ts'

vi.setConfig({ testTimeout: 120_000 })

const project = (more: Record<string, string> = {}, names = ['pl']) => projectOf({ 'package.json': packageWith({ dependencies: names }), ...more })
const load = (app: ReturnType<typeof project>, mode: 'build' | 'check' = 'build') => loadPlugins(app, { mode, env: {} })

describe('what a plugin adds to the manifest', () => {
  it('is said for each value, an empty object and each member of an object included', async () => {
    const app = project()
    installPlugin(app.dir, 'pl', setupCode('return { manifest: { capabilities: { fs: {}, secrets: {}, trust: {}, install: { id: true }, devices: { hid: [{ vendorId: 5 }] }, net: { concurrentSockets: 9 } } } }'))
    const said = composeManifest(app, NO_DETECTION, pluginManifests(await load(app))).problems.filter((one) => one.what.startsWith('pl adds '))
    expect(said.map((one) => one.what.replace(/ \(.*\)$/, ''))).toEqual([
      'pl adds fs', 'pl adds secrets', 'pl adds trust', 'pl adds install.id', 'pl adds devices.hid {"vendorId":5}', 'pl adds net.concurrentSockets 9'
    ])
    expect(said[0]).toEqual(hint('orivon.json', words.pluginAdds('pl', 'fs', null, words.READS_FS)))
  })
})

const scratchWrap = (): ReturnType<typeof project> => {
  const app = project({
    'main.js': "import w from 'words'\nglobalThis.said = w\n",
    'node_modules/words/package.json': '{"name":"words","version":"1.0.0"}',
    'node_modules/words/index.js': "module.exports = 'REAL-WORDS'\n",
    'node_modules/pl/lib/wrap.js': "import real from 'words'\nexport const wrap = (d) => 'WRAPPED-' + real + d\n"
  }, ['pl', 'words'])
  installPlugin(app.dir, 'pl', setupCode([
    "const s = app.scratch + '/w.mjs'",
    'return { imports: { words: s }, async build () { (await import("node:fs")).writeFileSync(s, "import { wrap } from \'pl/lib/wrap.js\'\\nexport default wrap(\'-data\')\\n"); return {} } }'
  ].join('; ')))
  return app
}
const said = (text: string): unknown => new Function(`${text}; return globalThis.said`)()

describe('an import the plugin\'s own code writes', () => {
  it('is left as it is when the replacing module is in the scratch folder', async () => {
    const app = scratchWrap()
    const loaded = await load(app)
    await buildPlugins(app, loaded)
    const out = folder()
    const bundler = await ownBundler(app, SHIM, loaded)
    try {
      const result = await bundler.bundle(pageInput({ main: join(app.dir, 'main.js') }, out, 'iife'))
      expect(result.problems).toEqual([])
      expect(said(read(out, result.files['main']))).toBe('WRAPPED-REAL-WORDS-data')
    } finally {
      await bundler.close()
    }
    const replaced = replacedOf(loaded, app.dir)
    expect(replaced.replaces('words', join(app.dir, 'node_modules/pl/lib/wrap.js'))).toBe(false)
    expect(replaced.replaces('words', join(loaded.kept['words']?.[1] ?? '', 'other.mjs'))).toBe(false)
    expect(replaced.replaces('words', join(app.dir, 'main.js'))).toBe(true)
  })

  it('is left as it is by the plugin of the developer\'s own esbuild', async () => {
    const app = scratchWrap()
    await buildPlugins(app, await load(app))
    const built = await build({ absWorkingDir: app.dir, entryPoints: ['main.js'], bundle: true, write: false, format: 'iife', logLevel: 'silent', plugins: [orivon({ shim: SHIM }) as never] })
    expect(said(built.outputFiles[0]?.text ?? '')).toBe('WRAPPED-REAL-WORDS-data')
  })
})

describe('a source map of a bundle with a replaced require', () => {
  it('holds no folder of this computer', async () => {
    const app = project({ 'main.js': "globalThis.said = require('words')\n", 'node_modules/words/package.json': '{"name":"words","version":"1.0.0"}', 'node_modules/words/index.js': 'module.exports = 1\n' }, ['pl', 'words'])
    installPlugin(app.dir, 'pl', setupCode("return { imports: { words: app.dir + '/node_modules/pl/one.js' } }"))
    writeFileSync(join(app.dir, 'node_modules/pl/one.js'), 'export default 2\n')
    const out = folder()
    const bundler = await ownBundler(app, SHIM, await load(app))
    try {
      const result = await bundler.bundle({ ...pageInput({ main: join(app.dir, 'main.js') }, out, 'iife'), minify: true, sourceMaps: true })
      expect(result.problems).toEqual([])
      const map = readFileSync(join(out, `${result.files['main'] ?? ''}.map`), 'utf8')
      expect(map).toContain('node_modules/pl/one.js')
      expect(map).not.toContain(app.dir)
    } finally {
      await bundler.close()
    }
  })
})

describe('what a plugin is handed', () => {
  it('is its own copy, so filling in an option changes nothing of the project', async () => {
    const app = project({ 'orivon.json': JSON.stringify({ plugins: { pl: { a: 1 } } }) })
    installPlugin(app.dir, 'pl', setupCode("app.options.entries ??= ['x']; return {}"))
    await load(app)
    expect(app.settings.plugins?.['pl']).toEqual({ a: 1 })
  })
})

describe('an answer that is refused', () => {
  const why = (body: unknown): string | undefined => setupOf(body, ['fs', 'electron']).why
  it('names a replaced name that the shim answers, or that names no package', () => {
    for (const name of ['fs', 'node:os', 'electron', 'better-sqlite3']) expect(why({ imports: { [name]: '/a.js' } })).toBe(words.pluginReplaces(name, words.pluginShimName(name)))
    expect(why({ imports: { './x': '/a.js' } })).toBe(words.pluginReplaces('./x', words.pluginNoPackageName('./x')))
  })

  it('says what was wanted, and what to write for a backslash', () => {
    expect(why({ imports: { x: './one.js' } })).toContain('wanted the absolute path of a file')
    expect(why({ sources: ['workers\\main.js'] })).toContain('written with "/"')
    expect(buildOf({ files: { 'a\\b': new Uint8Array() } }).why).toBe(words.pluginPathBackslash('a\\b'))
  })

  it.each(['a:b.txt', 'x/y*', 'q?', '"', '<', 'a|b', 'dir./x', 'x ', 'CON', 'aux.txt', 'd/com1'])('refuses a file name Windows cannot hold: %s', (path) => {
    expect(buildOf({ files: { [path]: new Uint8Array() } }).why).toBe(words.pluginPathUnheld(path))
  })

  it('takes a file name that only resembles one', () => {
    expect(buildOf({ files: { 'console.log.js': new Uint8Array(), '.data/x': new Uint8Array() } }).why).toBeUndefined()
  })

  it('warns of a member it does not know, at each level', async () => {
    const app = project()
    installPlugin(app.dir, 'pl', setupCode("return { import: {}, manifest: { id: 'x' }, async build () { return { file: {}, early: { command: '/x', argv0: 'x', args: [], env: {}, cwd: '/', pipes: [], sha256: '0'.repeat(64), files: [] } } } }"))
    const loaded = await load(app)
    expect(loaded.findings).toEqual(['import', 'manifest.id'].map((member) => warning('pl', words.pluginUnknown(member, 'setup'))))
    expect((await buildPlugins(app, loaded)).findings).toEqual([warning('pl', words.pluginUnknown('file', 'build')), warning('pl', words.pluginEarlyNoElectron)])
  })

  it('is a problem for a file of sources that is not there', async () => {
    const app = project()
    installPlugin(app.dir, 'pl', setupCode("return { sources: ['gone.js'] }"))
    expect((await buildPlugins(app, await load(app))).findings).toEqual([problem('pl', words.pluginNoSource('gone.js'))])
  })
})

describe('check', () => {
  const manifest = JSON.stringify({ orivonApiVersion: 0, id: 'a.b', name: 'x', version: '1.0.0', entry: 'index.html', capabilities: {} })
  const code = setupCode("return { manifest: { capabilities: { net: { concurrentSockets: 3 } } } }")

  it('says nothing of a plugin, and writes nothing, for a site with no build', async () => {
    const app = project({ 'orivon.json': '{ "site": "site" }', 'site/index.html': '<!doctype html>\n', 'site/.well-known/orivon.json': manifest })
    installPlugin(app.dir, 'pl', code)
    const ran = await run(app.dir, {}, 'check')
    expect(ran.out.join('\n')).not.toContain('adds')
    expect(existsSync(app.stateDir)).toBe(false)
  })

  it('leaves no scratch folder behind for a site it builds, and keeps one that holds something', async () => {
    const app = project()
    installPlugin(app.dir, 'pl', code)
    await load(app, 'check')
    expect(existsSync(app.stateDir)).toBe(false)
    await load(app)
    writeFileSync(join(app.stateDir, 'plugins/pl/kept'), '1')
    await load(app, 'check')
    expect(existsSync(join(app.stateDir, 'plugins/pl/kept'))).toBe(true)
  })
})

describe('a site that holds its own orivon-plugins folder', () => {
  it('is a problem, with a plugin installed', async () => {
    const app = project({ 'orivon.json': '{ "id": "a.b", "name": "x", "framework": "html" }', 'index.html': '<!doctype html>\n', 'orivon-plugins/mine.js': '1\n' })
    installPlugin(app.dir, 'pl', setupCode('return {}'))
    const ran = await run(app.dir, {}, 'build')
    expect(ran.code).toBe(1)
    expect(ran.out.join('\n')).toContain(words.pluginOwnFolder('orivon-plugins'))
  })

  it.each([
    ['a site', '{ "id": "a.b", "name": "x", "framework": "html" }', 'orivon-plugins/mine.js'],
    ['an Electron app', '{ "id": "a.b", "name": "x", "electron": { "main": "main.js", "page": "ui/index.html" } }', 'ui/orivon-plugins/mine.js']
  ])('is the same problem while `start` runs, for %s', async (_, settings, own) => {
    const app = project({ 'orivon.json': settings, 'index.html': '<!doctype html>\n', 'main.js': '1\n', 'ui/index.html': '<!doctype html>\n', [own]: '1\n' })
    installPlugin(app.dir, 'pl', setupCode('return {}'))
    const live = livePlugins(app)
    try {
      const { failed, findings } = await live.answer()
      expect(failed).toBe(true)
      expect(findings.map((finding) => finding.what)).toEqual([words.pluginOwnFolder('orivon-plugins')])
    } finally {
      live.close()
    }
  })
})

const BIN = fileURLToPath(new URL('../bin/orivon-sdk.js', import.meta.url))

/** `build` of a site in a process of its own, where no test runner catches what a plugin throws. */
async function built (body: string): Promise<{ code: number, text: string }> {
  const app = project({ 'orivon.json': '{ "id": "a.b", "name": "x", "framework": "html" }', 'index.html': '<!doctype html>\n' })
  installPlugin(app.dir, 'pl', `export default { api: 1, async setup (app) { ${body} } }\n`)
  try {
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [BIN, 'build'], { cwd: app.dir, env: { ORIVON_SDK_NO_UPDATE_CHECK: '1' } })
    return { code: 0, text: stdout + stderr }
  } catch (error) {
    const failed = error as { code: number, stdout: string, stderr: string }
    return { code: failed.code, text: failed.stdout + failed.stderr }
  }
}

describe('a plugin that fails outside its own call', () => {
  it.each([
    ['throws from a timer while setup runs', "setTimeout(() => { throw new Error('late') }, 0); await new Promise((r) => setTimeout(r, 100)); return {}"],
    ['leaves a rejection unhandled', "Promise.reject(new Error('late')); return {}"],
    ['throws after its call ended', "setTimeout(() => { throw new Error('late') }, 20); return {}"]
  ])('%s: the line names it', async (_, body) => {
    const ran = await built(body)
    expect(ran.code, ran.text).toBe(1)
    expect(ran.text).toContain(`problem pl: ${words.pluginThrew('late')}`)
    expect(ran.text).not.toContain('    at ')
  })

  it('that never answers is named after a minute and still waited for', async () => {
    vi.useFakeTimers()
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      let answer: ((value: string) => void) | undefined
      const call = inPlugin('pl', async () => await new Promise<string>((resolve) => { answer = resolve }))
      await vi.advanceTimersByTimeAsync(59_000)
      expect(warned).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(200_000)
      expect(warned.mock.calls).toEqual([[words.pluginWaited('pl')]])
      answer?.('done')
      await vi.advanceTimersByTimeAsync(10)
      expect(await call).toBe('done')
    } finally {
      vi.useRealTimers()
      warned.mockRestore()
    }
  })
})
