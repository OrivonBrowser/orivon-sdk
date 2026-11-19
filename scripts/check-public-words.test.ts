import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkPublicWords, DEFAULT_WORDS_FILE, isPublishedPage, wordPattern, WORDS_ENV, wordsFile } from './check-public-words.ts'
import { cleanFiles, makeTree, removeTrees } from './fixture.ts'

afterEach(removeTrees)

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

describe('isPublishedPage', () => {
  it('covers the root pages, docs, templates, skills and package READMEs only', () => {
    for (const file of ['README.md', 'CLAUDE.md', 'CONTRIBUTING.md', 'docs/a/b.md', 'templates/x/site/a.js', 'skills/s/SKILL.md', 'packages/sdk/README.md']) {
      expect(isPublishedPage(file), file).toBe(true)
    }
    for (const file of ['.private-words.json', 'packages/sdk/src/a.ts', 'packages/sdk/docs/x.md', 'LICENSE']) {
      expect(isPublishedPage(file), file).toBe(false)
    }
  })
})

describe('checkPublicWords', () => {
  it('accepts a tree whose published pages name nothing on the list', async () => {
    expect(await checkPublicWords(await makeTree(cleanFiles()), NO_ENV)).toEqual([])
  })

  it('names each hit with file, line and word, in every published place', async () => {
    const root = await makeTree({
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

  it('does not read what is not published', async () => {
    const root = await makeTree({ ...cleanFiles(), 'scripts/notes.ts': '// hidden-thing\n', 'packages/sdk/src/a.ts': '// hidden-thing\n' })
    expect(await checkPublicWords(root, NO_ENV)).toEqual([])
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
    const root = await makeTree({ ...files, 'README.md': 'a hidden-thing\n' })
    const elsewhere = await makeTree({ 'list.json': JSON.stringify({ words: ['hidden-thing'] }) })
    const env = { [WORDS_ENV]: join(elsewhere, 'list.json') }
    expect((await checkPublicWords(root, env)).map((p) => `${p.file}:${String(p.line)}`)).toEqual(['README.md:1'])
    expect(await checkPublicWords(root, { [WORDS_ENV]: join(elsewhere, 'absent.json') })).toEqual([
      { file: join(elsewhere, 'absent.json'), what: expect.stringContaining('is missing') }
    ])
  })

  it('prefers the environment over the default file, and ignores an empty value', async () => {
    const root = await makeTree({ ...cleanFiles(), 'README.md': 'a hidden-thing\n', ...withWords(['other-thing']) })
    expect(await checkPublicWords(root, { [WORDS_ENV]: '' })).toEqual([])
    expect(wordsFile(root, { [WORDS_ENV]: '' }).file).toBe(DEFAULT_WORDS_FILE)
    expect(wordsFile(root, { [WORDS_ENV]: 'x/y.json' }).file).toBe('x/y.json')
    const elsewhere = await makeTree({ 'list.json': JSON.stringify({ words: ['hidden-thing'] }) })
    const found = await checkPublicWords(root, { [WORDS_ENV]: join(elsewhere, 'list.json') })
    expect(found.map((p) => p.file)).toEqual(['README.md'])
  })
})
