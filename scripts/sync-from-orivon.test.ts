import { execFile, execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import { checkDocsLinks } from './check-docs-links.ts'
import { checkSynced } from './check-synced.ts'
import { makeTree, removeTrees } from './fixture.ts'
import { REPO_ROOT, walk } from './lib.ts'
import { parseArgs, runSync, summarize } from './sync-from-orivon.ts'
import { COMPAT_FILE, parseCompat } from './sync/gen-compat.ts'
import { git, commitFiles, makeCheckout, setPublic } from './sync/git-fixture.ts'
import { docsTree, orivonTree, storeTree } from './sync/orivon-fixture.ts'
import { parseSourceFile, serializeSourceFile, sha256 } from './sync/source-file.ts'
import type { SourceFile } from './sync/source-file.ts'
import { SyncError } from './sync/sync-error.ts'

afterEach(removeTrees)

const NOW = (): Date => new Date('2026-03-04T05:06:07.000Z')
const LATER = (): Date => new Date('2026-09-09T09:09:09.000Z')

const ORIVON: Record<string, string> = {
  ...orivonTree(),
  'src/contracts/index.ts': "export type { A } from './a.js'\nexport { INTEGRATION_TYPES } from './integrations.js'\n",
  'src/contracts/a.ts': 'export type A = string\n',
  'src/contracts/tests/a.test.ts': "import x from 'vitest'\n",
  'src/contracts/README.md': 'not copied\n'
}

const SYNCED = (result: { files: { to: string, status: string }[] }, prefix: string): string[] =>
  result.files.filter((entry) => entry.to.startsWith(prefix)).map((entry) => `${entry.status} ${entry.to}`)

const SDK = {
  'CHANGELOG.md': '# Changelog\n\n## [Unreleased]\n\n### Added\n\n- Something.\n',
  'README.md': '# SDK\n\nSynced from Orivon 0.0.0 (0000000)\n',
  'packages/contracts/README.md': '# Contracts\n\nSynced from Orivon 0.0.0 (0000000)\n',
  'packages/standards/README.md': '# Standards\n\nSynced from Orivon 0.0.0 (0000000)\n'
}
const PAGES = ['CHANGELOG.md', 'README.md', 'packages/contracts/README.md', 'packages/standards/README.md']
const GENERATED = ['packages/standards/generated/codes.ts', 'packages/standards/generated/compat.json', 'packages/contracts/manifest.schema.json']

async function sourceOf (root: string): Promise<SourceFile> {
  const parsed = parseSourceFile(await readFile(join(root, 'SOURCE.json'), 'utf8'))
  if ('problem' in parsed) throw new Error(parsed.problem)
  return parsed.source
}

describe('runSync', () => {
  it('copies the manifest files, transformed, and records them, the generated files, the changelog and the compatibility lines', async () => {
    const { root: checkout, commit } = await makeCheckout(ORIVON, { tag: 'v0.4.0' })
    const root = await makeTree(SDK)
    const result = await runSync({ checkout, root, now: NOW })
    const short = commit.slice(0, 9)
    expect(result).toMatchObject({ commit, orivonVersion: '0.4.0', published: true, removed: [], dryRun: false })
    expect(result.files.every((entry) => entry.status === 'new')).toBe(true)
    expect(SYNCED(result, 'packages/contracts/')).toContain('new packages/contracts/src/a.ts')
    expect(result.generated).toEqual(GENERATED.map((to) => ({ to, status: 'new' })))
    expect(await readFile(join(root, 'packages/contracts/src/index.ts'), 'utf8')).toBe("export type { A } from './a.ts'\nexport { INTEGRATION_TYPES } from './integrations.ts'\n")
    expect((await walk(join(root, 'packages/contracts/src'))).sort()).toEqual(['a.ts', 'capability-api.ts', 'devices.ts', 'embed.ts', 'index.ts', 'integration-host.ts', 'integration-protocols.ts', 'integration-search.ts', 'integrations.ts', 'manifest.ts', 'standards.ts'])
    expect(await readFile(join(root, 'packages/standards/src/registry.ts'), 'utf8')).toBe(
      "import { satisfiesCode } from './standard-code.ts'\nimport { USE_LIMITS } from 'orivon-contracts'\nimport { type_spec } from './type-spec.ts'\nexport const registry = [satisfiesCode, USE_LIMITS, type_spec]\n"
    )
    expect(await readFile(join(root, 'packages/standards/src/official/index.ts'), 'utf8')).toContain("import names from './names-0-1.json' with { type: 'json' }")
    expect(await readFile(join(root, `scripts/sync/compat-inputs/${short}/install-plan.ts`), 'utf8')).toBe(ORIVON['src/main/integrations/install-plan.ts'])
    expect(await readFile(join(root, `scripts/sync/compat-inputs/${short}/integrations.ts`), 'utf8')).toBe(ORIVON['src/loader/manifest/integrations.ts'])
    expect(await readFile(join(root, `scripts/sync/compat-inputs/${short}/reserved-names.ts`), 'utf8')).toBe(ORIVON['src/protocols/reserved-names.ts'])
    expect(await readFile(join(root, `scripts/sync/compat-inputs/${short}/manifest.ts`), 'utf8')).toBe(ORIVON['src/loader/manifest/manifest.ts'])
    expect(await readFile(join(root, `scripts/sync/compat-inputs/${short}/support.ts`), 'utf8')).toBe(ORIVON['src/loader/manifest/support.ts'])
    expect(await readFile(join(root, `scripts/sync/compat-inputs/${short}/csp.ts`), 'utf8')).toBe(ORIVON['src/loader/serve/csp.ts'])
    expect(await readFile(join(root, `scripts/sync/compat-inputs/${short}/reserved-ports.ts`), 'utf8')).toBe(ORIVON['src/broker/policy/reserved-ports.ts'])
    const source = await sourceOf(root)
    expect(source).toMatchObject({ repository: 'https://github.com/OrivonBrowser/orivon-mvp', commit, orivonVersion: '0.4.0', published: true, syncedAt: '2026-03-04T05:06:07.000Z' })
    expect(source.files['packages/contracts/src/index.ts']).toEqual({
      from: 'src/contracts/index.ts',
      upstream: sha256("export type { A } from './a.js'\nexport { INTEGRATION_TYPES } from './integrations.js'\n"),
      here: sha256("export type { A } from './a.ts'\nexport { INTEGRATION_TYPES } from './integrations.ts'\n")
    })
    expect(Object.keys(source.generated)).toEqual([...GENERATED].sort())
    for (const path of GENERATED) expect(source.generated[path]).toBe(sha256(await readFile(join(root, path), 'utf8')))
    const [entry] = parseCompat(await readFile(join(root, COMPAT_FILE), 'utf8'))
    expect(entry).toMatchObject({ commit, orivonVersion: '0.4.0', published: true, syncedAt: '2026-03-04T05:06:07.000Z' })
    expect(entry).not.toHaveProperty('tag')
    expect(entry?.runnable['name-resolution']).toEqual(['page', 'component'])
    expect(await readFile(join(root, 'CHANGELOG.md'), 'utf8')).toContain(`### Synced from Orivon\n\n- Synced from Orivon ${short} (0.4.0)\n`)
    for (const page of PAGES.slice(1)) expect(await readFile(join(root, page), 'utf8')).toContain(`Synced from Orivon 0.4.0 (${short})`)
  })

  it('leaves every byte alone when synced again at the same commit', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const root = await makeTree(SDK)
    await runSync({ checkout, root, now: NOW })
    const watched = ['SOURCE.json', 'CHANGELOG.md', 'README.md', ...GENERATED]
    const before = await Promise.all(watched.map((file) => readFile(join(root, file), 'utf8')))
    const again = await runSync({ checkout, root, now: LATER })
    expect([...again.files, ...again.generated].every((entry) => entry.status === 'same')).toBe(true)
    expect(await Promise.all(watched.map((file) => readFile(join(root, file), 'utf8')))).toEqual(before)
  })

  it('writes the synced commit into every link to Orivon on the pages, and into nothing else', async () => {
    const { root: checkout, commit } = await makeCheckout(ORIVON)
    const link = (ref: string, path: string): string => `https://github.com/OrivonBrowser/orivon-mvp/blob/${ref}/${path}`
    const sdk = 'https://github.com/Sp3rick/orivon-sdk/blob/main/docs/a.md'
    const root = await makeTree({
      ...SDK,
      'docs/a.md': `[a](${link('main', 'docs/a.md')}), \`${link('v1', 'src/b.ts')}\` and ${link('0'.repeat(40), 'src/c')}.\n[sdk](${sdk})\n`,
      'templates/t/README.md': `[a](${link('main', 'docs/a.md')})\n`,
      'CHANGELOG.md': `${SDK['CHANGELOG.md']}- See ${link('main', 'docs/a.md')}\n`
    })
    await runSync({ checkout, root, now: NOW })
    expect(await readFile(join(root, 'docs/a.md'), 'utf8')).toBe(`[a](${link(commit, 'docs/a.md')}), \`${link(commit, 'src/b.ts')}\` and ${link(commit, 'src/c')}.\n[sdk](${sdk})\n`)
    expect(await readFile(join(root, 'templates/t/README.md'), 'utf8')).toBe(`[a](${link(commit, 'docs/a.md')})\n`)
    expect(await readFile(join(root, 'CHANGELOG.md'), 'utf8')).toContain(`- See ${link('main', 'docs/a.md')}\n`)
    expect((await checkDocsLinks(root)).filter((problem) => problem.what.includes('SOURCE.json records'))).toEqual([])
  })

  it('leaves the links as they are in a dry run', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const page = '[a](https://github.com/OrivonBrowser/orivon-mvp/blob/main/docs/a.md)\n'
    const root = await makeTree({ ...SDK, 'docs/a.md': page })
    await runSync({ checkout, root, now: NOW, dryRun: true })
    expect(await readFile(join(root, 'docs/a.md'), 'utf8')).toBe(page)
  })

  it('restores a hand-edited copy and does not repeat the changelog line', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const root = await makeTree(SDK)
    await runSync({ checkout, root, now: NOW })
    const changelog = await readFile(join(root, 'CHANGELOG.md'), 'utf8')
    await writeFile(join(root, 'packages/contracts/src/a.ts'), 'export type A = number\n')
    const again = await runSync({ checkout, root, now: LATER })
    expect(again.files.filter((entry) => entry.status === 'changed').map((entry) => entry.to)).toEqual(['packages/contracts/src/a.ts'])
    expect(await readFile(join(root, 'packages/contracts/src/a.ts'), 'utf8')).toBe('export type A = string\n')
    expect(await readFile(join(root, 'CHANGELOG.md'), 'utf8')).toBe(changelog)
  })

  it('follows a new commit: a changed file, a new one, a removed one, a second changelog line and a second compat entry', async () => {
    const { root: checkout, commit: first } = await makeCheckout(ORIVON, { tag: 'v0.4.0' })
    const root = await makeTree(SDK)
    await runSync({ checkout, root, now: NOW })
    const entryBefore = parseCompat(await readFile(join(root, COMPAT_FILE), 'utf8'))[0]
    execFileSync('git', ['rm', '-q', 'src/contracts/a.ts'], { cwd: checkout })
    const next = await commitFiles(checkout, {
      'src/contracts/b.ts': 'export type B = number\n',
      'src/contracts/index.ts': "export type { B } from './b.js'\nexport { INTEGRATION_TYPES } from './integrations.js'\n"
    })
    git(checkout, 'tag', 'v0.5.0')
    setPublic(checkout, next)
    const result = await runSync({ checkout, root, now: LATER })
    expect(SYNCED(result, 'packages/contracts/src/')).toEqual(expect.arrayContaining(['new packages/contracts/src/b.ts', 'changed packages/contracts/src/index.ts', 'same packages/contracts/src/integrations.ts']))
    expect(result.removed).toEqual([
      'packages/contracts/src/a.ts',
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/browser-reads.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/capabilities.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/catalogue-feed.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/channel-failure-log.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/csp.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/devices.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/embed.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/install-plan.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/integration-capabilities.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/integration-types.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/integration-values.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/integrations.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/iso-3166-codes.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/manifest.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/media.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/pin.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/presence-capabilities.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/protocol.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/provider-checks.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/reach-tables.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/reserved-names.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/reserved-ports.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/reserved.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/resources.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/run-refusals.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/score-provider-client.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/score-provider.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/support.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/unpacked-origin.ts`,
      `scripts/sync/compat-inputs/${first.slice(0, 9)}/web.ts`
    ])
    expect((await walk(join(root, 'scripts/sync/compat-inputs'))).sort()).toEqual([
      `${next.slice(0, 9)}/browser-reads.ts`,
      `${next.slice(0, 9)}/capabilities.ts`,
      `${next.slice(0, 9)}/catalogue-feed.ts`,
      `${next.slice(0, 9)}/channel-failure-log.ts`,
      `${next.slice(0, 9)}/csp.ts`,
      `${next.slice(0, 9)}/devices.ts`,
      `${next.slice(0, 9)}/embed.ts`,
      `${next.slice(0, 9)}/install-plan.ts`,
      `${next.slice(0, 9)}/integration-capabilities.ts`,
      `${next.slice(0, 9)}/integration-types.ts`,
      `${next.slice(0, 9)}/integration-values.ts`,
      `${next.slice(0, 9)}/integrations.ts`,
      `${next.slice(0, 9)}/iso-3166-codes.ts`,
      `${next.slice(0, 9)}/manifest.ts`,
      `${next.slice(0, 9)}/media.ts`,
      `${next.slice(0, 9)}/pin.ts`,
      `${next.slice(0, 9)}/presence-capabilities.ts`,
      `${next.slice(0, 9)}/protocol.ts`,
      `${next.slice(0, 9)}/provider-checks.ts`,
      `${next.slice(0, 9)}/reach-tables.ts`,
      `${next.slice(0, 9)}/reserved-names.ts`,
      `${next.slice(0, 9)}/reserved-ports.ts`,
      `${next.slice(0, 9)}/reserved.ts`,
      `${next.slice(0, 9)}/resources.ts`,
      `${next.slice(0, 9)}/run-refusals.ts`,
      `${next.slice(0, 9)}/score-provider-client.ts`,
      `${next.slice(0, 9)}/score-provider.ts`,
      `${next.slice(0, 9)}/support.ts`,
      `${next.slice(0, 9)}/unpacked-origin.ts`,
      `${next.slice(0, 9)}/web.ts`
    ])
    expect(await sourceOf(root)).toMatchObject({ commit: next, orivonVersion: '0.5.0', syncedAt: '2026-09-09T09:09:09.000Z' })
    const changelog = await readFile(join(root, 'CHANGELOG.md'), 'utf8')
    expect(changelog).toMatch(/- Synced from Orivon \w{9} \(0\.4\.0\)\n- Synced from Orivon \w{9} \(0\.5\.0\)\n/)
    expect(parseCompat(await readFile(join(root, COMPAT_FILE), 'utf8')).map((entry) => [entry.commit, entry.orivonVersion])).toEqual([[first, '0.4.0'], [next, '0.5.0']])
    expect(parseCompat(await readFile(join(root, COMPAT_FILE), 'utf8'))[0]).toEqual(entryBefore)
    expect(summarize(result)).toMatch(/31 new, 1 changed, \d+ unchanged, 31 removed; 1 of 3 generated files rewritten/)
  })

  it('records a new commit with the copies unchanged: only the recorded sources and the generated files move', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const root = await makeTree(SDK)
    await runSync({ checkout, root, now: NOW })
    const next = await commitFiles(checkout, { 'docs/unrelated.md': 'x\n' })
    setPublic(checkout, next)
    const result = await runSync({ checkout, root, now: LATER })
    expect((await sourceOf(root)).commit).toBe(next)
    expect(result.files.filter((entry) => entry.status !== 'same').map((entry) => entry.to)).toEqual([
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/browser-reads.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/capabilities.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/catalogue-feed.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/channel-failure-log.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/csp.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/devices.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/embed.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/install-plan.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/integration-capabilities.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/integration-types.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/integration-values.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/integrations.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/iso-3166-codes.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/manifest.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/media.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/pin.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/presence-capabilities.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/protocol.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/provider-checks.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/reach-tables.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/reserved-names.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/reserved-ports.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/reserved.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/resources.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/run-refusals.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/score-provider-client.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/score-provider.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/support.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/unpacked-origin.ts`,
      `scripts/sync/compat-inputs/${next.slice(0, 9)}/web.ts`
    ])
    expect(result.generated.map((entry) => entry.status)).toEqual(['same', 'changed', 'same'])
  })

  it('records whether the commit has Developer mode, and a check from the repository alone keeps what was recorded', async () => {
    const { root: checkout, commit: first } = await makeCheckout(ORIVON)
    const { root: store } = await makeCheckout(storeTree())
    const { root: docs } = await makeCheckout(docsTree())
    const root = await makeTree({})
    await runSync({ checkout, root, store, docs, compatPages: [], now: NOW })
    const entries = async (): Promise<[string, boolean][]> => parseCompat(await readFile(join(root, COMPAT_FILE), 'utf8')).map((entry) => [entry.commit, entry.developerMode])
    expect(await entries()).toEqual([[first, false]])
    const next = await commitFiles(checkout, { 'src/main/unpacked/unpacked-install.ts': 'export const UNPACKED = 1\n' })
    setPublic(checkout, next)
    await runSync({ checkout, root, store, docs, compatPages: [], now: LATER })
    expect(await entries()).toEqual([[first, false], [next, true]])
    expect(await checkSynced(root)).toEqual([])
  })

  it('records the version of the public suffix package Orivon pins at the commit, and stops, writing nothing, when it pins no exact version', async () => {
    const { root: checkout, commit } = await makeCheckout(ORIVON)
    const root = await makeTree(SDK)
    await runSync({ checkout, root, now: NOW })
    expect(parseCompat(await readFile(join(root, COMPAT_FILE), 'utf8'))[0]?.publicSuffixList).toEqual({ package: 'tldts', version: '7.4.16' })
    const next = await commitFiles(checkout, { 'package.json': JSON.stringify({ name: 'orivon', dependencies: { tldts: '^7.5.0' } }) })
    setPublic(checkout, next)
    await expect(runSync({ checkout, root, now: LATER })).rejects.toThrow(`package.json at ${next} of ${checkout} does not pin "tldts" to one exact version in its dependencies or devDependencies`)
    expect((await sourceOf(root)).commit).toBe(commit)
  })

  it('records the script sources the pages of a site are served with, and stops, writing nothing, when the commit lacks the file or the list has moved', async () => {
    const { root: checkout, commit } = await makeCheckout(ORIVON)
    const root = await makeTree(SDK)
    await runSync({ checkout, root, now: NOW })
    expect(parseCompat(await readFile(join(root, COMPAT_FILE), 'utf8'))[0]?.pagePolicy).toEqual({ scriptSources: ["'self'", "'unsafe-eval'", "'wasm-unsafe-eval'"] })
    const moved = await commitFiles(checkout, { 'src/loader/serve/csp.ts': (ORIVON['src/loader/serve/csp.ts'] as string).replaceAll('SCRIPT_SOURCES', 'SCRIPT_HOSTS') })
    setPublic(checkout, moved)
    await expect(runSync({ checkout, root, now: LATER })).rejects.toThrow('csp.ts: has no `const SCRIPT_SOURCES`')
    expect((await sourceOf(root)).commit).toBe(commit)
    const { 'src/loader/serve/csp.ts': _csp, ...without } = ORIVON
    const { root: bare } = await makeCheckout(without)
    await expect(runSync({ checkout: bare, root, now: LATER })).rejects.toThrow('src/loader/serve/csp.ts')
    expect((await sourceOf(root)).commit).toBe(commit)
  })

  it('records the ports a pattern reaches only by writing the port as one number, and stops, writing nothing, when the commit lacks the file or the list has moved', async () => {
    const { root: checkout, commit } = await makeCheckout(ORIVON)
    const root = await makeTree(SDK)
    await runSync({ checkout, root, now: NOW })
    expect(parseCompat(await readFile(join(root, COMPAT_FILE), 'utf8'))[0]?.reservedPorts).toEqual([23, 25, 53, 139, 445, 465, 587, 3389, 6667, 6697])
    const moved = await commitFiles(checkout, { 'src/broker/policy/reserved-ports.ts': (ORIVON['src/broker/policy/reserved-ports.ts'] as string).replaceAll('RESERVED_PORTS', 'CLOSED_PORTS') })
    setPublic(checkout, moved)
    await expect(runSync({ checkout, root, now: LATER })).rejects.toThrow('reserved-ports.ts: has no `const RESERVED_PORTS`')
    expect((await sourceOf(root)).commit).toBe(commit)
    const { 'src/broker/policy/reserved-ports.ts': _ports, ...without } = ORIVON
    const { root: bare } = await makeCheckout(without)
    await expect(runSync({ checkout: bare, root, now: LATER })).rejects.toThrow('src/broker/policy/reserved-ports.ts')
    expect((await sourceOf(root)).commit).toBe(commit)
  })

  it('writes nothing in a dry run, and says what it would do', async () => {
    const { root: checkout } = await makeCheckout(ORIVON, { tag: 'v0.4.0' })
    const root = await makeTree(SDK)
    const result = await runSync({ checkout, root, dryRun: true })
    expect(result.dryRun).toBe(true)
    expect(result.files.every((entry) => entry.status === 'new')).toBe(true)
    expect(result.generated.map((entry) => entry.status)).toEqual(['new', 'new', 'new'])
    expect((await walk(root)).sort()).toEqual(PAGES)
    expect(summarize(result)).toMatch(/^Dry run, nothing written: would sync \d+ files from Orivon \w{9} \(0\.4\.0, published\): \d+ new, 0 changed, 0 unchanged, 0 removed; 3 of 3 generated files rewritten/)
  })

  it('aborts on an import that leaves the package, naming the file, the specifier and the Orivon side', async () => {
    const { root: checkout } = await makeCheckout({ ...ORIVON, 'src/contracts/a.ts': "import fs from 'node:fs'\nexport type A = string\n" })
    const root = await makeTree(SDK)
    const failure = await runSync({ checkout, root }).then(() => undefined, (error: unknown) => error as Error)
    expect(failure).toBeInstanceOf(SyncError)
    expect(failure?.message).toContain('packages/contracts/src/a.ts:1: imports "node:fs"')
    expect(failure?.message).toContain('(Orivon: src/contracts/a.ts)')
    expect(failure?.message).toContain('the fix belongs to the Orivon side; never edit a synced file here')
    expect((await walk(root)).sort()).toEqual(PAGES)
  })

  it.each([false, true])('stops on a source it cannot read as the generator expects, naming the file and what changed, writing nothing (dry run %s)', async (dryRun) => {
    const changed = ORIVON['src/main/integrations/install-plan.ts']!.replace('= {', '= makeTable({').replace('\n}\n', '\n})\n')
    const { root: checkout } = await makeCheckout({ ...ORIVON, 'src/main/integrations/install-plan.ts': changed })
    const root = await makeTree(SDK)
    const failure = await runSync({ checkout, root, dryRun }).then(() => undefined, (error: unknown) => error as Error)
    expect(failure).toBeInstanceOf(SyncError)
    expect(failure?.message).toContain('src/main/integrations/install-plan.ts: RUNNABLE is not an object literal')
    expect((await walk(root)).sort()).toEqual(PAGES)
  })

  it('writes no generated file and records none when told not to', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const root = await makeTree(SDK)
    const result = await runSync({ checkout, root, generated: false, now: NOW })
    expect(result.generated).toEqual([])
    expect((await sourceOf(root)).generated).toEqual({})
    expect((await walk(root)).filter((file) => file.startsWith('packages/standards/generated'))).toEqual([])
  })

  it('refuses a dirty checkout without --commit and copies the named commit with it', async () => {
    const { root: checkout, commit } = await makeCheckout(ORIVON)
    await writeFile(join(checkout, 'src/contracts/a.ts'), 'export type A = boolean\n')
    const root = await makeTree(SDK)
    await expect(runSync({ checkout, root })).rejects.toThrow(/uncommitted changes/)
    await runSync({ checkout, root, commit, now: NOW })
    expect(await readFile(join(root, 'packages/contracts/src/a.ts'), 'utf8')).toBe('export type A = string\n')
  })

  it('copies only what the manifest lists: no README or test of the contracts directory, no standards file it leaves out', async () => {
    const { root: checkout } = await makeCheckout({ ...ORIVON, 'src/standards/risk-table.ts': 'export {}\n', 'src/standards/schemes/index.ts': 'export {}\n' })
    const root = await makeTree({})
    await runSync({ checkout, root, compatPages: [] })
    const written = await walk(root)
    expect(written).toEqual(expect.arrayContaining(['SOURCE.json', 'packages/contracts/src/a.ts', 'packages/standards/src/registry.ts', 'packages/sdk/src/synced/bundle-hash.ts', ...GENERATED]))
    expect(written.filter((file) => /README|\.test\.|risk-table|schemes/.test(file))).toEqual([])
    expect(written.filter((file) => !/^(?:SOURCE\.json|packages\/(?:contracts|standards)\/|packages\/sdk\/src\/synced\/|scripts\/sync\/compat-inputs\/)/.test(file))).toEqual([])
  })
})

