import { mkdir, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { formatProblem, isInvokedDirectly, readText, rootFromArgv, REPO_ROOT, walk } from './lib.ts'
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

  it('uses the first argument as the root, else this repository', () => {
    expect(rootFromArgv(['node', 'script'])).toBe(REPO_ROOT)
    expect(rootFromArgv(['node', 'script', '/some/dir'])).toBe('/some/dir')
  })
})
