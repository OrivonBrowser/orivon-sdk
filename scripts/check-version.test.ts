import { afterEach, describe, expect, it } from 'vitest'
import { checkVersion } from './check-version.ts'
import { FIXTURE_COMMIT, FIXTURE_ORIVON_VERSION, cleanFiles, makeTree, removeTrees } from './fixture.ts'
import { compatLine } from './sync/readme-line.ts'

afterEach(removeTrees)

const at = (version: string): string => JSON.stringify({ version })

describe('checkVersion', () => {
  it('accepts six packages at the root version', async () => {
    expect(await checkVersion(await makeTree(cleanFiles()))).toEqual([])
  })

  it('names a package that differs from the root', async () => {
    const root = await makeTree({ ...cleanFiles(), 'packages/standards/package.json': at('0.0.1') })
    expect(await checkVersion(root)).toEqual([
      { file: 'packages/standards/package.json', what: expect.stringContaining("version 0.0.1 differs from the root's 0.0.0") }
    ])
  })

  it('names a missing package, an unreadable manifest and a bad version, and the package that has the name of the command among them', async () => {
    const files = cleanFiles()
    delete files['packages/sdk/package.json']
    delete files['packages/orivon-sdk/package.json']
    const root = await makeTree({
      ...files,
      'packages/contracts/package.json': '{',
      'packages/integration/package.json': JSON.stringify({ name: 'x' })
    })
    expect(await checkVersion(root)).toEqual([
      { file: 'packages/contracts/package.json', what: 'is not valid JSON' },
      { file: 'packages/integration/package.json', what: expect.stringContaining('needs a "version"') },
      { file: 'packages/orivon-sdk/package.json', what: 'is missing' },
      { file: 'packages/sdk/package.json', what: 'is missing' }
    ])
  })

  it('holds a seventh package directory to the same version, and ignores loose files', async () => {
    const root = await makeTree({ ...cleanFiles(), 'packages/extra/package.json': at('1.0.0'), 'packages/NOTES.md': 'x' })
    expect(await checkVersion(root)).toEqual([
      { file: 'packages/extra/package.json', what: expect.stringContaining('differs') }
    ])
  })

  it('holds the orivon-sdk a template names to the same version', async () => {
    const template = (version: string): string => JSON.stringify({ name: '{{id}}', devDependencies: { 'orivon-sdk': version } })
    expect(await checkVersion(await makeTree({ ...cleanFiles(), 'templates/server/package.json': template('0.0.0') }))).toEqual([])
    expect(await checkVersion(await makeTree({ ...cleanFiles(), 'templates/server/package.json': template('^0.0.0') }))).toEqual([])
    expect(await checkVersion(await makeTree({ ...cleanFiles(), 'templates/server/package.json': template('0.0.1') }))).toEqual([
      { file: 'templates/server/package.json', what: expect.stringContaining('names orivon-sdk 0.0.1') }
    ])
  })

  it('fails when the root has no semantic version', async () => {
    const root = await makeTree({ ...cleanFiles(), 'package.json': at('latest') })
    expect(await checkVersion(root)).toEqual([{ file: 'package.json', what: expect.stringContaining('needs a "version"') }])
  })

  describe('the compatibility line', () => {
    const expected = compatLine(FIXTURE_ORIVON_VERSION, FIXTURE_COMMIT)

    it('is read from SOURCE.json and accepted on every page that states it', async () => {
      expect(expected).toBe('Synced from Orivon 1.2.3 (aaaaaaaaa)')
      expect(await checkVersion(await makeTree(cleanFiles()))).toEqual([])
    })

    it('names a commit that is no release by its commit, and refuses the released form of it', async () => {
      const files = cleanFiles()
      const source = JSON.parse(files['SOURCE.json'] as string) as Record<string, unknown>
      const unreleased = `${JSON.stringify({ ...source, orivonVersion: null }, null, 2)}\n`
      const line = compatLine(null, FIXTURE_COMMIT)
      expect(line).toBe('Synced from Orivon at aaaaaaaaa (no release)')
      const root = await makeTree({
        ...files,
        'SOURCE.json': unreleased,
        'README.md': `# A page\n\n${line}\n`,
        'packages/contracts/README.md': `# C\n\n${line}\n`,
        'packages/standards/README.md': `# S\n\n${line}\n`
      })
      expect(await checkVersion(root)).toEqual([])
      const stale = await makeTree({ ...files, 'SOURCE.json': unreleased })
      expect((await checkVersion(stale)).map((problem) => problem.file)).toEqual(['README.md', 'packages/contracts/README.md', 'packages/standards/README.md'])
    })

    it('fails when a page says another commit or version', async () => {
      const root = await makeTree({ ...cleanFiles(), 'README.md': '# A page\n\nSynced from Orivon 1.2.3 (bbbbbbbbb)\n' })
      expect(await checkVersion(root)).toEqual([
        { file: 'README.md', what: `says "Synced from Orivon 1.2.3 (bbbbbbbbb)" but SOURCE.json gives "${expected}": run npm run sync, never edit the line alone` }
      ])
      const other = await makeTree({ ...cleanFiles(), 'packages/contracts/README.md': '# C\n\nSynced from Orivon 9.9.9 (aaaaaaaaa)\n' })
      expect((await checkVersion(other)).map((problem) => problem.file)).toEqual(['packages/contracts/README.md'])
      const standards = await makeTree({ ...cleanFiles(), 'packages/standards/README.md': '# S\n\nSynced from Orivon 1.2.3 (ccccccccc)\n' })
      expect((await checkVersion(standards)).map((problem) => problem.file)).toEqual(['packages/standards/README.md'])
    })

    it('fails when a page has no such line', async () => {
      const root = await makeTree({ ...cleanFiles(), 'README.md': '# A page\n' })
      expect(await checkVersion(root)).toEqual([{ file: 'README.md', what: `needs the line "${expected}", which SOURCE.json gives` }])
    })

    it('is not asked of a repository with no SOURCE.json, and names one that cannot be read', async () => {
      const files = cleanFiles()
      delete (files as Record<string, string | undefined>)['SOURCE.json']
      files['README.md'] = '# A page\n'
      expect(await checkVersion(await makeTree(files))).toEqual([])
      const broken = await makeTree({ ...cleanFiles(), 'SOURCE.json': '{' })
      expect(await checkVersion(broken)).toEqual([{ file: 'SOURCE.json', what: 'is not valid JSON: the compatibility line cannot be checked' }])
    })
  })
})