describe('runSync: published and unpublished commits', () => {
  const unpublished = (): Promise<{ root: string, commit: string }> => makeCheckout(ORIVON, { published: false })

  it('refuses a commit the public repository does not hold, writing nothing, and names the flag that allows it', async () => {
    const { root: checkout, commit } = await unpublished()
    const root = await makeTree(SDK)
    const failure = await runSync({ checkout, root }).then(() => undefined, (error: unknown) => error as Error)
    expect(failure).toBeInstanceOf(SyncError)
    expect(failure?.message).toContain(`${commit} is not reachable from origin/main`)
    expect(failure?.message).toContain('--allow-unpublished')
    expect(failure?.message).toContain('--public-remote')
    expect((await walk(root)).sort()).toEqual(PAGES)
  })

  it('copies it with --allow-unpublished and records published: false in SOURCE.json, the compat entry and the summary', async () => {
    const { root: checkout, commit } = await unpublished()
    const root = await makeTree(SDK)
    const result = await runSync({ checkout, root, allowUnpublished: true, now: NOW })
    expect(result).toMatchObject({ commit, published: false })
    expect(await sourceOf(root)).toMatchObject({ commit, published: false })
    expect(parseCompat(await readFile(join(root, COMPAT_FILE), 'utf8'))).toEqual([expect.objectContaining({ commit, published: false })])
    expect(summarize(result)).toContain('(no release, unpublished)')
  })

  it('asks the remote it is told is the public one', async () => {
    const { root: checkout, commit } = await unpublished()
    setPublic(checkout, commit, 'upstream')
    const root = await makeTree(SDK)
    await expect(runSync({ checkout, root })).rejects.toThrow(/not reachable from origin\/main/)
    expect(await runSync({ checkout, root, publicRemote: 'upstream', now: NOW })).toMatchObject({ commit, published: true })
  })

  it('drops the compat entry of an unpublished commit once a public one is synced, and keeps it while the next is unpublished too', async () => {
    const { root: checkout, commit: first } = await unpublished()
    const root = await makeTree(SDK)
    await runSync({ checkout, root, allowUnpublished: true, now: NOW })
    const second = await commitFiles(checkout, { 'docs/x.md': 'x\n' })
    await runSync({ checkout, root, allowUnpublished: true, now: LATER })
    expect(parseCompat(await readFile(join(root, COMPAT_FILE), 'utf8')).map((entry) => [entry.commit, entry.published])).toEqual([[first, false], [second, false]])
    const third = await commitFiles(checkout, { 'docs/y.md': 'y\n' })
    setPublic(checkout, third)
    await runSync({ checkout, root, now: () => new Date('2026-10-10T00:00:00.000Z') })
    expect(parseCompat(await readFile(join(root, COMPAT_FILE), 'utf8')).map((entry) => [entry.commit, entry.published])).toEqual([[third, true]])
  })

  it('names a commit that is no release by its commit on the pages and in the changelog, and a release by its version', async () => {
    const { root: checkout, commit } = await makeCheckout(ORIVON)
    const root = await makeTree(SDK)
    const result = await runSync({ checkout, root, now: NOW })
    const short = commit.slice(0, 9)
    expect(result.orivonVersion).toBeNull()
    expect(await sourceOf(root)).toMatchObject({ orivonVersion: null })
    expect(await readFile(join(root, 'README.md'), 'utf8')).toContain(`Synced from Orivon at ${short} (no release)`)
    expect(await readFile(join(root, 'CHANGELOG.md'), 'utf8')).toContain(`- Synced from Orivon at ${short} (no release)\n`)
    git(checkout, 'tag', 'v0.7.0')
    await runSync({ checkout, root, now: LATER })
    expect(await sourceOf(root)).toMatchObject({ orivonVersion: '0.7.0' })
    expect(await readFile(join(root, 'README.md'), 'utf8')).toContain(`Synced from Orivon 0.7.0 (${short})`)
  })

  it('writes over a SOURCE.json that has no published field, reading it as unpublished', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const root = await makeTree(SDK)
    await runSync({ checkout, root, now: NOW })
    const { published: _published, ...old } = await sourceOf(root)
    await writeFile(join(root, 'SOURCE.json'), JSON.stringify(old))
    expect(await runSync({ checkout, root, now: LATER })).toMatchObject({ published: true })
    expect(await sourceOf(root)).toMatchObject({ published: true })
  })
})

