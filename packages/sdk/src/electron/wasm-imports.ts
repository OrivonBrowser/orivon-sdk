// A `.wasm` file an app or a package of it imports, as Vite's WebAssembly plugins and webpack's `asyncWebAssembly` give it: the
// file is placed beside the bundle under its hash, and a module made from its imports and exports stands for it, which fetches,
// compiles and instantiates it in an `await` outside every function, so it is ready before the code that imports it runs. A part
// that holds one is therefore an ES module. `?url`, `?init` and `new URL('./x.wasm', import.meta.url)` are no import of the file
// and are not touched; nor is a `require()` of one, which a module that awaits cannot answer.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, sep } from 'node:path'
import type { Loader, Metafile, OnLoadResult, Plugin } from 'esbuild-wasm'
import * as words from '../words.ts'

const NAMESPACE = 'orivon-wasm'
const HASH_LENGTH = 8
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/

export interface WasmImports {
  plugin: Plugin
  /** The files the bundle `metafile` tells of holds, written into each of `folders`: their names, and the files they were read from. */
  written (metafile: Metafile, folders: ReadonlySet<string>): { assets: string[], inputs: string[] }
}

/** The text of the module that stands for a `.wasm` of `bytes`, whose file beside the bundle is `file`. */
export function moduleOf (bytes: Uint8Array, file: string): string {
  const compiled = new WebAssembly.Module(bytes as Uint8Array<ArrayBuffer>)
  const from = [...new Set(WebAssembly.Module.imports(compiled).map((one) => one.module))]
  const given = from.map((name, index) => `${JSON.stringify(name)}: m${String(index)}`).join(', ')
  return [
    ...from.map((name, index) => `import * as m${String(index)} from ${JSON.stringify(name)}`),
    `const answer = await fetch(new URL(${JSON.stringify(`./${file}`)}, import.meta.url))`,
    `if (!answer.ok) throw new Error(${JSON.stringify(`${file}: `)} + String(answer.status))`,
    `const { instance } = await WebAssembly.instantiate(await answer.arrayBuffer(), { ${given} })`,
    ...WebAssembly.Module.exports(compiled).flatMap(({ name }, index) => [
      `const e${String(index)} = instance.exports[${JSON.stringify(name)}]`,
      `export { e${String(index)} as ${IDENTIFIER.test(name) ? name : JSON.stringify(name)} }`
    ]),
    ''
  ].join('\n')
}

/** `root` is the project's folder, by its real path; `shown` names a file as a finding and a bundle show it. */
export function wasmImports (root: string, shown: (file: string) => string): WasmImports {
  /** By the name the bundle knows a module by: the file it stands for, and what is written for it. */
  const found = new Map<string, { file: string, name: string, bytes: Buffer }>()
  const plugin: Plugin = {
    name: NAMESPACE,
    setup (build) {
      build.onResolve({ filter: /\.wasm$/ }, async (args) => {
        if (args.kind !== 'import-statement' && args.kind !== 'dynamic-import') return undefined
        if ((args.pluginData as { asked?: boolean } | undefined)?.asked === true) return undefined
        const at = await build.resolve(args.path, { resolveDir: args.resolveDir, importer: args.importer, kind: args.kind, namespace: args.namespace, pluginData: { asked: true } })
        if (at.errors.length > 0 || at.external || at.namespace !== 'file' || at.suffix !== '' || !at.path.endsWith('.wasm')) return undefined
        const path = shown(at.path).split(sep).join('/')
        return { path, namespace: NAMESPACE, pluginData: { file: at.path } }
      })
      build.onLoad({ filter: /.*/, namespace: NAMESPACE }, (args): OnLoadResult => {
        const { file } = args.pluginData as { file: string }
        const bytes = readFileSync(file)
        const name = `wasm-${basename(file, '.wasm').replace(/[^\w.-]/g, '-')}.${createHash('sha256').update(bytes).digest('hex').slice(0, HASH_LENGTH)}.wasm`
        const js: Loader = 'js'
        try {
          const contents = moduleOf(bytes, name)
          found.set(args.path, { file, name, bytes })
          return { contents, loader: js, resolveDir: dirname(file) }
        } catch (error) {
          const why = (error as Error).message
          return { contents: `throw new Error(${JSON.stringify(words.electronWasmThrows(args.path))})\n`, loader: js, warnings: [{ text: words.electronWasmUnread(why), location: { file: relative(root, file), namespace: 'file', line: 1 } }] }
        }
      })
    }
  }
  return {
    plugin,
    written (metafile, folders) {
      const held = Object.keys(metafile.inputs).flatMap((key) => (key.startsWith(`${NAMESPACE}:`) ? [found.get(key.slice(NAMESPACE.length + 1))] : []))
        .filter((one) => one !== undefined)
      for (const folder of folders) {
        mkdirSync(folder, { recursive: true })
        for (const one of held) writeFileSync(join(folder, one.name), one.bytes)
      }
      return { assets: [...new Set(held.map((one) => one.name))].sort(), inputs: held.map((one) => one.file) }
    }
  }
}
