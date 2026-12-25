import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { exportTarget } from '../src/adapters/package-exports.ts'
import { shimModules } from '../src/adapters/shim-modules.ts'
import * as words from '../src/words.ts'
import { SMALL_NOTICE, builtShim, smallShim } from './adapter-support.ts'

describe('the file an exports map names', () => {
  const exportsMap = {
    '.': { import: { types: './index.d.ts', default: './dist/index.js' }, require: './dist/index.cjs' },
    './node/*': { types: './types/*.d.ts', import: './dist/node/*.js', require: './dist/cjs/*.cjs' },
    './node/fs': './dist/own-fs.js',
    './electron': { browser: './dist/electron.js', node: './dist/stub.cjs', default: './dist/electron.js' },
    './hidden': null
  }

  it('takes the first condition of the map that is asked for, in the map\'s own order', () => {
    expect(exportTarget(exportsMap, '.', ['import', 'default'])).toBe('./dist/index.js')
    expect(exportTarget(exportsMap, '.', ['require', 'default'])).toBe('./dist/index.cjs')
    expect(exportTarget(exportsMap, './electron', ['browser', 'import', 'default'])).toBe('./dist/electron.js')
    expect(exportTarget(exportsMap, './electron', ['node', 'import', 'default'])).toBe('./dist/stub.cjs')
  })

  it('fills a pattern with what its star stands for, and prefers the exact name', () => {
    expect(exportTarget(exportsMap, './node/path/posix', ['import'])).toBe('./dist/node/path/posix.js')
    expect(exportTarget(exportsMap, './node/fs', ['import'])).toBe('./dist/own-fs.js')
  })

  it('names nothing for a path the map leaves out or closes', () => {
    expect(exportTarget(exportsMap, './other', ['import'])).toBeUndefined()
    expect(exportTarget(exportsMap, './hidden', ['import'])).toBeUndefined()
    expect(exportTarget(exportsMap, './node/fs/promises', ['browser'])).toBeUndefined()
  })

  it('reads a map that is one target as the package itself', () => {
    expect(exportTarget('./index.js', '.', ['import'])).toBe('./index.js')
    expect(exportTarget({ import: './index.mjs', default: './index.cjs' }, '.', ['import'])).toBe('./index.mjs')
  })
})

describe('the shim\'s modules, as a bundler is pointed at them', () => {
  const root = smallShim()
  const modules = shimModules(root)

  it('lists every name of the shim\'s table', () => {
    expect(modules.specifiers).toEqual(expect.arrayContaining(['fs', 'node:fs', 'fs/promises', 'node:fs/promises', 'node:sqlite', 'electron', '@electron/remote']))
    expect(modules.specifiers).not.toContain('sqlite')
  })

  it('gives the page the compiled file of a name, bare or with node:', () => {
    expect(modules.fileOf('fs', 'page')).toBe(join(root, 'dist/node/fs.js'))
    expect(modules.fileOf('node:fs/promises', 'page')).toBe(join(root, 'dist/node/fs/promises.js'))
    expect(modules.fileOf('electron', 'page')).toBe(join(root, 'dist/electron/index.js'))
    expect(modules.fileOf('@electron/remote', 'page')).toBe(join(root, 'dist/electron/index.js'))
    expect(modules.fileOf('left-pad', 'page')).toBeUndefined()
  })

  it('gives a server only the file the shim ships for Node: the stand-in of electron, and nothing for a module Node has', () => {
    expect(modules.fileOf('electron', 'server')).toBe(join(root, 'dist/ssr/electron.cjs'))
    expect(modules.fileOf('fs', 'server')).toBeUndefined()
    expect(modules.fileOf('node:http', 'server')).toBeUndefined()
  })

  it('knows a built-in the shim has no module for: one its table lists, any other node: name, and one this Node has', () => {
    expect(modules.isUnmapped('cluster')).toBe(true)
    expect(modules.isUnmapped('node:cluster')).toBe(true)
    expect(modules.isUnmapped('node:made-up')).toBe(true)
    expect(modules.isUnmapped('worker_threads')).toBe(true)
    expect(modules.isUnmapped('fs')).toBe(false)
    expect(modules.isUnmapped('node:sqlite')).toBe(false)
    expect(modules.isUnmapped('left-pad')).toBe(false)
  })

  it('reads the notices of the shim\'s files, and none from a file that is not the shim\'s', () => {
    expect(modules.noticesOf([join(root, 'dist/node/fs.js'), `${join(root, 'dist/chunks/chunk-SMALL.js')}?v=1`, join(root, '..', 'elsewhere.js')])).toEqual([SMALL_NOTICE])
    expect(modules.noticesOf([join(root, 'dist/node/fs.js')])).toEqual([])
  })

  it('says that a shim with no compiled modules has none', () => {
    const bare = smallShim()
    rmSync(join(bare, 'dist/aliases.json'))
    expect(() => shimModules(bare)).toThrow(words.adaptersShimNotBuilt(bare))
  })
})

const real = builtShim()
describe.skipIf(real === undefined)(`the real shim (${real === undefined ? 'none built: set ORIVON_SHIM_ROOT to a shim with dist/' : 'found'})`, () => {
  it('has a file for every name of its table, for the page', () => {
    const modules = shimModules(real as string)
    expect(modules.specifiers.length).toBeGreaterThan(80)
    expect(modules.specifiers.filter((name) => !existsSync(modules.fileOf(name, 'page') ?? ''))).toEqual([])
    expect(modules.fileOf('electron', 'server')).toBe(join(real as string, 'dist/ssr/electron.cjs'))
    expect(modules.fileOf('node:fs', 'server')).toBeUndefined()
    expect(modules.isUnmapped('node:cluster')).toBe(false)
    expect(modules.isUnmapped('node:no-such-module')).toBe(true)
  })
})
