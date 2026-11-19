import { afterEach, describe, expect, it } from 'vitest'
import { checkLicenceFiles } from './check-licence-files.ts'
import { cleanFiles, FIXTURE_LICENCE, FIXTURE_LICENCE_MIT, makeTree, removeTrees } from './fixture.ts'

afterEach(removeTrees)

const manifest = (license: string, files: string[] = ['LICENSE']): string => JSON.stringify({ name: 'p', version: '0.0.0', license, files })

describe('checkLicenceFiles', () => {
  it('accepts packages that carry the licence their license field names', async () => {
    expect(await checkLicenceFiles(await makeTree(cleanFiles()))).toEqual([])
  })

  it('fails for a package with no LICENSE file, naming it', async () => {
    const files = cleanFiles()
    delete files['packages/standards/LICENSE']
    expect(await checkLicenceFiles(await makeTree(files))).toEqual([
      { file: 'packages/standards/LICENSE', what: expect.stringContaining('is not in what npm pack would publish: copy LICENSE-MIT there') }
    ])
  })

  it('fails for a copy whose text is not the root file its package names, MIT or BUSL-1.1', async () => {
    const root = await makeTree({ ...cleanFiles(), 'packages/contracts/LICENSE': `${FIXTURE_LICENCE_MIT} `, 'packages/sdk/LICENSE': FIXTURE_LICENCE_MIT })
    expect(await checkLicenceFiles(root)).toEqual([
      { file: 'packages/contracts/LICENSE', what: expect.stringContaining('differs from LICENSE-MIT') },
      { file: 'packages/sdk/LICENSE', what: expect.stringContaining('differs from LICENSE,') }
    ])
  })

  it('reads the root file from the license field: a BUSL-1.1 package is held to LICENSE, not LICENSE-MIT', async () => {
    const root = await makeTree({ ...cleanFiles(), 'packages/standards/package.json': manifest('BUSL-1.1') })
    expect(await checkLicenceFiles(root)).toEqual([
      { file: 'packages/standards/LICENSE', what: expect.stringContaining(`differs from LICENSE,`) }
    ])
    const fixed = await makeTree({ ...cleanFiles(), 'packages/standards/package.json': manifest('BUSL-1.1'), 'packages/standards/LICENSE': FIXTURE_LICENCE })
    expect(await checkLicenceFiles(fixed)).toEqual([])
  })

  it('fails on a license it has no root file for, an unreadable manifest and a missing root file', async () => {
    const files = cleanFiles()
    delete files['LICENSE-MIT']
    const root = await makeTree({ ...files, 'packages/sdk/package.json': manifest('GPL-3.0-only'), 'packages/integration/package.json': '{' })
    expect(await checkLicenceFiles(root)).toEqual([
      { file: 'LICENSE-MIT', what: expect.stringContaining('is missing') },
      { file: 'packages/integration/package.json', what: 'is not valid JSON' },
      { file: 'packages/sdk/package.json', what: expect.stringContaining('has the license "GPL-3.0-only"') }
    ])
  })

  it('does not pass for lack of packages', async () => {
    expect(await checkLicenceFiles(await makeTree({ 'package.json': '{}' }))).toEqual([{ file: 'packages', what: expect.stringContaining('there is nothing to check') }])
  })
})
