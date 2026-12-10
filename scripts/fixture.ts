// Throwaway directory trees for the guards' tests.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { generate } from './sync/generate.ts'
import { MANIFEST } from './sync/manifest.ts'
import { PUBLIC_SUFFIX_VERSION, docsTree, orivonTree, storeTree } from './sync/orivon-fixture.ts'
import { buildPlan } from './sync/plan.ts'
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
export const FIXTURE_STORE_COMMIT = 'b'.repeat(40)
export const FIXTURE_DOCS_COMMIT = 'c'.repeat(40)
export const FIXTURE_STORE_REPOSITORY = 'https://example.com/orivon/store-site.git'
export const FIXTURE_DOCS_REPOSITORY = 'https://example.com/orivon/docs.git'
export const FIXTURE_ORIVON_VERSION = '1.2.3'
export const FIXTURE_SYNCED_AT = '2026-01-01T00:00:00.000Z'

const GLOBALS = "import type { Orivon, OrivonIntegrationHost } from './src/index.ts'\n\ndeclare global {\n  interface Window {\n    readonly orivon?: Orivon\n    readonly orivonIntegration?: OrivonIntegrationHost\n  }\n}\n"

const cached = new Map<boolean, Record<string, string>>()

const bytesOf = (files: Record<string, string>): Map<string, Buffer> => new Map(Object.entries(files).map(([path, text]): [string, Buffer] => [path, Buffer.from(text)]))
const entriesOf = (plan: readonly { from: string, to: string, upstreamHash: string, hereHash: string }[]): Record<string, { from: string, upstream: string, here: string }> =>
  Object.fromEntries(plan.map((file) => [file.to, { from: file.from, upstream: file.upstreamHash, here: file.hereHash }]))

function build (published: boolean): Record<string, string> {
  const planned = buildPlan(bytesOf(orivonTree()), MANIFEST, FIXTURE_COMMIT)
  const storePlanned = buildPlan(bytesOf(storeTree()), MANIFEST, FIXTURE_STORE_COMMIT, 'store')
  const docsPlanned = buildPlan(bytesOf(docsTree()), MANIFEST, FIXTURE_DOCS_COMMIT, 'docs')
  const generated = generate(new Map(planned.map((file) => [file.to, file.here])), { commit: FIXTURE_COMMIT, orivonVersion: FIXTURE_ORIVON_VERSION, published, syncedAt: FIXTURE_SYNCED_AT, publicSuffixVersion: PUBLIC_SUFFIX_VERSION }, undefined)
  const source = {
    repository: REPOSITORY,
    commit: FIXTURE_COMMIT,
    orivonVersion: FIXTURE_ORIVON_VERSION,
    published,
    syncedAt: FIXTURE_SYNCED_AT,
    files: entriesOf(planned),
    generated: Object.fromEntries(generated.map((file) => [file.path, sha256(file.text)])),
    store: { repository: FIXTURE_STORE_REPOSITORY, commit: FIXTURE_STORE_COMMIT, published, files: entriesOf(storePlanned) },
    docs: { repository: FIXTURE_DOCS_REPOSITORY, commit: FIXTURE_DOCS_COMMIT, published, files: entriesOf(docsPlanned) }
  }
  return {
    ...Object.fromEntries([...planned, ...storePlanned, ...docsPlanned].map((file) => [file.to, file.here.toString('utf8')])),
    ...Object.fromEntries(generated.map((file) => [file.path, file.text])),
    'packages/contracts/globals.d.ts': GLOBALS,
    'SOURCE.json': serializeSourceFile(source)
  }
}

/**
 * What the sync leaves in a repository, made by the sync's own functions from the small Orivon of `orivon-fixture.ts`:
 * the copies the manifest lists, both generated files, the globals and the SOURCE.json that matches them all, for a
 * commit that is public (or, with `published` false, one that is not).
 */
export function syncedFiles (published = true): Record<string, string> {
  let held = cached.get(published)
  if (held === undefined) {
    held = build(published)
    cached.set(published, held)
  }
  return { ...held }
}