describe('runSync: the Store site', () => {
  const STORE_COPIES = ['address.js', 'listing-schema.js', 'rules.js'].map((name) => `packages/sdk/src/synced-store/${name}`)

  it('copies the three files unchanged, records the commit and the files under "store" with no repository, and adds one changelog line', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const { root: store, commit } = await makeCheckout(storeTree())
    const { root: docs } = await makeCheckout(docsTree())
    const root = await makeTree(SDK)
    const result = await runSync({ checkout, root, store, docs, now: NOW })
    expect(result).toMatchObject({ storeCommit: commit, storePublished: true })
    expect(result.storeFiles).toEqual(STORE_COPIES.map((to) => ({ to, status: 'new' })))
    for (const [name, text] of Object.entries(storeTree())) expect(await readFile(join(root, `packages/sdk/src/synced-store/${name.split('/').pop()}`), 'utf8')).toBe(text)
    const source = await sourceOf(root)
    expect(source.store).toEqual({
      repository: null,
      commit,
      published: true,
      files: Object.fromEntries(STORE_COPIES.map((to) => {
        const text = storeTree()[`apps/store/site/${to.split('/').pop()}`] as string
        return [to, { from: `apps/store/site/${to.split('/').pop()}`, upstream: sha256(text), here: sha256(text) }]
      }))
    })
    expect(Object.keys(source.files).filter((path) => path.includes('synced-store'))).toEqual([])
    expect(await readFile(join(root, 'SOURCE.json'), 'utf8')).toContain('"note": "The Store site has no public repository yet')
    expect(await readFile(join(root, 'CHANGELOG.md'), 'utf8')).toContain(`- Synced the listing reader from the Store site at ${commit.slice(0, 9)}\n`)
    expect(await checkSynced(root)).toEqual([])
    expect(summarize(result)).toContain(`; 3 files from the Store site ${commit.slice(0, 9)} (published), 3 of them written`)
  })

  it('leaves every byte alone when synced again at the same two commits', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const { root: store } = await makeCheckout(storeTree())
    const root = await makeTree(SDK)
    await runSync({ checkout, root, store, now: NOW })
    const watched = ['SOURCE.json', 'CHANGELOG.md', ...GENERATED, ...STORE_COPIES]
    const before = await Promise.all(watched.map((file) => readFile(join(root, file), 'utf8')))
    const again = await runSync({ checkout, root, store, now: LATER })
    expect([...again.files, ...again.storeFiles, ...again.generated].every((entry) => entry.status === 'same')).toBe(true)
    expect(await Promise.all(watched.map((file) => readFile(join(root, file), 'utf8')))).toEqual(before)
  })

  it('moves only the Store site\'s record when only its commit moved: the time and the compat entry of Orivon stay', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const { root: store } = await makeCheckout(storeTree())
    const { root: docs } = await makeCheckout(docsTree())
    const root = await makeTree(SDK)
    await runSync({ checkout, root, store, docs, now: NOW })
    const compat = await readFile(join(root, COMPAT_FILE), 'utf8')
    const next = await commitFiles(store, { 'apps/store/site/rules.js': "export const INTEGRATION_TYPES = ['search']\n" })
    setPublic(store, next)
    const result = await runSync({ checkout, root, store, docs, now: LATER })
    expect(result.storeFiles.filter((entry) => entry.status !== 'same').map((entry) => entry.to)).toEqual(['packages/sdk/src/synced-store/rules.js'])
    expect([...result.files, ...result.generated].every((entry) => entry.status === 'same')).toBe(true)
    expect(await readFile(join(root, COMPAT_FILE), 'utf8')).toBe(compat)
    const source = await sourceOf(root)
    expect(source).toMatchObject({ syncedAt: '2026-03-04T05:06:07.000Z', store: { commit: next } })
    expect(await checkSynced(root)).toEqual([])
  })

  it('keeps the copies and the record as they are when asked for no Store checkout, and the repository once it was named', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const { root: store, commit } = await makeCheckout(storeTree())
    const { root: docs } = await makeCheckout(docsTree())
    const root = await makeTree(SDK)
    await runSync({ checkout, root, store, docs, now: NOW })
    const named = { ...(await sourceOf(root)), store: { ...(await sourceOf(root)).store!, repository: 'https://example.test/store.git' } }
    await writeFile(join(root, 'SOURCE.json'), serializeSourceFile(named))
    const next = await commitFiles(checkout, { 'docs/unrelated.md': 'x\n' })
    setPublic(checkout, next)
    const result = await runSync({ checkout, root, now: LATER })
    expect(result.storeFiles).toEqual([])
    expect(result.storeCommit).toBeUndefined()
    expect((await sourceOf(root)).store).toEqual(named.store)
    expect((await sourceOf(root)).store?.commit).toBe(commit)
    expect(await checkSynced(root)).toEqual([])
    await runSync({ checkout, root, store, docs, now: LATER })
    expect((await sourceOf(root)).store?.repository).toBe('https://example.test/store.git')
  })

  it('refuses a Store commit the public repository does not hold, writing nothing, and takes --allow-unpublished for both sources', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const { root: store, commit } = await makeCheckout(storeTree(), { published: false })
    const root = await makeTree(SDK)
    const failure = await runSync({ checkout, root, store }).then(() => undefined, (error: unknown) => error as Error)
    expect(failure).toBeInstanceOf(SyncError)
    expect(failure?.message).toContain(`the Store commit ${commit} is not reachable from origin/main`)
    expect(failure?.message).toContain('--allow-unpublished')
    expect((await walk(root)).sort()).toEqual(PAGES)
    const result = await runSync({ checkout, root, store, allowUnpublished: true, now: NOW })
    expect(result).toMatchObject({ published: true, storePublished: false })
    expect((await sourceOf(root)).store).toMatchObject({ commit, published: false })
    expect(summarize(result)).toContain('(unpublished), 3 of them written')
  })

  it('asks the remote it is told is the public one of the Store checkout too', async () => {
    const { root: checkout, commit: orivon } = await makeCheckout(ORIVON)
    setPublic(checkout, orivon, 'upstream')
    const { root: store, commit } = await makeCheckout(storeTree(), { published: false })
    setPublic(store, commit, 'upstream')
    const root = await makeTree(SDK)
    expect(await runSync({ checkout, root, store, publicRemote: 'upstream', now: NOW })).toMatchObject({ published: true, storePublished: true })
  })

  it('aborts on an import that leaves the folder, naming the Store site, the file and the specifier, writing nothing', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const { root: store } = await makeCheckout({ ...storeTree(), 'apps/store/site/rules.js': "import { x } from '../elsewhere.js'\nexport const INTEGRATION_TYPES = [x]\n" })
    const root = await makeTree(SDK)
    const failure = await runSync({ checkout, root, store }).then(() => undefined, (error: unknown) => error as Error)
    expect(failure).toBeInstanceOf(SyncError)
    expect(failure?.message).toContain('packages/sdk/src/synced-store/rules.js:1: imports "../elsewhere.js"')
    expect(failure?.message).toContain('(Store site: apps/store/site/rules.js)')
    expect(failure?.message).toContain('the fix belongs to the Store site; never edit a synced file here')
    expect((await walk(root)).sort()).toEqual(PAGES)
  })

  it('says a file the manifest takes is not in the Store commit, writing nothing', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const { root: store } = await makeCheckout({ 'apps/store/site/rules.js': 'export {}\n' })
    const root = await makeTree(SDK)
    await expect(runSync({ checkout, root, store })).rejects.toThrow('pathspec \'apps/store/site/listing-schema.js\' did not match')
    expect((await walk(root)).sort()).toEqual(PAGES)
  })

  it('does not copy a Store file in a dry run', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const { root: store } = await makeCheckout(storeTree())
    const root = await makeTree(SDK)
    const result = await runSync({ checkout, root, store, dryRun: true })
    expect(result.storeFiles.map((entry) => entry.status)).toEqual(['new', 'new', 'new'])
    expect((await walk(root)).sort()).toEqual(PAGES)
  })
})

