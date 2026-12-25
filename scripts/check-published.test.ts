import { afterEach, describe, expect, it } from 'vitest'
import { PRE_RELEASE_PAGE, checkPublished } from './check-published.ts'
import { cleanFiles, makeTree, removeTrees } from './fixture.ts'
import { COMPAT_FILE, parseCompat, serializeCompat } from './sync/gen-compat.ts'
import { serializeSourceFile } from './sync/source-file.ts'
import type { SourceFile } from './sync/source-file.ts'

afterEach(removeTrees)

describe('checkPublished', () => {
  it('accepts a tree synced from a commit the public repository holds', async () => {
    expect(await checkPublished(await makeTree(cleanFiles()))).toEqual([])
  })

  it('fails on a tree synced from a commit it does not hold, naming the commit and the fix', async () => {
    const found = await checkPublished(await makeTree(cleanFiles(false)))
    expect(found).toEqual([
      { file: 'SOURCE.json', what: expect.stringContaining(`records published: false: ${'a'.repeat(40)} is not in the public Orivon repository`) },
      { file: 'SOURCE.json', what: expect.stringContaining(`records store published: false: ${'b'.repeat(40)} is not in a public repository`) },
      { file: 'SOURCE.json', what: expect.stringContaining(`records docs published: false: ${'c'.repeat(40)} is not in a public repository`) },
      { file: COMPAT_FILE, what: expect.stringContaining(`holds an entry for ${'a'.repeat(40)}, which is not published`) }
    ])
    expect(found[0]?.what).toContain('npm run sync')
    expect(found[1]?.what).toContain('--store <store checkout>')
    expect(found[2]?.what).toContain('--docs <docs checkout>')
  })

  it('accepts commits that are not public while the page for the time before the release is in the tree', async () => {
    expect(await checkPublished(await makeTree({ ...cleanFiles(false), [PRE_RELEASE_PAGE]: '# Before the release\n' }))).toEqual([])
  })

  it('still refuses a record or a table it cannot read, with that page in the tree', async () => {
    const page = { [PRE_RELEASE_PAGE]: '# Before the release\n' }
    expect(await checkPublished(await makeTree({ ...cleanFiles(false), ...page, 'SOURCE.json': '{' }))).toEqual([{ file: 'SOURCE.json', what: 'is not valid JSON' }])
    expect(await checkPublished(await makeTree({ ...cleanFiles(false), ...page, [COMPAT_FILE]: '[]' }))).toContainEqual({ file: COMPAT_FILE, what: expect.stringContaining('restore it from git') })
  })

  it('fails while that page is still in the tree and every synced commit is public', async () => {
    expect(await checkPublished(await makeTree({ ...cleanFiles(), [PRE_RELEASE_PAGE]: '# Before the release\n' }))).toEqual([
      { file: PRE_RELEASE_PAGE, what: expect.stringContaining('delete it, and every link to it') }
    ])
  })

  it('fails on a Store site with no public repository recorded, even when its commit is flagged published', async () => {
    const files = cleanFiles()
    const parsed = JSON.parse(files['SOURCE.json'] as string) as SourceFile
    const record = serializeSourceFile({ ...parsed, store: { ...parsed.store!, repository: null } })
    expect(await checkPublished(await makeTree({ ...files, 'SOURCE.json': record }))).toEqual([
      { file: 'SOURCE.json', what: expect.stringContaining('records store repository: null') }
    ])
  })

  it('fails on a documentation checkout with no public repository recorded, even when its commit is flagged published', async () => {
    const files = cleanFiles()
    const parsed = JSON.parse(files['SOURCE.json'] as string) as SourceFile
    const record = serializeSourceFile({ ...parsed, docs: { ...parsed.docs!, repository: null } })
    expect(await checkPublished(await makeTree({ ...files, 'SOURCE.json': record }))).toEqual([
      { file: 'SOURCE.json', what: expect.stringContaining('records docs repository: null') }
    ])
  })

  it('fails on an unpublished compat entry left beside a published commit', async () => {
    const files = cleanFiles()
    const [entry] = parseCompat(files[COMPAT_FILE] as string)
    const stale = serializeCompat([{ ...entry!, commit: 'b'.repeat(40), published: false }, entry!])
    expect(await checkPublished(await makeTree({ ...files, [COMPAT_FILE]: stale }))).toEqual([
      { file: COMPAT_FILE, what: expect.stringContaining(`holds an entry for ${'b'.repeat(40)}, which is not published`) }
    ])
  })

  it('says what is wrong with SOURCE.json or the table when either cannot be read', async () => {
    const files = cleanFiles()
    delete (files as Record<string, string | undefined>)['SOURCE.json']
    expect(await checkPublished(await makeTree(files))).toEqual([{ file: 'SOURCE.json', what: expect.stringContaining('is missing') }])
    expect(await checkPublished(await makeTree({ ...cleanFiles(), 'SOURCE.json': '{' }))).toEqual([{ file: 'SOURCE.json', what: 'is not valid JSON' }])
    const noTable = cleanFiles()
    delete (noTable as Record<string, string | undefined>)[COMPAT_FILE]
    expect(await checkPublished(await makeTree(noTable))).toEqual([{ file: COMPAT_FILE, what: 'is missing' }])
    expect(await checkPublished(await makeTree({ ...cleanFiles(), [COMPAT_FILE]: '[]' }))).toEqual([{ file: COMPAT_FILE, what: expect.stringContaining('restore it from git') }])
  })
})
