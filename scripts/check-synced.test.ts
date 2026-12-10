import { execFile } from 'node:child_process'
import { cp, readFile, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import { checkAgainst, checkSynced } from './check-synced.ts'
import { cleanFiles, FIXTURE_COMMIT, makeTree, removeTrees } from './fixture.ts'
import { REPO_ROOT } from './lib.ts'
import { runSync } from './sync-from-orivon.ts'
import { COMPAT_FILE, parseCompat } from './sync/gen-compat.ts'
import { MANIFEST_SCHEMA_FILE } from './sync/gen-manifest-schema.ts'
import { commitFiles, git, makeCheckout, setPublic } from './sync/git-fixture.ts'
import { docsTree, orivonTree, storeTree } from './sync/orivon-fixture.ts'
import { serializeSourceFile, sha256 } from './sync/source-file.ts'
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
    for (const path of ['SOURCE.json', 'packages/contracts/src', 'packages/contracts/manifest.schema.json', 'packages/contracts/surface.txt', 'packages/contracts/wit', 'packages/sdk/src/synced', 'packages/sdk/src/synced-store', 'packages/sdk/tests/synced-docs', 'packages/standards/src', 'packages/standards/generated', 'scripts/sync/compat-inputs']) {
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

  it('reads a synced directory with no skip list: a file under out/ or dist/ is named like any other', async () => {
    const root = await makeTree({ ...cleanFiles(), 'packages/contracts/src/out/x.ts': 'export {}\n', 'packages/standards/src/dist/y.ts': 'export {}\n', 'packages/contracts/src/node_modules/z.ts': 'export {}\n' })
    expect((await checkSynced(root)).map((problem) => problem.file)).toEqual([
      'packages/contracts/src/node_modules/z.ts',
      'packages/contracts/src/out/x.ts',
      'packages/standards/src/dist/y.ts'
    ])
  })

  it.skipIf(process.platform === 'win32')('fails on a symbolic link in a synced directory, to a file or a directory', async () => {
    const root = await makeTree(cleanFiles())
    await symlink(join(root, COPY), join(root, 'packages/contracts/src/alias.ts'))
    await symlink(join(root, 'packages/contracts/wit'), join(root, 'packages/contracts/src/wit-link'), 'dir')
    expect(await checkSynced(root)).toEqual([
      { file: 'packages/contracts/src/alias.ts', what: expect.stringContaining('is a symbolic link in a synced directory') },
      { file: 'packages/contracts/src/wit-link', what: expect.stringContaining('is a symbolic link in a synced directory') }
    ])
  })

  it('leaves a hand-written file outside the synced directories alone', async () => {
    const root = await makeTree({ ...cleanFiles(), 'packages/contracts/globals.d.ts': 'changed\n', 'packages/contracts/tests/x.ts': 'export {}\n' })
    expect(await checkSynced(root)).toEqual([])
  })

  async function withRecord (change: (source: SourceFile) => SourceFile, extra: Record<string, string> = {}): Promise<string> {
    const files = cleanFiles()
    const parsed = JSON.parse(files['SOURCE.json'] as string) as SourceFile
    return makeTree({ ...files, ...extra, 'SOURCE.json': serializeSourceFile(change(parsed)) })
  }

  it('fails on a hand-written file that SOURCE.json lists as a copy, naming it', async () => {
    const hash = sha256(cleanFiles()['scripts/ok.ts'] as string)
    const root = await withRecord((source) => ({ ...source, files: { ...source.files, 'scripts/ok.ts': { from: 'src/ok.ts', upstream: hash, here: hash } } }))
    expect(await checkSynced(root)).toEqual([{ file: 'scripts/ok.ts', what: expect.stringContaining('is listed in SOURCE.json but the manifest yields no such file') }])
  })

  it('fails on a copy the manifest lists that SOURCE.json has no entry for, in a synced directory or outside one', async () => {
    const root = await withRecord((source) => {
      const files = { ...source.files }
      delete files['packages/contracts/surface.txt']
      delete files['packages/standards/src/registry.ts']
      delete files['scripts/sync/compat-inputs/aaaaaaaaa/install-plan.ts']
      return { ...source, files }
    })
    expect((await checkSynced(root)).map((problem) => problem.file).sort()).toEqual([
      'packages/contracts/surface.txt', 'packages/standards/src/registry.ts', 'scripts/sync/compat-inputs/aaaaaaaaa/install-plan.ts'
    ])
    expect(await checkSynced(root)).toContainEqual({ file: 'packages/contracts/surface.txt', what: expect.stringContaining('is copied by the manifest but has no entry in SOURCE.json') })
  })

  it('fails on a recorded input of another commit, and on a generated entry no generator writes', async () => {
    const stale = 'scripts/sync/compat-inputs/bbbbbbbbb/install-plan.ts'
    const text = cleanFiles()['scripts/sync/compat-inputs/aaaaaaaaa/install-plan.ts'] as string
    const root = await withRecord((source) => ({
      ...source,
      files: { ...source.files, [stale]: { from: 'x', upstream: sha256(text), here: sha256(text) } },
      generated: { ...source.generated, 'packages/standards/generated/extra.ts': sha256('x') }
    }), { [stale]: text })
    expect(await checkSynced(root)).toEqual([
      { file: stale, what: expect.stringContaining('is listed in SOURCE.json but the manifest yields no such file') },
      { file: 'SOURCE.json', what: expect.stringContaining('lists "packages/standards/generated/extra.ts" under "generated", which no generator writes') }
    ])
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

describe('checkSynced: generated files', () => {
  const CODES = 'packages/standards/generated/codes.ts'

  async function withSource (change: (source: SourceFile) => SourceFile, extra: Record<string, string> = {}): Promise<string> {
    const files = cleanFiles()
    const parsed = JSON.parse(files['SOURCE.json'] as string) as SourceFile
    return makeTree({ ...files, ...extra, 'SOURCE.json': serializeSourceFile(change(parsed)) })
  }

  it('fails when a generated file is edited by hand, naming it', async () => {
    const files = cleanFiles()
    expect(await checkSynced(await makeTree({ ...files, [CODES]: `${files[CODES]}// edited\n` }))).toEqual([
      { file: CODES, what: expect.stringContaining('a generated file is never edited by hand') }
    ])
    expect(await checkSynced(await makeTree({ ...files, [COMPAT_FILE]: '{ "entries": [] }\n' }))).toEqual([
      { file: COMPAT_FILE, what: expect.stringContaining('differs from SOURCE.json') }
    ])
  })

  it('fails when a generated file is missing, or SOURCE.json has no hash for it', async () => {
    const files = cleanFiles()
    delete files[CODES]
    expect(await checkSynced(await makeTree(files))).toEqual([{ file: CODES, what: expect.stringContaining('is listed in SOURCE.json but missing') }])
    const unrecorded = await withSource((source) => ({ ...source, generated: {} }))
    expect(await checkSynced(unrecorded)).toEqual([
      { file: 'SOURCE.json', what: expect.stringContaining(`no "generated" hash for ${CODES}`) },
      { file: 'SOURCE.json', what: expect.stringContaining(`no "generated" hash for ${COMPAT_FILE}`) },
      { file: 'SOURCE.json', what: expect.stringContaining(`no "generated" hash for ${MANIFEST_SCHEMA_FILE}`) }
    ])
  })

  it('fails when the manifest schema is edited by hand, or edited with its hash, since it is not what the generator writes from the contracts and the recorded key lists', async () => {
    const files = cleanFiles()
    expect(await checkSynced(await makeTree({ ...files, [MANIFEST_SCHEMA_FILE]: `${files[MANIFEST_SCHEMA_FILE]}\n` }))).toEqual([
      { file: MANIFEST_SCHEMA_FILE, what: expect.stringContaining('a generated file is never edited by hand') }
    ])
    const edited = (files[MANIFEST_SCHEMA_FILE] as string).replace('"additionalProperties": false', '"additionalProperties": true')
    expect(edited).not.toBe(files[MANIFEST_SCHEMA_FILE])
    const root = await withSource((source) => ({ ...source, generated: { ...source.generated, [MANIFEST_SCHEMA_FILE]: sha256(edited) } }), { [MANIFEST_SCHEMA_FILE]: edited })
    expect(await checkSynced(root)).toEqual([{ file: MANIFEST_SCHEMA_FILE, what: expect.stringContaining('is not what the generator writes from the synced files and the recorded Orivon sources') }])
  })

  it('fails when a recorded list of capability keys was edited with its hash, since the schema and the table no longer follow from it', async () => {
    const files = cleanFiles()
    const path = `scripts/sync/compat-inputs/${FIXTURE_COMMIT.slice(0, 9)}/capabilities.ts`
    const edited = (files[path] as string).replace("const FS_KEYS = ['quotaBytes']", "const FS_KEYS = ['quotaBytes', 'inodes']")
    const root = await withSource((source) => ({ ...source, files: { ...source.files, [path]: { ...source.files[path]!, here: sha256(edited) } } }), { [path]: edited })
    const found = await checkSynced(root)
    expect(found.map((problem) => problem.file)).toEqual([COMPAT_FILE])
    expect(found[0]?.what).toContain('FS_KEYS lists "inodes"')
  })

  it('fails when a generated file and its hash were edited together: it is not what the generator writes', async () => {
    const files = cleanFiles()
    const edited = `${files[CODES]}// edited\n`
    const root = await withSource((source) => ({ ...source, generated: { ...source.generated, [CODES]: sha256(edited) } }), { [CODES]: edited })
    expect(await checkSynced(root)).toEqual([{ file: CODES, what: expect.stringContaining('is not what the generator writes from the synced files and the recorded Orivon sources') }])
  })

  it('fails when a recorded Orivon source was edited with its hash, since the compat table no longer follows from it', async () => {
    const files = cleanFiles()
    const edited = (files[PLAN] as string).replace("'page', 'component'", "'page'")
    const root = await withSource((source) => ({ ...source, files: { ...source.files, [PLAN]: { ...source.files[PLAN]!, here: sha256(edited) } } }), { [PLAN]: edited })
    expect(await checkSynced(root)).toEqual([{ file: COMPAT_FILE, what: expect.stringContaining('is not what the generator writes') }])
  })

  it('says what is wrong when a recorded source has a shape the generator does not know, or the entry of the commit is gone', async () => {
    const files = cleanFiles()
    const broken = (files[PLAN] as string).replace('const RUNNABLE', 'const OTHER')
    const root = await withSource((source) => ({ ...source, files: { ...source.files, [PLAN]: { ...source.files[PLAN]!, here: sha256(broken) } } }), { [PLAN]: broken })
    expect(await checkSynced(root)).toEqual([{ file: COMPAT_FILE, what: expect.stringContaining('cannot be rebuilt: src/main/integrations/install-plan.ts: has no `const RUNNABLE`') }])
    const other = JSON.stringify({ entries: [{ commit: 'b'.repeat(40), syncedAt: 'x' }] })
    const moved = await withSource((source) => ({ ...source, generated: { ...source.generated, [COMPAT_FILE]: sha256(other) } }), { [COMPAT_FILE]: other })
    expect(await checkSynced(moved)).toEqual([{ file: COMPAT_FILE, what: expect.stringContaining(`has no entry for ${FIXTURE_COMMIT}`) }])
  })
})

const ORIVON = orivonTree()
const CAPABILITY = 'packages/contracts/src/capability-api.ts'
const PLAN = `scripts/sync/compat-inputs/${FIXTURE_COMMIT.slice(0, 9)}/install-plan.ts`

describe('checkAgainst', () => {
  it('rebuilds the copies from the recorded commit and finds no difference, whatever the checkout holds since', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const root = await makeTree({})
    await runSync({ checkout, root, compatPages: [] })
    await commitFiles(checkout, { 'src/contracts/capability-api.ts': 'export type A = number\n' })
    expect(await checkAgainst(root, checkout)).toEqual([])
  })

  it('names a copy that is not what the commit becomes, even when SOURCE.json was edited to match it', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const root = await makeTree({})
    await runSync({ checkout, root, compatPages: [] })
    await writeFile(join(root, CAPABILITY), 'export type A = number\n')
    const found = await checkAgainst(root, checkout)
    expect(found).toEqual([{ file: CAPABILITY, what: expect.stringContaining('is not byte for byte what src/contracts/capability-api.ts at ') }])
  })

  it('names a record that disagrees with the commit, a missing copy and a version that moved', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const root = await makeTree({})
    await runSync({ checkout, root, compatPages: [] })
    const parsed = JSON.parse(await readFile(join(root, 'SOURCE.json'), 'utf8')) as SourceFile
    const stale = { ...parsed, orivonVersion: '9.9.9', files: { ...parsed.files, 'packages/contracts/src/gone.ts': parsed.files[CAPABILITY]! } }
    delete (stale.files as Record<string, unknown>)['packages/contracts/surface.txt']
    await writeFile(join(root, 'SOURCE.json'), serializeSourceFile(stale))
    expect(await checkAgainst(root, checkout)).toEqual([
      { file: 'SOURCE.json', what: expect.stringContaining('orivonVersion is 9.9.9 but the release tags of the checkout give null') },
      { file: 'packages/contracts/surface.txt', what: expect.stringContaining('is copied from test/app-behaviours/contracts-surface.txt') },
      { file: 'packages/contracts/src/gone.ts', what: expect.stringContaining('no longer yields it') }
    ])
  })

  it('finds the release tag the checkout gives the commit now, and the generated files rebuilt from its sources', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const root = await makeTree({})
    await runSync({ checkout, root, compatPages: [] })
    expect(await checkAgainst(root, checkout)).toEqual([])
    git(checkout, 'tag', 'v0.4.1')
    expect(await checkAgainst(root, checkout)).toEqual([
      { file: 'SOURCE.json', what: expect.stringContaining('orivonVersion is null but the release tags of the checkout give 0.4.1') },
      { file: COMPAT_FILE, what: expect.stringContaining('(its Orivon version is 0.4.1, published true, Unpacked integrations absent, its public suffix package pinned to 7.4.16)') }
    ])
    await writeFile(join(root, 'packages/standards/generated/codes.ts'), 'export {}\n')
    expect((await checkAgainst(root, checkout)).map((problem) => problem.file)).toEqual(['SOURCE.json', 'packages/standards/generated/codes.ts', COMPAT_FILE])
  })

  it('reads again which version of the public suffix package Orivon pins, and says so when it cannot', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const root = await makeTree({})
    await runSync({ checkout, root, compatPages: [] })
    const compat = await readFile(join(root, COMPAT_FILE), 'utf8')
    await writeFile(join(root, COMPAT_FILE), compat.replace('"version": "7.4.16"', '"version": "7.0.0"'))
    expect(await checkAgainst(root, checkout)).toEqual([{ file: COMPAT_FILE, what: expect.stringContaining('its public suffix package pinned to 7.4.16') }])
    await writeFile(join(root, COMPAT_FILE), compat)
    expect(await checkAgainst(root, checkout)).toEqual([])
    const { root: unpinned } = await makeCheckout({ ...ORIVON, 'package.json': JSON.stringify({ name: 'orivon', dependencies: {} }) })
    const other = await makeTree({})
    await runSync({ checkout: unpinned, root: other, compatPages: [], generated: false })
    expect(await checkAgainst(other, unpinned)).toEqual([{ file: 'SOURCE.json', what: expect.stringContaining('does not pin "tldts" to one exact version') }])
  })

  it('reads again whether the commit has Unpacked integrations, whatever the compat entry of the commit says', async () => {
    const { root: checkout } = await makeCheckout({ ...ORIVON, 'src/main/unpacked/unpacked-install.ts': 'export const UNPACKED = 1\n' })
    const root = await makeTree({})
    await runSync({ checkout, root, compatPages: [] })
    expect(parseCompat(await readFile(join(root, COMPAT_FILE), 'utf8'))[0]?.developerMode).toBe(true)
    expect(await checkAgainst(root, checkout)).toEqual([])
    const compat = await readFile(join(root, COMPAT_FILE), 'utf8')
    await writeFile(join(root, COMPAT_FILE), compat.replace('"developerMode": true', '"developerMode": false'))
    expect(await checkAgainst(root, checkout)).toEqual([{ file: COMPAT_FILE, what: expect.stringContaining('Unpacked integrations present') }])
  })

  it('names a published flag that no longer matches what the checkout knows, in either direction', async () => {
    const { root: checkout, commit } = await makeCheckout(ORIVON)
    const root = await makeTree({})
    await runSync({ checkout, root, compatPages: [] })
    git(checkout, 'update-ref', '-d', 'refs/remotes/origin/main')
    expect(await checkAgainst(root, checkout)).toEqual([
      { file: 'SOURCE.json', what: `published is true but the checkout says ${commit} is not reachable from the public main: run npm run sync -- <orivon checkout> --commit <sha>` },
      { file: COMPAT_FILE, what: expect.stringContaining('published false') }
    ])
    const { root: ahead, commit: unreleased } = await makeCheckout(ORIVON, { published: false })
    const other = await makeTree({})
    await runSync({ checkout: ahead, root: other, compatPages: [], allowUnpublished: true })
    expect(await checkAgainst(other, ahead)).toEqual([])
    setPublic(ahead, unreleased)
    expect((await checkAgainst(other, ahead))[0]).toEqual({ file: 'SOURCE.json', what: expect.stringContaining('published is false but the checkout says') })
  })

  it('asks the remote it is told is the public one', async () => {
    const { root: checkout, commit } = await makeCheckout(ORIVON, { published: false })
    setPublic(checkout, commit, 'upstream')
    const root = await makeTree({})
    await runSync({ checkout, root, compatPages: [], publicRemote: 'upstream' })
    expect(await checkAgainst(root, checkout, { publicRemote: 'upstream' })).toEqual([])
    expect((await checkAgainst(root, checkout))[0]).toEqual({ file: 'SOURCE.json', what: expect.stringContaining('published is true but the checkout says') })
  })

  it('says so when the checkout lacks the recorded commit', async () => {
    const { root: source } = await makeCheckout(ORIVON)
    const root = await makeTree({})
    await runSync({ checkout: source, root, compatPages: [] })
    const { root: other } = await makeCheckout({ ...ORIVON, 'docs/x.md': 'different history\n' })
    expect(await checkAgainst(root, other)).toEqual([{ file: 'SOURCE.json', what: expect.stringContaining('cannot be checked against') }])
  })
})

