// `withOrivon` over a small shim folder: what it adds to a Next configuration and what it leaves, the files it writes into the
// project for the two bundlers to load, and what its webpack plugin answers each request with.
import { cpSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { APPLIED_VARIABLE, NEXT_STAND_INS, withOrivon } from '../src/adapters/next-config.ts'
import type { NextSettings, WebpackContext, WebpackSettings } from '../src/adapters/next-config.ts'
import { LINKS_FOLDER } from '../src/adapters/next-links.ts'
import * as words from '../src/words.ts'
import { SMALL_NOTICE, folderOf, smallShim } from './adapter-support.ts'

const shim = smallShim()
const projectDir = (files: Readonly<Record<string, string>> = {}): string => folderOf({ 'package.json': '{ "name": "acme-shop" }', ...files })
const links = (project: string, ...parts: string[]): string => join(project, LINKS_FOLDER, ...parts)

interface ResolveData { request: string, dependencyType: string, contextInfo: { issuer: string }, dependencies?: { type?: string }[] }
type Resolve = (data: ResolveData) => string

/** What the plugin `withOrivon` adds to a webpack configuration does to a request, run through the hooks webpack calls. */
function resolverOf (settings: NextSettings, context: WebpackContext, base: WebpackSettings = {}): { made: WebpackSettings, resolve: Resolve } {
  const made = (settings.webpack as (config: WebpackSettings, context: WebpackContext) => WebpackSettings)(base, context)
  const taps: ((data: ResolveData) => void)[] = []
  const factory = { hooks: { beforeResolve: { tap: (_name: string, run: (data: ResolveData) => void) => { taps.push(run) } } } }
  const compiler = { hooks: { normalModuleFactory: { tap: (_name: string, run: (given: typeof factory) => void) => { run(factory) } } } }
  for (const plugin of made.plugins ?? []) (plugin as { apply?: (given: typeof compiler) => void }).apply?.(compiler)
  return {
    made,
    resolve (data) {
      for (const tap of taps) tap(data)
      return data.request
    }
  }
}

const aliasOf = (settings: NextSettings): Record<string, unknown> => (settings.turbopack as { resolveAlias: Record<string, unknown> }).resolveAlias

const asked = (request: string, dependencyType: string, issuer: string, type?: string): ResolveData => ({ request, dependencyType, contextInfo: { issuer }, dependencies: [type === undefined ? {} : { type }] })

describe('withOrivon', () => {
  it('leaves every setting the developer wrote and adds what the two bundlers read', () => {
    const project = projectDir()
    const generateBuildId = (): string => 'commit'
    const written = { output: 'export', images: { unoptimized: true }, generateBuildId, trailingSlash: true }
    const settings = withOrivon(written, { shim, project })
    expect(settings).toMatchObject({ output: 'export', images: { unoptimized: true }, trailingSlash: true })
    expect(settings.generateBuildId).toBe(generateBuildId)
    expect(Object.keys(settings).sort()).toEqual(['generateBuildId', 'images', 'output', 'trailingSlash', 'turbopack', 'webpack'])
    expect(written).toEqual({ output: 'export', images: { unoptimized: true }, generateBuildId, trailingSlash: true })
  })

  it('serves next/image\'s files as they are in a static export whose images name no loader, and leaves any other configuration\'s images as written', () => {
    const project = projectDir()
    const imagesOf = (written: NextSettings): unknown => withOrivon(written, { shim, project })['images']
    expect(imagesOf({ output: 'export' })).toEqual({ unoptimized: true })
    expect(imagesOf({ output: 'export', images: { remotePatterns: [] } })).toEqual({ remotePatterns: [], unoptimized: true })
    for (const images of [{ unoptimized: false }, { loader: 'custom', loaderFile: './image-loader.ts' }, { loaderFile: './image-loader.ts' }]) {
      expect(imagesOf({ output: 'export', images }), JSON.stringify(images)).toEqual(images)
    }
    expect(imagesOf({})).toBeUndefined()
    expect(imagesOf({ output: 'standalone', images: { formats: ['image/avif'] } })).toEqual({ formats: ['image/avif'] })
  })

  it('writes into the project one file for each module of the shim, which loads the shim\'s notice and then the module as require() gives it', () => {
    const project = projectDir()
    withOrivon({}, { shim, project })
    expect(readFileSync(links(project, 'node/fs.cjs'), 'utf8')).toContain("require('../notice.cjs')\nmodule.exports = require('../shim/dist/cjs/fs.cjs')\n")
    expect(readFileSync(links(project, 'node/fs/promises.cjs'), 'utf8')).toContain("require('../../notice.cjs')\nmodule.exports = require('../../shim/dist/cjs/fs/promises.cjs')\n")
    expect(readFileSync(links(project, 'electron.cjs'), 'utf8')).toContain("require('./notice.cjs')\nmodule.exports = require('./shim/dist/electron/index.js')\n")
    expect(readFileSync(links(project, 'notice.cjs'), 'utf8')).toContain(`module.exports = ${JSON.stringify([SMALL_NOTICE])}\n`)
    expect(readdirSync(links(project, 'node')).sort()).toEqual(['events.cjs', 'fs', 'fs.cjs', 'http.cjs', 'path.cjs', 'sqlite.cjs'])
  })

  it('copies a shim that is outside the project into it, since Turbopack reads no file outside, and reads one inside where it is', () => {
    const outside = projectDir()
    withOrivon({}, { shim, project: outside })
    expect(readFileSync(links(outside, 'shim/dist/node/fs.js'), 'utf8')).toBe(readFileSync(join(shim, 'dist/node/fs.js'), 'utf8'))
    expect(existsSync(links(outside, 'shim/package.json'))).toBe(true)

    const inside = projectDir()
    const installed = join(inside, 'node_modules/@orivon/shim')
    cpSync(shim, installed, { recursive: true })
    withOrivon({}, { shim: installed, project: inside })
    expect(existsSync(links(inside, 'shim'))).toBe(false)
    expect(readFileSync(links(inside, 'node/fs.cjs'), 'utf8')).toContain("module.exports = require('../../../node_modules/@orivon/shim/dist/cjs/fs.cjs')\n")
    const alias = aliasOf(withOrivon({}, { shim: installed, project: inside }))
    expect(alias['electron']).toEqual({ browser: './.orivon/next/electron.cjs', default: './node_modules/@orivon/shim/dist/ssr/electron.cjs' })
  })

  it('writes the files again when the shim is another one', () => {
    const project = projectDir()
    withOrivon({}, { shim, project })
    const other = smallShim()
    writeFileSync(join(other, 'dist/node/fs.js'), 'export default { name: "another" }\n')
    withOrivon({}, { shim: other, project })
    expect(readFileSync(links(project, 'shim/dist/node/fs.js'), 'utf8')).toContain('another')
  })

  it('gives Turbopack an alias for every name, to the project\'s file for a page and to the shim\'s stand-in of electron on a server', () => {
    const project = projectDir()
    const alias = aliasOf(withOrivon({}, { shim, project }))
    expect(alias['fs']).toEqual({ browser: './.orivon/next/node/fs.cjs' })
    expect(alias['node:fs']).toEqual({ browser: './.orivon/next/node/fs.cjs' })
    expect(alias['node:fs/promises']).toEqual({ browser: './.orivon/next/node/fs/promises.cjs' })
    expect(alias['node:sqlite']).toEqual({ browser: './.orivon/next/node/sqlite.cjs' })
    expect(alias['electron']).toEqual({ browser: './.orivon/next/electron.cjs', default: './.orivon/next/shim/dist/ssr/electron.cjs' })
    expect(alias['@electron/remote']).toEqual(alias['electron'])
    expect(alias['cluster']).toBeUndefined()
  })

  it('gives Turbopack the same file for the module Next puts in place of a node: name before it reads an alias, and leaves process to Next', () => {
    const project = projectDir()
    const alias = aliasOf(withOrivon({}, { shim, project }))
    expect(NEXT_STAND_INS['http']).toBe('next/dist/compiled/stream-http')
    expect(alias['next/dist/compiled/stream-http']).toEqual({ browser: './.orivon/next/node/http.cjs' })
    expect(alias['next/dist/compiled/events']).toEqual({ browser: './.orivon/next/node/events.cjs' })
    expect(alias['next/dist/compiled/path-browserify']).toEqual({ browser: './.orivon/next/node/path.cjs' })
    // The small shim has no module for these, so Next's own stays.
    expect(alias['next/dist/compiled/crypto-browserify']).toBeUndefined()
    expect(Object.keys(NEXT_STAND_INS)).not.toContain('process')
    expect(Object.keys(alias).filter((name) => name.includes('process'))).toEqual([])
  })

  it('keeps the developer\'s own Turbopack settings, and an alias of theirs for a name stays theirs', () => {
    const project = projectDir()
    const settings = withOrivon({ turbopack: { rules: { '*.svg': { loaders: ['@svgr/webpack'], as: '*.js' } }, resolveAlias: { fs: './my-fs.js', '@': './src' } } }, { shim, project })
    const turbopack = settings.turbopack as { rules: unknown, resolveAlias: Record<string, unknown> }
    expect(turbopack.rules).toEqual({ '*.svg': { loaders: ['@svgr/webpack'], as: '*.js' } })
    expect(turbopack.resolveAlias['fs']).toBe('./my-fs.js')
    expect(turbopack.resolveAlias['@']).toBe('./src')
    expect(turbopack.resolveAlias['node:fs']).toEqual({ browser: './.orivon/next/node/fs.cjs' })
  })

  it('runs the developer\'s own webpack function first and adds one plugin to what it gives back', () => {
    const project = projectDir()
    const seen: unknown[] = []
    const mine = { name: 'mine' }
    const settings = withOrivon({ webpack: (config: WebpackSettings, context: WebpackContext) => { seen.push(context.isServer); return { ...config, plugins: [...(config.plugins ?? []), mine], devtool: 'source-map' } } }, { shim, project })
    const { made } = resolverOf(settings, { isServer: false }, { plugins: [{ name: 'next' }] })
    expect(seen).toEqual([false])
    expect(made['devtool']).toBe('source-map')
    expect(made.plugins?.slice(0, 2)).toEqual([{ name: 'next' }, mine])
    expect(made.plugins).toHaveLength(3)
    expect((made.plugins?.[2] as { name: string }).name).toBe('orivon')
  })

  it('sends, in a build for a page, every import and every require of a name to the project\'s file for it', () => {
    const project = projectDir()
    const { resolve } = resolverOf(withOrivon({}, { shim, project }), { isServer: false })
    const page = join(project, 'app/page.tsx')
    expect(resolve(asked('node:fs', 'esm', page))).toBe(links(project, 'node/fs.cjs'))
    expect(resolve(asked('fs/promises', 'esm', page))).toBe(links(project, 'node/fs/promises.cjs'))
    expect(resolve(asked('events', 'commonjs', join(project, 'node_modules/cjs-dep/index.js')))).toBe(links(project, 'node/events.cjs'))
    expect(resolve(asked('electron', 'esm', page))).toBe(links(project, 'electron.cjs'))
    expect(resolve(asked('./local', 'esm', page))).toBe('./local')
    expect(resolve(asked('left-pad', 'commonjs', page))).toBe('left-pad')
  })

  it('leaves the process Next provides where code names the global, and sends the Buffer it provides to the shim\'s', () => {
    const project = projectDir({ 'node_modules/@orivon/keep': '' })
    const big = smallShim()
    const table = JSON.parse(readFileSync(join(big, 'dist/aliases.json'), 'utf8')) as { modules: Record<string, string> }
    for (const name of ['process', 'buffer']) {
      table.modules[name] = `@orivon/shim/node/${name}`
      table.modules[`node:${name}`] = `@orivon/shim/node/${name}`
      writeFileSync(join(big, `dist/node/${name}.js`), 'export default {}\n')
      writeFileSync(join(big, `dist/cjs/${name}.cjs`), 'module.exports = {}\n')
    }
    writeFileSync(join(big, 'dist/aliases.json'), JSON.stringify(table))
    const { resolve } = resolverOf(withOrivon({}, { shim: big, project }), { isServer: false })
    const file = join(project, 'node_modules/react/index.js')
    expect(resolve(asked('process', 'esm', file, 'provided'))).toBe('process')
    expect(resolve(asked('process', 'commonjs', file, 'cjs require'))).toBe(links(project, 'node/process.cjs'))
    expect(resolve(asked('node:process', 'esm', file, 'harmony side effect evaluation'))).toBe(links(project, 'node/process.cjs'))
    expect(resolve(asked('buffer', 'esm', file, 'provided'))).toBe(links(project, 'node/buffer.cjs'))
  })

  it('leaves a name the developer\'s own webpack function aliases, and not one Next aliases itself', () => {
    const project = projectDir()
    const mine = (config: WebpackSettings): WebpackSettings => {
      (config.resolve?.alias as Record<string, string>)['fs$'] = '/site/my-fs.js'
      return config
    }
    const { resolve } = resolverOf(withOrivon({ webpack: mine }, { shim, project }), { isServer: false }, { resolve: { alias: { path: '/site/node_modules/next/dist/compiled/path-browserify', next: '/site/node_modules/next' } } })
    const page = join(project, 'app/page.tsx')
    expect(resolve(asked('fs', 'esm', page))).toBe('fs')
    expect(resolve(asked('fs/promises', 'esm', page))).toBe(links(project, 'node/fs/promises.cjs'))
    expect(resolve(asked('path', 'esm', page))).toBe(links(project, 'node/path.cjs'))
  })

  it('leaves, in a build for a server, every built-in to Node and gives electron the shim\'s stand-in', () => {
    const project = projectDir()
    const { resolve } = resolverOf(withOrivon({}, { shim, project }), { isServer: true, nextRuntime: 'nodejs' })
    const page = join(project, 'app/page.tsx')
    expect(resolve(asked('node:fs', 'esm', page))).toBe('node:fs')
    expect(resolve(asked('events', 'commonjs', page))).toBe('events')
    expect(resolve(asked('electron', 'esm', page))).toBe(links(project, 'shim/dist/ssr/electron.cjs'))
    expect(resolve(asked('node:cluster', 'esm', page))).toBe('node:cluster')
  })

  it('stops a page\'s build on a built-in the shim has no module for in the project\'s own code, by name', () => {
    const project = projectDir({ 'node_modules/punycode/package.json': '{ "name": "punycode" }' })
    const { resolve } = resolverOf(withOrivon({}, { shim, project }), { isServer: false })
    const page = join(project, 'app/page.tsx')
    expect(() => resolve(asked('node:cluster', 'esm', page))).toThrow(words.adaptersUnmapped('node:cluster'))
    expect(() => resolve(asked('cluster', 'esm', page))).toThrow(words.adaptersUnmapped('cluster'))
    expect(resolve(asked('cluster', 'commonjs', join(project, 'node_modules/some-dep/index.js')))).toBe('cluster')
    expect(resolve(asked('punycode', 'esm', page))).toBe('punycode')
  })

  it('writes each route as a folder with its index.html in a static export whose configuration sets no trailingSlash, and leaves the one it sets', async () => {
    const project = projectDir()
    const slashOf = (written: NextSettings): unknown => withOrivon(written, { shim, project })['trailingSlash']
    expect(slashOf({ output: 'export' })).toBe(true)
    expect(slashOf({ output: 'export', images: { unoptimized: true } })).toBe(true)
    expect(slashOf({ output: 'export', trailingSlash: false })).toBe(false)
    expect(slashOf({ output: 'export', trailingSlash: true })).toBe(true)
    expect(slashOf({})).toBeUndefined()
    expect(slashOf({ output: 'standalone' })).toBeUndefined()
    const written = { output: 'export' }
    withOrivon(written, { shim, project })
    expect(written, 'the configuration it was handed').toEqual({ output: 'export' })
    expect(withOrivon(() => ({ output: 'export' }), { shim, project })()).toMatchObject({ trailingSlash: true })
    expect(await withOrivon(async () => await Promise.resolve({ output: 'export', trailingSlash: false }), { shim, project })()).toMatchObject({ trailingSlash: false })
  })

  it('wraps a configuration written as a function, whatever it answers with', async () => {
    const project = projectDir()
    const sync = withOrivon((phase: string) => ({ output: 'export', env: { phase } }), { shim, project })
    expect(sync('phase-production-build')).toMatchObject({ output: 'export', env: { phase: 'phase-production-build' }, webpack: expect.any(Function) })
    const later = withOrivon(async () => await Promise.resolve({ output: 'export' }), { shim, project })
    expect(await later()).toMatchObject({ output: 'export', turbopack: { resolveAlias: expect.any(Object) } })
  })

  it('says it ran and where the configuration writes its export, in the file the environment names', () => {
    const project = projectDir()
    const said = join(project, 'applied')
    const before = process.env[APPLIED_VARIABLE]
    process.env[APPLIED_VARIABLE] = said
    try {
      withOrivon({}, { shim, project })
      expect(JSON.parse(readFileSync(said, 'utf8'))).toEqual({})
      withOrivon({ output: 'export', distDir: 'site', trailingSlash: true }, { shim, project })
      expect(JSON.parse(readFileSync(said, 'utf8'))).toEqual({ output: 'export', distDir: 'site' })
      withOrivon({ output: 'export', trailingSlash: false }, { shim, project })
      expect(JSON.parse(readFileSync(said, 'utf8'))).toEqual({ output: 'export', trailingSlash: false })
      const later = withOrivon(() => ({ output: 'export' }), { shim, project })
      expect(JSON.parse(readFileSync(said, 'utf8'))).toEqual({})
      later()
      expect(JSON.parse(readFileSync(said, 'utf8'))).toEqual({ output: 'export' })
    } finally {
      if (before === undefined) delete process.env[APPLIED_VARIABLE]
      else process.env[APPLIED_VARIABLE] = before
    }
  })

  it('throws the sentence that says so for a shim with no compiled modules', () => {
    const bare = folderOf({ 'package.json': '{ "name": "@orivon/shim", "exports": {} }' })
    expect(() => withOrivon({}, { shim: bare, project: projectDir() })).toThrow(words.adaptersShimNotBuilt(bare))
  })
})
