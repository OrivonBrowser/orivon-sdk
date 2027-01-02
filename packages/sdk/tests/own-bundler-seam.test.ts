// The SDK's own bundler where it meets what it stands on: which esbuild it runs, what it hands the shim's plugin for a bundle
// that shares one runtime, a shim too old for that, the stand-ins the plugin lists, the SQLite engine's file, and the names
// it gives the files of a bundle.
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { ownBundler } from '../src/bundle/own-bundler.ts'
import type { OwnBundleInput, WritingBundler } from '../src/bundle/own-bundler.ts'
import { atLeast, esbuildFloor, loadEngine } from '../src/bundle/own-esbuild.ts'
import type { Engine } from '../src/bundle/own-esbuild.ts'
import { stableName, withStableNames } from '../src/bundle/own-names.ts'
import * as words from '../src/words.ts'
import { ESBUILD_WASM, SHIM, SHIM_WITHOUT_OPTIONS, SHIM_WITH_OPTIONS, folder, pageInput, projectOf, read, shimFolder } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

const PROJECT = { 'orivon.json': '{ "name": "Notes" }\n', 'app.js': 'globalThis.joined = require(\'node:path\').join(\'a\', \'b\')\n' }
const BANNER = '// by the esbuild of the project'

/** A project's own esbuild: the SDK's `esbuild-wasm` behind the package's name, which signs what it builds. */
const ownEsbuild = (version: string, transform = 'wasm.transform'): Record<string, string> => ({
  'node_modules/esbuild/package.json': JSON.stringify({ name: 'esbuild', version, main: 'index.js' }),
  'node_modules/esbuild/own.json': JSON.stringify({ engine: ESBUILD_WASM, version, js: BANNER }),
  'node_modules/esbuild/index.js': `const { engine, version, js } = require('./own.json')\nconst wasm = require(engine)\nmodule.exports = { version, stop: () => {}, transform: ${transform}, build: (options) => wasm.build({ ...options, banner: { js } }) }\n`
})

describe('the esbuild the SDK\'s own bundler runs', () => {
  let held: Engine

  beforeAll(async () => {
    held = await loadEngine(folder(), SHIM)
  })

  afterAll(async () => {
    await held.release()
  })

  it('is the SDK\'s esbuild-wasm where the project has no esbuild, and the project\'s own where it has one', async () => {
    const without = projectOf(PROJECT)
    const withOwn = projectOf({ ...PROJECT, ...ownEsbuild('0.28.2') })
    expect(held.from).toBe('sdk')
    const engine = await loadEngine(withOwn.dir, SHIM)
    expect(engine.from).toBe('project')
    await engine.release()

    const out = folder()
    for (const [project, signed] of [[without, false], [withOwn, true]] as const) {
      const bundler = await ownBundler(project, SHIM)
      const built = await bundler.bundle(pageInput({ app: join(project.dir, 'app.js') }, join(out, signed ? 'own' : 'sdk'), 'iife'))
      await bundler.close()
      expect(built.problems).toEqual([])
      expect(read(join(out, signed ? 'own' : 'sdk'), built.files['app']).startsWith(BANNER), signed ? 'built by the project\'s esbuild' : 'built by esbuild-wasm').toBe(signed)
    }
  })

  it('is the SDK\'s where the project\'s esbuild is older than the shim\'s plugin takes, does not load, or answers no call', async () => {
    expect(esbuildFloor(SHIM)).toBe('0.25.0')
    const old = projectOf({ ...PROJECT, ...ownEsbuild('0.24.9') })
    const broken = projectOf({ ...PROJECT, 'node_modules/esbuild/package.json': '{ "name": "esbuild", "version": "0.28.2", "main": "index.js" }', 'node_modules/esbuild/index.js': 'throw new Error(\'no binary for this platform\')\n' })
    const silent = projectOf({ ...PROJECT, ...ownEsbuild('0.28.2', '() => Promise.reject(new Error(\'the service did not start\'))') })
    for (const project of [old, broken, silent]) {
      const engine = await loadEngine(project.dir, SHIM)
      expect(engine.from).toBe('sdk')
      expect(engine.esbuild.version).toBe(held.esbuild.version)
      await engine.release()
    }
  })

  it('compares versions by their numbers, and reads the oldest esbuild a shim takes from its package.json', () => {
    expect(atLeast('0.25.0', '0.25.0')).toBe(true)
    expect(atLeast('0.100.1', '0.25.0')).toBe(true)
    expect(atLeast('1.0.0', '0.25.0')).toBe(true)
    expect(atLeast('0.24.12', '0.25.0')).toBe(false)
    expect(atLeast('0.25.0', '0.25.1')).toBe(false)
    expect(esbuildFloor(shimFolder(SHIM_WITH_OPTIONS))).toBe('0.25.0')
    expect(esbuildFloor(folder())).toBeUndefined()
  })
})