describe('checkSynced and checkAgainst: the Store site', () => {
  const RULES = 'packages/sdk/src/synced-store/rules.js'

  async function synced (): Promise<{ checkout: string, store: string, docs: string, root: string }> {
    const { root: checkout } = await makeCheckout(ORIVON)
    const { root: store } = await makeCheckout(storeTree())
    const { root: docs } = await makeCheckout(docsTree())
    const root = await makeTree({})
    await runSync({ checkout, root, store, docs, compatPages: [] })
    return { checkout, store, docs, root }
  }

  it('accepts what the sync wrote, and names a Store copy edited by hand', async () => {
    const { root } = await synced()
    expect(await checkSynced(root)).toEqual([])
    await writeFile(join(root, RULES), `${await readFile(join(root, RULES), 'utf8')}// edited\n`)
    expect(await checkSynced(root)).toEqual([{ file: RULES, what: expect.stringContaining('differs from SOURCE.json: a synced file is never edited by hand') }])
  })

  it('names a file in the Store directory that the sync did not write', async () => {
    const { root } = await synced()
    await writeFile(join(root, 'packages/sdk/src/synced-store/extra.js'), 'export {}\n')
    expect(await checkSynced(root)).toEqual([{ file: 'packages/sdk/src/synced-store/extra.js', what: expect.stringContaining('is in a synced directory but not in SOURCE.json') }])
  })

  it('names a Store commit that is not a sha', async () => {
    const { root } = await synced()
    const parsed = JSON.parse(await readFile(join(root, 'SOURCE.json'), 'utf8')) as SourceFile
    await writeFile(join(root, 'SOURCE.json'), serializeSourceFile({ ...parsed, store: { ...parsed.store!, commit: 'main' } }))
    expect(await checkSynced(root)).toContainEqual({ file: 'SOURCE.json', what: expect.stringContaining('store commit "main" is not a 40-hex sha') })
  })

  it('rebuilds the Store copies from the recorded commit, whatever the checkout holds since', async () => {
    const { checkout, store, docs, root } = await synced()
    await commitFiles(store, { 'apps/store/site/rules.js': 'export const INTEGRATION_TYPES = []\n' })
    expect(await checkAgainst(root, checkout, { storeCheckout: store, docsCheckout: docs })).toEqual([])
  })

  it('asks for the Store checkout when the record names the Store site and none is given', async () => {
    const { checkout, root } = await synced()
    expect(await checkAgainst(root, checkout)).toEqual([
      { file: 'SOURCE.json', what: expect.stringContaining('records the Store site at ') },
      { file: 'SOURCE.json', what: expect.stringContaining('records the docs checkout at ') }
    ])
  })

  it('names a Store copy that is not what the commit becomes, even when SOURCE.json was edited to match it', async () => {
    const { checkout, store, docs, root } = await synced()
    const edited = 'export const INTEGRATION_TYPES = []\n'
    await writeFile(join(root, RULES), edited)
    const parsed = JSON.parse(await readFile(join(root, 'SOURCE.json'), 'utf8')) as SourceFile
    const entry = parsed.store!.files[RULES]!
    const files = { ...parsed.store!.files, [RULES]: { ...entry, here: sha256(edited) } }
    await writeFile(join(root, 'SOURCE.json'), serializeSourceFile({ ...parsed, store: { ...parsed.store!, files } }))
    expect(await checkAgainst(root, checkout, { storeCheckout: store, docsCheckout: docs })).toEqual([
      { file: RULES, what: expect.stringContaining('is recorded differently from apps/store/site/rules.js at ') },
      { file: RULES, what: expect.stringContaining('is not byte for byte what apps/store/site/rules.js at ') }
    ])
  })

  it('names a published flag that no longer matches what the Store checkout knows', async () => {
    const { checkout, store, docs, root } = await synced()
    git(store, 'update-ref', '-d', 'refs/remotes/origin/main')
    expect(await checkAgainst(root, checkout, { storeCheckout: store, docsCheckout: docs })).toEqual([
      { file: 'SOURCE.json', what: expect.stringContaining('store published is true but the checkout says ') }
    ])
  })

  it('says so when the Store checkout lacks the recorded commit', async () => {
    const { checkout, docs, root } = await synced()
    const { root: other } = await makeCheckout({ ...storeTree(), 'apps/store/other.md': 'different history\n' })
    expect(await checkAgainst(root, checkout, { storeCheckout: other, docsCheckout: docs })).toEqual([{ file: 'SOURCE.json', what: expect.stringContaining('cannot be checked against') }])
  })
})


