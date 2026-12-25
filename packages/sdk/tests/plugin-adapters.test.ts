// The plugins of a developer's own bundler, in a project that lists a plugin of the SDK: the imports it replaces lead to its
// module in a page's code and in packages, never for code on a server, never in the plugin's own package, and with `since`
// only from that major version on.
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { withOrivon } from '../src/adapters/next-config.ts'
import type { NextSettings } from '../src/adapters/next-config.ts'
import { orivon as viteOrivon } from '../src/adapters/vite-plugin.ts'
import { pluginFor as webpackPluginFor } from '../src/adapters/webpack-plugin.ts'
import type { ResolveData } from '../src/adapters/webpack-plugin.ts'
import { replacedFor } from '../src/adapters/replaced.ts'
import { folderOf, smallShim } from './adapter-support.ts'

const shim = smallShim()
const SERVER = { environment: { config: { consumer: 'server' } } }

const PLUGIN = `import { fileURLToPath } from 'node:url'
export default {
  api: 1,
  setup (app) {
    const own = new URL('./', import.meta.url)
    const file = (name) => fileURLToPath(new URL(name, own))
    return { imports: {
      'made-up': file('stand.js'),
      'wrapped': file('wrap.js'),
      'newer': { file: file('stand.js'), since: 2 }
    } }
  }
}
`

const installed = (name: string, version: string, more: Record<string, string> = {}): Record<string, string> => ({
  [`node_modules/${name}/package.json`]: JSON.stringify({ name, version, ...(name === 'an-orivon-plugin' ? { type: 'module', orivon: { plugin: './plugin/index.js' } } : {}) }),
  ...Object.fromEntries(Object.entries(more).map(([path, text]) => [`node_modules/${name}/${path}`, text]))
})

function project (): string {
  return folderOf({
    'package.json': JSON.stringify({ name: 'a-site', dependencies: { 'an-orivon-plugin': '1.0.0' } }),
    'src/main.js': '',
    ...installed('an-orivon-plugin', '1.0.0', {
      'plugin/index.js': PLUGIN,
      'plugin/stand.js': 'export default 1\n',
      'plugin/wrap.js': "import real from 'wrapped'\nexport default real\n",
      'plugin/other.js': ''
    }),
    ...installed('made-up', '1.0.0'),
    ...installed('wrapped', '1.0.0'),
    ...installed('newer', '1.0.0'),
    ...installed('dep', '1.0.0', { 'index.js': '' }),
    'node_modules/dep/node_modules/newer/package.json': JSON.stringify({ name: 'newer', version: '2.1.0' })
  })
}

const at = (dir: string, path: string): string => join(dir, path)
const stand = (dir: string): string => at(dir, 'node_modules/an-orivon-plugin/plugin/stand.js')
const wrap = (dir: string): string => at(dir, 'node_modules/an-orivon-plugin/plugin/wrap.js')

describe('what a project\'s plugins replace', () => {
  it('leads an import to the plugin\'s module from the app and from a package, and not from the plugin\'s own package', async () => {
    const dir = project()
    const replaced = await replacedFor(dir, 'build')
    expect(replaced.fileOf('made-up', at(dir, 'src/main.js'))).toBe(stand(dir))
    expect(replaced.fileOf('made-up', at(dir, 'node_modules/dep/index.js'))).toBe(stand(dir))
    expect(replaced.fileOf('wrapped', at(dir, 'src/main.js'))).toBe(wrap(dir))
    expect(replaced.fileOf('wrapped', wrap(dir))).toBeUndefined()
    expect(replaced.fileOf('wrapped', at(dir, 'node_modules/an-orivon-plugin/plugin/other.js'))).toBeUndefined()
    expect(replaced.fileOf('other-name', at(dir, 'src/main.js'))).toBeUndefined()
  })

  it('holds a row with since only where the version the importing file finds is that major or later', async () => {
    const dir = project()
    const replaced = await replacedFor(dir, 'build')
    expect(replaced.fileOf('newer', at(dir, 'src/main.js'))).toBeUndefined()
    expect(replaced.fileOf('newer', at(dir, 'node_modules/dep/index.js'))).toBe(stand(dir))
  })

  it('is nothing for a project that lists no plugin', async () => {
    const dir = folderOf({ 'package.json': '{ "name": "a-site" }' })
    expect((await replacedFor(dir, 'build')).names).toEqual([])
  })

  it('reaches a Vite build of the developer\'s own, in the page and in workers, and not the server', async () => {
    const dir = project()
    const plugin = viteOrivon({ shim })
    const patch = await plugin.config?.({ root: dir, plugins: [plugin] }, { command: 'build' })
    expect(patch?.optimizeDeps.exclude).toContain('made-up')
    expect(plugin.resolveId.call(undefined, 'made-up', at(dir, 'src/main.js'), {})).toBe(stand(dir))
    expect(plugin.resolveId.call(SERVER, 'made-up', at(dir, 'src/main.js'), {})).toBeNull()
    const worker = patch?.worker.plugins()[0] as ReturnType<typeof viteOrivon>
    expect(worker.resolveId.call(undefined, 'made-up', at(dir, 'src/main.js'), {})).toBe(stand(dir))
  })

  it('reaches a webpack build for a page', async () => {
    const dir = project()
    const promised: Array<(data: ResolveData) => Promise<undefined>> = []
    webpackPluginFor({ shim }).apply({
      context: dir,
      options: {},
      platform: { node: false },
      hooks: {
        normalModuleFactory: { tap: (_name: string, run: (factory: unknown) => void) => { run({ hooks: { beforeResolve: { tap: () => undefined, tapPromise: (_n: string, one: (data: ResolveData) => Promise<undefined>) => { promised.push(one) } } } }) } },
        thisCompilation: { tap: () => undefined }
      }
    })
    const asked = async (request: string, issuer: string): Promise<string> => {
      const data: ResolveData = { request, contextInfo: { issuer }, dependencyType: 'esm' }
      await (promised[0] as (data: ResolveData) => Promise<undefined>)(data)
      return data.request
    }
    expect(await asked('made-up', at(dir, 'src/main.js'))).toBe(stand(dir))
    expect(await asked('wrapped', wrap(dir))).toBe('wrapped')
    expect(await asked('node:fs', at(dir, 'src/main.js'))).toBe(join(shim, 'dist/node/fs.js'))
  })

  it('gives Turbopack an alias for a module that does not load the package it stands for, and says the one that does', async () => {
    const dir = project()
    const said: string[] = []
    const warned = console.warn
    console.warn = (line: string) => { said.push(line) }
    try {
      const made = withOrivon({}, { shim, project: dir }) as unknown as (phase: string) => Promise<NextSettings>
      const settings = await made('phase-production-build')
      const alias = (settings.turbopack as { resolveAlias: Record<string, unknown> }).resolveAlias
      expect(alias['made-up']).toEqual({ browser: './node_modules/an-orivon-plugin/plugin/stand.js' })
      expect(alias['wrapped']).toBeUndefined()
      expect(said.join('\n')).toContain("an-orivon-plugin replaces 'wrapped' with a module that loads 'wrapped' itself")
    } finally {
      console.warn = warned
    }
  })
})
