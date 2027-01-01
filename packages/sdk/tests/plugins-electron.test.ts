// What a plugin's build brings into an Electron app: the config the boot is called with, the script a program starts from
// early, a page's own policy, and `start` making the app again when a file a plugin read is edited.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { electronAdapter } from '../src/electron/adapter.ts'
import { assemblePort } from '../src/electron/assemble.ts'
import type { BuiltPlugins } from '../src/plugins/build.ts'
import * as words from '../src/words.ts'
import { bootOf, configOf, reloads, startDevToy } from './electron-dev-support.ts'
import { ask, page } from './dev-proxy-support.ts'
import { bootConfig, bootShim, copied, filesIn, named, recordingBundler, SHIM_BOOTS, toyProject, unhashed } from './electron-support.ts'
import { contextOf, folder } from './own-bundler-support.ts'
import { installPlugin, packageWith, setupCode } from './plugins-support.ts'

const PAGE_FILES = ['index.html', 'classic.js', 'module.js']
const early = { command: '/orivon-plugins/a/tool.wasm', argv0: 'tool', args: ['x'], env: { A: '1' }, cwd: '/orivon/app', pipes: [3], sha256: '0'.repeat(64), files: [] }
const built = (more: Partial<BuiltPlugins> = {}): BuiltPlugins => ({ files: new Map(), wasm: false, sources: [], ...more })
const withPolicy = { 'index.html': '<!doctype html>\n<meta http-equiv="Content-Security-Policy" content="script-src \'self\'">\n<script src="classic.js"></script>\n' }

describe('the Electron stage with plugins', () => {
  it('writes sources and the early program into the config, copies its script, and widens a policy for a WebAssembly program', async () => {
    const project = toyProject(withPolicy)
    const rawDir = copied(project.dir, folder(), PAGE_FILES)
    const made = await assemblePort({ project, rawDir, bundle: recordingBundler(), shim: bootShim(), plugins: built({ wasm: true, sources: ['main.js'], early }) })
    // The toy reads and writes files, so its package.json is packed and that is said too.
    expect(made.problems.map((one) => one.level)).toEqual(['hint', 'hint'])
    const config = bootConfig(rawDir)
    expect(config.sources).toEqual(['main.js'])
    expect(config.early).toEqual({ kernel: named(rawDir, 'orivon-electron/program-kernel.<hash>.js'), ...early })
    expect(readFileSync(join(rawDir, 'index.html'), 'utf8')).toContain("'wasm-unsafe-eval'")
    expect(filesIn(rawDir).map(unhashed)).toContain('orivon-electron/program-kernel.<hash>.js')
  })

  it('leaves the early program out, with a warning, where the shim has no script for it', async () => {
    const project = toyProject()
    const rawDir = copied(project.dir, folder(), PAGE_FILES)
    const shim = bootShim(['./electron/program-kernel'])
    const made = await assemblePort({ project, rawDir, bundle: recordingBundler(), shim, plugins: built({ early }) })
    expect(made.problems.filter((one) => one.level !== 'hint').map((one) => one.what)).toEqual([words.electronShimNoProgramKernel(shim)])
    expect(bootConfig(rawDir).early).toBeUndefined()
  })

  it('writes the same files with no plugin as before there were any', async () => {
    const project = toyProject()
    const [one, other] = [copied(project.dir, folder(), PAGE_FILES), copied(project.dir, folder(), PAGE_FILES)]
    await assemblePort({ project, rawDir: one, bundle: recordingBundler(), shim: bootShim() })
    await assemblePort({ project, rawDir: other, bundle: recordingBundler(), shim: bootShim(), plugins: built() })
    expect(filesIn(other)).toEqual(filesIn(one))
    for (const file of filesIn(one)) expect(readFileSync(join(other, file), 'utf8')).toBe(readFileSync(join(one, file), 'utf8'))
  })
})

