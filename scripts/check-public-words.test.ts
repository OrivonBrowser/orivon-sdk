import { afterEach, describe, expect, it } from 'vitest'
import { checkPublicWords, isPublishedPage, wordPattern, WORDS_FILE } from './check-public-words.ts'
import { cleanFiles, makeTree, removeTrees } from './fixture.ts'

afterEach(removeTrees)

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
    for (const file of ['scripts/private-words.json', 'packages/sdk/src/a.ts', 'packages/sdk/docs/x.md', 'LICENSE']) {
      expect(isPublishedPage(file), file).toBe(false)
    }
  })
})

describe('checkPublicWords', () => {
  it('accepts a tree whose published pages name nothing on the list', async () => {
    expect(await checkPublicWords(await makeTree(cleanFiles()))).toEqual([])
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
    const found = await checkPublicWords(root)
    expect(found.map((p) => `${p.file}:${String(p.line)}`)).toEqual([
      'README.md:2', 'docs/guide.md:1', 'packages/sdk/README.md:1', 'skills/s/SKILL.md:3', 'templates/t/site/a.js:1'
    ])
    expect(found[0]?.what).toContain('"hidden-thing"')
  })

  it('does not read what is not published', async () => {
    const root = await makeTree({ ...cleanFiles(), 'scripts/notes.ts': '// hidden-thing\n', 'packages/sdk/src/a.ts': '// hidden-thing\n' })
    expect(await checkPublicWords(root)).toEqual([])
  })

  it('fails closed when the word list is missing, broken or empty', async () => {
    const files = cleanFiles()
    delete files[WORDS_FILE]
    expect(await checkPublicWords(await makeTree(files))).toEqual([{ file: WORDS_FILE, what: expect.stringContaining('missing') }])
    expect(await checkPublicWords(await makeTree({ ...files, [WORDS_FILE]: '{' }))).toEqual([{ file: WORDS_FILE, what: 'is not valid JSON' }])
    for (const words of [[], 'hidden-thing', [''], [3]]) {
      expect(await checkPublicWords(await makeTree({ ...files, ...withWords(words) }))).toEqual([
        { file: WORDS_FILE, what: expect.stringContaining('needs a "words" array') }
      ])
    }
  })
})
