import { execFile } from 'node:child_process'
import { cp, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import { checkAgainst, checkSynced } from './check-synced.ts'
import { cleanFiles, makeTree, removeTrees } from './fixture.ts'
import { REPO_ROOT } from './lib.ts'
import { runSync } from './sync-from-orivon.ts'
import { commitFiles, makeCheckout } from './sync/git-fixture.ts'
import { serializeSourceFile } from './sync/source-file.ts'
import type { SourceFile } from './sync/source-file.ts'

afterEach(removeTrees)

const COPY = 'packages/contracts/src/capability-api.ts'

describe('checkSynced', () => {
  it('accepts a tree whose copies hash to SOURCE.json', async () => {
    expect(await checkSynced(await makeTree(cleanFiles()))).toEqual([])
  })

  it('fails when one byte of a copy changes, naming the file', async () => {
    const files = cleanFiles()
    const root = await makeTree({ ...files, [COPY]: `${files[COPY]}\n` })
    expect(await checkSynced(root)).toEqual([{ file: COPY, what: expect.stringContaining('differs from SOURCE.json: a synced file is never edited by hand') }])
  })

  it('fails on one byte of this repository\'s own copies, tried on a temporary copy of them', async () => {
    const root = await makeTree({})
    for (const path of ['SOURCE.json', 'packages/contracts/src', 'packages/contracts/surface.txt', 'packages/contracts/wit']) {
      await cp(join(REPO_ROOT, path), join(root, path), { recursive: true })
    }
    expect(await checkSynced(root)).toEqual([])
    const target = join(root, 'packages/contracts/src/limits.ts')
    await writeFile(target, `${await readFile(target, 'utf8')} `)
    expect(await checkSynced(root)).toEqual([{ file: 'packages/contracts/src/limits.ts', what: expect.stringContaining('differs from SOURCE.json') }])
  })

  it('names a listed file that is missing and an unlisted file in a synced directory', async () => {
    const files = cleanFiles()
    delete files[COPY]
    const root = await makeTree({ ...files, 'packages/contracts/src/extra.ts': 'export {}\n', 'packages/contracts/src/deep/more.ts': 'export {}\n' })
    expect(await checkSynced(root)).toEqual([
      { file: COPY, what: expect.stringContaining('is listed in SOURCE.json but missing') },
      { file: 'packages/contracts/src/deep/more.ts', what: expect.stringContaining('is in a synced directory but not in SOURCE.json') },
      { file: 'packages/contracts/src/extra.ts', what: expect.stringContaining('is in a synced directory but not in SOURCE.json') }
    ])
  })

  it('leaves a hand-written file outside the synced directories alone', async () => {
    const root = await makeTree({ ...cleanFiles(), 'packages/contracts/globals.d.ts': 'changed\n', 'packages/contracts/tests/x.ts': 'export {}\n' })
    expect(await checkSynced(root)).toEqual([])
  })

  it('says what is wrong with SOURCE.json itself', async () => {
    const files = cleanFiles()
    expect(await checkSynced(await makeTree({ ...files, 'SOURCE.json': '{' }))).toEqual([{ file: 'SOURCE.json', what: 'is not valid JSON' }])
    delete (files as Record<string, string | undefined>)['SOURCE.json']
    expect(await checkSynced(await makeTree(files))).toEqual([{ file: 'SOURCE.json', what: expect.stringContaining('is missing') }])
    const parsed = JSON.parse(cleanFiles()['SOURCE.json'] as string) as SourceFile
    const branch = serializeSourceFile({ ...parsed, commit: 'main' })
    expect(await checkSynced(await makeTree({ ...cleanFiles(), 'SOURCE.json': branch }))).toEqual([{ file: 'SOURCE.json', what: expect.stringContaining('not a 40-hex sha') }])
    const escaping = serializeSourceFile({ ...parsed, files: { ...parsed.files, '../outside.ts': { ...Object.values(parsed.files)[0]! } } })
    expect(await checkSynced(await makeTree({ ...cleanFiles(), 'SOURCE.json': escaping }))).toEqual([{ file: 'SOURCE.json', what: expect.stringContaining('not a path inside the repository') }])
  })
})

const ORIVON = {
  'package.json': JSON.stringify({ version: '0.4.0' }),
  'src/contracts/index.ts': "export type { A } from './a.js'\n",
  'src/contracts/a.ts': 'export type A = string\n',
  'test/app-behaviours/contracts-surface.txt': '== a.ts\n',
  'resources/wit/orivon-integration.wit': 'package orivon:integration\n'
}

describe('checkAgainst', () => {
  it('rebuilds the copies from the recorded commit and finds no difference, whatever the checkout holds since', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const root = await makeTree({})
    await runSync({ checkout, root, compatPages: [] })
    await commitFiles(checkout, { 'src/contracts/a.ts': 'export type A = number\n' })
    expect(await checkAgainst(root, checkout)).toEqual([])
  })

  it('names a copy that is not what the commit becomes, even when SOURCE.json was edited to match it', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const root = await makeTree({})
    await runSync({ checkout, root, compatPages: [] })
    await writeFile(join(root, 'packages/contracts/src/a.ts'), 'export type A = number\n')
    const found = await checkAgainst(root, checkout)
    expect(found).toEqual([{ file: 'packages/contracts/src/a.ts', what: expect.stringContaining('is not byte for byte what src/contracts/a.ts at ') }])
  })

  it('names a record that disagrees with the commit, a missing copy and a version that moved', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const root = await makeTree({})
    await runSync({ checkout, root, compatPages: [] })
    const parsed = JSON.parse(await readFile(join(root, 'SOURCE.json'), 'utf8')) as SourceFile
    const stale = { ...parsed, orivonVersion: '9.9.9', files: { ...parsed.files, 'packages/contracts/src/gone.ts': parsed.files['packages/contracts/src/a.ts']! } }
    delete (stale.files as Record<string, unknown>)['packages/contracts/surface.txt']
    await writeFile(join(root, 'SOURCE.json'), serializeSourceFile(stale))
    expect(await checkAgainst(root, checkout)).toEqual([
      { file: 'SOURCE.json', what: expect.stringContaining('orivonVersion is 9.9.9 but package.json of') },
      { file: 'packages/contracts/surface.txt', what: expect.stringContaining('is copied from test/app-behaviours/contracts-surface.txt') },
      { file: 'packages/contracts/src/gone.ts', what: expect.stringContaining('no longer yields it') }
    ])
  })

  it('says so when the checkout lacks the recorded commit', async () => {
    const { root: source } = await makeCheckout(ORIVON)
    const root = await makeTree({})
    await runSync({ checkout: source, root, compatPages: [] })
    const { root: other } = await makeCheckout({ ...ORIVON, 'docs/x.md': 'different history\n' })
    expect(await checkAgainst(root, other)).toEqual([{ file: 'SOURCE.json', what: expect.stringContaining('cannot be checked against') }])
  })
})

