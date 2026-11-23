import { afterEach, describe, expect, it } from 'vitest'
import { removeTrees } from '../fixture.ts'
import { commitFiles, makeCheckout } from './git-fixture.ts'
import { hasDirectory, pinnedVersion } from './orivon-tree.ts'
import { SyncError } from './sync-error.ts'

afterEach(removeTrees)

const manifest = (dependencies: Record<string, unknown>): string => JSON.stringify({ name: 'orivon', dependencies })

async function failureOf (run: () => Promise<unknown>): Promise<string> {
  try {
    await run()
  } catch (error) {
    if (error instanceof SyncError) return error.message
    throw error
  }
  return 'no failure'
}

describe('hasDirectory', () => {
  it('says whether the commit has the folder', async () => {
    const { root, commit } = await makeCheckout({ 'src/main/unpacked/a.ts': 'export const A = 1\n' })
    expect(await hasDirectory(root, commit, 'src/main/unpacked/')).toBe(true)
    expect(await hasDirectory(root, commit, 'src/main/other/')).toBe(false)
  })
})

describe('pinnedVersion', () => {
  it('gives the exact version package.json pins the package to at the commit, not the one it pins now', async () => {
    const { root, commit } = await makeCheckout({ 'package.json': manifest({ tldts: '7.4.16', electron: '39.0.0' }) })
    const later = await commitFiles(root, { 'package.json': manifest({ tldts: '7.9.0' }) })
    expect(await pinnedVersion(root, commit, 'tldts')).toBe('7.4.16')
    expect(await pinnedVersion(root, later, 'tldts')).toBe('7.9.0')
  })

  it('takes a pre-release version, which is exact too', async () => {
    const { root, commit } = await makeCheckout({ 'package.json': manifest({ tldts: '7.5.0-beta.2' }) })
    expect(await pinnedVersion(root, commit, 'tldts')).toBe('7.5.0-beta.2')
  })

  it('stops, naming the package, when it is a range, a tag, absent or not a string', async () => {
    for (const value of ['^7.4.16', '~7.4.16', '>=7.0.0', 'latest', '7.4', 'github:org/tldts', undefined, 7]) {
      const { root, commit } = await makeCheckout({ 'package.json': manifest(value === undefined ? { other: '1.0.0' } : { tldts: value }) })
      expect(await failureOf(() => pinnedVersion(root, commit, 'tldts')), String(value)).toContain('does not pin "tldts" to one exact version in its dependencies or devDependencies')
    }
  })

  it('takes the version from the development dependencies, where the browser lists the libraries it bundles', async () => {
    const { root, commit } = await makeCheckout({ 'package.json': JSON.stringify({ devDependencies: { tldts: '7.4.16' } }) })
    expect(await pinnedVersion(root, commit, 'tldts')).toBe('7.4.16')
  })

  it('stops on a range in the development dependencies too', async () => {
    const { root, commit } = await makeCheckout({ 'package.json': JSON.stringify({ devDependencies: { tldts: '^7.4.16' } }) })
    expect(await failureOf(() => pinnedVersion(root, commit, 'tldts'))).toContain('does not pin "tldts" to one exact version')
  })

  it('stops when the commit has no package.json, or one that is not JSON', async () => {
    const { root, commit } = await makeCheckout({ 'a.txt': 'x\n' })
    expect(await failureOf(() => pinnedVersion(root, commit, 'tldts'))).toContain(`git show ${commit}:package.json failed`)
    const broken = await makeCheckout({ 'package.json': '{ not json' })
    expect(await failureOf(() => pinnedVersion(broken.root, broken.commit, 'tldts'))).toContain('is not valid JSON')
  })
})
