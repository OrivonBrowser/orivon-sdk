// The files the build of a project stands on, each imported here: the types that pass between them, written as the
// pages show them, and the functions that are not built yet. A function not built throws its own "not built" error;
// the step that builds one deletes its line below, so this list is what is still a stub.
import { describe, expect, it } from 'vitest'
import { ADAPTER_ROWS, adapterFor } from '../src/adapters/index.ts'
import type { Adapter, AdapterContext } from '../src/adapters/types.ts'
import { commandAdapter } from '../src/adapters/command.ts'
import { esbuildAdapter } from '../src/adapters/esbuild.ts'
import { nextAdapter } from '../src/adapters/next.ts'
import { staticAdapter } from '../src/adapters/static.ts'
import { viteAdapter } from '../src/adapters/vite.ts'
import { webpackAdapter } from '../src/adapters/webpack.ts'
import { ownBundler } from '../src/bundle/own-bundler.ts'
import type { OwnBundleInput, OwnBundler } from '../src/bundle/own-bundler.ts'
import { detect } from '../src/detect/index.ts'
import type { Detection, Use } from '../src/detect/types.ts'
import { assemblePort } from '../src/electron/assemble.ts'
import type { BootConfig } from '../src/electron/boot-config.ts'
import { composeManifest } from '../src/manifest/compose.ts'
import { loadProject } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import { supportReport } from '../src/report/support.ts'
import type { SupportTable } from '../src/report/support-table.ts'

const PROJECT: Project = {
  dir: '/work/site',
  file: '/work/site/orivon.json',
  settings: { detectPermissions: true, identifyAsElectron: true, port: 4780, out: 'dist', gate: 'page' },
  manifestSource: { name: 'Site' },
  packageJson: null,
  stateDir: '/work/site/.orivon',
  outDir: '/work/site/dist'
}

const USE: Use = { module: 'fs', member: 'readFileSync', args: ['settings.json', null], file: 'src/settings.ts', line: 4, column: 3, own: true, package: null, role: 'page' }

const DETECTION: Detection = {
  uses: [USE],
  rows: [{ permission: 'fs', value: null, reads: 'keep files in a private folder', file: 'src/App.tsx', line: 3 }],
  capabilities: { fs: {} },
  warnings: [{ kind: 'not-declared', text: 'net.tcp.listen.local 8080 is used and not declared', file: 'src/App.tsx', line: 14 }]
}

const SUPPORT: SupportTable = {
  schema: 1,
  node: '24.11.1',
  electron: '44',
  modules: [
    { runtime: 'node', name: 'fs', about: 'Files in the site\'s private folder', rows: [{ level: 'partial', members: ['readFileSync', 'existsSync'], note: 'Works on the page, where a single read or write over 2 MiB is refused.', report: 'a read over 2 MiB is refused', absent: false }] },
    { runtime: 'electron', name: 'electron.app', about: 'The application', rows: [{ level: 'different', members: ['quit'], note: 'Closes the tab.', report: 'quit closes the tab', behaviour: 'inert', kind: 'static', returns: true, events: ['ready'], side: 'main', permission: 'secrets' }] }
  ],
  missing: { node: ['cluster'], electron: [] }
}

const BOOT: BootConfig = {
  schema: 1,
  runtime: 'orivon-electron/runtime.0123abcd.js',
  main: 'orivon-electron/main.0123abcd.js',
  preload: null,
  pages: [{ path: 'index.html', hidden: false }],
  processes: {},
  files: null,
  identity: { electron: '44.0.0', chrome: '140.0.0.0', identify: true },
  appPath: '/orivon/app/.orivon/install/app',
  mainDirname: '/orivon/app/.orivon/install/app'
}

const CONTEXT: AdapterContext = { project: PROJECT, mode: 'start', shim: '/shim', log: () => undefined }
const BUNDLER: OwnBundler = { bundle: (input: OwnBundleInput) => Promise.reject(new Error(`unused ${input.role}`)), close: () => Promise.resolve() }

/** Every function of these files that is not built, with the call that proves it and the error it throws. */
const NOT_BUILT: readonly (readonly [string, () => unknown])[] = [
  ['loadProject: not built', () => loadProject('/work/site')],
  ['composeManifest: not built', () => composeManifest(PROJECT, DETECTION)],
  ['detect: not built', () => detect(PROJECT)],
  ['adapterFor: not built', () => adapterFor(PROJECT)],
  ['vite adapter: not built', () => viteAdapter.start(CONTEXT)],
  ['vite adapter: not built', () => viteAdapter.build(CONTEXT)],
  ['next adapter: not built', () => nextAdapter.start(CONTEXT)],
  ['next adapter: not built', () => nextAdapter.build(CONTEXT)],
  ['webpack adapter: not built', () => webpackAdapter.start(CONTEXT)],
  ['webpack adapter: not built', () => webpackAdapter.build(CONTEXT)],
  ['esbuild adapter: not built', () => esbuildAdapter.start(CONTEXT)],
  ['esbuild adapter: not built', () => esbuildAdapter.build(CONTEXT)],
  ['static adapter: not built', () => staticAdapter.start(CONTEXT)],
  ['static adapter: not built', () => staticAdapter.build(CONTEXT)],
  ['command adapter: not built', () => commandAdapter.start(CONTEXT)],
  ['command adapter: not built', () => commandAdapter.build(CONTEXT)],
  ['ownBundler: not built', () => ownBundler(PROJECT, '/shim')],
  ['assemblePort: not built', () => assemblePort({ project: PROJECT, rawDir: '/work/site/.orivon/raw', bundle: BUNDLER })],
  ['supportReport: not built', () => supportReport([USE], SUPPORT)]
]

describe('the functions not built yet', () => {
  it.each(NOT_BUILT)('throws "%s"', (message, call) => {
    expect(call).toThrow(new Error(message))
  })
})

describe('the adapters', () => {
  const adapters: readonly Adapter[] = [viteAdapter, nextAdapter, webpackAdapter, esbuildAdapter, staticAdapter, commandAdapter]

  it('are one table with a row for each id, and a row loads its own adapter', async () => {
    expect(Object.keys(ADAPTER_ROWS).sort()).toEqual(adapters.map((adapter) => adapter.id).sort())
    for (const adapter of adapters) expect(await (ADAPTER_ROWS[adapter.id])(), adapter.id).toBe(adapter)
  })
})

describe('the types', () => {
  it('hold the examples of the pages: a project, a detection, the support table and the boot config', () => {
    expect(PROJECT.settings.port).toBe(4780)
    expect(DETECTION.uses[0]?.module).toBe('fs')
    expect(SUPPORT.modules.map((one) => one.runtime)).toEqual(['node', 'electron'])
    expect(BOOT.pages[0]?.path).toBe('index.html')
  })

  it('are files with no code of their own', async () => {
    for (const types of [await import('../src/detect/types.ts'), await import('../src/adapters/types.ts'), await import('../src/electron/boot-config.ts'), await import('../src/report/support-table.ts')]) {
      expect(Object.keys(types)).toEqual([])
    }
  })
})
