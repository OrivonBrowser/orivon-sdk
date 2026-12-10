import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { orivon } from '../src/adapters/webpack.ts'
import { aliasedNames, pluginFor, requestFor, twinsOf } from '../src/adapters/webpack-plugin.ts'
import type { Kind } from '../src/adapters/webpack-plugin.ts'
import { shimModules } from '../src/adapters/shim-modules.ts'
import type { Side } from '../src/adapters/shim-modules.ts'
import * as words from '../src/words.ts'
import { folderOf, smallShim } from './adapter-support.ts'

const shim = smallShim()
const modules = shimModules(shim)
const twins = twinsOf(modules)
const NONE: ReadonlySet<string> = new Set()

const ask = (request: string, issuer: string, kind: Kind = 'import', side: Side = 'page', aliased = NONE): string | Error | undefined =>
  requestFor(modules, twins, { request, issuer, kind, side }, aliased)

describe('the plugin a webpack project builds with', () => {
  it('is one plugin named orivon, made by orivon() from orivon-sdk/webpack', () => {
    const plugin = orivon({ shim })
    expect(plugin.name).toBe('orivon')
    expect(typeof plugin.apply).toBe('function')
  })

  it('stops at once on a shim that ships no compiled modules, with the sentence that says so', () => {
    const bare = folderOf({ 'package.json': JSON.stringify({ name: '@orivon/shim', version: '0.1.4' }) })
    expect(() => pluginFor({ shim: bare })).toThrow(words.adaptersShimNotBuilt(bare))
  })
})

describe('where a page build sends a module', () => {
  it('sends a Node built-in, bare or with node:, and electron to the shim\'s compiled file', () => {
    expect(ask('node:fs', '/site/src/main.js')).toBe(join(shim, 'dist/node/fs.js'))
    expect(ask('fs/promises', '/site/src/main.js')).toBe(join(shim, 'dist/node/fs/promises.js'))
    expect(ask('electron', '/site/src/main.js')).toBe(join(shim, 'dist/electron/index.js'))
    expect(ask('@electron/remote', '/site/src/main.js')).toBe(join(shim, 'dist/electron/index.js'))
    expect(ask('./local.js', '/site/src/main.js')).toBeUndefined()
    expect(ask('left-pad', '/site/src/main.js')).toBeUndefined()
  })

  it('gives a require() the CommonJS twin, so a package gets the module object, and electron its one file', () => {
    expect(ask('events', '/site/node_modules/pkg/index.js', 'require')).toBe(join(shim, 'dist/cjs/events.cjs'))
    expect(ask('node:path', '/site/src/main.js', 'require')).toBe(join(shim, 'dist/cjs/path.cjs'))
    expect(ask('node:sqlite', '/site/src/main.js', 'require')).toBe(join(shim, 'dist/cjs/sqlite.cjs'))
    expect(ask('electron', '/site/src/main.js', 'require')).toBe(join(shim, 'dist/electron/index.js'))
  })

  it('stops on a built-in the shim has no module for, by name, in the project\'s own code and in a package', () => {
    expect(ask('node:cluster', '/site/src/main.js')).toEqual(new Error(words.adaptersUnmapped('node:cluster')))
    expect(ask('cluster', '/site/node_modules/pkg/index.js', 'require')).toEqual(new Error(words.adaptersUnmapped('cluster')))
    expect(ask('node:test', '/site/src/main.js')).toEqual(new Error(words.adaptersUnmapped('node:test')))
  })

  it('leaves a bare name the project has a package for, a name the project aliases itself, and an entry point to webpack', () => {
    const site = folderOf({ 'src/main.js': '', 'node_modules/punycode/package.json': '{ "name": "punycode" }' })
    expect(ask('punycode', join(site, 'src/main.js'))).toBeUndefined()
    expect(ask('node:punycode', join(site, 'src/main.js'))).toEqual(new Error(words.adaptersUnmapped('node:punycode')))
    expect(ask('fs', '/site/src/main.js', 'import', 'page', new Set(['fs']))).toBeUndefined()
    expect(ask('cluster', '/site/src/main.js', 'import', 'page', new Set(['cluster']))).toBeUndefined()
    expect(ask('node:cluster', '')).toBeUndefined()
  })
})

describe('where a build for Node sends a module', () => {
  it('leaves every built-in to Node and sends electron to the shim\'s stand-in', () => {
    expect(ask('node:fs', '/site/src/server.js', 'import', 'server')).toBeUndefined()
    expect(ask('fs', '/site/src/server.js', 'require', 'server')).toBeUndefined()
    expect(ask('node:cluster', '/site/src/server.js', 'import', 'server')).toBeUndefined()
    expect(ask('electron', '/site/src/server.js', 'import', 'server')).toBe(join(shim, 'dist/ssr/electron.cjs'))
    expect(ask('electron', '/site/src/server.js', 'require', 'server')).toBe(join(shim, 'dist/ssr/electron.cjs'))
  })
})

describe('the names a project aliases itself', () => {
  it('are the keys of resolve.alias, or the names of its list, without the $ that makes one exact', () => {
    expect(aliasedNames({ fs$: './my-fs.js', events: 'eventemitter3' })).toEqual(new Set(['fs', 'events']))
    expect(aliasedNames([{ name: 'path', alias: 'path-browserify' }, { name: 'os$', alias: false }])).toEqual(new Set(['path', 'os']))
    expect(aliasedNames(undefined)).toEqual(new Set())
  })
})
