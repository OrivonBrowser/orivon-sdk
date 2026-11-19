import { mkdir, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { formatProblem, isInvokedDirectly, readText, rootFromArgv, rootProblem, REPO_ROOT, walk, walkTree } from './lib.ts'
import { makeTree, removeTrees } from './fixture.ts'

afterEach(removeTrees)

describe('walk', () => {
  it('lists files relative to the root, sorted, skipping tool directories', async () => {
    const root = await makeTree({
      'b.txt': '', 'a/z.txt': '', 'a/y.txt': '', 'node_modules/p/i.js': '', '.git/HEAD': '', 'out/x.car': '', 'a/dist/q.js': ''
    })
    expect(await walk(root)).toEqual(['a/y.txt', 'a/z.txt', 'b.txt'])
  })

  it('takes the skip pattern from its caller', async () => {
    const root = await makeTree({ 'keep/a.txt': '', 'drop/b.txt': '', 'node_modules/c.txt': '' })
    expect(await walk(root, { skip: /^drop$/ })).toEqual(['keep/a.txt', 'node_modules/c.txt'])
  })

  it('has no files for a missing directory and ignores symlinks', async () => {
    expect(await walk(join(REPO_ROOT, 'no-such-directory'))).toEqual([])
    const root = await makeTree({ 'real.txt': '' })
    await mkdir(join(root, 'dir'))
    await symlink(root, join(root, 'dir', 'loop'), 'dir').catch(() => undefined)
    await symlink(join(root, 'real.txt'), join(root, 'link.txt')).catch(() => undefined)
    expect(await walk(root)).toEqual(['real.txt'])
  })
})

describe('walkTree', () => {
  it('lists every file with no directory skipped, so a tool-named folder cannot hide one', async () => {
    const root = await makeTree({ 'a.ts': '', 'out/b.ts': '', 'dist/c.ts': '', 'node_modules/p/d.ts': '', '.git/e.ts': '', 'deep/.cache/f.ts': '' })
    expect((await walkTree(root)).files).toEqual(['.git/e.ts', 'a.ts', 'deep/.cache/f.ts', 'dist/c.ts', 'node_modules/p/d.ts', 'out/b.ts'])
  })

  it.skipIf(process.platform === 'win32')('lists a symbolic link to a file or a directory and never follows it', async () => {
    const root = await makeTree({ 'real.txt': '', 'sub/inner.txt': '' })
    await symlink(join(root, 'real.txt'), join(root, 'link.txt'))
    await symlink(join(root, 'sub'), join(root, 'sub-link'), 'dir')
    expect(await walkTree(root)).toEqual({ files: ['real.txt', 'sub/inner.txt'], symlinks: ['link.txt', 'sub-link'] })
  })

  it('has nothing for a missing directory', async () => {
    expect(await walkTree(join(REPO_ROOT, 'no-such-directory'))).toEqual({ files: [], symlinks: [] })
  })
})

describe('readText', () => {
  it('returns text, and undefined for a file holding a NUL byte', async () => {
    const root = await makeTree({ 'a.txt': 'hello', 'b.bin': new Uint8Array([104, 0, 105]) })
    await writeFile(join(root, 'empty.txt'), '')
    expect(await readText(root, 'a.txt')).toBe('hello')
    expect(await readText(root, 'empty.txt')).toBe('')
    expect(await readText(root, 'b.bin')).toBeUndefined()
  })
})

describe('formatProblem', () => {
  it('names the file, and the line when there is one', () => {
    expect(formatProblem({ file: 'a.ts', what: 'bad' })).toBe('a.ts: bad')
    expect(formatProblem({ file: 'a.ts', line: 3, what: 'bad' })).toBe('a.ts:3: bad')
  })
})

describe('isInvokedDirectly and rootFromArgv', () => {
  it('is false for a module the test runner imported', () => {
    expect(isInvokedDirectly(import.meta.url)).toBe(false)
  })

  it('uses the first argument as the root, else this repository', async () => {
    const root = await makeTree({ 'package.json': '{}' })
    expect(rootFromArgv(['node', 'script'])).toBe(REPO_ROOT)
    expect(rootFromArgv(['node', 'script', root])).toBe(root)
  })

  it('names the package.json a root lacks, and finds none to complain about in a root that has one', async () => {
    const empty = await makeTree({ 'a.txt': '' })
    expect(rootProblem(empty)).toBe(`${join(empty, 'package.json')} does not exist: pass the repository root`)
    expect(rootProblem(join(empty, 'missing'))).toContain(join(empty, 'missing', 'package.json'))
    expect(rootProblem(await makeTree({ 'package.json': '{}' }))).toBeUndefined()
    expect(rootProblem(REPO_ROOT)).toBeUndefined()
  })
})
