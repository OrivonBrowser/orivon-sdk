import { execFile } from 'node:child_process'
import { symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import { checkPublicWords, DEFAULT_WORDS_FILE, scanPublicWords, wordPattern, WORDS_ENV, wordsFile } from './check-public-words.ts'
import { cleanFiles, makeTree, removeTrees } from './fixture.ts'
import { REPO_ROOT } from './lib.ts'
import { git, makeRepository } from './sync/git-fixture.ts'

afterEach(removeTrees)

const run = promisify(execFile)

const NO_ENV = {}
const WORDS_FILE = DEFAULT_WORDS_FILE
const withWords = (words: unknown): Record<string, string> => ({ [WORDS_FILE]: JSON.stringify({ _why: 'test', words }) })

describe('wordPattern', () => {
  it('matches whole words, any case, and only at word ends', () => {
    const cabinet = wordPattern('cabinet')
    expect(cabinet.test('The Cabinet lists it')).toBe(true)
    expect(cabinet.test('a cabinetless design')).toBe(false)
    expect(cabinet.test('subcabinet')).toBe(false)
    const bin = wordPattern('bin/')
    expect(bin.test('see bin/app')).toBe(true)
    expect(bin.test('robin/x, cabin/y')).toBe(false)
    expect(wordPattern('-DRAFT').test('ADR-DRAFT-name')).toBe(true)
    expect(wordPattern('a.b').test('axb')).toBe(false)
  })
})

describe('checkPublicWords', () => {
  it('accepts a tree whose published pages name nothing on the list', async () => {
    expect(await checkPublicWords(await makeRepository(cleanFiles()), NO_ENV)).toEqual([])
  })

  it('names each hit with file, line and word, in every published place', async () => {
    const root = await makeRepository({
      ...cleanFiles(),
      'README.md': 'fine\nsee the Hidden-Thing here\n',
      'docs/guide.md': 'hidden-thing\n',
      'templates/t/site/a.js': '// hidden-thing\n',
      'skills/s/SKILL.md': 'x\n\nhidden-thing\n',
      'packages/sdk/README.md': 'hidden-thing\n'
    })
    const found = await checkPublicWords(root, NO_ENV)
    expect(found.map((p) => `${p.file}:${String(p.line)}`)).toEqual([
      'README.md:2', 'docs/guide.md:1', 'packages/sdk/README.md:1', 'skills/s/SKILL.md:3', 'templates/t/site/a.js:1'
    ])
    expect(found[0]?.what).toContain('"hidden-thing"')
  })

  it('reads every tracked file, whatever its kind or place, and nothing git does not track', async () => {
    const root = await makeRepository({
      ...cleanFiles(),
      'scripts/notes.ts': '// hidden-thing\n',
      'packages/sdk/src/a.ts': 'export const a = "hidden-thing"\n',
      '.github/workflows/x.yml': 'name: hidden-thing\n',
      'LICENSE': 'hidden-thing\n',
      'tests/binary.bin': Buffer.from([0, 1, 2, 104, 105, 100, 100, 101, 110, 45, 116, 104, 105, 110, 103])
    })
    await writeFile(join(root, 'untracked.md'), 'hidden-thing\n')
    expect((await checkPublicWords(root, NO_ENV)).map((p) => p.file)).toEqual(['.github/workflows/x.yml', 'LICENSE', 'packages/sdk/src/a.ts', 'scripts/notes.ts'])
  })

  // A link to a file takes an administrator or Developer Mode on Windows.
  it.skipIf(process.platform === 'win32')('does not follow a tracked link out of the tree', async () => {
    const outside = await makeTree({ 'secret.txt': 'hidden-thing\n' })
    const root = await makeRepository(cleanFiles())
    await symlink(join(outside, 'secret.txt'), join(root, 'link.txt'))
    git(root, 'add', 'link.txt')
    expect(await checkPublicWords(root, NO_ENV)).toEqual([])
  })

  it('fails, naming the root, where there is no git checkout to list tracked files from', async () => {
    const root = await makeTree(cleanFiles())
    expect(await checkPublicWords(root, NO_ENV)).toEqual([{ file: root, what: expect.stringContaining('is not a git checkout') }])
  })

  it('fails closed when the word list is missing, broken or empty', async () => {
    const files = cleanFiles()
    delete files[WORDS_FILE]
    const [missing] = await checkPublicWords(await makeTree(files), NO_ENV)
    expect(missing).toEqual({ file: WORDS_FILE, what: expect.stringContaining('is missing') })
    expect(missing?.what).toContain(WORDS_FILE)
    expect(missing?.what).toContain(WORDS_ENV)
    expect(missing?.what).toContain('PRIVATE_WORDS')
    expect(await checkPublicWords(await makeTree({ ...files, [WORDS_FILE]: '{' }), NO_ENV)).toEqual([{ file: WORDS_FILE, what: 'is not valid JSON' }])
    for (const words of [[], 'hidden-thing', [''], [3]]) {
      expect(await checkPublicWords(await makeTree({ ...files, ...withWords(words) }), NO_ENV)).toEqual([
        { file: WORDS_FILE, what: expect.stringContaining('needs a "words" array') }
      ])
    }
  })

  it('reads the list from the path in the environment, wherever it is', async () => {
    const files = cleanFiles()
    delete files[WORDS_FILE]
    const root = await makeRepository({ ...files, 'README.md': 'a hidden-thing\n' })
    const elsewhere = await makeTree({ 'list.json': JSON.stringify({ words: ['hidden-thing'] }) })
    const env = { [WORDS_ENV]: join(elsewhere, 'list.json') }
    expect((await checkPublicWords(root, env)).map((p) => `${p.file}:${String(p.line)}`)).toEqual(['README.md:1'])
    expect(await checkPublicWords(root, { [WORDS_ENV]: join(elsewhere, 'absent.json') })).toEqual([
      { file: join(elsewhere, 'absent.json'), what: expect.stringContaining('is missing') }
    ])
  })

  it('prefers the environment over the default file, and ignores an empty value', async () => {
    const root = await makeRepository({ ...cleanFiles(), 'README.md': 'a hidden-thing\n', ...withWords(['other-thing']) })
    expect(await checkPublicWords(root, { [WORDS_ENV]: '' })).toEqual([])
    expect(wordsFile(root, { [WORDS_ENV]: '' }).file).toBe(DEFAULT_WORDS_FILE)
    expect(wordsFile(root, { [WORDS_ENV]: 'x/y.json' }).file).toBe('x/y.json')
    const elsewhere = await makeTree({ 'list.json': JSON.stringify({ words: ['hidden-thing'] }) })
    const found = await checkPublicWords(root, { [WORDS_ENV]: join(elsewhere, 'list.json') })
    expect(found.map((p) => p.file)).toEqual(['README.md'])
  })
})

describe('checkPublicWords: copies taken from Orivon', () => {
  const COPY = 'packages/contracts/src/capability-api.ts'
  const GENERATED = 'packages/standards/generated/codes.ts'

  async function repository (): Promise<string> {
    const files = cleanFiles()
    return makeRepository({ ...files, [COPY]: `${files[COPY]}// hidden-thing\n`, [GENERATED]: `${files[GENERATED]}// hidden-thing\n`, 'scripts/mine.ts': '// hidden-thing\n' })
  }

  it('warns about a hit in a synced or generated file, saying the fix is on the Orivon side, and fails on the hand-written one', async () => {
    const found = await scanPublicWords(await repository(), NO_ENV)
    expect(found.problems.map((p) => p.file)).toEqual(['scripts/mine.ts'])
    expect(found.warnings.map((p) => p.file)).toEqual([COPY, GENERATED])
    expect(found.warnings[0]?.what).toContain('the fix is on the Orivon side, or a re-sync from the public repository')
  })

  it('fails on the synced copies as well with strict, and only then', async () => {
    const root = await repository()
    expect((await checkPublicWords(root, NO_ENV)).map((p) => p.file)).toEqual(['scripts/mine.ts'])
    expect((await checkPublicWords(root, NO_ENV, { strict: true })).map((p) => p.file)).toEqual(['scripts/mine.ts', COPY, GENERATED])
  })

  it('warns about a synced copy alone with exit 0, and exits 1 with --strict', async () => {
    const files = cleanFiles()
    const root = await makeRepository({ ...files, [COPY]: `${files[COPY]}// hidden-thing\n` })
    const env = { ...process.env, ORIVON_SDK_PRIVATE_WORDS: join(root, '.private-words.json') }
    const script = join(REPO_ROOT, 'scripts', 'check-public-words.ts')
    const lax = await run(process.execPath, [script, root], { env })
    expect(lax.stdout).toBe('check:public-words: ok\n')
    expect(lax.stderr).toContain(`warning: ${COPY}:`)
    const strict = await run(process.execPath, [script, root, '--strict'], { env }).catch((error: { code?: number, stderr?: string }) => error)
    expect(strict).toMatchObject({ code: 1, stderr: expect.stringContaining(`${COPY}:`) })
  })
})
