// Throwaway directory trees for the guards' tests.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { compatLine } from './sync/readme-line.ts'
import { REPOSITORY, serializeSourceFile, sha256 } from './sync/source-file.ts'

const made: string[] = []

/** Creates a temporary root holding `files` (relative path to text) and returns it. */
export async function makeTree (files: Record<string, string | Uint8Array>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'orivon-sdk-test-'))
  made.push(root)
  for (const [file, content] of Object.entries(files)) {
    const path = join(root, file)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, content)
  }
  return root
}

/** Removes every tree made since the last call; run it after each test. */
export async function removeTrees (): Promise<void> {
  await Promise.all(made.splice(0).map((root) => rm(root, { recursive: true, force: true })))
}

/** `count` lines of `text`, newline-terminated. */
export function lines (count: number, text = 'x'): string {
  return `${Array.from({ length: count }, () => text).join('\n')}\n`
}

export const FIXTURE_COMMIT = 'a'.repeat(40)
export const FIXTURE_ORIVON_VERSION = '1.2.3'

/** The contracts package as a sync leaves it: two copies, the snapshot, the globals and SOURCE.json that matches them. */
export function syncedFiles (): Record<string, string> {
  const copies: Record<string, string> = {
    'packages/contracts/src/capability-api.ts': '// A page reaches this as window.orivon, and window.open is not ours.\nexport interface Orivon { readonly version: 0 }\n',
    'packages/contracts/src/integration-host.ts': "// A host document reaches this as `window.orivonIntegration`.\nimport type { Orivon } from './capability-api.ts'\nexport interface OrivonIntegrationHost { readonly orivon: Orivon }\n",
    'packages/contracts/surface.txt': '== capability-api.ts\nexport interface Orivon {\n  readonly version: 0\n}\n== integration-host.ts\nexport interface OrivonIntegrationHost {\n}\n'
  }
  const files = Object.fromEntries(Object.entries(copies).map(([path, text]) => [path, { from: `up/${path}`, upstream: sha256(text), here: sha256(text) }]))
  const source = { repository: REPOSITORY, commit: FIXTURE_COMMIT, orivonVersion: FIXTURE_ORIVON_VERSION, syncedAt: '2026-01-01T00:00:00.000Z', files, generated: {} }
  return {
    ...copies,
    'packages/contracts/globals.d.ts': "import type { Orivon, OrivonIntegrationHost } from './src/index.ts'\n\ndeclare global {\n  interface Window {\n    readonly orivon?: Orivon\n    readonly orivonIntegration?: OrivonIntegrationHost\n  }\n}\n",
    'SOURCE.json': serializeSourceFile(source)
  }
}

/** A SOURCE.json that lists `paths` as copies, for a test of a guard that must leave those alone. */
export function sourceListing (paths: readonly string[]): string {
  const hash = sha256('x')
  const files = Object.fromEntries(paths.map((path) => [path, { from: `up/${path}`, upstream: hash, here: hash }]))
  return serializeSourceFile({ repository: REPOSITORY, commit: FIXTURE_COMMIT, orivonVersion: FIXTURE_ORIVON_VERSION, syncedAt: '2026-01-01T00:00:00.000Z', files, generated: {} })
}

/** A tree that every guard accepts. */
export function cleanFiles (): Record<string, string> {
  const manifest = (name: string): string => JSON.stringify({ name, version: '0.0.0' })
  const line = compatLine(FIXTURE_ORIVON_VERSION, FIXTURE_COMMIT)
  return {
    ...syncedFiles(),
    'package.json': manifest('orivon-sdk'),
    'packages/contracts/package.json': manifest('@orivon/contracts'),
    'packages/standards/package.json': manifest('@orivon/standards'),
    'packages/integration/package.json': manifest('@orivon/integration'),
    'packages/sdk/package.json': manifest('@orivon/sdk'),
    'scripts/private-words.json': JSON.stringify({ _why: 'test', words: ['hidden-thing'] }),
    'README.md': `# A page\n\nNothing to hide.\n\n${line}\n`,
    'packages/contracts/README.md': `# Contracts\n\n${line}\n`,
    'scripts/ok.ts': '// Says why.\nexport const ok = true\n'
  }
}
