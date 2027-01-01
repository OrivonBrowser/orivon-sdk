// `build` for an Electron app, with the real shim: the app's own command run first, its pages made ready in the project's state
// folder with their scripts bundled over the one runtime, the Electron stage on top, and from the command line the out folder
// that a second build writes byte for byte again.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'
import { AdapterFailure } from '../src/adapters/failure.ts'
import { adapterFor } from '../src/adapters/index.ts'
import { APP_PATH } from '../src/electron/app.ts'
import { electronAdapter } from '../src/electron/adapter.ts'
import { HELD_LINK_REL, HELD_REL, fetchLinksFor } from '../src/electron/page-hold.ts'
import { makingOf, siteOf } from '../src/project.ts'
import * as words from '../src/words.ts'
import { run } from './bundle-support.ts'
import { SHIM_BOOTS, TOY, bootConfig, filesIn, named, toyProject, unhashed } from './electron-support.ts'
import { SHIM, contextOf, projectOf } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

const BUILD = [
  "const fs = require('node:fs')",
  "fs.mkdirSync('dist', { recursive: true })",
  "fs.writeFileSync('dist/index.html', '<!doctype html>\\n<title>App</title>\\n<script src=\"plain.js\"></script>\\n<script src=\"renderer.js\"></script>\\n')",
  "fs.writeFileSync('dist/plain.js', 'window.plain = true\\n')",
  "fs.writeFileSync('dist/renderer.js', 'const { ipcRenderer } = require(\"electron\")\\nwindow.where = __dirname\\nwindow.send = (name) => ipcRenderer.send(name)\\n')",
  ''
].join('\n')

/** An app whose page a command of its own builds into `dist/`, with a script there that requires `electron`. */
const BUILT_APP = {
  'package.json': JSON.stringify({ name: 'built-app', version: '1.0.0', main: 'main.js' }),
  'orivon.json': JSON.stringify({ electron: { main: 'main.js', preload: 'preload.js', page: 'dist/index.html', build: 'node build.js' } }),
  'build.js': BUILD,
  'main.js': readFileSync(join(TOY, 'main.js'), 'utf8'),
  'preload.js': readFileSync(join(TOY, 'preload.js'), 'utf8')
}

const read = (dir: string, file: string): string => readFileSync(join(dir, file), 'utf8')
const ELECTRON_FILES = ['orivon-electron/boot.<hash>.js', 'orivon-electron/main.<hash>.js', 'orivon-electron/preload.<hash>.js', 'orivon-electron/runtime.<hash>.js']
/** The shim's helper for the synchronous calls of the toy app's main process, beside its bundle. */
const SYNC_AGENT = 'orivon-electron/orivon-shim-sync-agent.js'
/** The index and the part `package.json` is packed into, which every app that reads files is given. */
const isPacked = (file: string): boolean => /^orivon-electron\/files[.-]/.test(file)
const SHARED = 'globalThis.__orivonElectron.runtime.require("electron")'
/** The shim's files a bundle holds, as the licence notice at its end names them. */
const shimFilesIn = (script: string): string[] => [...script.matchAll(/orivon-shim\/(src\/[\w.\/-]+):/g)].map((match) => match[1] as string)
const IN_A_BUNDLE = ['src/shim/async-context/carrier.ts', 'src/shim/fs/sync-hold.ts']

describe('a project with an electron block', () => {
  it('is made by the electron adapter into its out folder, dist-orivon', async () => {
    const project = toyProject()
    expect(makingOf(project)).toEqual({ maker: 'electron' })
    expect(siteOf(project).site).toEqual({ name: 'dist-orivon', dir: join(project.dir, 'dist-orivon'), maker: 'electron' })
    expect(await adapterFor(project)).toBe(electronAdapter)
  })
})

