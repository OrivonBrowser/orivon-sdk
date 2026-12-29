// A Node module a plugin's module stands in front of (`wraps`): the app's imports of it load the plugin's module, whose own
// import still loads the module behind, `require()` answers the wrapping module's default export, and a name that is no
// Node module is refused.
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { ownBundler } from '../src/bundle/own-bundler.ts'
import { loadPlugins } from '../src/plugins/find.ts'
import * as words from '../src/words.ts'
import { installPlugin, packageWith, setupCode } from './plugins-support.ts'
import { SHIM, folder, pageInput, projectOf, read } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 120_000 })

const PLUGIN = 'orivon-plugin-wraps'
const WRAPPING = "import real from 'path'\nexport const join = (...parts) => 'wrapped ' + real.join(...parts)\nexport default { ...real, join }\n"
const MAIN = "import { join } from 'path'\nimport { join as scoped } from 'node:path'\nglobalThis.said = [join('a', 'b'), scoped('c'), require('path').join('d')]\n"

const project = (wraps: string) => {
  const made = projectOf({ 'package.json': packageWith({ dependencies: [PLUGIN] }), 'main.js': MAIN })
  installPlugin(made.dir, PLUGIN, `import { fileURLToPath } from 'node:url'\n${setupCode(`return { wraps: ${wraps} }`)}`)
  return made
}

describe('a Node module a plugin wraps', () => {
  it('is answered by the plugin module to the app, and by the shim to the plugin', async () => {
    const made = project("{ path: fileURLToPath(new URL('./wrapping.js', import.meta.url)) }")
    const { writeFiles } = await import('./bundle-fixtures.ts')
    writeFiles(join(made.dir, 'node_modules', PLUGIN), { 'wrapping.js': WRAPPING })
    const loaded = await loadPlugins(made, { mode: 'build', env: {} })
    expect(loaded.findings).toEqual([])
    const out = folder()
    const bundler = await ownBundler(made, SHIM, loaded)
    try {
      const result = await bundler.bundle(pageInput({ main: join(made.dir, 'main.js') }, out, 'iife'))
      expect(result.problems).toEqual([])
      const run = new Function('window', `${read(out, result.files['main'])}; return globalThis.said`) as (window: object) => string[]
      expect(run({})).toEqual(['wrapped a/b', 'wrapped c', 'wrapped d'])
    } finally {
      await bundler.close()
    }
  })

  it('is refused for a name that is no Node module', async () => {
    const loaded = await loadPlugins(project("{ greeter: '/tmp/x.js' }"), { mode: 'build', env: {} })
    expect(loaded.findings.map((finding) => finding.what)).toEqual([words.pluginWraps('greeter')])
  })
})
