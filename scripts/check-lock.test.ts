import { readFile } from 'node:fs/promises'
import { afterEach, describe, expect, it } from 'vitest'
import { checkLock, checkLockText, missingFromLock } from './check-lock.ts'
import { cleanFiles, makeTree, removeTrees } from './fixture.ts'

afterEach(removeTrees)

type Entries = Record<string, Record<string, unknown>>

const lockOf = (packages: Entries): string => JSON.stringify({ name: 'x', lockfileVersion: 3, requires: true, packages: { '': { name: 'x' }, ...packages } }, null, 2)

describe('missingFromLock', () => {
  it('accepts an entry whose dependencies, optional dependencies and peers are all held', () => {
    const packages: Entries = {
      'node_modules/a': { version: '1.0.0', dependencies: { b: '^1' }, optionalDependencies: { c: '^1' }, peerDependencies: { d: '^1' } },
      'node_modules/b': { version: '1.0.0' },
      'node_modules/c': { version: '1.0.0' },
      'node_modules/d': { version: '1.0.0' }
    }
    expect(missingFromLock(packages)).toEqual([])
  })

  it('names a dependency, an optional dependency and a peer the lock does not hold, and who asks for it', () => {
    const packages: Entries = {
      'node_modules/a': { version: '1.0.0', dependencies: { b: '^1' }, optionalDependencies: { c: '^1' }, peerDependencies: { d: '^1' } }
    }
    expect(missingFromLock(packages)).toEqual([
      { entry: 'node_modules/a', name: 'b', kind: 'dependencies', range: '^1' },
      { entry: 'node_modules/a', name: 'c', kind: 'optionalDependencies', range: '^1' },
      { entry: 'node_modules/a', name: 'd', kind: 'peerDependencies', range: '^1' }
    ])
  })

  it('lets a peer marked optional be absent, and holds a peer marked optional for another name to its own', () => {
    const packages: Entries = {
      'node_modules/a': {
        version: '1.0.0',
        peerDependencies: { p: '^1', q: '^1' },
        peerDependenciesMeta: { p: { optional: true }, q: { optional: false } }
      }
    }
    expect(missingFromLock(packages)).toEqual([{ entry: 'node_modules/a', name: 'q', kind: 'peerDependencies', range: '^1' }])
  })

  it('finds a name the way Node looks up node_modules: the entry own folder, then each folder above it', () => {
    const packages: Entries = {
      'node_modules/a': { version: '1.0.0', dependencies: { b: '^1' } },
      'node_modules/a/node_modules/b': { version: '1.0.0', dependencies: { c: '^1', e: '^1' } },
      'node_modules/c': { version: '1.0.0' },
      'node_modules/a/node_modules/e': { version: '1.0.0' },
      'node_modules/@s/f': { version: '1.0.0', dependencies: { c: '^1', e: '^1' } }
    }
    expect(missingFromLock(packages)).toEqual([{ entry: 'node_modules/@s/f', name: 'e', kind: 'dependencies', range: '^1' }])
  })

  it('does not look in a sibling: a copy nested under another package is no answer', () => {
    const packages: Entries = {
      'node_modules/a': { version: '1.0.0', dependencies: { b: '^1' } },
      'node_modules/z/node_modules/b': { version: '1.0.0' }
    }
    expect(missingFromLock(packages)).toEqual([{ entry: 'node_modules/a', name: 'b', kind: 'dependencies', range: '^1' }])
  })

  it('looks from a workspace folder up to the root, and holds the root and a workspace to their dev dependencies too', () => {
    const packages: Entries = {
      '': { name: 'x', devDependencies: { t: '^1', gone: '^1' }, workspaces: ['packages/*'] },
      'packages/w': { name: 'w', dependencies: { t: '^1', v: '^1' }, devDependencies: { u: '^1' } },
      'node_modules/t': { version: '1.0.0' },
      'node_modules/w': { resolved: 'packages/w', link: true },
      'packages/w/node_modules/v': { version: '1.0.0' }
    }
    expect(missingFromLock(packages)).toEqual([
      { entry: '', name: 'gone', kind: 'devDependencies', range: '^1' },
      { entry: 'packages/w', name: 'u', kind: 'devDependencies', range: '^1' }
    ])
  })

  it('does not hold a registry entry to its dev dependencies, which a lock never lists for one', () => {
    const packages: Entries = { 'node_modules/a': { version: '1.0.0', devDependencies: { nowhere: '^1' } } }
    expect(missingFromLock(packages)).toEqual([])
  })

  it('does not exempt an optional or dev entry: an optional package that npm skips on this system still lists what it needs', () => {
    const packages: Entries = {
      'node_modules/native': { version: '1.0.0', optional: true, dev: true, cpu: ['wasm32'], dependencies: { runtime: '2.0.0-beta.2' } },
      'node_modules/shim': { version: '1.0.0', optional: true, peerDependencies: { runtime: '^1 || 2.0.0-beta.2' } }
    }
    expect(missingFromLock(packages)).toEqual([
      { entry: 'node_modules/native', name: 'runtime', kind: 'dependencies', range: '2.0.0-beta.2' },
      { entry: 'node_modules/shim', name: 'runtime', kind: 'peerDependencies', range: '^1 || 2.0.0-beta.2' }
    ])
  })

  it('ignores a field that is not an object', () => {
    const packages: Entries = { 'node_modules/a': { version: '1.0.0', dependencies: 'b', optionalDependencies: null, peerDependencies: ['c'] } }
    expect(missingFromLock(packages)).toEqual([])
  })
})

