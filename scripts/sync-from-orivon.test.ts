import { execFile, execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import { makeTree, removeTrees } from './fixture.ts'
import { REPO_ROOT, walk } from './lib.ts'
import { parseArgs, runSync, summarize } from './sync-from-orivon.ts'
import { commitFiles, makeCheckout } from './sync/git-fixture.ts'
import { MANIFEST } from './sync/manifest.ts'
import { parseSourceFile, sha256 } from './sync/source-file.ts'
import type { SourceFile } from './sync/source-file.ts'
import { SyncError } from './sync/sync-error.ts'

afterEach(removeTrees)

const NOW = (): Date => new Date('2026-03-04T05:06:07.000Z')
const LATER = (): Date => new Date('2026-09-09T09:09:09.000Z')

const ORIVON = {
  'package.json': JSON.stringify({ version: '0.4.0' }),
  'src/contracts/index.ts': "export type { A } from './a.js'\n",
  'src/contracts/a.ts': 'export type A = string\n',
  'src/contracts/tests/a.test.ts': "import x from 'vitest'\n",
  'src/contracts/README.md': 'not copied\n',
  'test/app-behaviours/contracts-surface.txt': '== a.ts\nexport type A = string\n',
  'resources/wit/orivon-integration.wit': 'package orivon:integration\n'
}

const SDK = {
  'CHANGELOG.md': '# Changelog\n\n## [Unreleased]\n\n### Added\n\n- Something.\n',
  'README.md': '# SDK\n\nSynced from Orivon 0.0.0 (0000000)\n',
  'packages/contracts/README.md': '# Contracts\n\nSynced from Orivon 0.0.0 (0000000)\n'
}

async function sourceOf (root: string): Promise<SourceFile> {
  const parsed = parseSourceFile(await readFile(join(root, 'SOURCE.json'), 'utf8'))
  if ('problem' in parsed) throw new Error(parsed.problem)
  return parsed.source
}

describe('runSync', () => {
  it('copies the manifest files, transformed, and records them, the changelog and the compatibility lines', async () => {
    const { root: checkout, commit } = await makeCheckout(ORIVON)
    const root = await makeTree(SDK)
    const result = await runSync({ checkout, root, now: NOW })
    expect(result).toMatchObject({ commit, orivonVersion: '0.4.0', removed: [], dryRun: false })
    expect(result.files.map((entry) => `${entry.status} ${entry.to}`)).toEqual([
      'new packages/contracts/src/a.ts',
      'new packages/contracts/src/index.ts',
      'new packages/contracts/surface.txt',
      'new packages/contracts/wit/orivon-integration.wit'
    ])
    expect(await readFile(join(root, 'packages/contracts/src/index.ts'), 'utf8')).toBe("export type { A } from './a.ts'\n")
    expect((await walk(join(root, 'packages/contracts/src'))).sort()).toEqual(['a.ts', 'index.ts'])
    const source = await sourceOf(root)
    expect(source).toMatchObject({ repository: 'https://github.com/OrivonBrowser/orivon-mvp', commit, orivonVersion: '0.4.0', syncedAt: '2026-03-04T05:06:07.000Z', generated: {} })
    expect(source.files['packages/contracts/src/index.ts']).toEqual({
      from: 'src/contracts/index.ts',
      upstream: sha256("export type { A } from './a.js'\n"),
      here: sha256("export type { A } from './a.ts'\n")
    })
    expect(await readFile(join(root, 'CHANGELOG.md'), 'utf8')).toContain(`### Synced from Orivon\n\n- Synced from Orivon ${commit.slice(0, 9)} (0.4.0)\n`)
    expect(await readFile(join(root, 'README.md'), 'utf8')).toContain(`Synced from Orivon 0.4.0 (${commit.slice(0, 9)})`)
    expect(await readFile(join(root, 'packages/contracts/README.md'), 'utf8')).toContain(`Synced from Orivon 0.4.0 (${commit.slice(0, 9)})`)
  })

  it('leaves every byte alone when synced again at the same commit', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const root = await makeTree(SDK)
    await runSync({ checkout, root, now: NOW })
    const before = await Promise.all(['SOURCE.json', 'CHANGELOG.md', 'README.md'].map((file) => readFile(join(root, file), 'utf8')))
    const again = await runSync({ checkout, root, now: LATER })
    expect(again.files.every((entry) => entry.status === 'same')).toBe(true)
    expect(await Promise.all(['SOURCE.json', 'CHANGELOG.md', 'README.md'].map((file) => readFile(join(root, file), 'utf8')))).toEqual(before)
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

  it('follows a new commit: a changed file, a new one, a removed one, a second changelog line', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const root = await makeTree(SDK)
    await runSync({ checkout, root, now: NOW })
    execFileSync('git', ['rm', '-q', 'src/contracts/a.ts'], { cwd: checkout })
    const next = await commitFiles(checkout, {
      'src/contracts/b.ts': 'export type B = number\n',
      'src/contracts/index.ts': "export type { B } from './b.js'\n",
      'package.json': JSON.stringify({ version: '0.5.0' })
    })
    const result = await runSync({ checkout, root, now: LATER })
    expect(result.files.map((entry) => `${entry.status} ${entry.to}`)).toEqual([
      'new packages/contracts/src/b.ts',
      'changed packages/contracts/src/index.ts',
      'same packages/contracts/surface.txt',
      'same packages/contracts/wit/orivon-integration.wit'
    ])
    expect(result.removed).toEqual(['packages/contracts/src/a.ts'])
    expect((await walk(join(root, 'packages/contracts/src'))).sort()).toEqual(['b.ts', 'index.ts'])
    expect(await sourceOf(root)).toMatchObject({ commit: next, orivonVersion: '0.5.0', syncedAt: '2026-09-09T09:09:09.000Z' })
    const changelog = await readFile(join(root, 'CHANGELOG.md'), 'utf8')
    expect(changelog).toMatch(/- Synced from Orivon \w{9} \(0\.4\.0\)\n- Synced from Orivon \w{9} \(0\.5\.0\)\n/)
    expect(summarize(result)).toContain('1 new, 1 changed, 2 unchanged, 1 removed')
  })

  it('records a new commit but adds no changelog line when no file changed', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const root = await makeTree(SDK)
    await runSync({ checkout, root, now: NOW })
    const changelog = await readFile(join(root, 'CHANGELOG.md'), 'utf8')
    const next = await commitFiles(checkout, { 'docs/unrelated.md': 'x\n' })
    await runSync({ checkout, root, now: LATER })
    expect((await sourceOf(root)).commit).toBe(next)
    expect(await readFile(join(root, 'CHANGELOG.md'), 'utf8')).toBe(changelog)
  })

  it('writes nothing in a dry run, and says what it would do', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const root = await makeTree(SDK)
    const result = await runSync({ checkout, root, dryRun: true })
    expect(result.dryRun).toBe(true)
    expect(result.files.every((entry) => entry.status === 'new')).toBe(true)
    expect((await walk(root)).sort()).toEqual(['CHANGELOG.md', 'README.md', 'packages/contracts/README.md'])
    expect(summarize(result)).toMatch(/^Dry run, nothing written: would sync 4 files from Orivon \w{9} \(0\.4\.0\): 4 new/)
  })

  it('aborts on an import that leaves the package, naming the file, the specifier and the Orivon side', async () => {
    const { root: checkout } = await makeCheckout({ ...ORIVON, 'src/contracts/a.ts': "import fs from 'node:fs'\nexport type A = string\n" })
    const root = await makeTree(SDK)
    const failure = await runSync({ checkout, root }).then(() => undefined, (error: unknown) => error as Error)
    expect(failure).toBeInstanceOf(SyncError)
    expect(failure?.message).toContain('packages/contracts/src/a.ts:1: imports "node:fs"')
    expect(failure?.message).toContain('(Orivon: src/contracts/a.ts)')
    expect(failure?.message).toContain('the fix belongs to the Orivon side; never edit a synced file here')
    expect((await walk(root)).sort()).toEqual(['CHANGELOG.md', 'README.md', 'packages/contracts/README.md'])
  })

  it('refuses a dirty checkout without --commit and copies the named commit with it', async () => {
    const { root: checkout, commit } = await makeCheckout(ORIVON)
    await writeFile(join(checkout, 'src/contracts/a.ts'), 'export type A = boolean\n')
    const root = await makeTree(SDK)
    await expect(runSync({ checkout, root })).rejects.toThrow(/uncommitted changes/)
    await runSync({ checkout, root, commit, now: NOW })
    expect(await readFile(join(root, 'packages/contracts/src/a.ts'), 'utf8')).toBe('export type A = string\n')
  })

  it('copies only what the manifest lists: no README or test of the contracts directory', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const root = await makeTree({})
    await runSync({ checkout, root, manifest: MANIFEST, compatPages: [] })
    expect((await walk(root)).sort()).toEqual([
      'SOURCE.json',
      'packages/contracts/src/a.ts',
      'packages/contracts/src/index.ts',
      'packages/contracts/surface.txt',
      'packages/contracts/wit/orivon-integration.wit'
    ])
  })
})

describe('parseArgs', () => {
  it('reads the checkout, --commit and --dry-run', () => {
    expect(parseArgs(['/x/orivon'])).toEqual({ checkout: '/x/orivon', dryRun: false })
    expect(parseArgs(['/x/orivon', '--commit', 'abc1234', '--dry-run'])).toEqual({ checkout: '/x/orivon', commit: 'abc1234', dryRun: true })
  })

  it('refuses a missing checkout, a flag without its value, an unknown flag and a second checkout', () => {
    expect(() => parseArgs([])).toThrow(/usage/)
    expect(() => parseArgs(['/x', '--commit'])).toThrow(/needs a sha/)
    expect(() => parseArgs(['/x', '--commit', '--dry-run'])).toThrow(/needs a sha/)
    expect(() => parseArgs(['/x', '--store', '/y'])).toThrow(/unknown flag --store/)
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
