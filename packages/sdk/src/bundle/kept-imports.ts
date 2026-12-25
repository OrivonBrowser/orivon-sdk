// A replaced import that stays as it is: one written in a file of the replacing plugin's own package or scratch folder, so
// its module can load the package it stands for. The shim's plugin leaves out only the package the replacing file is in, so
// this plugin, placed before it, resolves such an import as the replacing file itself would load it.
import { existsSync, realpathSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import type { Plugin } from 'esbuild-wasm'

/** Marks the second resolution, which this plugin lets through. */
const KEPT = Symbol('orivon-kept-import')

const real = (path: string): string => (existsSync(path) ? realpathSync(path) : resolve(path))
const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')

export function keptImports (replace: Readonly<Record<string, string | { readonly file: string }>>, kept: Readonly<Record<string, readonly string[]>>): Plugin {
  return {
    name: 'orivon-kept-imports',
    setup (build) {
      const names = Object.keys(kept).filter((name) => replace[name] !== undefined)
      if (names.length === 0) return
      build.onResolve({ filter: new RegExp(`^(?:${names.map(escaped).join('|')})$`) }, async (args) => {
        if (args.pluginData === KEPT || args.kind === 'entry-point' || args.namespace !== 'file') return undefined
        const importer = real(args.importer)
        const inside = (folder: string): boolean => importer.startsWith(`${folder}${sep}`) && !importer.slice(folder.length).split(sep).includes('node_modules')
        if (!(kept[args.path] ?? []).some(inside)) return undefined
        const row = replace[args.path] as string | { readonly file: string }
        const { errors, warnings, path, external, namespace, suffix, sideEffects } = await build.resolve(args.path, { kind: args.kind, resolveDir: args.resolveDir, namespace: 'file', importer: real(typeof row === 'string' ? row : row.file), pluginData: KEPT })
        return errors.length > 0 ? { errors, warnings } : { path, external, namespace, suffix, sideEffects, warnings }
      })
    }
  }
}
