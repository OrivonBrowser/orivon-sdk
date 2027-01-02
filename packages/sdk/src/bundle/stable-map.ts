// The source map of a bundled script, made the same on every computer: esbuild writes paths of the one it ran on.
import { existsSync } from 'node:fs'
import { basename, isAbsolute, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NAMESPACED } from './own-names.ts'

/** `text` with each absolute path it quotes written as a finding shows the file. */
const withShownPaths = (text: string, shown: (file: string) => string): string =>
  text.replace(/"(?:[^"\\\n]|\\.)*"/g, (quoted) => {
    const value = JSON.parse(quoted) as string
    return isAbsolute(value) && existsSync(value) ? JSON.stringify(shown(value)) : quoted
  })

/**
 * The source map esbuild wrote for a script, made the one any computer writes: it names the file the script was renamed to, and each
 * of its sources as `shown` names a file. esbuild writes a source from `from`, the folder of the script, and one on another drive of
 * Windows, which no relative path reaches, as a `file:` address with its whole path on this computer.
 */
export function stableMap (text: string, file: string, from: string, shown: (file: string) => string): string {
  const map = JSON.parse(text) as Record<string, unknown>
  const sources = Array.isArray(map['sources']) ? map['sources'] as string[] : []
  const contents = map['sourcesContent']
  const fileOf = (source: string): string | undefined => source.startsWith('file:') ? fileURLToPath(source) : NAMESPACED.test(source) ? undefined : resolve(from, source)
  const files = sources.map(fileOf)
  return `${JSON.stringify({
    ...map,
    file: basename(file),
    sources: sources.map((source, index) => (files[index] === undefined ? source : shown(files[index]))),
    // A module that is no file is the shim's own text, which names the files it loads by their paths on this computer.
    ...(Array.isArray(contents) ? { sourcesContent: contents.map((content: unknown, index) => (files[index] === undefined && typeof content === 'string' ? withShownPaths(content, shown) : content)) } : {})
  })}\n`
}
