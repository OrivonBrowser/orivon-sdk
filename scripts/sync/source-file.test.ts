import { describe, expect, it } from 'vitest'
import { addSyncedLine, syncedLine } from './changelog.ts'
import { compatLine, findCompatLine, orivonLabel, withCompatLine } from './readme-line.ts'
import { DOCS_REPOSITORY_NOTE, parseSourceFile, serializeSourceFile, sha256, shortSha, STORE_REPOSITORY_NOTE } from './source-file.ts'
import type { SourceFile } from './source-file.ts'
import { SyncError } from './sync-error.ts'

const HASH_A = sha256('a')
const HASH_B = sha256('b')
const COMMIT = '0123456789abcdef0123456789abcdef01234567'

const SOURCE: SourceFile = {
  repository: 'https://example.test/orivon',
  commit: COMMIT,
  orivonVersion: '1.2.3',
  published: true,
  syncedAt: '2026-01-02T03:04:05.000Z',
  files: {
    'packages/contracts/src/b.ts': { from: 'src/contracts/b.ts', upstream: HASH_A, here: HASH_B },
    'packages/contracts/src/a.ts': { from: 'src/contracts/a.ts', upstream: HASH_A, here: HASH_A }
  },
  generated: {}
}

describe('sha256', () => {
  it('is the prefixed hex digest of the bytes', () => {
    expect(sha256('abc')).toBe('sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    expect(sha256(Buffer.from('abc'))).toBe(sha256('abc'))
  })
})

describe('serializeSourceFile', () => {
  it('writes the keys in a fixed order, the files sorted, and ends with a newline', () => {
    const text = serializeSourceFile(SOURCE)
    expect(Object.keys(JSON.parse(text) as object)).toEqual(['repository', 'commit', 'orivonVersion', 'published', 'syncedAt', 'files', 'generated'])
    expect(Object.keys((JSON.parse(text) as SourceFile).files)).toEqual(['packages/contracts/src/a.ts', 'packages/contracts/src/b.ts'])
    expect(text.endsWith('}\n')).toBe(true)
  })

  it('is the same bytes whatever order the input was built in, and parses back to the input', () => {
    const reordered: SourceFile = { ...SOURCE, files: { 'packages/contracts/src/a.ts': SOURCE.files['packages/contracts/src/a.ts']!, 'packages/contracts/src/b.ts': SOURCE.files['packages/contracts/src/b.ts']! } }
    expect(serializeSourceFile(reordered)).toBe(serializeSourceFile(SOURCE))
    expect(parseSourceFile(serializeSourceFile(SOURCE))).toEqual({ source: SOURCE })
  })

  it('writes a commit that is no release as a null version and an unpublished one as false, and reads both back', () => {
    const open: SourceFile = { ...SOURCE, orivonVersion: null, published: false }
    const text = serializeSourceFile(open)
    expect(JSON.parse(text)).toMatchObject({ orivonVersion: null, published: false })
    expect(parseSourceFile(text)).toEqual({ source: open })
  })
})

describe('the Store site\'s record', () => {
  const STORE = { repository: null, commit: 'fedcba9876543210fedcba9876543210fedcba98', published: false, files: { 'packages/sdk/src/synced-store/b.js': { from: 'site/b.js', upstream: HASH_A, here: HASH_A }, 'packages/sdk/src/synced-store/a.js': { from: 'site/a.js', upstream: HASH_B, here: HASH_B } } }

  it('is written after the generated files, with a note while the repository is null, and its files sorted', () => {
    const text = serializeSourceFile({ ...SOURCE, store: STORE })
    const written = JSON.parse(text) as Record<string, Record<string, unknown>>
    expect(Object.keys(written)).toEqual(['repository', 'commit', 'orivonVersion', 'published', 'syncedAt', 'files', 'generated', 'store'])
    expect(Object.keys(written['store'] as object)).toEqual(['repository', 'note', 'commit', 'published', 'files'])
    expect(written['store']?.['note']).toBe(STORE_REPOSITORY_NOTE)
    expect(Object.keys(written['store']?.['files'] as object)).toEqual(['packages/sdk/src/synced-store/a.js', 'packages/sdk/src/synced-store/b.js'])
    expect(Object.keys(JSON.parse(serializeSourceFile({ ...SOURCE, store: { ...STORE, repository: 'https://example.test/store.git' } })).store)).toEqual(['repository', 'commit', 'published', 'files'])
  })

  it('reads back as written, and a file with none has none', () => {
    expect(parseSourceFile(serializeSourceFile({ ...SOURCE, store: STORE }))).toEqual({ source: { ...SOURCE, store: STORE } })
    const named = { ...STORE, repository: 'https://example.test/store.git', published: true }
    expect(parseSourceFile(serializeSourceFile({ ...SOURCE, store: named }))).toEqual({ source: { ...SOURCE, store: named } })
    expect(parseSourceFile(serializeSourceFile(SOURCE))).toEqual({ source: SOURCE })
  })

  it('says what is wrong with a record that cannot be read', () => {
    const with_ = (store: unknown): string => JSON.stringify({ ...SOURCE, store })
    expect(parseSourceFile(with_('x'))).toEqual({ problem: '"store" is not an object' })
    expect(parseSourceFile(with_({ ...STORE, repository: 3 }))).toEqual({ problem: expect.stringContaining('"store" needs "repository" to be a string, or null') })
    expect(parseSourceFile(with_({ ...STORE, commit: 3 }))).toEqual({ problem: '"store" needs a string "commit"' })
    expect(parseSourceFile(with_({ ...STORE, published: 'yes' }))).toEqual({ problem: '"store" needs a boolean "published"' })
    expect(parseSourceFile(with_({ ...STORE, files: [] }))).toEqual({ problem: '"store" needs a "files" object' })
    expect(parseSourceFile(with_({ ...STORE, files: { 'a.js': { from: 'a.js', upstream: 'x', here: HASH_A } } }))).toEqual({ problem: '"store.files" entry "a.js" needs sha256:<64 hex> hashes' })
  })
})

describe('the docs checkout\'s record', () => {
  const DOCS = { repository: null, commit: 'fedcba9876543210fedcba9876543210fedcba98', published: false, files: { 'packages/sdk/tests/synced-docs/docs/b.mdx': { from: 'docs/b.mdx', upstream: HASH_A, here: HASH_A }, 'packages/sdk/tests/synced-docs/docs/a.mdx': { from: 'docs/a.mdx', upstream: HASH_B, here: HASH_B } } }
  const STORE = { repository: null, commit: '0f'.repeat(20), published: true, files: {} }

  it('is written last, after the Store site\'s, with its own note while the repository is null, and its files sorted', () => {
    const written = JSON.parse(serializeSourceFile({ ...SOURCE, store: STORE, docs: DOCS })) as Record<string, Record<string, unknown>>
    expect(Object.keys(written)).toEqual(['repository', 'commit', 'orivonVersion', 'published', 'syncedAt', 'files', 'generated', 'store', 'docs'])
    expect(Object.keys(written['docs'] as object)).toEqual(['repository', 'note', 'commit', 'published', 'files'])
    expect(written['docs']?.['note']).toBe(DOCS_REPOSITORY_NOTE)
    expect(Object.keys(written['docs']?.['files'] as object)).toEqual(['packages/sdk/tests/synced-docs/docs/a.mdx', 'packages/sdk/tests/synced-docs/docs/b.mdx'])
    expect(Object.keys(JSON.parse(serializeSourceFile({ ...SOURCE, docs: { ...DOCS, repository: 'https://example.test/docs.git' } })).docs)).toEqual(['repository', 'commit', 'published', 'files'])
  })

  it('reads back as written, with or without the Store site\'s, and a file with none has none', () => {
    expect(parseSourceFile(serializeSourceFile({ ...SOURCE, docs: DOCS }))).toEqual({ source: { ...SOURCE, docs: DOCS } })
    expect(parseSourceFile(serializeSourceFile({ ...SOURCE, store: STORE, docs: DOCS }))).toEqual({ source: { ...SOURCE, store: STORE, docs: DOCS } })
    expect(parseSourceFile(serializeSourceFile(SOURCE))).toEqual({ source: SOURCE })
  })

  it('says what is wrong with a record that cannot be read, naming the docs checkout', () => {
    const with_ = (docs: unknown): string => JSON.stringify({ ...SOURCE, docs })
    expect(parseSourceFile(with_('x'))).toEqual({ problem: '"docs" is not an object' })
    expect(parseSourceFile(with_({ ...DOCS, repository: 3 }))).toEqual({ problem: expect.stringContaining('"docs" needs "repository" to be a string, or null while the docs checkout has no public repository') })
    expect(parseSourceFile(with_({ ...DOCS, commit: 3 }))).toEqual({ problem: '"docs" needs a string "commit"' })
    expect(parseSourceFile(with_({ ...DOCS, published: 'yes' }))).toEqual({ problem: '"docs" needs a boolean "published"' })
    expect(parseSourceFile(with_({ ...DOCS, files: [] }))).toEqual({ problem: '"docs" needs a "files" object' })
    expect(parseSourceFile(with_({ ...DOCS, files: { 'a.mdx': { from: 'a.mdx', upstream: 'x', here: HASH_A } } }))).toEqual({ problem: '"docs.files" entry "a.mdx" needs sha256:<64 hex> hashes' })
  })
})

describe('parseSourceFile', () => {
  it('says what is wrong with a file that cannot be read', () => {
    expect(parseSourceFile('{')).toEqual({ problem: 'is not valid JSON' })
    expect(parseSourceFile('[]')).toEqual({ problem: 'is not a JSON object' })
    expect(parseSourceFile('{}')).toEqual({ problem: 'needs a string "repository"' })
    const entry = JSON.stringify({ ...SOURCE, files: { 'a.ts': { from: 'a.ts', upstream: 'sha256:xyz', here: HASH_A } } })
    expect(parseSourceFile(entry)).toEqual({ problem: '"files" entry "a.ts" needs sha256:<64 hex> hashes' })
    expect(parseSourceFile(JSON.stringify({ ...SOURCE, generated: { 'g.ts': 'nope' } }))).toEqual({ problem: '"generated" entry "g.ts" needs a sha256:<64 hex> hash' })
  })

  it('needs "published" to be a boolean and "orivonVersion" a string or null', () => {
    const { published: _published, ...without } = SOURCE
    expect(parseSourceFile(JSON.stringify(without))).toEqual({ problem: 'needs a boolean "published"' })
    expect(parseSourceFile(JSON.stringify({ ...SOURCE, published: 'yes' }))).toEqual({ problem: 'needs a boolean "published"' })
    expect(parseSourceFile(JSON.stringify({ ...SOURCE, orivonVersion: 3 }))).toEqual({ problem: expect.stringContaining('"orivonVersion" to be a string, or null') })
  })

  it('reads a record with no "published" as unpublished only when asked to', () => {
    const { published: _published, ...without } = SOURCE
    expect(parseSourceFile(JSON.stringify(without), { assumeUnpublished: true })).toEqual({ source: { ...SOURCE, published: false } })
    expect(parseSourceFile(JSON.stringify({ ...SOURCE, published: 'yes' }), { assumeUnpublished: true })).toEqual({ problem: 'needs a boolean "published"' })
  })
})

describe('the compatibility line', () => {
  it('is built from the version and the first nine hex digits, found in a page and replaced in it', () => {
    expect(shortSha(COMMIT)).toBe('012345678')
    expect(compatLine('1.2.3', COMMIT)).toBe('Synced from Orivon 1.2.3 (012345678)')
    const page = '# Title\n\nSynced from Orivon 0.0.1 (aaaaaaa)\n\nText\n'
    expect(findCompatLine(page)).toBe('Synced from Orivon 0.0.1 (aaaaaaa)')
    expect(withCompatLine(page, compatLine('1.2.3', COMMIT))).toBe('# Title\n\nSynced from Orivon 1.2.3 (012345678)\n\nText\n')
    expect(findCompatLine('# Title\n')).toBeUndefined()
    expect(withCompatLine('# Title\n', 'x')).toBeUndefined()
  })

  it('names a commit that is no release by its commit, and finds and replaces that form too', () => {
    expect(orivonLabel('1.2.3', COMMIT)).toBe('Orivon 1.2.3')
    expect(orivonLabel(null, COMMIT)).toBe('Orivon at 012345678 (no release)')
    expect(compatLine(null, COMMIT)).toBe('Synced from Orivon at 012345678 (no release)')
    const page = '# Title\n\nSynced from Orivon at aaaaaaaaa (no release)\n\nText\n'
    expect(findCompatLine(page)).toBe('Synced from Orivon at aaaaaaaaa (no release)')
    expect(withCompatLine(page, compatLine('1.2.3', COMMIT))).toBe('# Title\n\nSynced from Orivon 1.2.3 (012345678)\n\nText\n')
    expect(withCompatLine('# Title\n\nSynced from Orivon 1.2.3 (012345678)\n', compatLine(null, COMMIT))).toBe('# Title\n\nSynced from Orivon at 012345678 (no release)\n')
    expect(findCompatLine('Synced from Orivon at 0123456 (released)\n')).toBeUndefined()
  })
})

describe('addSyncedLine', () => {
  const line = syncedLine(COMMIT, '1.2.3')
  const base = '# Changelog\n\n## [Unreleased]\n\n### Added\n\n- A thing.\n\n## [0.1.0] - 2026-01-01\n\n### Added\n\n- Old.\n'

  it('formats the bullet as the short sha and the version, or as the commit alone when it is no release', () => {
    expect(line).toBe('- Synced from Orivon 012345678 (1.2.3)')
    expect(syncedLine(COMMIT, null)).toBe('- Synced from Orivon at 012345678 (no release)')
  })

  it('creates the heading at the end of Unreleased, before the next release', () => {
    expect(addSyncedLine(base, line)).toBe(
      '# Changelog\n\n## [Unreleased]\n\n### Added\n\n- A thing.\n\n### Synced from Orivon\n\n- Synced from Orivon 012345678 (1.2.3)\n\n## [0.1.0] - 2026-01-01\n\n### Added\n\n- Old.\n'
    )
  })

  it('creates it at the end of the file when Unreleased is the last section', () => {
    const only = '## [Unreleased]\n\n### Added\n\n- A thing.\n'
    expect(addSyncedLine(only, line)).toBe('## [Unreleased]\n\n### Added\n\n- A thing.\n\n### Synced from Orivon\n\n- Synced from Orivon 012345678 (1.2.3)\n')
  })

  it('appends under an existing heading, and adds the same line only once', () => {
    const once = addSyncedLine(base, line)
    const next = syncedLine('fedcba9876543210fedcba9876543210fedcba98', '1.2.4')
    const twice = addSyncedLine(once, next)
    expect(twice).toContain('- Synced from Orivon 012345678 (1.2.3)\n- Synced from Orivon fedcba987 (1.2.4)\n\n## [0.1.0]')
    expect(addSyncedLine(twice, line)).toBe(twice)
  })

  it('fills a heading that has no bullets yet', () => {
    expect(addSyncedLine('## [Unreleased]\n\n### Synced from Orivon\n', line)).toBe('## [Unreleased]\n\n### Synced from Orivon\n\n- Synced from Orivon 012345678 (1.2.3)\n')
  })

  it('refuses a changelog with no Unreleased section', () => {
    expect(() => addSyncedLine('# Changelog\n', line)).toThrow(SyncError)
  })
})
