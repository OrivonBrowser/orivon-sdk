// What the sync tool copies from Orivon, and where each file lands. One entry
// per source: S2 adds its own entries here and changes nothing else.

export type TransformName = 'tsSpecifiers' | 'jsonAttributes'

export interface SyncEntry {
  /** A path in the Orivon checkout. The last segment may hold `*`; it then matches the files directly in that directory. */
  from: string
  /** A directory (ends with `/`) that receives each match under its own name, or, for a plain `from`, the file path it lands on. */
  to: string
  transforms: readonly TransformName[]
  /** The workspace directory under `packages/` the files belong to. Defaults to the one `to` is inside. */
  package?: string
}

export const MANIFEST: readonly SyncEntry[] = [
  { from: 'src/contracts/*.ts', to: 'packages/contracts/src/', transforms: ['tsSpecifiers'] },
  { from: 'test/app-behaviours/contracts-surface.txt', to: 'packages/contracts/surface.txt', transforms: [] },
  { from: 'resources/wit/orivon-integration.wit', to: 'packages/contracts/wit/orivon-integration.wit', transforms: [] }
]

export function isGlob (from: string): boolean {
  return from.split('/').pop()?.includes('*') ?? false
}

export function isDirectoryTarget (to: string): boolean {
  return to.endsWith('/')
}

/** The workspace directory name an entry belongs to, or undefined when neither `package` nor `to` names one. */
export function packageOf (entry: Pick<SyncEntry, 'to' | 'package'>): string | undefined {
  return entry.package ?? /^packages\/([^/]+)\//.exec(entry.to)?.[1]
}

/** The package a repository path is inside, as `packages/<name>/` gives it. */
export function packageOfPath (path: string): string | undefined {
  return /^packages\/([^/]+)\//.exec(path)?.[1]
}

/** The directories the tool owns outright: every file in one is a copy, and a file nobody recorded is a hand edit. */
export function syncedDirectories (manifest: readonly SyncEntry[] = MANIFEST): string[] {
  const directories = manifest.filter((entry) => isDirectoryTarget(entry.to)).map((entry) => entry.to)
  return [...new Set(directories)].sort()
}

/** What is wrong with the manifest's own shape, one sentence each; empty when it can be run. */
export function manifestProblems (manifest: readonly SyncEntry[] = MANIFEST): string[] {
  const problems: string[] = []
  for (const entry of manifest) {
    const where = `entry "${entry.from}"`
    if (isGlob(entry.from) && !isDirectoryTarget(entry.to)) problems.push(`${where}: a glob needs a directory \`to\` (ending with "/")`)
    if (entry.from.includes('..') || entry.to.includes('..') || entry.from.startsWith('/') || entry.to.startsWith('/')) {
      problems.push(`${where}: paths are relative and stay inside their tree`)
    }
    if (packageOf(entry) === undefined) problems.push(`${where}: \`to\` is outside packages/ and names no \`package\``)
  }
  return problems
}
