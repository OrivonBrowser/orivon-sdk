import { afterEach, describe, expect, it } from 'vitest'
import { checkComments, LEADING_LIMIT, leadingCommentLines } from './check-comments.ts'
import { lines, makeTree, removeTrees, sourceListing } from './fixture.ts'

afterEach(removeTrees)

describe('leadingCommentLines', () => {
  it('counts line comments up to the first code', () => {
    expect(leadingCommentLines('// a\n// b\nexport const x = 1\n// not leading\n')).toBe(2)
  })

  it('counts a block comment line by line, and ignores blank lines and a shebang', () => {
    expect(leadingCommentLines('#!/usr/bin/env node\n\n/**\n * a\n */\n\n// b\nconst x = 1\n')).toBe(4)
    expect(leadingCommentLines('/* one line */\ncode()\n')).toBe(1)
  })

  it('is zero for a file that opens with code', () => {
    expect(leadingCommentLines('export {}\n// later\n')).toBe(0)
    expect(leadingCommentLines('')).toBe(0)
  })
})

describe('checkComments', () => {
  it('accepts a header of exactly 25 lines and comments after code', async () => {
    const root = await makeTree({ 'a.ts': `${lines(LEADING_LIMIT, '// why')}export const a = 1\n${lines(40, '// later')}` })
    expect(await checkComments(root)).toEqual([])
  })

  it('names a file that opens with 26 comment lines', async () => {
    const root = await makeTree({ 'a.ts': `${lines(LEADING_LIMIT + 1, '// why')}export const a = 1\n` })
    expect(await checkComments(root)).toEqual([{ file: 'a.ts', what: expect.stringContaining('26 leading comment lines') }])
  })

  it('names a long block comment as well, and reads tests and scripts', async () => {
    const block = `/*\n${lines(LEADING_LIMIT, ' * why')} */\nexport const a = 1\n`
    const root = await makeTree({ 'a.test.ts': block, 'b.mjs': block, 'c.md': lines(40, '// not code') })
    expect((await checkComments(root)).map((p) => p.file)).toEqual(['a.test.ts', 'b.mjs'])
  })

  it('leaves a file the manifest yields, and a generated one, to the side that writes it', async () => {
    const header = `${lines(LEADING_LIMIT + 10, '// why')}export const a = 1\n`
    const root = await makeTree({
      'packages/contracts/src/copy.ts': header,
      'packages/standards/src/registry.ts': header,
      'packages/standards/generated/codes.ts': header,
      'packages/p/src/mine.ts': header
    })
    expect((await checkComments(root)).map((p) => p.file)).toEqual(['packages/p/src/mine.ts'])
  })

  it('holds a hand-written file to the limit although SOURCE.json lists it', async () => {
    const header = `${lines(LEADING_LIMIT + 10, '// why')}export const a = 1\n`
    const root = await makeTree({
      'SOURCE.json': sourceListing(['packages/p/src/mine.ts']),
      'packages/p/src/mine.ts': header
    })
    expect((await checkComments(root)).map((p) => p.file)).toEqual(['packages/p/src/mine.ts'])
  })
})
