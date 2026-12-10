import { execFile } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import { checkOrivonSdk } from './check-orivon-sdk.ts'
import { makeTree, removeTrees } from './fixture.ts'
import { generateOrivonSdk } from './gen-orivon-sdk.ts'
import { REPO_ROOT } from './lib.ts'

const run = promisify(execFile)

afterEach(removeTrees)

const aliases = JSON.stringify({ schema: 1, modules: { fs: '@orivon/shim/node/fs', 'node:fs': '@orivon/shim/node/fs', path: '@orivon/shim/node/path', electron: '@orivon/shim/electron' }, unmapped: [] })

/** A repository with a package folder generated from a shim that has `fs` and `path`. */
async function generated (): Promise<{ root: string, shim: string }> {
  const root = await makeTree({ 'packages/orivon-sdk/package.json': '{}' })
  const shim = await makeTree({ 'package.json': JSON.stringify({ name: '@orivon/shim' }), 'dist/aliases.json': aliases })
  generateOrivonSdk(root, shim)
  return { root, shim }
}

describe('checkOrivonSdk', () => {
  it('accepts the files the generator wrote', async () => {
    const { root, shim } = await generated()
    expect(await checkOrivonSdk(root, shim)).toEqual([])
  })

  it('names a file that was edited, one that is gone, and one nothing generates', async () => {
    const { root, shim } = await generated()
    writeFileSync(join(root, 'packages/orivon-sdk/node/fs.js'), 'export default 1\n')
    rmSync(join(root, 'packages/orivon-sdk/node/path.cjs'))
    mkdirSync(join(root, 'packages/orivon-sdk/node/extra'), { recursive: true })
    writeFileSync(join(root, 'packages/orivon-sdk/node/extra/x.js'), '')
    expect(await checkOrivonSdk(root, shim)).toEqual([
      { file: 'packages/orivon-sdk/node/extra/x.js', what: expect.stringContaining('nothing generates it') },
      { file: 'packages/orivon-sdk/node/fs.js', what: expect.stringContaining('differs from what `npm run generate:orivon-sdk` writes') },
      { file: 'packages/orivon-sdk/node/path.cjs', what: expect.stringContaining('is missing') }
    ])
  })

  it('names a module the shim gained since the files were written', async () => {
    const { root } = await generated()
    const newer = await makeTree({ 'package.json': JSON.stringify({ name: '@orivon/shim' }), 'dist/aliases.json': aliases.replace('"electron"', '"os":"@orivon/shim/node/os","electron"') })
    expect(await checkOrivonSdk(root, newer)).toEqual([
      { file: 'packages/orivon-sdk/node/os.cjs', what: expect.stringContaining('is missing') },
      { file: 'packages/orivon-sdk/node/os.js', what: expect.stringContaining('is missing') }
    ])
  })

  it('says so when the shim cannot be read, instead of passing', async () => {
    const { root } = await generated()
    const none = await makeTree({ 'package.json': JSON.stringify({ name: '@orivon/shim' }) })
    expect(await checkOrivonSdk(root, none)).toEqual([{ file: 'packages/orivon-sdk', what: expect.stringContaining('aliases.json') }])
  })
})

describe('npm run check:orivon-sdk', () => {
  /** The guard as a process, with the shim `shimRoot()` finds: the installed one, unless the environment names another. */
  async function exitOf (root: string): Promise<{ code: number, out: string }> {
    try {
      const { stdout } = await run(process.execPath, [join(REPO_ROOT, 'scripts', 'check-orivon-sdk.ts'), root])
      return { code: 0, out: stdout }
    } catch (error) {
      const failed = error as { code?: number, stderr?: string }
      return { code: failed.code ?? -1, out: failed.stderr ?? '' }
    }
  }

  it('exits 0 on the files generated from the shim, 1 naming the file when one is edited, and 1 when the root is not a repository', async () => {
    const root = await makeTree({ 'package.json': '{}' })
    generateOrivonSdk(root)
    expect(await exitOf(root)).toEqual({ code: 0, out: 'check:orivon-sdk: ok\n' })
    writeFileSync(join(root, 'packages/orivon-sdk/node/fs.js'), 'edited\n')
    const bad = await exitOf(root)
    expect(bad.code).toBe(1)
    expect(bad.out).toContain('packages/orivon-sdk/node/fs.js')
    expect((await exitOf(join(root, 'nonexistent'))).code).toBe(1)
  })
})