/** A SOURCE.json that lists `paths` as copies, for a test of a guard that must leave those alone. */
export function sourceListing (paths: readonly string[]): string {
  const hash = sha256('x')
  const files = Object.fromEntries(paths.map((path) => [path, { from: `up/${path}`, upstream: hash, here: hash }]))
  return serializeSourceFile({ repository: REPOSITORY, commit: FIXTURE_COMMIT, orivonVersion: FIXTURE_ORIVON_VERSION, published: true, syncedAt: '2026-01-01T00:00:00.000Z', files, generated: {} })
}

export const FIXTURE_LICENCE = 'Business Source License 1.1 (fixture text)\n'
export const FIXTURE_LICENCE_MIT = 'MIT License (fixture text)\n'
export const FIXTURE_NOTICE = 'NOTICE (fixture text)\n'

/** A lock that lists nothing it does not hold: a package and the one it depends on. */
const FIXTURE_LOCK = `${JSON.stringify({
  name: 'orivon-sdk-workspace',
  version: '0.0.0',
  lockfileVersion: 3,
  requires: true,
  packages: {
    '': { name: 'orivon-sdk-workspace', version: '0.0.0', devDependencies: { a: '^1.0.0' } },
    'node_modules/a': { version: '1.0.0', dependencies: { b: '^1.0.0' } },
    'node_modules/b': { version: '1.0.0' }
  }
}, null, 2)}\n`

/** A tree that every guard accepts. `check:published` also accepts it unless `published` is false. */
export function cleanFiles (published = true): Record<string, string> {
  const manifest = (name: string, license = 'MIT'): string => JSON.stringify({ name, version: '0.0.0', license, files: license === 'MIT' ? ['LICENSE', 'NOTICE'] : ['LICENSE'] })
  const line = compatLine(FIXTURE_ORIVON_VERSION, FIXTURE_COMMIT)
  return {
    ...syncedFiles(published),
    'package.json': JSON.stringify({ name: 'orivon-sdk-workspace', version: '0.0.0', license: 'BUSL-1.1' }),
    'package-lock.json': FIXTURE_LOCK,
    LICENSE: FIXTURE_LICENCE,
    'LICENSE-MIT': FIXTURE_LICENCE_MIT,
    'packages/contracts/package.json': manifest('@orivon/contracts'),
    'packages/contracts/LICENSE': FIXTURE_LICENCE_MIT,
    'packages/contracts/NOTICE': FIXTURE_NOTICE,
    'packages/standards/package.json': manifest('@orivon/standards'),
    'packages/standards/LICENSE': FIXTURE_LICENCE_MIT,
    'packages/standards/NOTICE': FIXTURE_NOTICE,
    'packages/integration/package.json': manifest('@orivon/integration'),
    'packages/integration/LICENSE': FIXTURE_LICENCE_MIT,
    'packages/integration/NOTICE': FIXTURE_NOTICE,
    'packages/site/package.json': manifest('@orivon/site'),
    'packages/site/LICENSE': FIXTURE_LICENCE_MIT,
    'packages/site/NOTICE': FIXTURE_NOTICE,
    'packages/sdk/package.json': manifest('@orivon/sdk', 'BUSL-1.1'),
    'packages/sdk/LICENSE': FIXTURE_LICENCE,
    'packages/orivon-sdk/package.json': manifest('orivon-sdk'),
    'packages/orivon-sdk/LICENSE': FIXTURE_LICENCE_MIT,
    'packages/orivon-sdk/NOTICE': FIXTURE_NOTICE,
    '.private-words.json': JSON.stringify({ _why: 'test', words: ['hidden-thing'] }),
    'README.md': `# A page\n\nNothing to hide.\n\n${line}\n`,
    'packages/contracts/README.md': `# Contracts\n\n${line}\n`,
    'packages/standards/README.md': `# Standards\n\n${line}\n`,
    'scripts/ok.ts': '// Says why.\nexport const ok = true\n'
  }
}
