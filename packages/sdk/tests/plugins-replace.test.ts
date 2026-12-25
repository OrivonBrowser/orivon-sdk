// An import a plugin replaces, in the SDK's own bundle: the module takes the package's place, the plugin's own module still
// loads the package it wraps, one written into the scratch folder by `build` is there, and a shim that cannot replace says so.
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { ownBundler } from '../src/bundle/own-bundler.ts'
import { problem } from '../src/findings.ts'
import { buildPlugins } from '../src/plugins/build.ts'
import { loadPlugins } from '../src/plugins/find.ts'
import * as words from '../src/words.ts'
import { EXAMPLE, installExample, packageWith } from './plugins-support.ts'
import { SHIM, SHIM_WITH_OPTIONS, folder, pageInput, projectOf, read, shimFolder } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 120_000 })

const app = () => {
  const project = projectOf({
    'package.json': packageWith({ dependencies: [EXAMPLE, 'greeter'] }),
    'main.js': "globalThis.said = [require('greeter')(), require('stamp').stamp]\n",
    'node_modules/greeter/package.json': '{"name":"greeter","version":"1.0.0"}',
    'node_modules/greeter/index.js': "module.exports = () => 'hello'\n"
  })
  installExample(project.dir)
  return project
}

async function bundled (shim: string) {
  const project = app()
  const loaded = await loadPlugins(project, { mode: 'build', env: {} })
  await buildPlugins(project, loaded)
  const out = folder()
  const bundler = await ownBundler(project, shim, loaded)
  try {
    return { out, result: await bundler.bundle(pageInput({ main: join(project.dir, 'main.js') }, out, 'iife')) }
  } finally {
    await bundler.close()
  }
}

describe('an import a plugin replaces', () => {
  it('is answered by the plugin module, which still loads the package it wraps', async () => {
    const { out, result } = await bundled(SHIM)
    expect(result.problems).toEqual([])
    const run = new Function(`${read(out, result.files['main'])}; return globalThis.said`) as () => string[]
    expect(run()).toEqual(['wrapped hello', 'stamp of build'])
  })

  it('is a problem that names the shim where its plugin cannot replace', async () => {
    const shim = shimFolder(SHIM_WITH_OPTIONS)
    const { result } = await bundled(shim)
    expect(result.problems).toEqual([problem(expect.any(String) as unknown as string, words.bundleShimNoReplace(shim))])
    expect(result.files).toEqual({})
  })
})
