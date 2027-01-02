// What the shim does to emnapi, the Node-API a napi-rs package's WebAssembly half is loaded by, as the adapters ask it:
// its files are given no `process` in a page's bundle and the shim's `Buffer`, and a package's WebAssembly half takes it from
// where its loader's runtime does. A napi-rs package with no build for a page is taken as its WebAssembly half. The shim's main export says which files and
// how; a shim that says nothing of them leaves every file as it is.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { isFields } from '../findings.ts'

export interface NapiRuntime {
  /** Whether `file` may change. */
  files (file: string): boolean
  /** `code` of `file` as a page's bundle takes it, or undefined where it is left as it is. */
  source (code: string, file: string): string | undefined
  /** The folder to resolve `request` from in place of `importer`'s, where the shim names one. */
  resolveFrom (request: string, importer: string): string | undefined
  /** The package a page takes for a napi-rs package that names no build for it, and the folder to resolve it from. */
  halfFor (request: string, folder: string): { name: string, from: string } | undefined
}

const NONE: NapiRuntime = { files: () => false, source: () => undefined, resolveFrom: () => undefined, halfFor: () => undefined }

/** Of the shim at `root`. */
export function napiRuntime (root: string): NapiRuntime {
  try {
    const manifest: unknown = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
    const name = isFields(manifest) && typeof manifest['name'] === 'string' ? manifest['name'] : ''
    const own = createRequire(join(root, 'package.json'))
    const loaded: unknown = own(own.resolve(name))
    if (isFields(loaded) && typeof loaded['napiRuntimeFile'] === 'function' && typeof loaded['napiRuntimeSource'] === 'function') {
      const from = loaded['napiResolveFrom']
      const half = loaded['napiHalfFor']
      return { files: loaded['napiRuntimeFile'] as NapiRuntime['files'], source: loaded['napiRuntimeSource'] as NapiRuntime['source'], resolveFrom: typeof from === 'function' ? from as NapiRuntime['resolveFrom'] : NONE.resolveFrom, halfFor: typeof half === 'function' ? half as NapiRuntime['halfFor'] : NONE.halfFor }
    }
  } catch {
    // No main export, or one that does not load: the adapter's other work needs neither.
  }
  return NONE
}

/** What a `package.json` of `folder` holds, or nothing where there is none to read. */
function manifestIn (folder: string): Record<string, unknown> | undefined {
  try {
    const found: unknown = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'))
    return isFields(found) ? found : undefined
  } catch {
    return undefined
  }
}

/**
 * The napi-rs packages `project` depends on, and their WebAssembly halves, which the dev server must serve as they are:
 * pre-bundled, a half no longer finds its Worker and its `.wasm` file beside it.
 */
export function napiPackages (project: string): string[] {
  const own = manifestIn(project)
  const names = ['dependencies', 'devDependencies'].flatMap((field) => {
    const listed = own?.[field]
    return isFields(listed) ? Object.keys(listed) : []
  })
  const installed = (name: string): Record<string, unknown> | undefined => {
    for (let folder = project; ; folder = dirname(folder)) {
      const found = manifestIn(join(folder, 'node_modules', name))
      if (found !== undefined || dirname(folder) === folder) return found
    }
  }
  // `@rolldown/browser` is a half with its JavaScript in front, and says so nowhere.
  return names.filter((name) => name.includes('-wasm32-wasi') || name === '@rolldown/browser' || installed(name)?.['napi'] !== undefined)
}
