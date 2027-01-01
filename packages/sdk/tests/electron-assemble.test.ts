// The Electron stage of a build: the main process, the preload and each process bundled over the one runtime, the shim's boot and
// runtime scripts copied beside them under names that carry their hash, the config written behind the boot, and each listed page
// held. A bundler that records what it is asked and a small stand-in for the shim's package take the place of the real ones here.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { APP_PATH } from '../src/electron/app.ts'
import { assemblePort } from '../src/electron/assemble.ts'
import type { Project } from '../src/project.ts'
import * as words from '../src/words.ts'
import { BOOT_SCRIPT, PROCESS_SCRIPT, RUNTIME_SCRIPT, bootConfig, bootShim, copied, filesIn, named, recordingBundler, bareToy, toyProject, unhashed } from './electron-support.ts'
import { folder, shimFolder, SHIM_WITH_OPTIONS } from './own-bundler-support.ts'

const PAGE_FILES = ['index.html', 'classic.js', 'module.js']
const rawOf = (project: Project, files: readonly string[] = PAGE_FILES): string => copied(project.dir, folder(), files)
const read = (dir: string, file: string): string => readFileSync(join(dir, file), 'utf8')

describe('the Electron stage of a build', () => {
  it('bundles the main process and the preload, copies the boot and the runtime, writes the config behind the boot and holds the page', async () => {
    const project = bareToy()
    const rawDir = rawOf(project)
    const shim = bootShim()
    const bundle = recordingBundler()
    const made = await assemblePort({ project, rawDir, bundle, shim })
    expect(made.problems).toEqual([])
    expect(filesIn(rawDir).map(unhashed)).toEqual(['classic.js', 'index.html', 'module.js', 'orivon-electron/boot.<hash>.js', 'orivon-electron/main.<hash>.js', 'orivon-electron/preload.<hash>.js', 'orivon-electron/runtime.<hash>.js'])
    expect(made.boot).toBe(named(rawDir, 'orivon-electron/boot.<hash>.js'))
    expect(made.inputs).toEqual([join(project.dir, 'main.js'), join(project.dir, 'preload.js')])

    const shared = { outDir: rawDir, format: 'iife', shimModules: 'shared', define: { 'process.env.NODE_ENV': '"production"' }, alias: {}, dirname: 'source-folder' }
    expect(bundle.asked).toEqual([
      { ...shared, entries: { 'orivon-electron/main': join(project.dir, 'main.js') }, role: 'main' },
      { ...shared, entries: { 'orivon-electron/preload': join(project.dir, 'preload.js') }, role: 'preload' }
    ])
    expect(read(rawDir, named(rawDir, 'orivon-electron/runtime.<hash>.js'))).toBe(RUNTIME_SCRIPT)
    const boot = read(rawDir, made.boot ?? '')
    expect(boot.startsWith(`${BOOT_SCRIPT}__orivonElectronBoot({"schema":1,`)).toBe(true)
    expect(bootConfig(rawDir)).toEqual({
      schema: 1,
      runtime: named(rawDir, 'orivon-electron/runtime.<hash>.js'),
      main: { url: named(rawDir, 'orivon-electron/main.<hash>.js'), format: 'iife' },
      preload: { url: named(rawDir, 'orivon-electron/preload.<hash>.js'), format: 'iife' },
      pages: [{ path: 'index.html', hidden: false, require: false }],
      processes: {},
      dev: false,
      files: null,
      identity: { electron: '44.9.3', chrome: '', identify: true },
      appPath: APP_PATH,
      mainDirname: APP_PATH
    })
    const page = read(rawDir, 'index.html')
    expect(page).toContain(`  <script src="${made.boot ?? ''}"></script>\n  <link rel="preload" as="script" href="classic.js">\n  <script type="orivon/held" data-orivon-type="classic" src="classic.js"></script>`)
    expect(page).toContain('<script type="orivon/held" data-orivon-type="module" src="module.js"></script>')
    expect(read(project.dir, 'index.html'), 'the page of the project is as its author wrote it').not.toContain('orivon')
  })

  it('takes the source map of a script away with the script when the script is no longer one of the parts', async () => {
    const project = bareToy()
    const rawDir = rawOf(project)
    mkdirSync(join(rawDir, 'orivon-electron'), { recursive: true })
    for (const file of ['main.00000000.js', 'main.00000000.js.map', 'process-4.11111111.js.map', 'notes.map']) writeFileSync(join(rawDir, 'orivon-electron', file), 'old')
    const made = await assemblePort({ project, rawDir, bundle: recordingBundler(), shim: bootShim() })
    expect(made.problems).toEqual([])
    expect(filesIn(rawDir).filter((file) => file.startsWith('orivon-electron/')).map(unhashed)).toEqual(['orivon-electron/boot.<hash>.js', 'orivon-electron/main.<hash>.js', 'orivon-electron/notes.map', 'orivon-electron/preload.<hash>.js', 'orivon-electron/runtime.<hash>.js'])
  })

  it('holds the links that fetch the held scripts when the shim\'s boot puts held links back once its gate has passed', async () => {
    const project = bareToy()
    const rawDir = rawOf(project)
    const shim = bootShim()
    writeFileSync(join(shim, 'dist/electron/boot.js'), `${BOOT_SCRIPT}for (const link of document.querySelectorAll('link[rel="orivon/held"]')) link.rel = link.getAttribute('data-orivon-rel')\n`)
    const made = await assemblePort({ project, rawDir, bundle: recordingBundler(), shim })
    expect(made.problems).toEqual([])
    const page = read(rawDir, 'index.html')
    expect(page).toContain(`  <script src="${made.boot ?? ''}"></script>\n  <link rel="orivon/held" data-orivon-rel="preload" as="script" href="classic.js">\n  <script type="orivon/held" data-orivon-type="classic" src="classic.js"></script>`)
    expect(page).toContain('  <link rel="orivon/held" data-orivon-rel="modulepreload" href="module.js">\n  <script type="orivon/held" data-orivon-type="module" src="module.js"></script>')
    expect(page, 'no link fetches a held script as the page is read').not.toMatch(/\srel="(?:module)?preload"/)
  })

  it('writes the same bytes for the same source, and for start a config that says so behind another name, with the page pointed at it', async () => {
    const project = bareToy()
    const rawDir = rawOf(project)
    const shim = bootShim()
    const first = await assemblePort({ project, rawDir, bundle: recordingBundler(), shim })
    const bytes = new Map(filesIn(rawDir).map((file) => [file, read(rawDir, file)]))
    const again = await assemblePort({ project, rawDir, bundle: recordingBundler(), shim })
    expect(again.boot).toBe(first.boot)
    expect(new Map(filesIn(rawDir).map((file) => [file, read(rawDir, file)]))).toEqual(bytes)

    const started = await assemblePort({ project, rawDir, bundle: recordingBundler(), shim, dev: true })
    expect(started.problems).toEqual([])
    expect(started.boot).not.toBe(first.boot)
    expect(bootConfig(rawDir).dev).toBe(true)
    expect(filesIn(rawDir).filter((file) => unhashed(file) === 'orivon-electron/boot.<hash>.js')).toEqual([started.boot])
    expect(read(rawDir, 'index.html')).toBe((bytes.get('index.html') ?? '').replace(first.boot ?? 'none', started.boot ?? 'none'))
  })

  it('bundles each process under the path orivon.json lists it by, lists the other pages as hidden, and takes the versions the project gives', async () => {
    const project = toyProject({
      'orivon.json': JSON.stringify({ capabilities: {}, detectPermissions: false, identifyAsElectron: false, electron: { main: 'src/main/index.js', page: ['dist/index.html', 'dist/windows/worker.html'], processes: ['server/sync.ts', './jobs/index.js'] } }),
      'package.json': JSON.stringify({ name: 'toy-notes', version: '1.0.0', main: './dist/main.js' }),
      'src/main/index.js': 'require("electron")\n',
      'server/sync.ts': 'export {}\n',
      'jobs/index.js': '\n',
      'dist/index.html': '<!doctype html>\n<script src="app.js"></script>\n',
      'dist/app.js': 'const fs = require(name)\n',
      'dist/windows/worker.html': '<!doctype html>\n<script>\n  if (typeof require === "function") require("x")\n</script>\n',
      'node_modules/electron/package.json': '{ "name": "electron", "version": "41.2.0" }\n'
    })
    const rawDir = copied(join(project.dir, 'dist'), folder(), ['index.html', 'app.js', 'windows/worker.html'])
    const bundle = recordingBundler()
    const made = await assemblePort({ project, rawDir, bundle, shim: bootShim() })
    expect(made.problems).toEqual([])
    expect(bundle.asked.map((input) => [input.role, input.dirname, Object.keys(input.entries)[0]])).toEqual([
      ['main', 'main-folder', 'orivon-electron/main'], ['process', 'source-folder', 'orivon-electron/process-0'], ['process', 'source-folder', 'orivon-electron/process-1']
    ])
    const config = bootConfig(rawDir)
    expect(config.preload).toBeNull()
    expect(config.processes).toEqual({
      'server/sync.ts': { url: named(rawDir, 'orivon-electron/process-0.<hash>.js'), format: 'iife' },
      './jobs/index.js': { url: named(rawDir, 'orivon-electron/process-1.<hash>.js'), format: 'iife' }
    })
    expect(config.processRuntime, 'the script a process starts from is the shim\'s, copied beside the bundles').toBe(named(rawDir, 'orivon-electron/process-runtime.<hash>.js'))
    expect(read(rawDir, config.processRuntime ?? '')).toBe(PROCESS_SCRIPT)
    expect(Object.keys(config)).toEqual(['schema', 'runtime', 'main', 'preload', 'pages', 'processes', 'processRuntime', 'dev', 'files', 'identity', 'appPath', 'mainDirname'])
    expect(config.pages).toEqual([{ path: 'index.html', hidden: false, require: true }, { path: 'windows/worker.html', hidden: true, require: false }])
    expect(config.identity).toEqual({ electron: '41.2.0', chrome: '', identify: false })
    expect(config.mainDirname).toBe(`${APP_PATH}/dist`)
    expect(read(rawDir, 'windows/worker.html')).toContain(`<script src="../${made.boot ?? ''}"></script>`)
    expect(filesIn(rawDir).some((file) => /^windows\/inline\.[0-9a-f]{12}\.js$/.test(file))).toBe(true)
  })

  it('names no script for a process where the app lists none, and warns where the shim has none for an app that does', async () => {
    const plain = bareToy()
    const plainDir = rawOf(plain)
    await assemblePort({ project: plain, rawDir: plainDir, bundle: recordingBundler(), shim: bootShim() })
    expect(Object.keys(bootConfig(plainDir))).not.toContain('processRuntime')
    expect(filesIn(plainDir).filter((file) => file.includes('process'))).toEqual([])

    const project = toyProject({ 'orivon.json': JSON.stringify({ electron: { main: 'main.js', page: 'index.html', processes: ['server.js'] }, capabilities: {}, detectPermissions: false }), 'server.js': '\n' })
    const rawDir = rawOf(project)
    const shim = bootShim(['./electron/utility-process'])
    const made = await assemblePort({ project, rawDir, bundle: recordingBundler(), shim })
    expect(made.problems).toEqual([{ level: 'warning', file: 'orivon.json', what: words.electronShimNoProcessRuntime(shim) }])
    expect(made.boot).toBeDefined()
    expect(bootConfig(rawDir).processes).toEqual({ 'server.js': { url: named(rawDir, 'orivon-electron/process-0.<hash>.js'), format: 'iife' } })
    expect(Object.keys(bootConfig(rawDir))).not.toContain('processRuntime')
  })

  it('asks again for an ES module when the code awaits outside every function, or holds the SQLite engine', async () => {
    const project = bareToy()
    const rawDir = rawOf(project)
    const bundle = recordingBundler({
      'main iife': { topLevelAwait: true, problems: [{ level: 'problem', file: 'main.js:3', what: words.bundleAwaitInScript }] },
      'preload iife': { writes: true, problems: [{ level: 'warning', file: 'preload.js', what: words.bundleSqliteInScript }] }
    })
    const made = await assemblePort({ project, rawDir, bundle, shim: bootShim() })
    expect(made.problems).toEqual([])
    expect(bundle.asked.map((input) => `${input.role} ${input.format}`)).toEqual(['main iife', 'main esm', 'preload iife', 'preload esm'])
    expect(bootConfig(rawDir)).toMatchObject({ main: { format: 'esm' }, preload: { format: 'esm' } })
    expect(filesIn(rawDir).filter((file) => file.startsWith('orivon-electron/')).map(unhashed)).toEqual(['orivon-electron/boot.<hash>.js', 'orivon-electron/main.<hash>.js', 'orivon-electron/preload.<hash>.js', 'orivon-electron/runtime.<hash>.js'])
  })

  it('says a stand-in a bundle was given as a warning of the file and the line that load the module, and goes on', async () => {
    const project = bareToy()
    const rawDir = rawOf(project)
    const bundle = recordingBundler({
      'main iife': { writes: true, notes: [{ kind: 'builtin', name: 'node:cluster', file: join(project.dir, 'node_modules/pool/index.js'), line: 12 }, { kind: 'addon', name: './build/Release/native.node', file: join(project.dir, 'node_modules/native/lib.js'), line: 0 }] }
    })
    const made = await assemblePort({ project, rawDir, bundle, shim: bootShim() })
    expect(made.problems).toEqual([
      { level: 'warning', file: 'node_modules/pool/index.js:12', what: words.electronStandIn('builtin', 'node:cluster') },
      { level: 'warning', file: 'node_modules/native/lib.js', what: words.electronStandIn('addon', './build/Release/native.node') }
    ])
    expect(made.boot).toBeDefined()
  })

  it('writes nothing into the pages when a bundle has a problem, and says the problem', async () => {
    const project = bareToy()
    const rawDir = rawOf(project)
    const refused = { level: 'problem' as const, file: 'main.js:4', what: "'node:cluster' is a Node builtin the Orivon shim has no module for" }
    const made = await assemblePort({ project, rawDir, bundle: recordingBundler({ 'main iife': { problems: [refused] } }), shim: bootShim() })
    expect(made.problems).toEqual([refused])
    expect(made.boot).toBeUndefined()
    expect(read(rawDir, 'index.html')).toBe(read(project.dir, 'index.html'))
    expect(filesIn(rawDir).some((file) => unhashed(file) === 'orivon-electron/boot.<hash>.js')).toBe(false)
  })

  it('refuses what orivon.json names and the project does not hold, a page outside the site, and a shim with no boot, before it bundles', async () => {
    const project = toyProject({ 'orivon.json': JSON.stringify({ electron: { main: 'src/main.js', preload: 'preload.js', page: ['index.html', '../other/about.html'], processes: ['server.js'] } }) })
    const bundle = recordingBundler()
    const made = await assemblePort({ project, rawDir: rawOf(project), bundle, shim: bootShim() })
    expect(made.problems).toEqual([
      { level: 'problem', file: 'orivon.json', what: words.electronPageOutside('../other/about.html', '') },
      { level: 'problem', file: 'orivon.json', what: words.electronNoSource('main', 'src/main.js') },
      { level: 'problem', file: 'orivon.json', what: words.electronNoSource('processes', 'server.js') }
    ])
    expect(bundle.asked).toEqual([])

    const toy = bareToy()
    const old = shimFolder(SHIM_WITH_OPTIONS)
    expect((await assemblePort({ project: toy, rawDir: rawOf(toy), bundle, shim: old })).problems).toEqual([{ level: 'problem', file: 'orivon.json', what: words.electronShimNoBoot(old) }])
    expect((await assemblePort({ project: toy, rawDir: rawOf(toy, ['classic.js']), bundle: recordingBundler(), shim: bootShim() })).problems).toEqual([{ level: 'problem', file: 'orivon.json', what: words.electronNoPage('index.html', undefined) }])
  })

  it('refuses a page it cannot hold, and a file of the name a held page needs that has other content', async () => {
    const project = bareToy()
    const rawDir = rawOf(project)
    writeFileSync(join(rawDir, 'index.html'), Buffer.from([0x3c, 0x70, 0x3e, 0xff, 0xfe]))
    expect((await assemblePort({ project, rawDir, bundle: recordingBundler(), shim: bootShim() })).problems).toEqual([{ level: 'problem', file: 'index.html', what: words.electronPageNotText }])

    const inline = '<!doctype html>\n<script>window.ready = true</script>\n'
    const taken = rawOf(project)
    writeFileSync(join(taken, 'index.html'), inline)
    const first = await assemblePort({ project, rawDir: taken, bundle: recordingBundler(), shim: bootShim() })
    expect(first.problems).toEqual([])
    const moved = filesIn(taken).find((file) => /^inline\.[0-9a-f]{12}\.js$/.test(file)) ?? 'none'
    const other = rawOf(project)
    writeFileSync(join(other, 'index.html'), inline)
    mkdirSync(join(other, 'orivon-electron'), { recursive: true })
    writeFileSync(join(other, moved), 'something else\n')
    const second = await assemblePort({ project, rawDir: other, bundle: recordingBundler(), shim: bootShim() })
    expect(second.problems).toEqual([{ level: 'problem', file: moved, what: words.pageFileTaken }])
    expect(read(other, 'index.html')).toBe(inline)
  })

  it('does nothing for a project that is no Electron app', async () => {
    const project = toyProject({ 'orivon.json': '{ "name": "Notes" }\n' })
    const rawDir = rawOf(project)
    const bundle = recordingBundler()
    expect(await assemblePort({ project, rawDir, bundle, shim: bootShim() })).toEqual({ problems: [], inputs: [] })
    expect(filesIn(rawDir)).toEqual(['classic.js', 'index.html', 'module.js'])
    expect(bundle.asked).toEqual([])
  })
})