describe('the command', () => {
  const run = promisify(execFile)
  const script = join(REPO_ROOT, 'scripts', 'check-synced.ts')

  it('prints ok and exits 0 for a clean tree, with and without --against', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const root = await makeTree({})
    await runSync({ checkout, root, compatPages: [] })
    expect((await run(process.execPath, [script, root])).stdout).toBe('check:synced: ok\n')
    expect((await run(process.execPath, [script, root, '--against', checkout])).stdout).toBe('check:synced: ok\n')
    expect((await run(process.execPath, [script, '--against', checkout, root])).stdout).toBe('check:synced: ok\n')
  })

  it('exits 1 when --against finds a difference, and when it has no checkout', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const root = await makeTree({})
    await runSync({ checkout, root, compatPages: [] })
    await writeFile(join(root, 'packages/contracts/surface.txt'), 'edited\n')
    const failed = await run(process.execPath, [script, root, '--against', checkout]).catch((error: { code: number, stderr: string }) => error)
    expect(failed).toMatchObject({ code: 1, stderr: expect.stringContaining('packages/contracts/surface.txt') })
    const bare = await run(process.execPath, [script, root, '--against']).catch((error: { code: number, stderr: string }) => error)
    expect(bare).toMatchObject({ code: 1, stderr: expect.stringContaining('--against needs an Orivon checkout') })
  })
})