describe('checkLockText', () => {
  const failing = lockOf({
    'node_modules/@x/binding': { version: '1.0.0', optional: true, dependencies: { '@emnapi/core': '2.0.0-beta.2' } },
    'node_modules/@x/shim': { version: '1.0.0', optional: true, peerDependencies: { '@emnapi/core': '^1.7.1 || 2.0.0-beta.2' } }
  })

  it('names the entry, the line of it and the missing package, and says how to write the lock again', () => {
    const problems = checkLockText(failing)
    expect(problems).toHaveLength(2)
    expect(problems[0]).toMatchObject({
      file: 'package-lock.json',
      line: expect.any(Number),
      what: expect.stringContaining('"node_modules/@x/binding" lists the dependency "@emnapi/core" (2.0.0-beta.2), which no entry of the lock holds')
    })
    expect(problems[1]?.what).toContain('the peer dependency "@emnapi/core"')
    expect(problems[0]?.what).toContain('npm install --package-lock-only')
    const lines = failing.split('\n')
    expect(lines[(problems[0]?.line ?? 0) - 1]).toContain('"node_modules/@x/binding"')
  })

  it('accepts a lock whose entries hold what they list', () => {
    expect(checkLockText(lockOf({ 'node_modules/a': { version: '1.0.0', dependencies: { b: '^1' } }, 'node_modules/b': { version: '1.0.0' } }))).toEqual([])
  })

  it('refuses text that is not JSON, a lock with no packages map and one with no entries: a lock it cannot read is not a pass', () => {
    expect(checkLockText('{')).toEqual([{ file: 'package-lock.json', what: 'is not valid JSON' }])
    expect(checkLockText('[]')).toEqual([{ file: 'package-lock.json', what: expect.stringContaining('has no "packages" map') }])
    expect(checkLockText(JSON.stringify({ lockfileVersion: 1, dependencies: {} }))).toEqual([{ file: 'package-lock.json', what: expect.stringContaining('has no "packages" map') }])
    expect(checkLockText(JSON.stringify({ lockfileVersion: 3, packages: {} }))).toEqual([{ file: 'package-lock.json', what: expect.stringContaining('has no "packages" map') }])
  })
})

describe('checkLock', () => {
  it('accepts the lock of a clean tree', async () => {
    expect(await checkLock(await makeTree(cleanFiles()))).toEqual([])
  })

  it('names a lock that is missing', async () => {
    const files = cleanFiles()
    delete files['package-lock.json']
    expect(await checkLock(await makeTree(files))).toEqual([{ file: 'package-lock.json', what: 'is missing: npm ci installs from it' }])
  })

  it('fails on a lock that lists a package it does not hold', async () => {
    const root = await makeTree({ ...cleanFiles(), 'package-lock.json': lockOf({ 'node_modules/a': { version: '1.0.0', dependencies: { b: '^1' } } }) })
    expect(await checkLock(root)).toEqual([{ file: 'package-lock.json', line: expect.any(Number), what: expect.stringContaining('"b"') }])
  })
})

describe('what a pass of check:lock is, and is not', () => {
  const root = (): Entries => ({ '': { name: 'x', devDependencies: { vitest: '^4.1.11' } } })

  it('passes a lock that npm ci refuses because a version left the range its dependent asks for: it reads entries, not versions', () => {
    expect(checkLockText(lockOf({ ...root(), 'node_modules/vitest': { version: '0.0.1' } }))).toEqual([])
  })

  it('passes a lock that npm ci refuses because package.json moved: it never reads package.json', async () => {
    const files = { ...cleanFiles(), 'package.json': JSON.stringify({ name: 'x', devDependencies: { 'a-package-the-lock-lacks': '^1.0.0' } }) }
    expect(await checkLock(await makeTree(files))).toEqual([])
  })

  it('says so in the row of CONTRIBUTING.md that lists it, so a pass is not read as npm ci taking the lock', async () => {
    const row = (await readFile(new URL('../CONTRIBUTING.md', import.meta.url), 'utf8')).split('\n').find((line) => line.startsWith('| `check:lock` |')) ?? ''
    expect(row).toContain('so `npm ci` would refuse the lock')
    expect(row).toContain("reads the lock's own entries, not `package.json` or the versions in range, so a pass is not `npm ci` taking the lock")
  })
})