describe.skipIf(!SHIM_BOOTS)('the electron adapter builds, with a shim that has the Electron boot', () => {
  it('an app with no build of its own: its pages copied without the main process and the preload, which are bundled over the one runtime, and the page held behind the boot', async () => {
    const project = toyProject()
    const lines: string[] = []
    const { rawDir } = await electronAdapter.build(contextOf(project, 'build', lines))
    expect(rawDir).toBe(join(project.stateDir, 'raw'))
    expect(lines).toEqual([expect.stringContaining('the app\'s own files: 1 file'), words.electronAssembled(1, true, 0)])
    const files = filesIn(rawDir)
    expect(files.filter((file) => !isPacked(file)).map(unhashed), 'the sources of the bundles are no files of the site').toEqual(['classic.js', 'index.html', 'module.js', ...[...ELECTRON_FILES, SYNC_AGENT].sort()])

    const page = read(rawDir, 'index.html')
    expect(page.indexOf(named(rawDir, 'orivon-electron/boot.<hash>.js'))).toBeGreaterThan(-1)
    expect(page.indexOf('orivon-electron/boot.')).toBeLessThan(page.indexOf('orivon/held'))
    expect(page.match(/type="orivon\/held"/g)).toHaveLength(2)
    expect(page).not.toMatch(/<script(?![^>]*(?:orivon\/held|orivon-electron\/boot\.))[^>]*>/)

    const main = read(rawDir, named(rawDir, 'orivon-electron/main.<hash>.js'))
    expect(main).toContain(SHARED)
    expect(main).toContain('globalThis.__orivonElectron.runtime.require("fs")')
    expect(shimFilesIn(main).filter((file) => !IN_A_BUNDLE.includes(file)), 'the runtime holds the shim: at most the wait for the helper and the context carrier are in a bundle').toEqual([])
    expect(main, 'minified: no comment names a module, and the bundle is a few long lines').not.toContain('// main.js')
    expect(main.trimEnd().split('\n').length).toBeLessThan(10)
    expect(read(rawDir, named(rawDir, 'orivon-electron/preload.<hash>.js'))).toContain(SHARED)
    expect(read(rawDir, named(rawDir, 'orivon-electron/runtime.<hash>.js'))).toBe(read(SHIM, 'dist/electron/runtime.js'))
    expect(bootConfig(rawDir)).toMatchObject({
      schema: 1, dev: false, files: expect.objectContaining({ stamp: expect.any(String) }) as unknown, processes: {}, appPath: APP_PATH, mainDirname: APP_PATH,
      main: { format: 'iife' }, preload: { format: 'iife' }, pages: [{ path: 'index.html', hidden: false, require: false }], identity: { chrome: '', identify: true }
    })
    expect(bootConfig(rawDir).identity.electron).toMatch(/^\d+\.\d+\.\d+/)

    expect(filesIn(project.dir).filter((file) => !file.startsWith('.orivon/')), 'the project holds what it held').toEqual(filesIn(TOY))
    expect(read(project.dir, 'index.html')).toBe(read(TOY, 'index.html'))
    const first = new Map(files.map((file) => [file, read(rawDir, file)]))
    await electronAdapter.build(contextOf(project, 'build', []))
    expect(new Map(filesIn(rawDir).map((file) => [file, read(rawDir, file)])), 'a second build writes the same bytes').toEqual(first)
  })

  it('an app whose page a command builds: the command run first, the page read where it wrote it, and its script that requires electron bundled over the same runtime', async () => {
    const project = projectOf(BUILT_APP)
    const lines: string[] = []
    const { rawDir } = await electronAdapter.build(contextOf(project, 'build', lines))
    expect(lines).toEqual([words.buildRunning('node build.js'), expect.stringContaining('the app\'s own files: 1 file'), words.electronAssembled(1, true, 0)])
    expect(filesIn(rawDir).filter((file) => !isPacked(file)).map(unhashed), 'the script the bundle replaced is not shipped beside it').toEqual(['index.html', ...[...ELECTRON_FILES, SYNC_AGENT].sort(), 'plain.js', 'renderer.<hash>.js'])
    const renderer = named(rawDir, 'renderer.<hash>.js')
    // The link that fetches the held script ahead of its release is held too when the shim's boot puts held links back.
    const boot = read(rawDir, named(rawDir, 'orivon-electron/boot.<hash>.js'))
    const linkTo = (href: string): string => (fetchLinksFor(boot) === 'held' ? `<link rel="${HELD_REL}" ${HELD_LINK_REL}="preload" as="script" href="${href}">` : `<link rel="preload" as="script" href="${href}">`)
    expect(read(rawDir, 'index.html')).toContain(`<script type="orivon/held" data-orivon-type="classic" src="plain.js"></script>\n${linkTo(renderer)}\n<script type="orivon/held" data-orivon-type="classic" src="${renderer}"></script>`)
    expect(read(rawDir, renderer)).toContain(SHARED)
    expect(read(rawDir, renderer), 'a script of the page reads the folder of its own file').toContain('.env.config.appPath+"/dist"')
    expect(bootConfig(rawDir).pages).toEqual([{ path: 'index.html', hidden: false, require: true }])
    expect(filesIn(join(project.dir, 'dist')), 'the folder the command wrote is as the command wrote it').toEqual(['index.html', 'plain.js', 'renderer.js'])
    expect(read(project.dir, 'dist/index.html')).not.toContain('orivon')
  })

  it('bundles the scripts of a page the list does not name as a page of its own, which runs without the main process, and the same script of a listed page over the runtime', async () => {
    const build = [
      "const fs = require('node:fs')",
      "fs.mkdirSync('dist', { recursive: true })",
      "fs.writeFileSync('dist/index.html', '<!doctype html>\\n<title>App</title>\\n<script src=\"join.js\"></script>\\n')",
      "fs.writeFileSync('dist/about.html', '<!doctype html>\\n<title>About</title>\\n<script src=\"join.js\"></script>\\n')",
      "fs.writeFileSync('dist/join.js', 'window.joined = require(\"node:path\").join(\"a\", \"b\")\\n')",
      ''
    ].join('\n')
    const project = projectOf({ ...BUILT_APP, 'build.js': build })
    const { rawDir } = await electronAdapter.build(contextOf(project, 'build', []))
    const scriptOf = (page: string): string => /<script\b[^>]* src="(join\.[0-9a-f]{8}\.js)"/.exec(read(rawDir, page))?.[1] ?? 'none'
    const listed = scriptOf('index.html')
    const unlisted = scriptOf('about.html')
    expect(read(rawDir, listed), 'a listed page asks the runtime the boot loads').toContain('globalThis.__orivonElectron.runtime.require("path")')
    expect(read(rawDir, 'about.html'), 'a page the list does not name is not held').not.toContain('orivon/held')
    expect(unlisted, 'the same script is bundled once for each way').not.toBe(listed)
    expect(read(rawDir, unlisted), 'a page the list does not name holds its modules').not.toContain('__orivonElectron')
    // It runs where the page runs, with no boot and no runtime before it.
    const window: Record<string, unknown> = {}
    runInNewContext(read(rawDir, unlisted), { window, TextEncoder, TextDecoder })
    expect(window['joined']).toBe('a/b')
    expect(bootConfig(rawDir).pages.map((page) => page.path)).toEqual(['index.html'])
  })

  it('writes a source map beside each script it bundles when orivon.json keeps them, and none when it does not', async () => {
    const kept = projectOf({ ...BUILT_APP, 'orivon.json': JSON.stringify({ keepSourceMaps: true, electron: { main: 'main.js', preload: 'preload.js', page: 'dist/index.html', build: 'node build.js' } }) })
    const { rawDir } = await electronAdapter.build(contextOf(kept, 'build', []))
    const scripts = filesIn(rawDir).filter((file) => /\.[0-9a-f]{8}\.js$/.test(file) && !/(?:boot|runtime)\./.test(file))
    expect(scripts.map(unhashed)).toEqual(['orivon-electron/main.<hash>.js', 'orivon-electron/preload.<hash>.js', 'renderer.<hash>.js'])
    expect(filesIn(rawDir).filter((file) => file.endsWith('.map'))).toEqual(scripts.map((file) => `${file}.map`))
    for (const script of scripts) {
      expect(read(rawDir, script).trimEnd().split('\n').at(-1), script).toBe(`//# sourceMappingURL=${script.split('/').at(-1) ?? ''}.map`)
      const map = JSON.parse(read(rawDir, `${script}.map`)) as { version: number, sources: string[] }
      expect(map.version).toBe(3)
      expect(map.sources.every((source) => !source.startsWith('/') && !source.startsWith('../')), `${script} names its sources by the way out of the project`).toBe(true)
    }
    expect(JSON.parse(read(rawDir, `${scripts[0] ?? ''}.map`)) as { sources: string[] }).toMatchObject({ sources: expect.arrayContaining(['main.js']) })
    const first = new Map(filesIn(rawDir).map((file) => [file, read(rawDir, file)]))
    await electronAdapter.build(contextOf(kept, 'build', []))
    expect(new Map(filesIn(rawDir).map((file) => [file, read(rawDir, file)])), 'a second build writes the same bytes').toEqual(first)

    const left = await electronAdapter.build(contextOf(projectOf(BUILT_APP), 'build', []))
    expect(filesIn(left.rawDir).filter((file) => file.endsWith('.map'))).toEqual([])
  })

  it('stops at a command that fails, at a page the command did not write, and at a main process that cannot be bundled', async () => {
    const failing = projectOf({ ...BUILT_APP, 'build.js': 'process.exit(3)\n' })
    const failed = await electronAdapter.build(contextOf(failing, 'build', [])).catch((error: unknown) => error)
    expect(failed).toBeInstanceOf(AdapterFailure)
    expect((failed as AdapterFailure).findings).toEqual([{ level: 'problem', file: 'orivon.json', what: words.electronBuildFailed('node build.js', 3) }])

    const elsewhere = projectOf({ ...BUILT_APP, 'build.js': "require('node:fs').mkdirSync('dist', { recursive: true })\n" })
    const missing = await electronAdapter.build(contextOf(elsewhere, 'build', [])).catch((error: unknown) => error)
    expect((missing as AdapterFailure).findings).toEqual([{ level: 'problem', file: 'orivon.json', what: words.electronNoPage('dist/index.html', 'node build.js') }])

    const broken = toyProject({ 'main.js': "const quic = require('node:quic')\nquic.listen()\n" })
    const lines: string[] = []
    await expect(electronAdapter.build(contextOf(broken, 'build', lines))).rejects.toThrow(words.electronNotBuilt(1))
    expect(lines).toEqual(["problem main.js:1: 'node:quic' is a Node builtin the Orivon shim has no module for"])
    expect(read(join(broken.stateDir, 'raw'), 'index.html'), 'the page is as the app has it').toBe(read(TOY, 'index.html'))
  })
})

