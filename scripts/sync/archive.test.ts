import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { makeTree, removeTrees } from '../fixture.ts'
import { archiveFiles, isPublished, orivonVersionOf, resolveCommit } from './archive.ts'
import { commitFiles, git, makeCheckout, setPublic } from './git-fixture.ts'
import { SyncError } from './sync-error.ts'

afterEach(removeTrees)

const FILES = {
  'package.json': JSON.stringify({ version: '9.9.9' }),
  'src/contracts/a.ts': 'export const a = 1\n',
  'src/contracts/tests/a.test.ts': 'test\n',
  'docs/readme.md': 'text\n'
}

describe('orivonVersionOf', () => {
  it('is the version of the release tag on exactly this commit, with the v dropped', async () => {
    const { root, commit } = await makeCheckout(FILES)
    git(root, 'tag', 'v0.4.1')
    expect(await orivonVersionOf(root, commit)).toBe('0.4.1')
    const { root: pre, commit: candidate } = await makeCheckout(FILES, { tag: 'v1.0.0-rc.1' })
    expect(await orivonVersionOf(pre, candidate)).toBe('1.0.0-rc.1')
  })

  it('is null for a commit after a tag, whatever package.json says, and for a checkout with no tag', async () => {
    const { root, commit } = await makeCheckout(FILES)
    expect(await orivonVersionOf(root, commit)).toBeNull()
    git(root, 'tag', 'v0.1.0')
    const later = await commitFiles(root, { 'docs/readme.md': 'later\n' })
    expect(await orivonVersionOf(root, later)).toBeNull()
    expect(await orivonVersionOf(root, commit)).toBe('0.1.0')
  })

  it('ignores a tag that is not v followed by a semantic version', async () => {
    const { root, commit } = await makeCheckout(FILES)
    for (const tag of ['release-1', 'v0.1', 'vNext', '0.2.0']) git(root, 'tag', tag)
    expect(await orivonVersionOf(root, commit)).toBeNull()
  })

  it('refuses a commit that carries two release tags, naming both', async () => {
    const { root, commit } = await makeCheckout(FILES)
    git(root, 'tag', 'v0.1.0')
    git(root, 'tag', '-a', '-m', 'second', 'v0.1.1')
    await expect(orivonVersionOf(root, commit)).rejects.toThrow(/more than one release tag \(v0.1.0, v0.1.1\)/)
  })
})

describe('isPublished', () => {
  it('is true for a commit the remote main holds or has moved past, false for one ahead of it', async () => {
    const { root, commit } = await makeCheckout(FILES)
    expect(await isPublished(root, commit, 'origin')).toBe(true)
    const ahead = await commitFiles(root, { 'docs/readme.md': 'ahead\n' })
    expect(await isPublished(root, ahead, 'origin')).toBe(false)
    setPublic(root, ahead)
    expect(await isPublished(root, commit, 'origin')).toBe(true)
    expect(await isPublished(root, ahead, 'origin')).toBe(true)
  })

  it('is false when the checkout holds no main of that remote, and follows the remote name it is given', async () => {
    const { root, commit } = await makeCheckout(FILES, { published: false })
    expect(await isPublished(root, commit, 'origin')).toBe(false)
    setPublic(root, commit, 'public')
    expect(await isPublished(root, commit, 'origin')).toBe(false)
    expect(await isPublished(root, commit, 'public')).toBe(true)
  })

  it('does not take a side branch of the remote for its main', async () => {
    const { root, commit } = await makeCheckout(FILES, { published: false })
    git(root, 'update-ref', 'refs/remotes/origin/feature', commit)
    expect(await isPublished(root, commit, 'origin')).toBe(false)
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
