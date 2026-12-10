import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Finding } from '../src/findings.ts'
import { orivon, pluginFor } from '../src/adapters/vite-plugin.ts'
import * as words from '../src/words.ts'
import { SMALL_NOTICE, folderOf, smallShim } from './adapter-support.ts'

const shim = smallShim()
const SERVER = { environment: { config: { consumer: 'server' } } }
const CLIENT = { environment: { config: { consumer: 'client' } } }

describe('the plugin a Vite project builds with', () => {
  it('is one plugin named orivon that runs before the others', () => {
    const plugin = orivon({ shim })
    expect(plugin.name).toBe('orivon')
    expect(plugin.enforce).toBe('pre')
  })

  it('sends a Node built-in, bare or with node:, and electron to the shim\'s compiled file', () => {
    const plugin = orivon({ shim })
    expect(plugin.resolveId.call(CLIENT, 'node:fs', '/site/src/main.ts', {})).toBe(join(shim, 'dist/node/fs.js'))
    expect(plugin.resolveId.call(undefined, 'fs/promises', '/site/src/main.ts')).toBe(join(shim, 'dist/node/fs/promises.js'))
    expect(plugin.resolveId.call(undefined, 'electron', '/site/src/main.ts', {})).toBe(join(shim, 'dist/electron/index.js'))
    expect(plugin.resolveId.call(undefined, './local.ts', '/site/src/main.ts', {})).toBeNull()
    expect(plugin.resolveId.call(undefined, 'left-pad', '/site/src/main.ts', {})).toBeNull()
  })

  it('leaves a built-in to Node in code that runs on a server, and gives it the stand-in of electron', () => {
    const plugin = orivon({ shim })
    expect(plugin.resolveId.call(undefined, 'node:fs', '/site/src/entry-server.ts', { ssr: true })).toBeNull()
    expect(plugin.resolveId.call(SERVER, 'node:fs', '/site/src/entry-server.ts', {})).toBeNull()
    expect(plugin.resolveId.call(undefined, 'electron', '/site/src/entry-server.ts', { ssr: true })).toBe(join(shim, 'dist/ssr/electron.cjs'))
    expect(plugin.resolveId.call(SERVER, 'node:cluster', '/site/src/entry-server.ts', {})).toBeNull()
  })

  it('stops on a built-in the shim has no module for in the project\'s own code, by name, and reports it as a finding of that file', () => {
    const found: Finding[] = []
    const plugin = pluginFor({ shim, report: (finding) => { found.push(finding) } })
    plugin.configResolved?.({ root: '/site' })
    expect(() => plugin.resolveId.call(undefined, 'node:cluster', '/site/src/App.tsx', {})).toThrow(words.adaptersUnmapped('node:cluster'))
    expect(found).toEqual([{ level: 'problem', file: 'src/App.tsx', what: words.adaptersUnmapped('node:cluster') }])
    expect(words.adaptersUnmapped('node:cluster')).toBe("'node:cluster' is a Node builtin the Orivon shim has no module for")
  })

  it('names the line of the project\'s file that loads such a built-in', () => {
    const found: Finding[] = []
    const site = folderOf({ 'src/main.js': "import fs from 'node:fs'\nconst later = () => import(\n  'node:cluster'\n)\n" })
    const plugin = pluginFor({ shim, report: (finding) => { found.push(finding) } })
    plugin.configResolved?.({ root: site })
    expect(() => plugin.resolveId.call(undefined, 'node:cluster', join(site, 'src/main.js'), {})).toThrow(words.adaptersUnmapped('node:cluster'))
    expect(found).toEqual([{ level: 'problem', file: 'src/main.js:3', what: words.adaptersUnmapped('node:cluster') }])
  })

  it('leaves such a built-in alone in a package, and a bare name the project has a package for', () => {
    const plugin = orivon({ shim })
    const site = folderOf({ 'src/main.js': '', 'node_modules/punycode/package.json': '{ "name": "punycode" }' })
    expect(plugin.resolveId.call(undefined, 'cluster', join(site, 'node_modules/pkg/index.js'), {})).toBeNull()
    expect(plugin.resolveId.call(undefined, 'punycode', join(site, 'src/main.js'), {})).toBeNull()
    expect(() => plugin.resolveId.call(undefined, 'cluster', join(site, 'src/main.js'), {})).toThrow(words.adaptersUnmapped('cluster'))
  })
})

describe('what the plugin sets in the project\'s configuration', () => {
  it('keeps the shim\'s names out of the dependency optimizer, and gives each worker a plugin of its own', async () => {
    const plugin = orivon({ shim })
    const mine = { name: 'mine' }
    const patch = await plugin.config?.({ plugins: [[plugin]], worker: { plugins: () => [mine] } })
    expect(patch?.optimizeDeps.exclude).toEqual(expect.arrayContaining(['fs', 'node:fs', 'node:fs/promises', 'electron']))
    const first = patch?.worker.plugins() ?? []
    const second = patch?.worker.plugins() ?? []
    expect(first.map((one) => (one as { name: string }).name)).toEqual(['mine', 'orivon'])
    expect(first[1]).not.toBe(plugin)
    expect(first[1]).not.toBe(second[1])
  })

  it('does nothing when the configuration already has a plugin named orivon before it', async () => {
    const own = orivon({ shim })
    const added = orivon({ shim })
    const config = { plugins: [Promise.resolve([own, false]), { name: 'other' }, added] }
    expect(await own.config?.(config)).toBeDefined()
    expect(await added.config?.(config)).toBeUndefined()
    expect(added.resolveId.call(undefined, 'node:fs', '/site/src/main.ts', {})).toBeNull()
    expect(own.resolveId.call(undefined, 'node:fs', '/site/src/main.ts', {})).toBe(join(shim, 'dist/node/fs.js'))
    const bundle = { 'a.js': { type: 'chunk', code: 'x()\n', moduleIds: [join(shim, 'dist/chunks/chunk-SMALL.js')] } }
    added.generateBundle.call(undefined, {}, bundle)
    expect(bundle['a.js'].code).toBe('x()\n')
  })
})

describe('the shim\'s notice in what Vite writes', () => {
  const chunkFile = join(shim, 'dist/chunks/chunk-SMALL.js')

  it('is put back at the end of a file that holds the shim\'s code and lost the notice, before the line that names its map', () => {
    const plugin = orivon({ shim })
    const bundle = {
      'assets/a.js': { type: 'chunk', code: 'const a=1;', moduleIds: ['/site/src/main.js', chunkFile] },
      'assets/b.js': { type: 'chunk', code: 'const b=1;\n//# sourceMappingURL=b.js.map\n', modules: { [`${chunkFile}?v=2`]: {} } },
      'assets/c.js': { type: 'chunk', code: `${SMALL_NOTICE}\nconst c=1;\n`, moduleIds: [chunkFile] },
      'assets/d.js': { type: 'chunk', code: 'const d=1;\n', moduleIds: ['/site/src/other.js'] },
      'assets/e.css': { type: 'asset', source: 'body{}' }
    }
    plugin.generateBundle.call(undefined, {}, bundle)
    expect(bundle['assets/a.js'].code).toBe(`const a=1;\n${SMALL_NOTICE}\n`)
    expect(bundle['assets/b.js'].code).toBe(`const b=1;\n${SMALL_NOTICE}\n//# sourceMappingURL=b.js.map\n`)
    expect(bundle['assets/c.js'].code).toBe(`${SMALL_NOTICE}\nconst c=1;\n`)
    expect(bundle['assets/d.js'].code).toBe('const d=1;\n')
  })
})
