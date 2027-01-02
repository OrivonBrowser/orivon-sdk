// What the Vite and webpack adapters do for a napi-rs package's WebAssembly half, asking the shim how (`adapters/shim-napi.ts`).
// The shim here is a small one whose answers name what they were asked, so the wiring is held apart from the shim's rules.
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { pluginFor as viteFor } from '../src/adapters/vite-plugin.ts'
import { pluginFor as webpackFor } from '../src/adapters/webpack-plugin.ts'
import { napiPackages, napiRuntime } from '../src/adapters/shim-napi.ts'
import { folderOf } from './adapter-support.ts'

const MAIN = `
export const napiRuntimeFile = (file) => /\\.js$/.test(file)
export const napiRuntimeSource = (code, file) => file.includes('emnapi') ? code + ' // page' : undefined
export const napiResolveFrom = (request, importer) => request === '@emnapi/runtime' && importer.includes('wasm32-wasi') ? '/beside' : undefined
export const napiHalfFor = (request) => request === 'machine' ? { name: 'machine-wasm32-wasi', from: '/pkg' } : undefined
`
const shim = (): string => folderOf({
  'package.json': JSON.stringify({ name: 'orivon-shim', type: 'module', exports: { '.': './index.js', './aliases': './aliases.json', './webpack': './webpack.js', './package.json': './package.json' } }),
  'index.js': MAIN,
  'aliases.json': JSON.stringify({ modules: {}, unmapped: [] }),
  'webpack.js': 'export default (source) => source\n'
})

describe('the Vite plugin', () => {
  const asked: string[] = []
  const context = { resolve: async (source: string, importer: string) => { asked.push(`${source} from ${importer}`); return { id: source } } }

  it('gives emnapi what the shim says a page\'s bundle of it needs, and leaves a server\'s', () => {
    const plugin = viteFor({ shim: shim() })
    expect(plugin.transform.call({}, 'x', '/p/node_modules/@emnapi/core/index.js')).toEqual({ code: 'x // page', map: null })
    expect(plugin.transform.call({}, 'x', '/p/node_modules/@emnapi/core/index.js', { ssr: true })).toBeNull()
    expect(plugin.transform.call({}, 'x', '/p/node_modules/other/index.js')).toBeNull()
  })

  it('resolves a half\'s emnapi beside its loader, and a package with no build for a page as its half', async () => {
    const plugin = viteFor({ shim: shim() })
    await plugin.resolveId.call(context, '@emnapi/runtime', '/p/node_modules/a-wasm32-wasi/browser.js')
    await plugin.resolveId.call(context, 'machine', '/p/src/main.js')
    expect(asked).toEqual([`@emnapi/runtime from ${join('/beside', 'package.json')}`, `machine-wasm32-wasi from ${join('/pkg', 'package.json')}`])
    expect(plugin.resolveId.call(context, 'other', '/p/src/main.js')).toBeNull()
  })

  it('keeps the napi-rs packages a project lists out of the dev server\'s pre-bundle', async () => {
    const root = folderOf({
      'package.json': JSON.stringify({ dependencies: { machine: '1', 'a-wasm32-wasi': '1', plain: '1' } }),
      'node_modules/machine/package.json': '{"name":"machine","napi":{}}',
      'node_modules/a-wasm32-wasi/package.json': '{"name":"a-wasm32-wasi"}',
      'node_modules/plain/package.json': '{"name":"plain"}'
    })
    expect(napiPackages(root)).toEqual(['machine', 'a-wasm32-wasi'])
    const patch = await viteFor({ shim: shim() }).config!({ root }, { command: 'serve' })
    expect(patch?.optimizeDeps.exclude).toEqual(expect.arrayContaining(['machine', 'a-wasm32-wasi']))
    expect(patch?.optimizeDeps.exclude).not.toContain('plain')
  })
})

describe('the webpack plugin', () => {
  interface Data { request: string, context?: string, contextInfo: { issuer: string }, dependencyType: string }

  it('passes emnapi\'s files through the shim\'s loader, and resolves a half as the Vite plugin does', () => {
    let resolve: ((data: Data) => undefined) | undefined
    let ready: (() => void) | undefined
    const compiler = {
      context: folderOf({}),
      options: { module: { rules: [] as unknown[] } },
      hooks: {
        normalModuleFactory: { tap: (_: string, run: (factory: unknown) => void) => { run({ hooks: { beforeResolve: { tap: (__: string, one: (data: Data) => undefined) => { resolve = one } } } }) } },
        afterEnvironment: { tap: (_: string, run: () => void) => { ready = run } },
        thisCompilation: { tap: () => undefined }
      }
    }
    webpackFor({ shim: shim() }).apply(compiler)
    ready!()
    expect(compiler.options.module.rules).toHaveLength(1)

    const runtime: Data = { request: '@emnapi/runtime', context: '/half', contextInfo: { issuer: '/p/node_modules/a-wasm32-wasi/browser.js' }, dependencyType: 'esm' }
    resolve!(runtime)
    expect(runtime.context).toBe('/beside')
    const machine: Data = { request: 'machine', context: '/p/src', contextInfo: { issuer: '/p/src/main.js' }, dependencyType: 'esm' }
    resolve!(machine)
    expect(machine).toMatchObject({ request: 'machine-wasm32-wasi', context: '/pkg' })
  })
})

describe('a shim that says nothing of emnapi', () => {
  it('leaves every file and request as it is', () => {
    const napi = napiRuntime(folderOf({ 'package.json': '{"name":"orivon-shim","type":"module","exports":{".":"./index.js"}}', 'index.js': 'export const other = 1\n' }))
    expect(napi.source('x', '/p/node_modules/@emnapi/core/index.js')).toBeUndefined()
    expect(napi.resolveFrom('@emnapi/runtime', '/p/node_modules/a-wasm32-wasi/b.js')).toBeUndefined()
    expect(napi.halfFor('machine', '/p')).toBeUndefined()
  })
})