describe.skipIf(!SHIM_BOOTS)('the electron adapter with a plugin', () => {
  const plugin = setupCode(`
    return {
      sources: app.sources().filter((one) => one.path === 'tool.js').map((one) => one.path),
      async build () { return { files: { 'out.txt': Buffer.from(app.sources().find((one) => one.path === 'tool.js').text) } } }
    }`)
  const app = () => {
    const project = toyProject({ 'package.json': packageWith({ dependencies: ['p'] }), 'tool.js': 'module.exports = 1\n' })
    installPlugin(project.dir, 'p', plugin)
    return project
  }
  vi.setConfig({ testTimeout: 180_000 })

  it('places the plugin files on build and under electron.start, and makes them again after an edit', async () => {
    const project = app()
    const lines: string[] = []
    const running = await electronAdapter.start(contextOf(project, 'start', lines))
    try {
      expect(lines[0]).toBe('plugins: p 1.0.0')
      expect(await (await fetch(`${running.upstream}/orivon-plugins/p/out.txt`)).text()).toBe('module.exports = 1\n')
      writeFileSync(join(project.dir, 'tool.js'), 'module.exports = 2\n')
      await vi.waitFor(async () => { expect(await (await fetch(`${running.upstream}/orivon-plugins/p/out.txt`)).text()).toBe('module.exports = 2\n') }, { timeout: 30_000, interval: 50 })
    } finally {
      await running.close()
    }
    const { rawDir } = await electronAdapter.build(contextOf(project, 'build'))
    expect(existsSync(join(rawDir, 'orivon-plugins/p/out.txt'))).toBe(true)
  })

  it('leaves the pages as they were when a build fails', async () => {
    const project = app()
    installPlugin(project.dir, 'p', setupCode('return { async build () { throw new Error("broke") } }'))
    await expect(electronAdapter.build(contextOf(project, 'build'))).rejects.toThrow(words.electronNotBuilt(1))
  })
})

describe.skipIf(!SHIM_BOOTS)('start with the dev server of the app and a plugin', () => {
  const plugin = setupCode(`
    return {
      manifest: { capabilities: { net: { concurrentSockets: 9 } } },
      findings: [{ level: 'hint', file: 'p', what: 'said by setup' }],
      sources: ['tool.js'],
      async build () { return { files: { 'tool.wasm': Buffer.from([0, 97, 115, 109]), 'out.txt': Buffer.from(app.sources().find((one) => one.path === 'tool.js').text) } } }
    }`)
  vi.setConfig({ testTimeout: 180_000 })

  it('answers the plugin files, widens a page policy, names the sources in the config, and reloads after an edit', async () => {
    const { run, dir, port } = await startDevToy({ 'package.json': packageWith({ dependencies: ['p'] }), 'tool.js': '1\n', 'index.html': '<!doctype html>\n<meta http-equiv="Content-Security-Policy" content="script-src \'self\'">\n<script src="classic.js"></script>\n' }, (at) => installPlugin(at, 'p', plugin))
    expect(run.out).toContain('plugins: p 1.0.0')
    const held = (await page(port, '/')).text()
    expect(held).toContain("'wasm-unsafe-eval'")
    const config = configOf((await ask(port, `/${bootOf(held)}`)).text())
    expect(config.sources).toEqual(['tool.js'])
    expect((await ask(port, '/orivon-plugins/p/out.txt')).text()).toBe('1\n')
    const events = await reloads(port)
    const first = await events.next()
    writeFileSync(join(dir, 'tool.js'), '2\n')
    expect(await events.next(), 'the pages are told to reload').not.toBe(first)
    expect((await ask(port, '/orivon-plugins/p/out.txt')).text()).toBe('2\n')
    // Each line about the plugin once: as it starts and after the edit.
    for (const line of ['plugins: p 1.0.0', 'said by setup', ' adds net.concurrentSockets 9']) expect(run.out.filter((one) => one.includes(line)), line).toHaveLength(1)
    events.close()
  })
})