describe.skipIf(!SHIM_BOOTS)('orivon-sdk build in an Electron app, with a shim that has the Electron boot', () => {
  const env = { PATH: dirname(process.execPath), ORIVON_SHIM_ROOT: SHIM }
  const hashOf = (out: readonly string[]): string | undefined => out.map((line) => /sha256:[0-9a-f]{64}/.exec(line)?.[0]).find((found) => found !== undefined)

  it('writes the Web3site into dist-orivon: the visitor page, then the boot, then the held scripts, and a manifest whose entry is the page', async () => {
    const project = toyProject()
    const built = await run(project.dir, env, 'build')
    expect(built.err).toEqual([])
    expect(built.code).toBe(0)
    expect(built.out).toContain(words.electronAssembled(1, true, 0))
    expect(built.out).toContainEqual(expect.stringMatching(/^Copied \.orivon\/raw to dist-orivon: \d+ files$/))
    const out = join(project.dir, 'dist-orivon')
    const page = read(out, 'index.html')
    const at = (text: string): number => page.indexOf(text)
    expect(at('orivon-gate/gate.js')).toBeGreaterThan(-1)
    expect(at('orivon-gate/gate.js')).toBeLessThan(at('orivon-electron/boot.'))
    expect(at('orivon-electron/boot.')).toBeLessThan(at('type="orivon/held"'))
    expect(JSON.parse(read(out, '.well-known/orivon.json'))).toMatchObject({ id: 'toy-notes', name: 'Toy notes', entry: 'index.html' })
    expect(filesIn(out).filter((file) => file.startsWith('orivon-electron/') && !isPacked(file)).map(unhashed)).toEqual([...ELECTRON_FILES, SYNC_AGENT].sort())
    expect(JSON.parse(read(out, '.well-known/orivon.json')).assets, 'the manifest lists the helper').toContain(SYNC_AGENT)
  })

  it('gives the same bytes and the same site for the same source', async () => {
    const project = toyProject()
    const first = await run(project.dir, env, 'build')
    const out = join(project.dir, 'dist-orivon')
    const bytes = new Map(filesIn(out).map((file) => [file, read(out, file)]))
    const second = await run(project.dir, env, 'build')
    expect([first.code, second.code]).toEqual([0, 0])
    expect(hashOf(first.out)).toBeDefined()
    expect(hashOf(second.out)).toBe(hashOf(first.out))
    expect(new Map(filesIn(out).map((file) => [file, read(out, file)]))).toEqual(bytes)
  })
})