describe('runSync: the documentation', () => {
  const DOCS_COPIES = [
    ...['first-app', 'node-modules', 'electron-modules'].map((name) => `docs/build/_examples/${name}.mdx`),
    ...['frameworks', 'orivon-functions', 'port-an-app', 'supported-functions', 'supported-wasix-functions', 'web3sites'].map((name) => `docs/build/${name}.mdx`),
    'src/components/NodeSupport/data.js'
  ].map((path) => `packages/sdk/tests/synced-docs/${path}`).sort()

  it('copies the pages and the table unchanged under their own paths, records the commit and the files under "docs" with no repository, and adds one changelog line', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const { root: docs, commit } = await makeCheckout(docsTree())
    const root = await makeTree(SDK)
    const result = await runSync({ checkout, root, docs, now: NOW })
    expect(result).toMatchObject({ docsCommit: commit, docsPublished: true })
    expect(result.docsFiles.map((entry) => entry.to).sort()).toEqual(DOCS_COPIES)
    expect(result.docsFiles.every((entry) => entry.status === 'new')).toBe(true)
    for (const to of DOCS_COPIES) expect(await readFile(join(root, to), 'utf8'), to).toBe(docsTree()[to.replace('packages/sdk/tests/synced-docs/', '')])
    const source = await sourceOf(root)
    expect(Object.keys(source.docs?.files ?? {}).sort()).toEqual(DOCS_COPIES)
    expect(source.docs).toMatchObject({ repository: null, commit, published: true })
    expect(Object.keys(source.files).filter((path) => path.includes('synced-docs'))).toEqual([])
    expect(await readFile(join(root, 'SOURCE.json'), 'utf8')).toContain('"note": "The documentation has no public repository named here yet')
    expect(await readFile(join(root, 'CHANGELOG.md'), 'utf8')).toContain(`- Synced the documentation pages the conformance tests read from the docs checkout at ${commit.slice(0, 9)}\n`)
    expect(await walk(join(root, 'packages/sdk/tests/synced-docs/docs'))).not.toContain('intro.mdx')
    expect(summarize(result)).toContain(`; 10 files from the docs checkout ${commit.slice(0, 9)} (published), 10 of them written`)
  })

  it('leaves every byte alone when synced again, and keeps the record when asked for no docs checkout', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const { root: docs } = await makeCheckout(docsTree())
    const root = await makeTree(SDK)
    await runSync({ checkout, root, docs, now: NOW })
    const watched = ['SOURCE.json', 'CHANGELOG.md', ...DOCS_COPIES]
    const before = await Promise.all(watched.map((file) => readFile(join(root, file), 'utf8')))
    const again = await runSync({ checkout, root, docs, now: LATER })
    expect([...again.files, ...again.docsFiles, ...again.generated].every((entry) => entry.status === 'same')).toBe(true)
    expect(await Promise.all(watched.map((file) => readFile(join(root, file), 'utf8')))).toEqual(before)
    const without = await runSync({ checkout, root, now: LATER })
    expect(without.docsFiles).toEqual([])
    expect(without.removed).toEqual([])
    expect(await Promise.all(watched.map((file) => readFile(join(root, file), 'utf8')))).toEqual(before)
  })

  it('moves only the docs record when only its commit moved', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const { root: store } = await makeCheckout(storeTree())
    const { root: docs } = await makeCheckout(docsTree())
    const root = await makeTree(SDK)
    await runSync({ checkout, root, store, docs, now: NOW })
    const next = await commitFiles(docs, { 'docs/build/web3sites.mdx': '# changed\n' })
    setPublic(docs, next)
    const result = await runSync({ checkout, root, store, docs, now: LATER })
    expect(result.docsFiles.filter((entry) => entry.status !== 'same').map((entry) => entry.to)).toEqual(['packages/sdk/tests/synced-docs/docs/build/web3sites.mdx'])
    expect(await sourceOf(root)).toMatchObject({ syncedAt: '2026-03-04T05:06:07.000Z', docs: { commit: next } })
    expect(await checkSynced(root)).toEqual([])
  })

  it('refuses a docs commit the public repository does not hold, writing nothing, and takes --allow-unpublished', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const { root: docs, commit } = await makeCheckout(docsTree(), { published: false })
    const root = await makeTree(SDK)
    const failure = await runSync({ checkout, root, docs }).then(() => undefined, (error: unknown) => error as Error)
    expect(failure).toBeInstanceOf(SyncError)
    expect(failure?.message).toContain(`the docs commit ${commit} is not reachable from origin/main`)
    expect((await walk(root)).sort()).toEqual(PAGES)
    const result = await runSync({ checkout, root, docs, allowUnpublished: true, now: NOW })
    expect(result).toMatchObject({ published: true, docsPublished: false })
    expect((await sourceOf(root)).docs).toMatchObject({ commit, published: false })
  })

  it('says a page the manifest takes is not in the docs commit, writing nothing, and does not copy in a dry run', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const { root: bare } = await makeCheckout({ 'docs/build/web3sites.mdx': '# x\n' })
    const root = await makeTree(SDK)
    await expect(runSync({ checkout, root, docs: bare })).rejects.toThrow("pathspec 'docs/build/frameworks.mdx' did not match")
    const { root: docs } = await makeCheckout(docsTree())
    const result = await runSync({ checkout, root, docs, dryRun: true })
    expect(result.docsFiles.map((entry) => entry.status)).toEqual(Array(10).fill('new'))
    expect((await walk(root)).sort()).toEqual(PAGES)
  })

  it('reads --docs and --docs-commit, and refuses the commit with no checkout and either without its value', () => {
    expect(parseArgs(['/x/orivon', '--docs', '/x/docs', '--docs-commit', 'abc1234'])).toEqual({ checkout: resolve('/x/orivon'), docs: resolve('/x/docs'), docsCommit: 'abc1234', dryRun: false, allowUnpublished: false })
    expect(() => parseArgs(['/x', '--docs-commit', 'abc1234'])).toThrow(/--docs-commit needs --docs/)
    expect(() => parseArgs(['/x', '--docs'])).toThrow(/--docs needs a checkout of the documentation/)
    expect(() => parseArgs(['/x', '--docs', '/y', '--docs-commit'])).toThrow(/--docs-commit needs a sha/)
  })
})