describe('a bundle over the one runtime the boot loads', () => {
  const FILES = {
    ...PROJECT,
    'main.js': 'const fs = require(\'node:fs\')\nconst { app } = require(\'electron\')\nconst pool = require(\'worker-pool\')\nglobalThis.started = [fs, app, pool, process.platform, __dirname]\n',
    'node_modules/worker-pool/package.json': '{ "name": "worker-pool", "version": "1.0.0", "main": "index.js" }',
    'node_modules/worker-pool/index.js': 'module.exports = () => require(\'cluster\').isPrimary\n',
    'own.js': 'require(\'cluster\')\n'
  }
  const shared = (entries: Record<string, string>, outDir: string, more: Partial<OwnBundleInput> = {}): OwnBundleInput =>
    ({ entries, outDir, role: 'main', format: 'iife', shimModules: 'shared', define: {}, alias: {}, dirname: 'main-folder', ...more })
  const options = (): unknown => (globalThis as { __fixtureShimOptions?: unknown }).__fixtureShimOptions

  it('hands the shim\'s plugin the mode, the role, the folder rule and the list it fills, and passes on the stubs it writes', async () => {
    const project = projectOf(FILES)
    const bundler = await ownBundler(project, shimFolder(SHIM_WITH_OPTIONS))
    const out = folder()
    try {
      const built = await bundler.bundle(shared({ main: join(project.dir, 'main.js') }, out))
      expect(built.problems).toEqual([])
      expect(options()).toEqual({ modules: 'shared', role: 'main', forks: false, dirname: 'main-folder', appRoot: project.dir, standIns: true })
      const text = read(out, built.files['main'])
      expect(text).toContain('module.exports = globalThis.__orivonElectron.runtime.require("fs")')
      expect(text).toContain('module.exports = globalThis.__orivonElectron.runtime.require("electron")')
      expect(text).toContain('globalThis.__orivonElectron.runtime.process("main")')
      expect(built.notes, 'the module a package asks for and no bundle can hold').toEqual([{ kind: 'builtin', name: 'cluster', file: join(project.dir, 'node_modules/worker-pool/index.js'), line: 1 }])

      const preload = await bundler.bundle(shared({ preload: join(project.dir, 'app.js') }, out, { role: 'preload', dirname: null }))
      expect(preload.problems).toEqual([])
      expect(options(), 'no folder rule: the option and the project folder are left out').toEqual({ modules: 'shared', role: 'preload', forks: false, standIns: true })
      expect(preload.notes).toEqual([])

      const own = await bundler.bundle(shared({ own: join(project.dir, 'own.js') }, out))
      expect(own.problems).toEqual([{ level: 'problem', file: 'own.js:1', what: '\'cluster\' is a Node builtin the Orivon shim has no module for' }])
      expect(own.files).toEqual({})
    } finally {
      await bundler.close()
    }
  })

  it('says a shim whose plugin takes no options cannot build one, writes nothing, and still bundles a page with it', async () => {
    const project = projectOf(FILES)
    const shim = shimFolder(SHIM_WITHOUT_OPTIONS)
    const bundler = await ownBundler(project, shim)
    const out = folder()
    try {
      for (const input of [shared({ main: join(project.dir, 'app.js') }, out), { ...pageInput({ main: join(project.dir, 'app.js') }, out, 'iife'), dirname: 'source-folder' as const }]) {
        const built = await bundler.bundle(input)
        expect(built.problems).toEqual([{ level: 'problem', file: shim, what: words.bundleShimNotShared(shim) }])
        expect(built.files).toEqual({})
      }
      expect(readdirSync(out)).toEqual([])
      const page = await bundler.bundle(pageInput({ app: join(project.dir, 'app.js') }, out, 'iife'))
      expect(page.problems).toEqual([])
      expect(read(out, page.files['app'])).toContain('parts.join("/")')
    } finally {
      await bundler.close()
    }
  })

  it('refuses a shim folder whose package gives no esbuild plugin', async () => {
    const project = projectOf(PROJECT)
    const empty = folder()
    await expect(ownBundler(project, empty)).rejects.toThrow(words.bundleShimNoPlugin(empty))
    const other = shimFolder('export const somethingElse = 1\n')
    await expect(ownBundler(project, other)).rejects.toThrow(words.bundleShimNoPlugin(other))
  })

  describe('with the shim itself', () => {
    let bundler: WritingBundler
    let dir: string
    let out: string
    let built: Awaited<ReturnType<WritingBundler['bundle']>>

    beforeAll(async () => {
      const project = projectOf({ ...FILES, 'main.js': 'const fs = require(\'node:fs\')\nconst { app } = require(\'electron\')\nglobalThis.started = [fs, app, process.platform, __dirname]\n' })
      dir = project.dir
      out = folder()
      bundler = await ownBundler(project, SHIM)
      built = await bundler.bundle(shared({ main: join(dir, 'main.js') }, out))
    })

    afterAll(async () => {
      await bundler.close()
    })

    it('builds stubs over the runtime where the shim\'s plugin has that mode', (context) => {
      if (built.problems.length > 0) context.skip()
      const text = read(out, built.files['main'])
      expect(text).toContain('module.exports = globalThis.__orivonElectron.runtime.require("fs")')
      // The shim wraps what the runtime answers for `electron` in a main process: the stub still asks the runtime for it.
      expect(text).toMatch(/"orivon-shim-shared:electron"\(exports, module\) \{[\s\S]*?module\.exports = .*globalThis\.__orivonElectron\.runtime\.require\("electron"\)/)
      expect(text).toContain('globalThis.__orivonElectron.runtime.process("main")')
      expect(text, 'none of the shim\'s own modules').not.toContain('node_modules/orivon-shim/src/shim/fs/')
      // Over a shared runtime the shim's plugin carries the async context into every bundle, so that module is in it.
      const held = [...text.matchAll(/^\s*\/\/ (node_modules\/orivon-shim\/\S+)$/gm)].map((one) => one[1])
      expect(held).toEqual(['node_modules/orivon-shim/src/shim/async-context/carrier.ts'])
      expect(text.length - (text.indexOf('// orivon-shim-entry:only') - text.indexOf(`// ${held[0] ?? ''}`))).toBeLessThan(5120)
      expect(text.includes(dir), 'the folder of the main process is asked of the runtime, not written').toBe(false)
    })

    it('says so and writes nothing where the shim\'s plugin has no such mode', (context) => {
      if (built.problems.length === 0) context.skip()
      expect(built.problems).toEqual([{ level: 'problem', file: SHIM, what: words.bundleShimNotShared(SHIM) }])
      expect(built.files).toEqual({})
    })

    it('puts sqlite3.wasm beside an ES module that holds the SQLite engine, and warns of a script that holds it', async () => {
      const project = projectOf({ ...PROJECT, 'db/open.mjs': 'import { DatabaseSync } from \'node:sqlite\'\nglobalThis.db = new DatabaseSync(\':memory:\')\n' })
      const own = await ownBundler(project, SHIM)
      const into = folder()
      try {
        const module = await own.bundle(pageInput({ 'db/open': join(project.dir, 'db/open.mjs') }, join(into, 'module'), 'esm'))
        expect(module.problems).toEqual([])
        // The last two are the helpers the shim asks for beside a bundle that opens a database, for its synchronous calls.
        expect(readdirSync(join(into, 'module/db')).sort()).toEqual([(module.files['db/open'] ?? '').slice(3), 'orivon-node.js', 'orivon-shim-sync-agent.js', 'sqlite3.wasm'])
        const script = await own.bundle(pageInput({ 'db/open': join(project.dir, 'db/open.mjs') }, join(into, 'script'), 'iife'))
        expect(script.problems).toEqual([{ level: 'warning', file: 'db/open.mjs', what: words.bundleSqliteInScript }])
        expect(existsSync(join(into, 'script', script.files['db/open'] ?? 'none'))).toBe(true)
        expect(existsSync(join(into, 'script/db/sqlite3.wasm'))).toBe(false)
      } finally {
        await own.close()
      }
    })
  })
})

describe('the names of the files a bundle holds', () => {
  const ROOT = '/work/notes'
  const SHIM_DIR = '/opt/checkouts/shim'

  it('names a file of the shim, and of a package outside the project, by its place under node_modules', () => {
    expect(stableName('../../opt/checkouts/shim/src/shim/fs/index.ts', ROOT, SHIM_DIR, 'orivon-shim')).toBe('node_modules/orivon-shim/src/shim/fs/index.ts')
    expect(stableName('../../opt/checkouts/shim/node_modules/buffer/index.js', ROOT, SHIM_DIR, 'orivon-shim')).toBe('node_modules/orivon-shim/node_modules/buffer/index.js')
    expect(stableName('../node_modules/.pnpm/left@1.0.0/node_modules/left/index.js', ROOT, SHIM_DIR, 'orivon-shim')).toBe('node_modules/left/index.js')
    expect(stableName('src/app.js', ROOT, SHIM_DIR, 'orivon-shim')).toBeUndefined()
    expect(stableName('node_modules/left/index.js', ROOT, SHIM_DIR, 'orivon-shim')).toBeUndefined()
    expect(stableName('orivon-shim:process', ROOT, SHIM_DIR, 'orivon-shim')).toBeUndefined()
    expect(stableName('../shared/util.js', ROOT, SHIM_DIR, 'orivon-shim')).toBeUndefined()
  })

  it('rewrites the comment above a module and the key of its wrapper, and nothing else', () => {
    const outside = '../../opt/checkouts/shim/src/shim/path.ts'
    const text = [
      '(() => {',
      `  // ${outside}`,
      '  var require_path = __commonJS({',
      `    "${outside}"(exports, module) {`,
      `      module.exports = "${outside}"`,
      `      // see ${outside}`,
      '    }',
      '  });',
      '  // src/app.js',
      '})();'
    ].join('\n')
    const named = withStableNames(text, [outside, 'src/app.js'], ROOT, SHIM_DIR, 'orivon-shim')
    expect(named.split('\n')).toEqual([
      '(() => {',
      '  // node_modules/orivon-shim/src/shim/path.ts',
      '  var require_path = __commonJS({',
      '    "node_modules/orivon-shim/src/shim/path.ts"(exports, module) {',
      `      module.exports = "${outside}"`,
      `      // see ${outside}`,
      '    }',
      '  });',
      '  // src/app.js',
      '})();'
    ])
    expect(withStableNames(text, ['src/app.js'], ROOT, SHIM_DIR, 'orivon-shim')).toBe(text)
  })
})
