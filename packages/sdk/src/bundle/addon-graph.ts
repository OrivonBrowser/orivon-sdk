// What the SDK's bundler tells of who loads whom, and takes of which loader a file is given. The edges are esbuild's own, each
// with the name as the source writes it; a file in `stubs` has its loader package resolved to the module written for it
// (`electron/stand-ins.ts`) in place of the one every other file gets.
import { resolve } from 'node:path'
import type { Metafile, Plugin } from 'esbuild-wasm'
import { NAMESPACED } from './own-names.ts'

/** One file loading another: both absolute, and `specifier` as the loading one writes it. */
export interface Edge { from: string, to: string, specifier: string }

export function edgesOf (metafile: Metafile, root: string): Edge[] {
  return Object.entries(metafile.inputs).flatMap(([from, input]) => NAMESPACED.test(from) ? [] : input.imports.flatMap((one) => (
    one.original === undefined || NAMESPACED.test(one.path) ? [] : [{ from: resolve(root, from), to: resolve(root, one.path), specifier: one.original }])))
}

/** `stubs`: by loading file, the module its `loaders` are resolved to. */
export function addonStubs (stubs: Readonly<Record<string, string>>, loaders: readonly string[]): Plugin {
  return {
    name: 'orivon-addon-stubs',
    setup (build) {
      build.onResolve({ filter: new RegExp(`^(?:${loaders.join('|')})$`) }, (args) => {
        const path = stubs[args.importer]
        return path === undefined ? undefined : { path }
      })
    }
  }
}