describe('parseArgs', () => {
  it('reads the checkout, --commit and --dry-run', () => {
    expect(parseArgs(['/x/orivon'])).toEqual({ checkout: resolve('/x/orivon'), dryRun: false, allowUnpublished: false })
    expect(parseArgs(['/x/orivon', '--commit', 'abc1234', '--dry-run'])).toEqual({ checkout: resolve('/x/orivon'), commit: 'abc1234', dryRun: true, allowUnpublished: false })
  })

  it('reads --allow-unpublished and --public-remote, and refuses the second without a name', () => {
    expect(parseArgs(['/x/orivon', '--allow-unpublished', '--public-remote', 'upstream'])).toEqual({ checkout: resolve('/x/orivon'), dryRun: false, allowUnpublished: true, publicRemote: 'upstream' })
    expect(() => parseArgs(['/x', '--public-remote'])).toThrow(/needs a remote name/)
    expect(() => parseArgs(['/x', '--public-remote', '--dry-run'])).toThrow(/needs a remote name/)
  })

  it('reads --store and --store-commit, and refuses the commit with no checkout and either without its value', () => {
    expect(parseArgs(['/x/orivon', '--store', '/x/store', '--store-commit', 'abc1234'])).toEqual({ checkout: resolve('/x/orivon'), store: resolve('/x/store'), storeCommit: 'abc1234', dryRun: false, allowUnpublished: false })
    expect(() => parseArgs(['/x', '--store-commit', 'abc1234'])).toThrow(/--store-commit needs --store/)
    expect(() => parseArgs(['/x', '--store'])).toThrow(/--store needs a checkout of the Store site/)
    expect(() => parseArgs(['/x', '--store', '--dry-run'])).toThrow(/--store needs a checkout/)
    expect(() => parseArgs(['/x', '--store', '/y', '--store-commit'])).toThrow(/--store-commit needs a sha/)
  })

  it('refuses a missing checkout, a flag without its value, an unknown flag and a second checkout', () => {
    expect(() => parseArgs([])).toThrow(/usage/)
    expect(() => parseArgs(['/x', '--commit'])).toThrow(/needs a sha/)
    expect(() => parseArgs(['/x', '--commit', '--dry-run'])).toThrow(/needs a sha/)
    expect(() => parseArgs(['/x', '--stores', '/y'])).toThrow(/unknown flag --stores/)
    expect(() => parseArgs(['/x', '/y'])).toThrow(/one checkout only/)
  })
})

describe('the command', () => {
  const run = promisify(execFile)
  const script = join(REPO_ROOT, 'scripts', 'sync-from-orivon.ts')

  it('exits 1 with its usage when given no checkout, and with the reason when the checkout is not one', async () => {
    const usage = await run(process.execPath, [script]).catch((error: { code: number, stderr: string }) => error)
    expect(usage).toMatchObject({ code: 1, stderr: expect.stringContaining('usage: npm run sync') })
    const notGit = await run(process.execPath, [script, await makeTree({ 'a.txt': 'x' })]).catch((error: { code: number, stderr: string }) => error)
    expect(notGit).toMatchObject({ code: 1, stderr: expect.stringContaining('sync: git rev-parse --git-dir failed') })
  })
})