describe('checkSynced and checkAgainst: the documentation', () => {
  const PAGE = 'packages/sdk/tests/synced-docs/docs/build/web3sites.mdx'

  async function synced (): Promise<{ checkout: string, store: string, docs: string, root: string }> {
    const { root: checkout } = await makeCheckout(ORIVON)
    const { root: store } = await makeCheckout(storeTree())
    const { root: docs } = await makeCheckout(docsTree())
    const root = await makeTree({})
    await runSync({ checkout, root, store, docs, compatPages: [] })
    return { checkout, store, docs, root }
  }

  it('accepts what the sync wrote, and names a page edited by hand', async () => {
    const { root } = await synced()
    expect(await checkSynced(root)).toEqual([])
    await writeFile(join(root, PAGE), `${await readFile(join(root, PAGE), 'utf8')}edited\n`)
    expect(await checkSynced(root)).toEqual([{ file: PAGE, what: expect.stringContaining('differs from SOURCE.json: a synced file is never edited by hand') }])
  })

  it('names a file in a docs directory that the sync did not write, and a page the manifest does not take', async () => {
    const { root } = await synced()
    await writeFile(join(root, 'packages/sdk/tests/synced-docs/docs/build/extra.mdx'), '# extra\n')
    await writeFile(join(root, 'packages/sdk/tests/synced-docs/src/components/NodeSupport/extra.js'), 'export {}\n')
    expect((await checkSynced(root)).map((problem) => problem.file)).toEqual([
      'packages/sdk/tests/synced-docs/docs/build/extra.mdx',
      'packages/sdk/tests/synced-docs/src/components/NodeSupport/extra.js'
    ])
  })

  it('names a docs commit that is not a sha', async () => {
    const { root } = await synced()
    const parsed = JSON.parse(await readFile(join(root, 'SOURCE.json'), 'utf8')) as SourceFile
    await writeFile(join(root, 'SOURCE.json'), serializeSourceFile({ ...parsed, docs: { ...parsed.docs!, commit: 'main' } }))
    expect(await checkSynced(root)).toContainEqual({ file: 'SOURCE.json', what: expect.stringContaining('docs commit "main" is not a 40-hex sha') })
  })

  it('rebuilds the pages from the recorded commit, whatever the checkout holds since', async () => {
    const { checkout, store, docs, root } = await synced()
    await commitFiles(docs, { 'docs/build/web3sites.mdx': '# later\n' })
    expect(await checkAgainst(root, checkout, { storeCheckout: store, docsCheckout: docs })).toEqual([])
  })

  it('asks for the docs checkout when the record names it and none is given', async () => {
    const { checkout, store, root } = await synced()
    expect(await checkAgainst(root, checkout, { storeCheckout: store })).toEqual([{ file: 'SOURCE.json', what: expect.stringContaining('pass --against-docs <docs checkout>') }])
  })

  it('names a page that is not what the commit becomes, even when SOURCE.json was edited to match it', async () => {
    const { checkout, store, docs, root } = await synced()
    await writeFile(join(root, PAGE), '# edited\n')
    const parsed = JSON.parse(await readFile(join(root, 'SOURCE.json'), 'utf8')) as SourceFile
    const entry = parsed.docs!.files[PAGE]!
    await writeFile(join(root, 'SOURCE.json'), serializeSourceFile({ ...parsed, docs: { ...parsed.docs!, files: { ...parsed.docs!.files, [PAGE]: { ...entry, here: sha256('# edited\n') } } } }))
    expect(await checkAgainst(root, checkout, { storeCheckout: store, docsCheckout: docs })).toEqual([
      { file: PAGE, what: expect.stringContaining('is recorded differently from docs/build/web3sites.mdx at ') },
      { file: PAGE, what: expect.stringContaining('is not byte for byte what docs/build/web3sites.mdx at ') }
    ])
  })

  it('names a published flag that no longer matches what the docs checkout knows', async () => {
    const { checkout, store, docs, root } = await synced()
    git(docs, 'update-ref', '-d', 'refs/remotes/origin/main')
    expect(await checkAgainst(root, checkout, { storeCheckout: store, docsCheckout: docs })).toEqual([
      { file: 'SOURCE.json', what: expect.stringContaining('docs published is true but the checkout says ') }
    ])
  })
})

