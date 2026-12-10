// The names a bundle gives the files it holds. esbuild names each module by its path from the folder it works in, in a comment
// above the module and in the key of its wrapper, so a file outside the project (the shim's own, a package beside the shim) would
// be named by the way from the project to wherever that file is installed: two computers would write two bundles from one source,
// each with part of a home folder in it. Such a file is named here by its place under `node_modules`, as it is in a project that
// has the shim installed in its own folder.
import { isAbsolute, relative, resolve, sep } from 'node:path'

/** `namespace:path`, as esbuild names a module that is no file; a drive letter is one character, a namespace more. */
export const NAMESPACED = /^[A-Za-z][\w-]+:/

const posix = (path: string): string => path.split(sep).join('/')

/** Whether `path` is `folder` or lies inside it. */
export function isInside (folder: string, path: string): boolean {
  const between = relative(folder, path)
  return !between.startsWith('..') && !isAbsolute(between)
}

/**
 * The name of `input`, a file as esbuild names it from `root`, when it lies outside `root`: a file of the shim (the package `shimName`
 * in `shimDir`) is named as that package below `node_modules`, a file of any other package from its last `node_modules`. Undefined for
 * a file inside `root`, a module that is no file, and a file outside both: those keep the name esbuild gave them.
 */
export function stableName (input: string, root: string, shimDir: string, shimName: string): string | undefined {
  if (!input.startsWith('../') && !isAbsolute(input)) return undefined
  const file = resolve(root, input)
  if (isInside(shimDir, file)) return `node_modules/${shimName}/${posix(relative(shimDir, file))}`
  const path = posix(file)
  const packages = path.lastIndexOf('/node_modules/')
  return packages === -1 ? undefined : path.slice(packages + 1)
}

/**
 * `text`, an unminified bundle of esbuild's, with each of `inputs` that has a stable name written by it, in the two places esbuild
 * names a module: the comment above it (`// path`) and the key of its wrapper (`"path"(`), each at the start of a line.
 */
export function withStableNames (text: string, inputs: readonly string[], root: string, shimDir: string, shimName: string): string {
  const names = new Map(inputs.flatMap((input) => {
    const named = stableName(input, root, shimDir, shimName)
    return named === undefined ? [] : [[input, named] as const]
  }))
  if (names.size === 0) return text
  return text.split('\n').map((line) => {
    const start = line.length - line.trimStart().length
    const written = line.slice(start)
    if (written.startsWith('// ')) {
      const named = names.get(written.slice(3))
      return named === undefined ? line : `${line.slice(0, start)}// ${named}`
    }
    const end = written.startsWith('"') ? written.indexOf('"(', 1) : -1
    if (end === -1) return line
    let key: unknown
    try {
      key = JSON.parse(written.slice(0, end + 1))
    } catch {
      return line
    }
    const named = typeof key === 'string' ? names.get(key) : undefined
    return named === undefined ? line : `${line.slice(0, start)}${JSON.stringify(named)}${written.slice(end + 1)}`
  }).join('\n')
}
