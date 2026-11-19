import { afterEach, describe, expect, it } from 'vitest'
import { checkVersion } from './check-version.ts'
import { cleanFiles, makeTree, removeTrees } from './fixture.ts'

afterEach(removeTrees)

const at = (version: string): string => JSON.stringify({ version })

describe('checkVersion', () => {
  it('accepts four packages at the root version', async () => {
    expect(await checkVersion(await makeTree(cleanFiles()))).toEqual([])
  })

  it('names a package that differs from the root', async () => {
    const root = await makeTree({ ...cleanFiles(), 'packages/standards/package.json': at('0.0.1') })
    expect(await checkVersion(root)).toEqual([
      { file: 'packages/standards/package.json', what: expect.stringContaining("version 0.0.1 differs from the root's 0.0.0") }
    ])
  })

  it('names a missing package, an unreadable manifest and a bad version', async () => {
    const files = cleanFiles()
    delete files['packages/sdk/package.json']
    const root = await makeTree({
      ...files,
      'packages/contracts/package.json': '{',
      'packages/integration/package.json': JSON.stringify({ name: 'x' })
    })
    expect(await checkVersion(root)).toEqual([
      { file: 'packages/contracts/package.json', what: 'is not valid JSON' },
      { file: 'packages/integration/package.json', what: expect.stringContaining('needs a "version"') },
      { file: 'packages/sdk/package.json', what: 'is missing' }
    ])
  })

  it('holds a fifth package directory to the same version, and ignores loose files', async () => {
    const root = await makeTree({ ...cleanFiles(), 'packages/extra/package.json': at('1.0.0'), 'packages/NOTES.md': 'x' })
    expect(await checkVersion(root)).toEqual([
      { file: 'packages/extra/package.json', what: expect.stringContaining('differs') }
    ])
  })

  it('fails when the root has no semantic version', async () => {
    const root = await makeTree({ ...cleanFiles(), 'package.json': at('latest') })
    expect(await checkVersion(root)).toEqual([{ file: 'package.json', what: expect.stringContaining('needs a "version"') }])
  })
})