describe('the command', () => {
  const run = promisify(execFile)
  const script = join(REPO_ROOT, 'scripts', 'check-synced.ts')

  it('prints ok and exits 0 for a clean tree, with and without --against', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const { root: store } = await makeCheckout(storeTree())
    const { root: docs } = await makeCheckout(docsTree())
    const root = await makeTree({ 'package.json': '{}' })
    await runSync({ checkout, root, store, docs, compatPages: [] })
    expect((await run(process.execPath, [script, root])).stdout).toBe('check:synced: ok\n')
    expect((await run(process.execPath, [script, root, '--against', checkout, '--against-store', store, '--against-docs', docs])).stdout).toBe('check:synced: ok\n')
    expect((await run(process.execPath, [script, '--against-store', store, '--against-docs', docs, '--against', checkout, root])).stdout).toBe('check:synced: ok\n')
  })

  it('asks for the Store checkout when --against is given and SOURCE.json records the Store site, and refuses the flag without a value', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const { root: store } = await makeCheckout(storeTree())
    const { root: docs } = await makeCheckout(docsTree())
    const root = await makeTree({ 'package.json': '{}' })
    await runSync({ checkout, root, store, docs, compatPages: [] })
    const missing = await run(process.execPath, [script, root, '--against', checkout, '--against-docs', docs]).catch((error: { code: number, stderr: string }) => error)
    expect(missing).toMatchObject({ code: 1, stderr: expect.stringContaining('pass --against-store <store checkout>') })
    const bare = await run(process.execPath, [script, root, '--against-store']).catch((error: { code: number, stderr: string }) => error)
    expect(bare).toMatchObject({ code: 1, stderr: expect.stringContaining('--against-store needs a checkout of the Store site') })
    const noDocs = await run(process.execPath, [script, root, '--against', checkout, '--against-store', store]).catch((error: { code: number, stderr: string }) => error)
    expect(noDocs).toMatchObject({ code: 1, stderr: expect.stringContaining('pass --against-docs <docs checkout>') })
    const bareDocs = await run(process.execPath, [script, root, '--against-docs']).catch((error: { code: number, stderr: string }) => error)
    expect(bareDocs).toMatchObject({ code: 1, stderr: expect.stringContaining('--against-docs needs a checkout of the documentation') })
  })

  it('exits 1 when --against finds a difference, and when it has no checkout', async () => {
    const { root: checkout } = await makeCheckout(ORIVON)
    const { root: store } = await makeCheckout(storeTree())
    const { root: docs } = await makeCheckout(docsTree())
    const root = await makeTree({ 'package.json': '{}' })
    await runSync({ checkout, root, store, docs, compatPages: [] })
    await writeFile(join(root, 'packages/contracts/surface.txt'), 'edited\n')
    const failed = await run(process.execPath, [script, root, '--against', checkout, '--against-store', store, '--against-docs', docs]).catch((error: { code: number, stderr: string }) => error)
    expect(failed).toMatchObject({ code: 1, stderr: expect.stringContaining('packages/contracts/surface.txt') })
    const bare = await run(process.execPath, [script, root, '--against']).catch((error: { code: number, stderr: string }) => error)
    expect(bare).toMatchObject({ code: 1, stderr: expect.stringContaining('--against needs an Orivon checkout') })
  })

  it('takes --public-remote for the remote that holds the public main, and refuses it without a name', async () => {
    const { root: checkout, commit } = await makeCheckout(ORIVON, { published: false })
    setPublic(checkout, commit, 'upstream')
    const { root: store, commit: storeCommit } = await makeCheckout(storeTree(), { published: false })
    setPublic(store, storeCommit, 'upstream')
    const { root: docs, commit: docsCommit } = await makeCheckout(docsTree(), { published: false })
    setPublic(docs, docsCommit, 'upstream')
    const root = await makeTree({ 'package.json': '{}' })
    await runSync({ checkout, root, store, docs, compatPages: [], publicRemote: 'upstream' })
    expect((await run(process.execPath, [script, root, '--against', checkout, '--against-store', store, '--against-docs', docs, '--public-remote', 'upstream'])).stdout).toBe('check:synced: ok\n')
    const wrong = await run(process.execPath, [script, root, '--against', checkout, '--against-store', store, '--against-docs', docs]).catch((error: { code: number, stderr: string }) => error)
    expect(wrong).toMatchObject({ code: 1, stderr: expect.stringContaining('published is true but the checkout says') })
    const bare = await run(process.execPath, [script, root, '--public-remote']).catch((error: { code: number, stderr: string }) => error)
    expect(bare).toMatchObject({ code: 1, stderr: expect.stringContaining('--public-remote needs a remote name') })
  })
})
