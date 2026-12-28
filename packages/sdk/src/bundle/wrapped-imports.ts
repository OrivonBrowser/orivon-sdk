// A Node module a plugin's module stands in front of (`wraps`): the app's imports of the name, and of `node:<name>`, load
// that module, while its own import, one written in the plugin's package or scratch folder, or in the shim, goes on to
// the shim's module as before. Placed before the shim's plugin, which would answer the name itself.
import { existsSync, realpathSync } from 'node:fs'
import { dirname, resolve, sep } from 'node:path'
import type { Plugin } from 'esbuild-wasm'

/** The namespace of the CommonJS form of a wrapping module: `require()` answers its default export, as the shim's modules do. */
const REQUIRED = 'orivon-wrapped-require'

const real = (path: string): string => (existsSync(path) ? realpathSync(path) : resolve(path))
const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')

export function wrappedImports (wraps: Readonly<Record<string, string>>, kept: Readonly<Record<string, readonly string[]>>, shim: string): Plugin {
  return {
    name: 'orivon-wrapped-imports',
    setup (build) {
      const names = Object.keys(wraps)
      if (names.length === 0) return
      const inside = (folder: string, file: string): boolean => file.startsWith(`${folder}${sep}`) && !file.slice(folder.length).split(sep).includes('node_modules')
      build.onResolve({ filter: new RegExp(`^(?:node:)?(?:${names.map(escaped).join('|')})$`) }, (args) => {
        if (args.kind === 'entry-point' || args.namespace === REQUIRED) return undefined
        const name = args.path.replace(/^node:/, '')
        const file = wraps[name] as string
        const importer = args.importer === '' ? '' : real(args.importer)
        if (importer === real(file) || importer.startsWith(`${real(shim)}${sep}`) || (kept[name] ?? []).some((folder) => inside(folder, importer))) return undefined
        return args.kind === 'require-call' ? { path: real(file), namespace: REQUIRED } : { path: real(file) }
      })
      build.onLoad({ filter: /.*/, namespace: REQUIRED }, (args) => ({
        contents: `import * as wrapping from ${JSON.stringify(args.path)}\nmodule.exports = wrapping.default\n`,
        loader: 'js',
        resolveDir: dirname(args.path)
      }))
    }
  }
}
