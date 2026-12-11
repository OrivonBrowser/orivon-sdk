// The modules a source text loads by a written name, and where each name is written: an import, a re-export, a `require`
// and an `import()`, found by TypeScript's scanner without a parse. Cheap enough for the largest file of a package, and for
// a bundler's plugin that has to say on which line a file loads a module; TypeScript is loaded on the first call.
import { createRequire } from 'node:module'
import type ts from 'typescript'

/** A module a text loads, where its name is written, from 1 as an editor counts. */
export interface Load { specifier: string, line: number, column: number }

let loaded: typeof ts | undefined
const typescript = (): typeof ts => (loaded ??= createRequire(import.meta.url)('typescript') as typeof ts)

/** The offset each line of `text` starts at. */
function lineStarts (text: string): number[] {
  const starts = [0]
  for (let at = text.indexOf('\n'); at !== -1; at = text.indexOf('\n', at + 1)) starts.push(at + 1)
  return starts
}

/** Line and column, from 1, of `offset`. */
function placeOf (starts: readonly number[], offset: number): { line: number, column: number } {
  let low = 0
  let high = starts.length - 1
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if ((starts[middle] as number) <= offset) low = middle
    else high = middle - 1
  }
  return { line: low + 1, column: offset - (starts[low] as number) + 1 }
}

/** Every module `text` loads by a written name, in the order they are written; a name in a comment or a string is not one. */
export function loadsIn (text: string): Load[] {
  const found = typescript().preProcessFile(text, true, true).importedFiles
  const starts = lineStarts(text)
  return found.map((reference) => ({ specifier: reference.fileName, ...placeOf(starts, reference.pos) }))
}
