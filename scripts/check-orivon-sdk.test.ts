import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkOrivonSdk } from './check-orivon-sdk.ts'
import { makeTree, removeTrees } from './fixture.ts'
import { generateOrivonSdk } from './gen-orivon-sdk.ts'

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
