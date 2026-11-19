import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { makeTree, removeTrees } from '../fixture.ts'
import { archiveFiles, nearestTag, orivonVersionOf, resolveCommit } from './archive.ts'
import { commitFiles, git, makeCheckout } from './git-fixture.ts'
import { SyncError } from './sync-error.ts'

afterEach(removeTrees)

const FILES = {
  'package.json': JSON.stringify({ version: '1.2.3' }),
  'src/contracts/a.ts': 'export const a = 1\n',
  'src/contracts/tests/a.test.ts': 'test\n',
  'docs/readme.md': 'text\n'
}

describe('nearestTag', () => {
  it('is null for a checkout with no v* tag, and for a tag that does not start with v', async () => {
    const { root, commit } = await makeCheckout(FILES)
    expect(await nearestTag(root, commit)).toBeNull()
    git(root, 'tag', 'release-1')
    expect(await nearestTag(root, commit)).toBeNull()
  })

  it('is the nearest v* tag reachable from the commit, not a tag the commit does not reach', async () => {
    const { root, commit } = await makeCheckout(FILES)
    git(root, 'tag', 'v0.1.0')
    const next = await commitFiles(root, { 'docs/readme.md': 'next\n' })
    git(root, 'tag', 'v0.2.0')
    const later = await commitFiles(root, { 'docs/readme.md': 'later\n' })
    expect(await nearestTag(root, commit)).toBe('v0.1.0')
    expect(await nearestTag(root, next)).toBe('v0.2.0')
    expect(await nearestTag(root, later)).toBe('v0.2.0')
  })
})

describe('resolveCommit', () => {
  it('uses HEAD of a clean checkout and expands a short sha to 40 hex', async () => {
    const { root, commit } = await makeCheckout(FILES)
    expect(await resolveCommit(root)).toBe(commit)
    expect(await resolveCommit(root, commit.slice(0, 9))).toBe(commit)
    expect(commit).toMatch(/^[0-9a-f]{40}$/)
  })

  it('refuses a dirty tracked file unless a sha names the commit, and ignores an untracked file', async () => {
    const { root, commit } = await makeCheckout(FILES)
    await writeFile(join(root, 'untracked.txt'), 'x')
    expect(await resolveCommit(root)).toBe(commit)
    await writeFile(join(root, 'docs/readme.md'), 'edited\n')
    await expect(resolveCommit(root)).rejects.toThrow(/uncommitted changes/)
    expect(await resolveCommit(root, commit)).toBe(commit)
  })

  it('refuses a branch name, an unknown sha and a directory that is not a checkout', async () => {
    const { root } = await makeCheckout(FILES)
    await expect(resolveCommit(root, 'main')).rejects.toThrow(/never a branch or tag name/)
    await expect(resolveCommit(root, 'abcdef1234')).rejects.toThrow(SyncError)
    await expect(resolveCommit(await makeTree({ 'x.txt': '1' }))).rejects.toThrow(/not a git repository/)
  })
})

describe('archiveFiles', () => {
  it('reads a commit, not the working tree', async () => {
    const { root, commit } = await makeCheckout(FILES)
    await writeFile(join(root, 'src/contracts/a.ts'), 'export const a = 2\n')
    const later = await commitFiles(root, { 'src/contracts/b.ts': 'export const b = 1\n' })
    const files = await archiveFiles(root, commit, ['src/contracts', 'package.json'])
    expect([...files.keys()].sort()).toEqual(['package.json', 'src/contracts/a.ts', 'src/contracts/tests/a.test.ts'])
    expect(files.get('src/contracts/a.ts')?.toString()).toBe('export const a = 1\n')
    expect((await archiveFiles(root, later, ['src/contracts'])).get('src/contracts/a.ts')?.toString()).toBe('export const a = 2\n')
  })

  it('names git when a path is not in the commit', async () => {
    const { root, commit } = await makeCheckout(FILES)
    await expect(archiveFiles(root, commit, ['src/missing'])).rejects.toThrow(/git archive failed.*did not match/)
  })
})

describe('orivonVersionOf', () => {
  it('reads the version of the archived package.json and refuses a missing one', () => {
    expect(orivonVersionOf(new Map([['package.json', Buffer.from('{"version":"0.3.1"}')]]))).toBe('0.3.1')
    expect(() => orivonVersionOf(new Map())).toThrow(SyncError)
    expect(() => orivonVersionOf(new Map([['package.json', Buffer.from('{}')]]))).toThrow(/version/)
  })
})
